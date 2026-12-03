require "test_helper"

class PushSubscriptionRepositoryTest < ActiveSupport::TestCase
  KEYS = { "p256dh" => "key", "auth" => "secret" }.freeze

  test "accepts known push services" do
    %w[
      https://fcm.googleapis.com/fcm/send/abc
      https://updates.push.services.mozilla.com/wpush/v2/abc
      https://web.push.apple.com/abc
      https://wns2-par02p.notify.windows.com/w/?token=abc
    ].each { |endpoint| assert PushSubscriptionRepository.valid_endpoint?(endpoint), endpoint }
  end

  test "rejects anything else" do
    %w[
      http://fcm.googleapis.com/fcm/send/abc
      https://fcm.googleapis.com:8443/abc
      http://frigate:5000/api/restart
      https://fcm.googleapis.com.evil.example/abc
      https://evilpush.apple.com.example/abc
      not-a-url
    ].each { |endpoint| refute PushSubscriptionRepository.valid_endpoint?(endpoint), endpoint }
  end

  test "upsert stores the locale, defaulting to English" do
    assert PushSubscriptionRepository.upsert("endpoint" => "https://fcm.googleapis.com/a", "keys" => KEYS, "locale" => "pt")
    assert PushSubscriptionRepository.upsert("endpoint" => "https://fcm.googleapis.com/b", "keys" => KEYS, "locale" => "xx")
    assert_equal %w[pt en], PushSubscriptionRepository.all.map { |s| s["locale"] }
  end

  test "upsert replaces an existing subscription" do
    2.times { PushSubscriptionRepository.upsert("endpoint" => "https://fcm.googleapis.com/a", "keys" => KEYS) }
    assert_equal 1, PushSubscriptionRepository.all.size
  end
end
