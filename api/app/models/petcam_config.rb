# The user-editable settings in config/petcam.yml (falling back to the bundled
# petcam.example.yml): the cats, the camera, media retention. Shared with
# scripts/meal_report.py; the app gets them from GET /api/config.
class PetcamConfig
  CONFIG_DIR = ENV.fetch("PETCAM_CONFIG_DIR") { Rails.root.join("..", "config").to_s }
  CLASSIFIER_VALUES = %w[black orange/white].freeze
  BOWLS = %w[left_bowl right_bowl].freeze

  class Invalid < StandardError; end

  class << self
    def cats
      settings["cats"]
    end

    def classifier_values
      cats.map { |cat| cat["classifier"] }
    end

    # Which cat is trained to eat from `bowl`.
    def expected_classifier(bowl)
      cats.find { |cat| cat["bowl"] == bowl }&.dig("classifier")
    end

    def media_retention_days
      settings.fetch("media_retention_days", 7)
    end

    # What the app needs, and nothing it shouldn't see (no thresholds).
    def for_app
      camera = settings["camera"] || {}
      {
        cats: cats.map { |cat| cat.slice("name", "classifier", "bowl", "color", "avatar") },
        camera: {
          aspect_ratio: camera.fetch("aspect_ratio", "16/9").to_s,
          app_name: camera["app_name"],
          app_link: camera["app_link"]
        },
        media_retention_days: media_retention_days
      }
    end

    def settings
      @settings ||= load
    end

    def reload!
      @settings = nil
      settings
    end

    def path
      custom = File.join(CONFIG_DIR, "petcam.yml")
      File.file?(custom) ? custom : File.join(CONFIG_DIR, "petcam.example.yml")
    end

    private

    def load
      settings = YAML.safe_load_file(path) || {}
      cats = Array(settings["cats"])
      problems = []
      problems << "cats must be one with classifier \"black\" and one with \"orange/white\"" unless cats.map { |c| c["classifier"] }.sort == CLASSIFIER_VALUES.sort
      problems << "each cat needs its own bowl: left_bowl or right_bowl" unless cats.map { |c| c["bowl"] }.sort == BOWLS.sort
      problems << "every cat needs a name and a color" unless cats.all? { |c| c["name"].present? && c["color"].present? }
      raise Invalid, "invalid #{path}: #{problems.join('; ')}" if problems.any?

      settings
    end
  end
end
