class Api::OverridesController < ApplicationController
  # PUT /api/meals/:date/:time/override
  #   { "ate": true, "diners": [{ "cat": "black", "bowl": "right_bowl" }], "note": "..." }
  def update
    date = parse_date(params[:date])
    return render_invalid_date unless date

    OverrideRepository.save(date.iso8601, params[:time], ate: params[:ate], diners: params[:diners] || [], note: params[:note])
    render json: { meal: recomputed_meal(date, params[:time]) }
  rescue OverrideRepository::InvalidOverride => e
    render json: { errors: e.errors }, status: :unprocessable_entity
  end

  # DELETE /api/meals/:date/:time/override — reverts the slot to the auto-detected outcome.
  def destroy
    date = parse_date(params[:date])
    return render_invalid_date unless date

    OverrideRepository.delete(date.iso8601, params[:time])
    render json: { meal: recomputed_meal(date, params[:time]) }
  end

  private

  # The slot as GET /api/meals/:date would return it, so the client can swap it into state.
  def recomputed_meal(date, time_str)
    MealRepository.for_date(date).find { |m| m[:time] == time_str }
  end
end
