# Called by scripts/meal_report.py over the compose network. web/nginx.conf refuses
# /api/internal/, so this is never reachable from outside.
#
# Rails sends the push rather than the script because the Frigate image is prebuilt (no easy
# way to add a Python web-push library), and this keeps the VAPID private key in one place.
class Api::Internal::NotificationsController < ApplicationController
  # POST /api/internal/missed_meal  { "date": "2026-09-07", "time": "16:00" }
  def missed_meal
    date, time = params[:date], params[:time]
    return render json: { error: "missing date/time" }, status: :bad_request if date.blank? || time.blank?

    # Sent individually so one dead subscription doesn't block the rest.
    PushSubscriptionRepository.all.each { |subscription| send_push(subscription, date, time) }

    head :no_content
  end

  private

  def send_push(subscription, date, time)
    Webpush.payload_send(
      message: payload(subscription["locale"], date, time),
      endpoint: subscription["endpoint"],
      p256dh: subscription.dig("keys", "p256dh"),
      auth: subscription.dig("keys", "auth"),
      vapid: {
        subject: ENV.fetch("VAPID_SUBJECT"),
        public_key: ENV.fetch("VAPID_PUBLIC_KEY"),
        private_key: ENV.fetch("VAPID_PRIVATE_KEY")
      },
    )
  rescue Webpush::ExpiredSubscription, Webpush::InvalidSubscription
    # The push service says this install is gone.
    PushSubscriptionRepository.remove(subscription["endpoint"])
  rescue StandardError => e
    Rails.logger.warn("push send failed for #{subscription['endpoint']}: #{e.message}")
  end

  def payload(locale, date, time)
    I18n.with_locale(I18n.available_locales.map(&:to_s).include?(locale) ? locale : I18n.default_locale) do
      {
        title: I18n.t("push.missed_meal.title"),
        body: I18n.t("push.missed_meal.body", time: time, date: date),
        url: "/meal/#{date}/#{time}"
      }.to_json
    end
  end
end
