# The feeding schedule, stored in SCHEDULE_JSON. Written from the app's Settings page and read
# by both this app and scripts/meal_report.py.
#
# An entry is either permanent (no `from`/`to`, applies every day) or dated (`from` and `to`
# both set, an inclusive YYYY-MM-DD range, possibly a single day) — which covers both "move a
# meal time for good" and "also fed at 22:00 that one night".
class ScheduleRepository
  SCHEDULE_PATH = ENV.fetch("SCHEDULE_JSON", "/data/schedule.json")

  TIME_RE = /\A([01]\d|2[0-3]):[0-5]\d\z/
  DATE_RE = /\A\d{4}-\d{2}-\d{2}\z/

  DEFAULT_DOC = {
    "meal_times" => [
      { "id" => "morning", "time" => "07:00" },
      { "id" => "evening", "time" => "16:00" }
    ]
  }.freeze

  class InvalidSchedule < StandardError
    attr_reader :errors

    def initialize(errors)
      @errors = errors
      super(errors.join(", "))
    end
  end

  class << self
    # `{"meal_times" => [...], "updated_at" => "..."}`
    def current
      AtomicJsonStore.read(SCHEDULE_PATH, default: DEFAULT_DOC)
    end

    # Every distinct "HH:MM" that applies on `date`, sorted.
    # Must match effective_times_for() in scripts/meal_report.py.
    def effective_times_for(date)
      date_str = date.iso8601
      current["meal_times"]
        .select { |entry| applies_on?(entry, date_str) }
        .map { |entry| entry["time"] }
        .uniq
        .sort
    end

    # Validates and replaces the whole schedule. Entries without an `id` get one, so the UI
    # has a stable identity for each row. Raises InvalidSchedule listing every problem.
    def save(entries)
      errors = []
      errors << "at least one meal time is required" if entries.blank?

      normalized = Array(entries).map.with_index { |raw, i| normalize_entry(raw, i, errors) }
      raise InvalidSchedule, errors if errors.any?

      doc = { "meal_times" => normalized.sort_by { |e| e["time"] }, "updated_at" => Time.now.iso8601 }
      AtomicJsonStore.write(SCHEDULE_PATH, doc)
      doc
    end

    def valid_time?(value)
      value.is_a?(String) && value.match?(TIME_RE)
    end

    private

    def normalize_entry(raw, index, errors)
      time, from, to, note = raw.values_at("time", "from", "to", "note")
      id = raw["id"].presence || SecureRandom.hex(4)
      label = "meal time ##{index + 1}"

      errors << "#{label}: invalid time (#{time.inspect})" unless valid_time?(time)

      if from.present? || to.present?
        valid_from = from.to_s.match?(DATE_RE)
        valid_to = to.to_s.match?(DATE_RE)
        errors << "#{label}: 'from' and 'to' must be given together" unless from.present? && to.present?
        errors << "#{label}: invalid 'from' date" if from.present? && !valid_from
        errors << "#{label}: invalid 'to' date" if to.present? && !valid_to
        errors << "#{label}: 'from' must not be after 'to'" if valid_from && valid_to && from > to
      end

      { "id" => id, "time" => time, "from" => from.presence, "to" => to.presence, "note" => note.presence }.compact
    end

    def applies_on?(entry, date_str)
      from, to = entry["from"], entry["to"]
      return true if from.blank? && to.blank?

      date_str >= from && date_str <= to
    end
  end
end
