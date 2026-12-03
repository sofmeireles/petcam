require "test_helper"

class ScheduleRepositoryTest < ActiveSupport::TestCase
  test "defaults to two meals a day" do
    assert_equal %w[07:00 16:00], ScheduleRepository.effective_times_for(Date.new(2026, 9, 3))
  end

  test "dated entries only apply within their range" do
    ScheduleRepository.save([
      { "time" => "07:00" },
      { "time" => "22:00", "from" => "2026-09-05", "to" => "2026-09-06" }
    ])

    assert_equal %w[07:00], ScheduleRepository.effective_times_for(Date.new(2026, 9, 4))
    assert_equal %w[07:00 22:00], ScheduleRepository.effective_times_for(Date.new(2026, 9, 6))
  end

  test "save assigns ids and sorts by time" do
    doc = ScheduleRepository.save([ { "time" => "16:00" }, { "time" => "07:00" } ])
    assert_equal %w[07:00 16:00], doc["meal_times"].map { |e| e["time"] }
    assert doc["meal_times"].all? { |e| e["id"].present? }
  end

  test "save rejects invalid entries" do
    error = assert_raises(ScheduleRepository::InvalidSchedule) do
      ScheduleRepository.save([ { "time" => "25:00" }, { "time" => "07:00", "from" => "2026-09-05" } ])
    end
    assert_equal 2, error.errors.size
    refute File.exist?(ENV["SCHEDULE_JSON"])
  end
end
