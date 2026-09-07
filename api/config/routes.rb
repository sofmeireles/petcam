Rails.application.routes.draw do
  # Define your application routes per the DSL in https://guides.rubyonrails.org/routing.html

  # Reveal health status on /up that returns 200 if the app boots with no exceptions, otherwise 500.
  # Can be used by load balancers and uptime monitors to verify that the app is live.
  get "up" => "rails/health#show", as: :rails_health_check

  namespace :api do
    get "status", to: "status#show"
    get "meals", to: "meals#index"
    get "meals/:date", to: "meals#show"

    get "schedule", to: "schedule#show"
    put "schedule", to: "schedule#update"

    put "meals/:date/:time/override", to: "overrides#update"
    delete "meals/:date/:time/override", to: "overrides#destroy"
  end
end
