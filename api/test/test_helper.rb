ENV["RAILS_ENV"] ||= "test"

require "tmpdir"
DATA_DIR = Dir.mktmpdir("petcam-test")
ENV["MEAL_HISTORY_JSON"] = File.join(DATA_DIR, "meals.json")
ENV["SCHEDULE_JSON"] = File.join(DATA_DIR, "schedule.json")
ENV["OVERRIDES_JSON"] = File.join(DATA_DIR, "overrides.json")
ENV["PUSH_SUBSCRIPTIONS_JSON"] = File.join(DATA_DIR, "push_subscriptions.json")
Minitest.after_run { FileUtils.remove_entry(DATA_DIR) } if defined?(Minitest)

require_relative "../config/environment"
require "rails/test_help"

class ActiveSupport::TestCase
  setup { FileUtils.rm_rf(Dir.glob(File.join(DATA_DIR, "*"))) }

  def write_json(env_var, data)
    File.write(ENV.fetch(env_var), JSON.generate(data))
  end

  # Minitest 6 dropped minitest/mock; this is all the stubbing the tests need.
  def stub_singleton(object, method, implementation)
    original = object.method(method)
    object.define_singleton_method(method, &implementation)
    yield
  ensure
    object.define_singleton_method(method, original)
  end

  def read_json(env_var)
    JSON.parse(File.read(ENV.fetch(env_var)))
  end
end
