# PushSubscriptionRepository — browser Web Push subscriptions (one per browser+device
# install), as a small Rails-owned JSON file at data/push_subscriptions.json (see
# docker-compose.yml). Keyed by the subscription's own `endpoint` (unique per install), so
# every phone gets an independent entry — no user/account
# concept needed, consistent with this app having no auth (see api/app/models/README-ish
# comments elsewhere) — every subscriber gets every missed-meal push.
#
# Written by Api::PushSubscriptionsController (subscribe/unsubscribe, called from the PWA) and
# read by Api::Internal::NotificationsController (which sends the actual push — see there for
# why Rails does the sending and not scripts/meal_report.py).
class PushSubscriptionRepository
  PUSH_PATH = ENV.fetch("PUSH_SUBSCRIPTIONS_JSON", "/data/push_subscriptions.json")

  class << self
    def all
      load_subscriptions.values
    end

    # `subscription` is the raw object from the browser's `PushSubscription#toJSON()` —
    # `{"endpoint" => ..., "keys" => {"p256dh" => ..., "auth" => ...}}`. Upserting by endpoint
    # means re-subscribing (e.g. after the browser rotates the subscription) just replaces the
    # old entry rather than accumulating dead ones.
    def upsert(subscription)
      endpoint = subscription["endpoint"] || subscription[:endpoint]
      keys = subscription["keys"] || subscription[:keys]
      return false if endpoint.blank? || keys.blank?

      entry = { "endpoint" => endpoint, "keys" => keys, "created_at" => Time.now.iso8601 }
      AtomicJsonStore.update(PUSH_PATH, default: {}) { |current| current.merge(endpoint => entry) }
      @mtime = nil
      true
    end

    # Called both when the PWA explicitly unsubscribes and when a push send comes back
    # expired/invalid (see Api::Internal::NotificationsController) — self-cleaning, no manual
    # maintenance needed for stale subscriptions.
    def remove(endpoint)
      AtomicJsonStore.update(PUSH_PATH, default: {}) { |current| current.except(endpoint) }
      @mtime = nil
      nil
    end

    private

    # Memoized until the file's mtime changes — same pattern as MealRepository#load_history.
    def load_subscriptions
      mtime = current_mtime
      return @cache if defined?(@cache) && @mtime == mtime

      @mtime = mtime
      @cache = AtomicJsonStore.read(PUSH_PATH, default: {})
    end

    def current_mtime
      File.exist?(PUSH_PATH) ? File.mtime(PUSH_PATH) : nil
    end
  end
end
