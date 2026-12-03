require_relative "boot"

require "rails"
require "active_model/railtie"
require "action_controller/railtie"
require "action_view/railtie"
require "rails/test_unit/railtie"

Bundler.require(*Rails.groups)

module Api
  class Application < Rails::Application
    config.load_defaults 8.1
    config.autoload_lib(ignore: %w[assets tasks])
    config.api_only = true

    # Nothing is signed or encrypted with this beyond a single process's lifetime (no
    # sessions, cookies or credentials), so a random per-boot value is fine when unset.
    config.secret_key_base = ENV.fetch("SECRET_KEY_BASE") { SecureRandom.hex(64) }

    config.i18n.available_locales = %i[en pt]
    config.i18n.default_locale = :en
  end
end
