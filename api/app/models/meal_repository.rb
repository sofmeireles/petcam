# Meal history as the API serves it. meals.json (written by scripts/meal_report.py) is the
# source of truth for what the camera saw; on top of that, ScheduleRepository decides which
# meal slots exist on a given day and OverrideRepository applies manual corrections. Slots
# without a record yet are filled in, so "hasn't happened yet", "nobody ate" and "no data"
# stay distinguishable (see #status_for).
class MealRepository
  HISTORY_PATH = ENV.fetch("MEAL_HISTORY_JSON", "/data/meals.json")

  # Must match the record/snapshots retention in config/config.yml.
  MEDIA_RETENTION_DAYS = 7

  class << self
    # Summary (no per-event detail) for every meal slot between from_date and to_date,
    # inclusive, oldest first.
    def between(from_date, to_date)
      (from_date..to_date).flat_map { |date| meal_slots(date, with_events: false) }
    end

    # Full detail (including per-event snapshot/clip URLs) for every meal slot of one day.
    def for_date(date)
      meal_slots(date, with_events: true)
    end

    def last_updated_at
      AtomicJsonStore.mtime(HISTORY_PATH)
    end

    private

    def meal_slots(date, with_events:)
      history = AtomicJsonStore.read(HISTORY_PATH, default: {})
      date_str = date.strftime("%Y-%m-%d")
      times = (ScheduleRepository.effective_times_for(date) + recorded_times_for(date_str, history)).uniq.sort
      times.map do |time_str|
        entry = history["#{date_str} #{time_str}"]
        build_meal(date, date_str, time_str, entry, with_events: with_events)
      end
    end

    # Times on date_str with a record or a manual override, even if the current schedule no
    # longer includes them: removing a meal time stops future checks but never hides a meal
    # that already happened.
    def recorded_times_for(date_str, history)
      prefix = "#{date_str} "
      recorded = history.keys.select { |k| k.start_with?(prefix) }.map { |k| k.delete_prefix(prefix) }
      recorded + OverrideRepository.times_for(date_str)
    end

    # `entry` is the raw record from meals.json, or nil. A manual override wins over it, and
    # takes effect here immediately rather than on meal_report.py's next run.
    def build_meal(date, date_str, time_str, entry, with_events:)
      override = OverrideRepository.for_slot(date_str, time_str)
      effective = override || entry
      diners = diners_for(effective)
      top = diners.first

      meal = {
        date: date_str,
        time: time_str,
        status: status_for(date_str, time_str, effective),
        cat: top && top[:cat],
        bowl: top && top[:bowl],
        mismatch: top ? top[:mismatch] : false,
        event_count: entry ? (entry["events"] || []).size : 0,
        # Every cat that ate, one entry per (cat, bowl). cat/bowl/mismatch above are just the
        # top diner; this is what tells "both cats ate" apart from "one cat ate twice".
        diners: diners,
        manual_override: !!override,
        override_note: override && override["note"]
      }

      if with_events
        meal[:media_expired] = date < (Date.today - MEDIA_RETENTION_DAYS)
        meal[:events] = ((entry && entry["events"]) || []).map { |event| build_event(event) }
      end

      meal
    end

    # - "eaten": a cat was seen at the bowl, or an override says so
    # - "pending": the meal time hasn't arrived yet
    # - "missed": meal_report.py watched the window and nobody came, or an override says so
    # - "unknown": the time has passed but there's no record — the cron hasn't caught up yet,
    #   or the camera wasn't running. The app must not claim "nobody showed up" here.
    # See README > "Meal states".
    def status_for(date_str, time_str, entry)
      return "eaten" if entry && entry["ate"]

      meal_at = Time.parse("#{date_str} #{time_str}")
      return "pending" if Time.now < meal_at
      return "missed" if entry

      "unknown"
    end

    # Guarantees a non-empty array whenever status == "eaten".
    def diners_for(entry)
      return [] unless entry && entry["ate"]

      raw = entry["diners"]
      if raw.is_a?(Array) && raw.any?
        raw.map { |d| { cat: d["cat"], bowl: d["bowl"], mismatch: !!d["mismatch"] } }
      else
        # meal_report.py's fallback path (no event had both a cat and a zone identified) only
        # sets the top-level cat/bowl — synthesize a single diner from those.
        [ { cat: entry["cat"], bowl: entry["bowl"], mismatch: !!entry["mismatch"] } ]
      end
    end

    def build_event(event)
      id = event["event_id"]
      {
        event_id: id,
        zone: event["zone"],
        estimated_cat: event["estimated_cat"],
        confidence: event["confidence"],
        mode: event["mode"],
        duration_s: event["duration_s"],
        score: event["score"],
        snapshot_url: id && "/media/frigate/api/events/#{id}/snapshot.jpg",
        clip_url: id && "/media/frigate/api/events/#{id}/clip.mp4"
      }
    end
  end
end
