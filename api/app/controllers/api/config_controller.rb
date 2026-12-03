class Api::ConfigController < ApplicationController
  # GET /api/config — the cats and camera settings from config/petcam.yml.
  def show
    render json: PetcamConfig.for_app
  end
end
