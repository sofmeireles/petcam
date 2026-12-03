# Read/write helpers for the small JSON files that hold all of this app's state (there's no
# database). Writes go through a temp file + rename, so readers only ever see the old or the
# new content, and read-modify-write cycles hold an exclusive flock on a sibling `.lock` file
# so two concurrent requests (Puma is multi-threaded) can't interleave.
module AtomicJsonStore
  class CorruptFile < StandardError; end

  @cache = {}
  @cache_lock = Mutex.new

  # Parsed content of `path`, or `default` if it doesn't exist. Memoized until the file's
  # mtime changes, so frequent API requests don't reparse it every time.
  def self.read(path, default:)
    mtime = File.exist?(path) ? File.mtime(path) : nil
    return default unless mtime

    cached = @cache_lock.synchronize { @cache[path] }
    return cached[:data] if cached && cached[:mtime] == mtime

    data = JSON.parse(File.read(path))
    @cache_lock.synchronize { @cache[path] = { mtime: mtime, data: data } }
    data
  rescue JSON::ParserError => e
    Rails.logger.error("#{path} is not valid JSON: #{e.message}")
    default
  end

  def self.mtime(path)
    File.exist?(path) ? File.mtime(path) : nil
  end

  # Replaces the whole file with `data`.
  def self.write(path, data)
    with_lock(path) { replace(path, data) }
  end

  # Yields the current content (or `default`) and saves whatever the block returns, all under
  # the lock. Raises CorruptFile rather than silently starting over from `default`, which
  # would wipe every existing entry.
  def self.update(path, default:)
    with_lock(path) do
      current =
        begin
          File.exist?(path) ? JSON.parse(File.read(path)) : default
        rescue JSON::ParserError => e
          raise CorruptFile, "#{path} is not valid JSON (#{e.message}); fix or remove it"
        end
      yield(current).tap { |updated| replace(path, updated) }
    end
  end

  def self.with_lock(path)
    FileUtils.mkdir_p(File.dirname(path))
    File.open("#{path}.lock", File::CREAT | File::RDWR, 0o644) do |lock|
      lock.flock(File::LOCK_EX)
      yield
    end
  end
  private_class_method :with_lock

  def self.replace(path, data)
    tmp_path = "#{path}.tmp.#{Process.pid}.#{Thread.current.object_id}"
    File.write(tmp_path, JSON.pretty_generate(data))
    File.rename(tmp_path, path)
  end
  private_class_method :replace
end
