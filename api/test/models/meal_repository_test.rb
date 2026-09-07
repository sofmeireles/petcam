require "test_helper"

class MealRepositoryTest < ActiveSupport::TestCase
  DAY = Date.new(2026, 9, 3)

  def meals_at(now)
    travel_to(now) { MealRepository.for_date(DAY) }
  end

  test "statuses for eaten, missed, pending and unknown" do
    write_json("MEAL_HISTORY_JSON", {
      "2026-09-03 07:00" => { "ate" => true, "diners" => [ { "cat" => "black", "bowl" => "right_bowl", "mismatch" => false } ], "events" => [] }
    })
    assert_equal %w[eaten pending], meals_at(Time.local(2026, 9, 3, 12)).map { |m| m[:status] }
    assert_equal %w[eaten unknown], meals_at(Time.local(2026, 9, 3, 18)).map { |m| m[:status] }

    write_json("MEAL_HISTORY_JSON", { "2026-09-03 16:00" => { "ate" => false, "events" => [] } })
    assert_equal "missed", meals_at(Time.local(2026, 9, 3, 18)).last[:status]
  end

  test "eaten meals without diners get one synthesized from the top-level fields" do
    write_json("MEAL_HISTORY_JSON", { "2026-09-03 07:00" => { "ate" => true, "cat" => "black", "bowl" => "left_bowl", "mismatch" => true } })
    meal = meals_at(Time.local(2026, 9, 3, 12)).first
    assert_equal [ { cat: "black", bowl: "left_bowl", mismatch: true } ], meal[:diners]
  end

  test "an override wins over the camera's verdict" do
    write_json("MEAL_HISTORY_JSON", { "2026-09-03 07:00" => { "ate" => false, "events" => [] } })
    OverrideRepository.save("2026-09-03", "07:00", ate: true, diners: [ { "cat" => "orange/white", "bowl" => "left_bowl" } ], note: "saw it")

    meal = meals_at(Time.local(2026, 9, 3, 12)).first
    assert_equal "eaten", meal[:status]
    assert meal[:manual_override]
    assert_equal "saw it", meal[:override_note]
    refute meal[:diners].first[:mismatch]
  end

  test "media expires after the retention period" do
    assert meals_at(Time.local(2026, 9, 20)).first[:media_expired]
    refute meals_at(Time.local(2026, 9, 4)).first[:media_expired]
  end

  test "meals at times removed from the schedule stay visible" do
    write_json("MEAL_HISTORY_JSON", { "2026-09-03 09:30" => { "ate" => true, "cat" => "black", "bowl" => "right_bowl", "events" => [] } })
    OverrideRepository.save("2026-09-03", "21:30", ate: false, diners: [])

    times = meals_at(Time.local(2026, 9, 4)).map { |m| m[:time] }
    assert_equal %w[07:00 09:30 16:00 21:30], times
  end
end
