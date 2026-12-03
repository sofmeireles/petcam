class Api::MealsController < ApplicationController
  # GET /api/meals?from=YYYY-MM-DD&to=YYYY-MM-DD
  # Summary list for the Today/History screens. Defaults to the last 7 days.
  def index
    to = parse_date(params[:to]) || Date.today
    from = parse_date(params[:from]) || (to - 6)
    from, to = to, from if from > to

    render json: { from: from.iso8601, to: to.iso8601, meals: MealRepository.between(from, to) }
  end

  # GET /api/meals/:date
  # Full detail (with per-event snapshot/clip URLs) for one day's meals.
  def show
    date = parse_date(params[:date])
    return render_invalid_date unless date

    render json: { date: date.iso8601, meals: MealRepository.for_date(date) }
  end
end
