# OverrideRepository — manual corrections to a meal slot's outcome, as a small Rails-owned
# JSON file at data/overrides.json (see docker-compose.yml). Exists for when the automated
# pipeline (Frigate zones -> scripts/meal_report.py's color classifier -> meals.json) missed
# or misjudged a meal you can see for yourself was different.
#
# Keyed identically to meals.json ("YYYY-MM-DD HH:MM"). An override always replaces the
# *whole* slot (full ate/diners, not a per-cat patch) — MealDetail.jsx pre-fills the form from
# the currently-derived state so only what's wrong needs changing, which avoids the correctness
# minefield of merging partial edits against auto-detected data. meal_report.py reads this same
# file and bakes a matching "manual_override": true entry into meals.json on its next run —
# see MealRepository#build_meal for why Rails doesn't need to wait for that to happen first.
class OverrideRepository
  OVERRIDES_PATH = ENV.fetch("OVERRIDES_JSON", "/data/overrides.json")

  class InvalidOverride < StandardError
    attr_reader :errors

    def initialize(errors)
      @errors = errors
      super(errors.join(", "))
    end
  end

  class << self
    def for_slot(date_str, time_str)
      load_overrides["#{date_str} #{time_str}"]
    end

    # `diners` is an array of {"cat" => ..., "bowl" => ...} hashes (raw, unvalidated). `ate:
    # false` means "confirmed nobody ate" and diners is expected empty.
    def save(date_str, time_str, ate:, diners:, note: nil)
      errors = []
      errors << "'ate' tem de ser verdadeiro ou falso" unless [ true, false ].include?(ate)

      normalized_diners = Array(diners).map.with_index { |raw, i| normalize_diner(raw, i, errors) }
      errors << "uma refeição comida precisa de pelo menos um gato" if ate && normalized_diners.empty?

      raise InvalidOverride, errors if errors.any?

      entry = {
        "ate" => ate,
        "diners" => ate ? normalized_diners : [],
        "note" => note.presence,
        "created_at" => Time.now.iso8601
      }.compact

      key = "#{date_str} #{time_str}"
      AtomicJsonStore.update(OVERRIDES_PATH, default: {}) { |current| current.merge(key => entry) }
      @mtime = nil
      entry
    end

    # Reverts a slot back to whatever the auto-detected pipeline says.
    def delete(date_str, time_str)
      key = "#{date_str} #{time_str}"
      AtomicJsonStore.update(OVERRIDES_PATH, default: {}) { |current| current.except(key) }
      @mtime = nil
      nil
    end

    private

    def normalize_diner(raw, index, errors)
      cat = raw["cat"] || raw[:cat]
      bowl = raw["bowl"] || raw[:bowl]
      valid_cat = CatConstants::CATS.include?(cat)
      valid_bowl = CatConstants::BOWLS.include?(bowl)
      errors << "gato ##{index + 1} desconhecido (#{cat.inspect})" unless valid_cat
      errors << "prato ##{index + 1} desconhecido (#{bowl.inspect})" unless valid_bowl

      {
        "cat" => cat,
        "bowl" => bowl,
        "mismatch" => valid_cat && valid_bowl && CatConstants::EXPECTED_CAT[bowl] != cat
      }
    end

    # Memoized until the file's mtime changes — same pattern as MealRepository#load_history.
    def load_overrides
      mtime = current_mtime
      return @cache if defined?(@cache) && @mtime == mtime

      @mtime = mtime
      @cache = AtomicJsonStore.read(OVERRIDES_PATH, default: {})
    end

    def current_mtime
      File.exist?(OVERRIDES_PATH) ? File.mtime(OVERRIDES_PATH) : nil
    end
  end
end
