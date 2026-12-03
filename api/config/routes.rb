Rails.application.routes.draw do
  get "up" => "rails/health#show", as: :rails_health_check

  namespace :api do
    get "status", to: "status#show"
    get "config", to: "config#show"
    get "meals", to: "meals#index"
    get "meals/:date", to: "meals#show"

    get "schedule", to: "schedule#show"
    put "schedule", to: "schedule#update"

    put "meals/:date/:time/override", to: "overrides#update"
    delete "meals/:date/:time/override", to: "overrides#destroy"

    get "push/vapid_public_key", to: "push_subscriptions#vapid_public_key"
    post "push/subscribe", to: "push_subscriptions#subscribe"
    delete "push/subscribe", to: "push_subscriptions#unsubscribe"

    # Called by scripts/meal_report.py only; web/nginx.conf refuses this prefix.
    namespace :internal do
      post "missed_meal", to: "notifications#missed_meal"
    end
  end
end
