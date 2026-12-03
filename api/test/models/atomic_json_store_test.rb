require "test_helper"

class AtomicJsonStoreTest < ActiveSupport::TestCase
  setup { @path = File.join(DATA_DIR, "store.json") }

  test "read returns the default for a missing file" do
    assert_equal({ "a" => 1 }, AtomicJsonStore.read(@path, default: { "a" => 1 }))
  end

  test "read picks up changes to the file" do
    AtomicJsonStore.write(@path, { "v" => 1 })
    assert_equal 1, AtomicJsonStore.read(@path, default: {})["v"]

    AtomicJsonStore.write(@path, { "v" => 2 })
    File.utime(Time.now + 5, Time.now + 5, @path)
    assert_equal 2, AtomicJsonStore.read(@path, default: {})["v"]
  end

  test "update refuses to overwrite a corrupt file" do
    File.write(@path, "{oops")
    assert_raises(AtomicJsonStore::CorruptFile) { AtomicJsonStore.update(@path, default: {}) { |c| c.merge("x" => 1) } }
    assert_equal "{oops", File.read(@path)
  end

  test "concurrent updates don't lose writes" do
    threads = 10.times.map do |i|
      Thread.new { AtomicJsonStore.update(@path, default: {}) { |c| c.merge(i.to_s => i) } }
    end
    threads.each(&:join)
    assert_equal 10, JSON.parse(File.read(@path)).size
  end
end
