require "test_helper"

class ApiTest < ActionDispatch::IntegrationTest
  test "GET /api/meals defaults to the last 7 days" do
    travel_to(Time.local(2026, 9, 10, 12)) { get "/api/meals" }
    assert_response :success
    body = response.parsed_body
    assert_equal [ "2026-09-04", "2026-09-10" ], [ body["from"], body["to"] ]
    assert_equal 14, body["meals"].size
  end

  test "GET /api/config" do
    get "/api/config"
    assert_response :success
    assert_equal %w[black orange/white], response.parsed_body["cats"].map { |c| c["classifier"] }
  end

  test "GET /api/meals/:date rejects a bad date" do
    get "/api/meals/yesterday"
    assert_response :bad_request
  end

  test "PUT /api/schedule validates and saves" do
    put "/api/schedule", params: { meal_times: [ { time: "08:00" } ] }, as: :json
    assert_response :success
    assert_equal [ "08:00" ], read_json("SCHEDULE_JSON")["meal_times"].map { |e| e["time"] }

    put "/api/schedule", params: { meal_times: [ { time: "nope" } ] }, as: :json
    assert_response :unprocessable_entity
    assert_match(/invalid time/, response.parsed_body["errors"].first)
  end

  test "PUT and DELETE an override" do
    put "/api/meals/2026-09-03/07:00/override", params: { ate: true, diners: [ { cat: "black", bowl: "right_bowl" } ] }, as: :json
    assert_response :success
    assert_equal "eaten", response.parsed_body.dig("meal", "status")

    delete "/api/meals/2026-09-03/07:00/override"
    assert_response :success
    refute response.parsed_body.dig("meal", "manual_override")
  end

  test "an override for a malformed time is rejected" do
    put "/api/meals/2026-09-03/whenever/override", params: { ate: false }, as: :json
    assert_response :unprocessable_entity
    refute File.exist?(ENV["OVERRIDES_JSON"])
  end

  test "a corrupt overrides file is reported, not wiped" do
    File.write(ENV["OVERRIDES_JSON"], "{oops")
    put "/api/meals/2026-09-03/07:00/override", params: { ate: false }, as: :json
    assert_response :internal_server_error
    assert_equal "{oops", File.read(ENV["OVERRIDES_JSON"])
  end

  test "push subscribe rejects endpoints that aren't push services" do
    post "/api/push/subscribe", params: { endpoint: "http://frigate:5000/api/restart", keys: { p256dh: "k", auth: "a" } }, as: :json
    assert_response :bad_request

    post "/api/push/subscribe", params: { endpoint: "https://fcm.googleapis.com/x", keys: { p256dh: "k", auth: "a" }, locale: "pt" }, as: :json
    assert_response :no_content
  end

  test "missed-meal push is localized per subscription" do
    PushSubscriptionRepository.upsert("endpoint" => "https://fcm.googleapis.com/en", "keys" => { "p256dh" => "k", "auth" => "a" }, "locale" => "en")
    PushSubscriptionRepository.upsert("endpoint" => "https://fcm.googleapis.com/pt", "keys" => { "p256dh" => "k", "auth" => "a" }, "locale" => "pt")

    sent = []
    stub_singleton(Webpush, :payload_send, ->(**args) { sent << JSON.parse(args[:message]) }) do
      with_env("VAPID_SUBJECT" => "mailto:a@b.c", "VAPID_PUBLIC_KEY" => "pub", "VAPID_PRIVATE_KEY" => "priv") do
        post "/api/internal/missed_meal", params: { date: "2026-09-03", time: "07:00" }, as: :json
      end
    end

    assert_response :no_content
    assert_equal [ "Missed meal", "Refeição em falta" ], sent.map { |p| p["title"] }
    assert_equal "/meal/2026-09-03/07:00", sent.first["url"]
  end

  private

  def with_env(vars)
    old = vars.keys.to_h { |k| [ k, ENV[k] ] }
    vars.each { |k, v| ENV[k] = v }
    yield
  ensure
    old.each { |k, v| ENV[k] = v }
  end
end
