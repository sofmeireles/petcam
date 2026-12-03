class ApplicationController < ActionController::API
  rescue_from AtomicJsonStore::CorruptFile do |e|
    Rails.logger.error(e.message)
    render json: { error: "a data file is corrupt, check the server logs" }, status: :internal_server_error
  end

  private

  def parse_date(value)
    Date.iso8601(value) if value.present?
  rescue ArgumentError
    nil
  end

  def render_invalid_date
    render json: { error: "invalid date, expected YYYY-MM-DD" }, status: :bad_request
  end
end
