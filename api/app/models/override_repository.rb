# Manual corrections to a meal's outcome, for when the camera missed or misjudged it. Stored
# in OVERRIDES_JSON, keyed like meals.json ("YYYY-MM-DD HH:MM").
#
# An override replaces the whole slot (ate + every diner) rather than patching one cat; the
# app pre-fills the form from the current state, so only what's wrong needs changing.
# scripts/meal_report.py reads the same file and bakes the correction into meals.json on its
# next run, but MealRepository applies it straight away.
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
      AtomicJsonStore.read(OVERRIDES_PATH, default: {})["#{date_str} #{time_str}"]
    end

    # Every "HH:MM" with an override on date_str.
    def times_for(date_str)
      prefix = "#{date_str} "
      AtomicJsonStore.read(OVERRIDES_PATH, default: {}).keys.select { |k| k.start_with?(prefix) }.map { |k| k.delete_prefix(prefix) }
    end

    # `diners` is an array of {"cat" => ..., "bowl" => ...} (unvalidated). `ate: false` means
    # "confirmed nobody ate".
    def save(date_str, time_str, ate:, diners:, note: nil)
      errors = []
      errors << "invalid time (#{time_str.inspect})" unless ScheduleRepository.valid_time?(time_str)
      errors << "'ate' must be true or false" unless [ true, false ].include?(ate)

      normalized_diners = Array(diners).map.with_index { |raw, i| normalize_diner(raw, i, errors) }
      errors << "a meal that was eaten needs at least one cat" if ate && normalized_diners.empty?

      raise InvalidOverride, errors if errors.any?

      entry = {
        "ate" => ate,
        "diners" => ate ? normalized_diners : [],
        "note" => note.presence,
        "created_at" => Time.now.iso8601
      }.compact

      AtomicJsonStore.update(OVERRIDES_PATH, default: {}) { |current| current.merge("#{date_str} #{time_str}" => entry) }
      entry
    end

    # Reverts a slot to whatever the camera pipeline says.
    def delete(date_str, time_str)
      AtomicJsonStore.update(OVERRIDES_PATH, default: {}) { |current| current.except("#{date_str} #{time_str}") }
      nil
    end

    private

    def normalize_diner(raw, index, errors)
      cat, bowl = raw.values_at("cat", "bowl")
      valid_cat = PetcamConfig.classifier_values.include?(cat)
      valid_bowl = PetcamConfig::BOWLS.include?(bowl)
      errors << "cat ##{index + 1}: unknown cat (#{cat.inspect})" unless valid_cat
      errors << "cat ##{index + 1}: unknown bowl (#{bowl.inspect})" unless valid_bowl

      { "cat" => cat, "bowl" => bowl, "mismatch" => valid_cat && valid_bowl && PetcamConfig.expected_classifier(bowl) != cat }
    end
  end
end
