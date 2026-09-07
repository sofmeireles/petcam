# ScheduleRepository — the feeding schedule, as a small Rails-owned JSON file at
# config/schedule.json (see docker-compose.yml for the mount). Replaces what used to be a
# MEAL_TIMES constant hardcoded and hand-duplicated across this app and scripts/meal_report.py
# — see that script's own load_schedule()/effective_times_for(), which reads the exact same
# file and must keep the same date-range semantics (the one thing still duplicated by hand,
# since it's a small stable algorithm, not data — see the comment there).
#
# A schedule entry is either permanent (`from`/`to` absent — applies every day) or dated
# (`from`/`to` both present, an inclusive YYYY-MM-DD range, possibly a single day) — this
# covers both "move a mealtime for good" and "also fed at 22:00 that one night".
class ScheduleRepository
  SCHEDULE_PATH = ENV.fetch("SCHEDULE_JSON", "/config/schedule.json")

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
    # The raw stored document — `{"meal_times" => [...], "updated_at" => "..."}`.
    def current
      load_schedule
    end

    # Every distinct "HH:MM" that applies on `date` (a Date), sorted. What
    # MealRepository#meal_slots and meal_report.py's main() loop over instead of the old
    # hardcoded MEAL_TIMES constant.
    def effective_times_for(date)
      date_str = date.strftime("%Y-%m-%d")
      current["meal_times"]
        .select { |entry| applies_on?(entry, date_str) }
        .map { |entry| entry["time"] }
        .uniq
        .sort
    end

    # Validates and replaces the whole schedule (full-replace, same simple semantics as the
    # override feature). `entries` is an array of hashes with string keys `time` (required),
    # `from`/`to` (both required together, or both absent), `note` (optional), `id` (optional
    # — generated if missing, so the UI has stable identity for edit/delete without relying on
    # array index or the time string, since two entries can share a time across date ranges).
    # Raises InvalidSchedule with a list of human-readable problems; returns the saved doc.
    def save(entries)
      errors = []
      errors << "pelo menos um horário é necessário" if entries.blank?

      normalized = Array(entries).map.with_index do |raw, i|
        normalize_entry(raw, i, errors)
      end

      raise InvalidSchedule, errors if errors.any?

      doc = { "meal_times" => normalized.sort_by { |e| e["time"] }, "updated_at" => Time.now.iso8601 }
      AtomicJsonStore.write(SCHEDULE_PATH, doc)
      @mtime = nil # force a fresh read on the very next call, even within this process
      doc
    end

    private

    def normalize_entry(raw, index, errors)
      time = raw["time"] || raw[:time]
      from = raw["from"] || raw[:from]
      to = raw["to"] || raw[:to]
      note = raw["note"] || raw[:note]
      id = (raw["id"] || raw[:id]).presence || SecureRandom.hex(4)

      errors << "horário ##{index + 1}: hora inválida (#{time.inspect})" unless time.is_a?(String) && time.match?(TIME_RE)

      if from.present? || to.present?
        errors << "horário ##{index + 1}: 'de' e 'até' têm de vir os dois" unless from.present? && to.present?
        errors << "horário ##{index + 1}: data 'de' inválida" if from.present? && !from.match?(DATE_RE)
        errors << "horário ##{index + 1}: data 'até' inválida" if to.present? && !to.match?(DATE_RE)
        errors << "horário ##{index + 1}: 'de' tem de vir antes de 'até'" if from.present? && to.present? && from.match?(DATE_RE) && to.match?(DATE_RE) && from > to
      end

      entry = { "id" => id, "time" => time }
      entry["from"] = from if from.present?
      entry["to"] = to if to.present?
      entry["note"] = note if note.present?
      entry
    end

    def applies_on?(entry, date_str)
      from, to = entry["from"], entry["to"]
      return true if from.blank? && to.blank?

      date_str >= from && date_str <= to
    end

    # Memoized until the file's mtime changes — same pattern as MealRepository#load_history.
    def load_schedule
      mtime = current_mtime
      return @cache if defined?(@cache) && @mtime == mtime

      @mtime = mtime
      @cache = AtomicJsonStore.read(SCHEDULE_PATH, default: DEFAULT_DOC.dup)
    end

    def current_mtime
      File.exist?(SCHEDULE_PATH) ? File.mtime(SCHEDULE_PATH) : nil
    end
  end
end
