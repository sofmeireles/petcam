class Api::PushSubscriptionsController < ApplicationController
  # GET /api/push/vapid_public_key — the public key only, never the private one, so it's safe
  # to fetch at runtime rather than baking it into the Vite build.
  def vapid_public_key
    render json: { public_key: ENV.fetch("VAPID_PUBLIC_KEY", "") }
  end

  # POST /api/push/subscribe — the browser's PushSubscription#toJSON(), verbatim.
  def subscribe
    subscription = params.permit(:endpoint, keys: [ :p256dh, :auth ]).to_h
    unless PushSubscriptionRepository.upsert(subscription)
      return render json: { error: "endpoint/keys em falta" }, status: :bad_request
    end

    head :no_content
  end

  # DELETE /api/push/subscribe  { "endpoint": "..." }
  def unsubscribe
    return render json: { error: "endpoint em falta" }, status: :bad_request if params[:endpoint].blank?

    PushSubscriptionRepository.remove(params[:endpoint])
    head :no_content
  end
end
