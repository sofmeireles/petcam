class Api::ScheduleController < ApplicationController
  # GET /api/schedule
  def show
    render json: ScheduleRepository.current
  end

  # PUT /api/schedule  { "meal_times": [{ "time": "07:00" }, { "time": "22:00", "from": "2026-09-05", "to": "2026-09-05", "note": "..." }] }
  # Full-replace — the settings page always PUTs the whole list.
  def update
    doc = ScheduleRepository.save(params[:meal_times])
    render json: doc
  rescue ScheduleRepository::InvalidSchedule => e
    render json: { errors: e.errors }, status: :unprocessable_entity
  end
end
