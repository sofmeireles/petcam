require "test_helper"

class PetcamConfigTest < ActiveSupport::TestCase
  teardown { PetcamConfig.reload! }

  test "falls back to the bundled example" do
    assert_equal "petcam.example.yml", File.basename(PetcamConfig.path)
    assert_equal "black", PetcamConfig.expected_classifier("right_bowl")
    assert_equal 7, PetcamConfig.media_retention_days
  end

  test "for_app leaves the classifier thresholds out" do
    config = PetcamConfig.for_app
    assert_equal %w[Zuko Mochi], config[:cats].map { |c| c["name"] }
    assert_equal "16/9", config[:camera][:aspect_ratio]
    refute config.key?(:meal_report)
  end

  test "rejects two cats on one bowl" do
    Dir.mktmpdir do |dir|
      File.write(File.join(dir, "petcam.yml"), <<~YAML)
        cats:
          - { name: A, color: red, classifier: black, bowl: left_bowl }
          - { name: B, color: blue, classifier: orange/white, bowl: left_bowl }
      YAML
      stub_const_dir(dir) do
        error = assert_raises(PetcamConfig::Invalid) { PetcamConfig.reload! }
        assert_match(/own bowl/, error.message)
      end
    end
  end

  private

  def stub_const_dir(dir)
    original = PetcamConfig::CONFIG_DIR
    PetcamConfig.send(:remove_const, :CONFIG_DIR)
    PetcamConfig.const_set(:CONFIG_DIR, dir)
    yield
  ensure
    PetcamConfig.send(:remove_const, :CONFIG_DIR)
    PetcamConfig.const_set(:CONFIG_DIR, original)
  end
end
