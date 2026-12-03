class Api::PushSubscriptionsController < ApplicationController
  # GET /api/push/vapid_public_key
  def vapid_public_key
    render json: { public_key: ENV.fetch("VAPID_PUBLIC_KEY", "") }
  end

  # POST /api/push/subscribe — the browser's PushSubscription#toJSON() plus `locale`.
  # Idempotent: the app re-sends its subscription whenever Settings is opened.
  def subscribe
    subscription = params.permit(:endpoint, :locale, keys: [ :p256dh, :auth ]).to_h
    unless PushSubscriptionRepository.upsert(subscription)
      return render json: { error: "missing or invalid endpoint/keys" }, status: :bad_request
    end

    head :no_content
  end

  # DELETE /api/push/subscribe  { "endpoint": "..." }
  def unsubscribe
    return render json: { error: "missing endpoint" }, status: :bad_request if params[:endpoint].blank?

    PushSubscriptionRepository.remove(params[:endpoint])
    head :no_content
  end
end
