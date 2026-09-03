require "net/http"

class Api::StatusController < ApplicationController
  # Reachable from inside the compose network by service name — this is the internal,
  # unauthenticated port (see docker-compose.yml / README > "Security notes"), never the
  # host-facing 8971.
  FRIGATE_URL = ENV.fetch("FRIGATE_URL", "http://frigate:5000")

  # GET /api/status
  # Lets the app show "data out of date" / "camera unreachable" instead of a silently
  # empty screen when something upstream is stale or down.
  def show
    render json: {
      meals_updated_at: MealRepository.last_updated_at&.iso8601,
      frigate_reachable: frigate_reachable?,
      checked_at: Time.now.iso8601,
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
