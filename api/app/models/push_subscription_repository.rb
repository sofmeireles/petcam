# Web Push subscriptions, one per browser install, stored in PUSH_SUBSCRIPTIONS_JSON and keyed
# by endpoint. There are no user accounts: every subscriber gets every missed-meal push.
class PushSubscriptionRepository
  PUSH_PATH = ENV.fetch("PUSH_SUBSCRIPTIONS_JSON", "/data/push_subscriptions.json")

  # Rails POSTs to a subscription's endpoint from inside the compose network, so only accept
  # real browser push services. Otherwise anyone who can reach the app could point it at an
  # internal service (e.g. Frigate's unauthenticated API).
  PUSH_SERVICE_HOSTS = [
    /\Afcm\.googleapis\.com\z/,
    /\Aupdates\.push\.services\.mozilla\.com\z/,
    /\A(?:[\w-]+\.)*push\.apple\.com\z/,
    /\A(?:[\w-]+\.)*notify\.windows\.com\z/
  ].freeze

  LOCALES = %w[en pt].freeze

  class << self
    def all
      AtomicJsonStore.read(PUSH_PATH, default: {}).values
    end

    # `subscription` is the browser's `PushSubscription#toJSON()` plus the app's `locale`.
    # Returns false if it's malformed or not a known push service.
    def upsert(subscription)
      endpoint, keys, locale = subscription.values_at("endpoint", "keys", "locale")
      return false unless valid_endpoint?(endpoint) && keys.is_a?(Hash) && keys["p256dh"].present? && keys["auth"].present?

      entry = {
        "endpoint" => endpoint,
        "keys" => keys.slice("p256dh", "auth"),
        "locale" => LOCALES.include?(locale) ? locale : LOCALES.first,
        "created_at" => Time.now.iso8601
      }
      AtomicJsonStore.update(PUSH_PATH, default: {}) { |current| current.merge(endpoint => entry) }
      true
    end

    def remove(endpoint)
      AtomicJsonStore.update(PUSH_PATH, default: {}) { |current| current.except(endpoint) }
      nil
    end

    def valid_endpoint?(endpoint)
      uri = URI.parse(endpoint.to_s)
      uri.is_a?(URI::HTTPS) && uri.port == 443 && PUSH_SERVICE_HOSTS.any? { |re| re.match?(uri.host.to_s) }
    rescue URI::InvalidURIError
      false
    end
  end
end
