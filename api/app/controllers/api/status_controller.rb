require "net/http"

class Api::StatusController < ApplicationController
  # Frigate's internal port, reachable only inside the compose network.
  FRIGATE_URL = ENV.fetch("FRIGATE_URL", "http://frigate:5000")

  # GET /api/status — lets the app warn about stale data or an unreachable camera instead of
  # silently showing an empty screen.
  def show
    render json: {
      meals_updated_at: MealRepository.last_updated_at&.iso8601,
      frigate_reachable: frigate_reachable?,
      checked_at: Time.now.iso8601
    }
  end

  private

  def frigate_reachable?
    uri = URI.join(FRIGATE_URL, "/api/version")
    Net::HTTP.start(uri.host, uri.port, open_timeout: 2, read_timeout: 2) do |http|
      http.get(uri.request_uri).is_a?(Net::HTTPSuccess)
    end
  rescue StandardError
    false
  end
end
