# Shared write helper for the small JSON files Rails owns (schedule, manual overrides, push
# subscriptions — see docker-compose.yml's api.volumes comment). Each of those files has
# exactly one writer (Rails), so there's no cross-process race to solve — the only thing that
# needs guarding against is two Rails requests (e.g. two people editing the
# schedule at the same time) interleaving their read-modify-write.
#
# Mirrors save_history()'s tmp-file + atomic-rename pattern in scripts/meal_report.py, plus a
# flock-based mutex (a real concern here, unlike meal_report.py's one-process-at-a-time cron):
# Puma runs multiple threads (see config/puma.rb), so two requests can genuinely land at once.
module AtomicJsonStore
  # Reads path as JSON, or `default` if the file doesn't exist yet / fails to parse (tolerates
  # a read racing a write elsewhere — see MealRepository#read_history for the same rationale).
  def self.read(path, default:)
    return default unless File.exist?(path)

    JSON.parse(File.read(path))
  rescue JSON::ParserError
    default
  end

  # Writes `data` to `path`, holding an exclusive lock on a sibling `.lock` file for the
  # duration so concurrent writers serialize instead of interleaving, then writes to a temp
  # file and renames it into place — renames are atomic on the same filesystem, so a reader
  # never sees partial JSON, only the old or the new content.
  def self.write(path, data)
    FileUtils.mkdir_p(File.dirname(path))

    File.open("#{path}.lock", File::CREAT | File::RDWR, 0o644) do |lock|
      lock.flock(File::LOCK_EX)
      tmp_path = "#{path}.tmp.#{Process.pid}"
      File.write(tmp_path, JSON.pretty_generate(data))
      File.rename(tmp_path, path)
    end
  end

  # Runs the block while holding the same exclusive lock `write` uses, for callers that need
  # to read-modify-write atomically (read the current file, change it, save it) rather than
  # just overwrite wholesale. Yields the current parsed content (or `default`).
  def self.update(path, default:)
    FileUtils.mkdir_p(File.dirname(path))

    File.open("#{path}.lock", File::CREAT | File::RDWR, 0o644) do |lock|
      lock.flock(File::LOCK_EX)
      current = File.exist?(path) ? (JSON.parse(File.read(path)) rescue default) : default
      updated = yield(current)
      tmp_path = "#{path}.tmp.#{Process.pid}"
      File.write(tmp_path, JSON.pretty_generate(updated))
      File.rename(tmp_path, path)
      updated
    end
  end
end
