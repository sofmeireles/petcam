class Api::OverridesController < ApplicationController
  # PUT /api/meals/:date/:time/override  { "ate": true, "diners": [{ "cat": "black", "bowl": "right_bowl" }], "note": "..." }
  def update
    date = parse_date(params[:date])
    return render json: { error: "invalid date, expected YYYY-MM-DD" }, status: :bad_request unless date

    OverrideRepository.save(date.iso8601, params[:time], ate: params[:ate], diners: params[:diners] || [], note: params[:note])
    render json: { meal: recomputed_meal(date, params[:time]) }
  rescue OverrideRepository::InvalidOverride => e
    render json: { errors: e.errors }, status: :unprocessable_entity
  end

  # DELETE /api/meals/:date/:time/override — reverts the slot back to the auto-detected outcome.
  def destroy
    date = parse_date(params[:date])
    return render json: { error: "invalid date, expected YYYY-MM-DD" }, status: :bad_request unless date

    OverrideRepository.delete(date.iso8601, params[:time])
    render json: { meal: recomputed_meal(date, params[:time]) }
  end

  private

  # Recomputes the one slot through the normal MealRepository path (rather than hand-building
  # a response here) so the client gets back exactly the same shape/derivation it would from
  # GET /api/meals/:date — including the freshly (un)applied override.
  def recomputed_meal(date, time_str)
    MealRepository.for_date(date).find { |m| m[:time] == time_str }
  end

  def parse_date(value)
    return nil if value.blank?

    Date.iso8601(value)
  rescue ArgumentError
    nil
  end
end
