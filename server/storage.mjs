import { DatabaseSync } from 'node:sqlite'
import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'

export function openStore(path) {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true, mode: 0o700 })
  const db = new DatabaseSync(path)
  db.exec('PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 3000; PRAGMA secure_delete = ON;')
  const version = db.prepare('PRAGMA user_version').get().user_version
  if (version > 5) {
    db.close()
    throw new Error('数据库由更高版本的知微守护创建，请使用对应版本启动。')
  }
  if (version === 0) {
    db.exec(`
      BEGIN IMMEDIATE;
      CREATE TABLE users (
        id TEXT PRIMARY KEY,
        username TEXT COLLATE NOCASE NOT NULL UNIQUE,
        salt BLOB NOT NULL,
        password_hash BLOB NOT NULL,
        created INTEGER NOT NULL
      ) STRICT;
      CREATE TABLE sessions (
        token_hash TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        expires INTEGER NOT NULL
      ) STRICT;
      CREATE INDEX sessions_owner ON sessions(user_id);
      CREATE INDEX sessions_expiry ON sessions(expires);
      CREATE TABLE profiles (
        user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
        revision INTEGER NOT NULL DEFAULT 0 CHECK (revision >= 0),
        data TEXT NOT NULL CHECK (json_valid(data)),
        updated INTEGER NOT NULL
      ) STRICT;
      CREATE TABLE daily_records (
        user_id TEXT NOT NULL REFERENCES profiles(user_id) ON DELETE CASCADE,
        date TEXT NOT NULL,
        rhr REAL, sleep REAL, steps INTEGER,
        source TEXT NOT NULL, recorded TEXT NOT NULL,
        extra TEXT NOT NULL CHECK (json_valid(extra)),
        PRIMARY KEY (user_id, date)
      ) STRICT;
      PRAGMA user_version = 1;
      COMMIT;
    `)
  }
  // Keep v1 records untouched. The bump also stops older servers from opening
  // the upgraded database and dropping the new fields on their next save.
  if (version < 2) {
    db.exec(`
      BEGIN IMMEDIATE;
      CREATE TABLE journey_episodes (
        user_id TEXT NOT NULL REFERENCES profiles(user_id) ON DELETE CASCADE,
        episode_id TEXT NOT NULL,
        position INTEGER NOT NULL CHECK (position >= 0),
        data TEXT NOT NULL CHECK (json_valid(data)),
        PRIMARY KEY (user_id, episode_id)
      ) STRICT;
      PRAGMA user_version = 2;
      COMMIT;
    `)
  }
  // v3 (study), v4 (impact) and v5 (opt-out and paired predictions) add JSON fields.
  // Older services must not open these files and silently strip those fields.
  if (version < 5) db.exec('PRAGMA user_version = 5;')
  const stmt = (sql) => db.prepare(sql)
  const lookup = stmt('SELECT id, username, salt, password_hash FROM users WHERE username = ?')
  const account = stmt('SELECT id, username, salt, password_hash FROM users WHERE id = ?')
  const identity = stmt('SELECT user_id FROM sessions WHERE token_hash = ? AND expires > ?')
  const profile = stmt('SELECT data, revision FROM profiles WHERE user_id = ?')
  const days = stmt(
    'SELECT date, rhr, sleep, steps, source, recorded, extra FROM daily_records WHERE user_id = ? ORDER BY date',
  )
  const addDay = stmt(
    'INSERT INTO daily_records (user_id, date, rhr, sleep, steps, source, recorded, extra) VALUES (?,?,?,?,?,?,?,?)',
  )
  const change = stmt(
    'UPDATE profiles SET revision = revision + 1, data = ?, updated = ? WHERE user_id = ? AND revision = ?',
  )
  const editDay = stmt(
    'UPDATE daily_records SET rhr=?, sleep=?, steps=?, source=?, recorded=?, extra=? WHERE user_id=? AND date=?',
  )
  const forgetDay = stmt('DELETE FROM daily_records WHERE user_id = ? AND date = ?')
  const episodes = stmt(
    'SELECT episode_id, position, data FROM journey_episodes WHERE user_id = ? ORDER BY position',
  )
  const saveEpisode = stmt(`
    INSERT INTO journey_episodes (user_id, episode_id, position, data) VALUES (?,?,?,?)
    ON CONFLICT(user_id, episode_id) DO UPDATE SET position=excluded.position, data=excluded.data
  `)
  const forgetEpisode = stmt('DELETE FROM journey_episodes WHERE user_id = ? AND episode_id = ?')

  function replaceEpisodes(userId, entries) {
    const prior = new Map(episodes.all(userId).map((row) => [row.episode_id, row]))
    entries.forEach(({ id, ...fields }, index) => {
      const existing = prior.get(id)
      const data = JSON.stringify(fields)
      if (existing?.position !== index || existing.data !== data)
        saveEpisode.run(userId, id, index, data)
      prior.delete(id)
    })
    for (const id of prior.keys()) forgetEpisode.run(userId, id)
  }

  // Profile, measurements and episodes share one revision and one transaction.
  function transaction(fn) {
    db.exec('BEGIN IMMEDIATE')
    try {
      const result = fn()
      db.exec('COMMIT')
      return result
    } catch (error) {
      db.exec('ROLLBACK')
      throw error
    }
  }

  return {
    transaction,
    close: () => db.close(),
    find: (username) => lookup.get(username),
    account: (id) => account.get(id),
    owner: (hash) => identity.get(hash, Date.now())?.user_id,
    logout: (hash) => stmt('DELETE FROM sessions WHERE token_hash = ?').run(hash),
    addSession(hash, id, expiry) {
      stmt('DELETE FROM sessions WHERE expires <= ?').run(Date.now())
      stmt('INSERT INTO sessions (token_hash,user_id,expires) VALUES (?,?,?)').run(hash, id, expiry)
    },
    addAccount(id, username, salt, passwordHash, initial) {
      const { days, ...data } = initial
      if (days.length || data.journey?.episodes?.length) throw new Error('新账户必须使用空白档案')
      stmt('INSERT INTO users (id,username,salt,password_hash,created) VALUES (?,?,?,?,?)').run(
        id,
        username,
        salt,
        passwordHash,
        Date.now(),
      )
      stmt('INSERT INTO profiles (user_id,data,updated) VALUES (?,?,?)').run(
        id,
        JSON.stringify(data),
        Date.now(),
      )
    },
    changePassword(id, salt, passwordHash) {
      stmt('UPDATE users SET salt = ?, password_hash = ? WHERE id = ?').run(salt, passwordHash, id)
      stmt('DELETE FROM sessions WHERE user_id = ?').run(id)
    },
    remove: (id) => stmt('DELETE FROM users WHERE id = ?').run(id),
    read(id) {
      const { username } = account.get(id)
      const { revision, data } = profile.get(id)
      const records = days.all(id).map(({ extra, ...day }) => ({ ...JSON.parse(extra), ...day }))
      const details = JSON.parse(data)
      if (details.journey) {
        details.journey.episodes = episodes.all(id).map((row) => ({
          id: row.episode_id,
          ...JSON.parse(row.data),
        }))
      }
      return { user: { id, username }, revision, profile: { ...details, days: records } }
    },
    replace(id, revision, { days: records, ...data }) {
      const { episodes: entries = [], ...preferences } = data.journey ?? {}
      if (data.journey) data.journey = preferences
      if (!change.run(JSON.stringify(data), Date.now(), id, revision).changes) return false
      replaceEpisodes(id, entries)
      // Profiles arrive as full snapshots. Compare once inside the revision
      // transaction so preference changes never rewrite measurement history.
      const remaining = new Map(days.all(id).map((row) => [row.date, row]))
      for (const { date, rhr, sleep, steps, source, recorded, ...extra } of records) {
        const prior = remaining.get(date)
        const fields = [
          rhr ?? null,
          sleep ?? null,
          steps ?? null,
          source,
          recorded,
          JSON.stringify(extra),
        ]
        if (!prior) {
          addDay.run(id, date, ...fields)
          continue
        }
        remaining.delete(date)
        const previous = [
          prior.rhr,
          prior.sleep,
          prior.steps,
          prior.source,
          prior.recorded,
          prior.extra,
        ]
        if (fields.some((value, i) => value !== previous[i])) editDay.run(...fields, id, date)
      }
      for (const date of remaining.keys()) forgetDay.run(id, date)
      return true
    },
  }
}
