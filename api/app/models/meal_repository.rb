# MealRepository — reads the meal history written by scripts/meal_report.py from
# MEAL_HISTORY_JSON (see docker-compose.yml) and shapes it for the API.
#
# Not an ActiveRecord model — this app has no database (see --skip-active-record in the
# README). meals.json is the source of truth for auto-detected data; this class layers two
# more Rails-owned JSON stores on top: ScheduleRepository (which meal times exist, per day —
# see there for why this is no longer a hardcoded MEAL_TIMES constant) and OverrideRepository
# (a manual correction, when the camera missed or misjudged a meal — see #build_meal). Also
# fills in the days/meal times that don't have a record yet (so "hasn't happened yet" and
# "nobody ate" are distinguishable — see #status_for).
class MealRepository
  HISTORY_PATH = ENV.fetch("MEAL_HISTORY_JSON", "/data/meals.json")

  # Must match record.alerts.retain.days / snapshots.retain.default in config/config.yml —
  # clips and snapshots older than this no longer exist on the Frigate side.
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
      current_mtime
    end

    private

    def meal_slots(date, with_events:)
      history = load_history
      date_str = date.strftime("%Y-%m-%d")
      ScheduleRepository.effective_times_for(date).map do |time_str|
        entry = history["#{date_str} #{time_str}"]
        build_meal(date, date_str, time_str, entry, with_events: with_events)
      end
    end

    # `entry` is the raw auto-detected record from meals.json (or nil). A manual override, if
    # one exists for this slot, wins over it for ate/diners/status — see OverrideRepository —
    # so a correction takes effect immediately here, even before the next meal_report.py cron
    # tick bakes it into meals.json itself (scripts/meal_report.py reads the same overrides
    # file and does that on its own schedule).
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
        # Every cat that actually ate this meal, one entry per (cat, bowl) — see
        # meal_report.py's diner aggregation. Needed to tell "both cats ate" apart from "one
        # cat ate twice" (the top-level cat/bowl/mismatch above only carries the top diner),
        # which the app's per-cat cards and "esta semana" grid both depend on.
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

    # "eaten" when the script recorded activity at the bowl (or a manual override says so);
    # "pending" when the meal time hasn't arrived yet and there's simply nothing to report;
    # "missed" when meal_report.py actually checked Frigate's events for this window and found
    # nothing (a real negative), or a manual override confirms nobody ate; "unknown" when the
    # meal time has passed but we don't even have an entry for it — the script hasn't gotten to
    # it yet (cron lag, up to ~15min) or never ran for that slot at all (crashed, wasn't
    # installed yet, day predates the history). Distinguishing "missed" from "unknown" matters
    # so the app never claims "ninguém apareceu" when it actually just has no data — see
    # README > "Estados da app". `entry` here is really "effective entry" — see #build_meal.
    def status_for(date_str, time_str, entry)
      return "eaten" if entry && entry["ate"]

      meal_at = Time.parse("#{date_str} #{time_str}")
      return "pending" if Time.now < meal_at
      return "missed" if entry

      "unknown"
    end

    # Guarantees status == "eaten" implies diners.size >= 1 (never an empty array for a meal
    # that happened), so the frontend can derive "one"/"both" without a degenerate case.
    def diners_for(entry)
      return [] unless entry && entry["ate"]

      raw = entry["diners"]
      if raw.is_a?(Array) && raw.any?
        raw.map { |d| { cat: d["cat"], bowl: d["bowl"], mismatch: !!d["mismatch"] } }
      else
        # Older records (written before diners existed) or meal_report.py's fallback path
        # (no event had both cat AND zone confidently identified) only carry the top-level
        # cat/bowl/mismatch — synthesize a single diner from those instead of losing the meal.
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

    # Memoized until the file's mtime changes, so a request every few seconds from the app
    # doesn't reparse the JSON each time — meal_report.py only rewrites it every 15 minutes.
    def load_history
      mtime = current_mtime
      return @cache if defined?(@cache) && @mtime == mtime

      @mtime = mtime
      @cache = read_history
    end

    def current_mtime
      File.exist?(HISTORY_PATH) ? File.mtime(HISTORY_PATH) : nil
    end

    def read_history
      return {} unless File.exist?(HISTORY_PATH)

      JSON.parse(File.read(HISTORY_PATH))
    rescue JSON::ParserError
      # Tolerates a read racing a write. Shouldn't happen once meal_report.py writes
      # atomically (tmp file + rename), but better an empty result than a 500.
      {}
    end
  end
end
