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

    get "push/vapid_public_key", to: "push_subscriptions#vapid_public_key"
    post "push/subscribe", to: "push_subscriptions#subscribe"
    delete "push/subscribe", to: "push_subscriptions#unsubscribe"

    # Container-to-container only, called by scripts/meal_report.py — never reachable over the
    # tailnet, see web/nginx.conf's explicit deny for this prefix.
    namespace :internal do
      post "missed_meal", to: "notifications#missed_meal"
    end
  end
end
