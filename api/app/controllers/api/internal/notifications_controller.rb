# Internal, container-to-container only — see routes.rb's comment and web/nginx.conf's
# explicit deny for /api/internal/, which keeps this off the tailnet-facing path entirely.
# Rails does the actual push send (VAPID signing + payload encryption via the `webpush` gem)
# rather than scripts/meal_report.py, since the frigate image is prebuilt (no Dockerfile here
# to add pywebpush to) and this keeps the VAPID private key in exactly one place.
class Api::Internal::NotificationsController < ApplicationController
  # POST /api/internal/missed_meal  { "date": "2026-09-07", "time": "16:00" }
  def missed_meal
    date, time = params[:date], params[:time]
    return render json: { error: "date/time em falta" }, status: :bad_request if date.blank? || time.blank?

    payload = {
      title: "Refeição em falta",
      body: "Ninguém apareceu para a refeição das #{time} (#{date}).",
      url: "/meal/#{date}/#{time}"
    }.to_json

    # Each send is wrapped individually so one dead subscription (an old phone, say)
    # doesn't block delivery to the other.
    PushSubscriptionRepository.all.each { |subscription| send_push(subscription, payload) }

    head :no_content
  end

  private

  def send_push(subscription, payload)
    Webpush.payload_send(
      message: payload,
      endpoint: subscription["endpoint"],
      p256dh: subscription.dig("keys", "p256dh"),
      auth: subscription.dig("keys", "auth"),
      vapid: {
        subject: ENV.fetch("VAPID_SUBJECT", "mailto:example@example.com"),
        public_key: ENV.fetch("VAPID_PUBLIC_KEY"),
        private_key: ENV.fetch("VAPID_PRIVATE_KEY")
      },
    )
  rescue Webpush::ExpiredSubscription, Webpush::InvalidSubscription
    # The push service itself says this install is gone (404/410) — self-clean rather than
    # trying it again on every future missed meal.
    PushSubscriptionRepository.remove(subscription["endpoint"])
  rescue StandardError => e
    Rails.logger.warn("push send failed for #{subscription['endpoint']}: #{e.message}")
  end
end
