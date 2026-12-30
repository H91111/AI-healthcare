import { createHash, randomBytes, randomUUID, scrypt, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'
import { createProfile, validateProfile } from './schema.ts'

const derive = promisify(scrypt)
const passwordKey = (password, salt) =>
  derive(password, salt, 64, { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 })
const sessionHash = (token) => createHash('sha256').update(token).digest('hex')
const lifetime = 7 * 24 * 60 * 60
// Browser cookies are shared across localhost ports. Never replace a v0.4
// or v0.5 session when using the v0.6 server alongside an older installation.
const cookie = (token, seconds) =>
  `zhitong_v6_session=${token}; Path=/api; HttpOnly; SameSite=Strict; Max-Age=${seconds}`

export class ClientError extends Error {
  constructor(status, message) {
    super(message)
    this.status = status
  }
}

function checkPassword(password) {
  if (
    typeof password !== 'string' ||
    password.length < 8 ||
    password.length > 128 ||
    !password.trim()
  ) {
    throw new ClientError(400, '请使用 8 至 128 位密码，不能全为空格。')
  }
}

function checkUsername(input) {
  const name = typeof input === 'string' ? input.trim() : ''
  if (!/^[\u4e00-\u9fffa-zA-Z0-9_-]{3,32}$/u.test(name)) {
    throw new ClientError(400, '用户名须为 3 至 32 位，可用中文、英文字母、数字、下划线和短横线。')
  }
  return name
}

// This service listens exclusively on loopback. Bound concurrent password work and
// short bursts of guesses even when different spellings of an account are tried.
function authLimit() {
  const attempts = new Map()
  let active = 0
  return async (key, check) => {
    const now = Date.now()
    for (const [id, bucket] of attempts) if (bucket.until <= now) attempts.delete(id)
    const id = key.toLowerCase()
    const bucket = attempts.get(id) ?? { count: 0, until: now + 60_000 }
    if (active >= 4 || bucket.count >= 10 || attempts.size >= 100) {
      throw new ClientError(429, '尝试次数过多，请稍后再试。')
    }
    attempts.set(id, bucket)
    bucket.count++
    active++
    try {
      const result = await check()
      attempts.delete(id)
      return result
    } finally {
      active--
    }
  }
}

export function createApi(store) {
  const limit = authLimit()
  const dummySalt = randomBytes(16)

  return async (route, body, req, res) => {
    const token = (req.headers.cookie ?? '').match(
      /(?:^|;\s*)zhitong_v6_session=([a-f0-9]{64})(?:;|$)/,
    )?.[1]
    const hash = sessionHash(token ?? '')
    const requireOwner = () => {
      const id = store.owner(hash)
      if (!id) throw new ClientError(401, '登录已过期，请重新登录。')
      if (id !== body.userId) throw new ClientError(409, '登录账户已更改，请刷新页面。')
      return id
    }

    const openSession = (id) => {
      const fresh = randomBytes(32).toString('hex')
      store.logout(hash)
      store.addSession(sessionHash(fresh), id, Date.now() + lifetime * 1000)
      const result = store.read(id)
      res.setHeader('Set-Cookie', cookie(fresh, lifetime))
      return result
    }

    if (route === 'GET /api/identity') return { userId: store.owner(hash) ?? null }
    if (route === 'GET /api/session') {
      return store.transaction(() => {
        const id = store.owner(hash)
        if (!id) return { user: null }
        return store.read(id)
      })
    }
    if (route === 'POST /api/logout') {
      if (body.userId != null && store.owner(hash)) requireOwner()
      store.logout(hash)
      res.setHeader('Set-Cookie', cookie('', 0))
      return { ok: true }
    }
    if (route === 'POST /api/register') {
      const username = checkUsername(body.username)
      checkPassword(body.password)
      return limit(username, async () => {
        const salt = randomBytes(16)
        const key = await passwordKey(body.password, salt)
        return store.transaction(() => {
          if (store.find(username)) throw new ClientError(409, '该用户名已被使用。')
          const id = randomUUID()
          store.addAccount(id, username, salt, key, createProfile())
          return openSession(id)
        })
      })
    }
    if (route === 'POST /api/login') {
      const username = checkUsername(body.username)
      checkPassword(body.password)
      return limit(username, async () => {
        const account = store.find(username)
        const key = await passwordKey(body.password, account?.salt ?? dummySalt)
        return store.transaction(() => {
          const current = account && store.account(account.id)
          if (!current || !timingSafeEqual(current.password_hash, key))
            throw new ClientError(401, '用户名或密码不正确。')
          return openSession(current.id)
        })
      })
    }
    if (route === 'POST /api/password' || route === 'POST /api/delete') {
      const id = requireOwner()
      const deleting = route === 'POST /api/delete'
      const password = deleting ? body.password : body.currentPassword
      checkPassword(password)
      if (!deleting) {
        checkPassword(body.newPassword)
        if (password === body.newPassword) throw new ClientError(400, '新密码不能和当前密码相同。')
      }
      const account = store.account(id)
      return limit(account.username, async () => {
        const key = await passwordKey(password, account.salt)
        if (!timingSafeEqual(account.password_hash, key)) throw new ClientError(403, '当前密码不正确。')
        const salt = randomBytes(16)
        const next = deleting ? null : await passwordKey(body.newPassword, salt)
        return store.transaction(() => {
          // Another tab may have changed the password during the async checks.
          requireOwner()
          if (deleting) {
            store.remove(id)
            res.setHeader('Set-Cookie', cookie('', 0))
            return { ok: true }
          }
          store.changePassword(id, salt, next)
          return openSession(id)
        })
      })
    }
    if (route === 'PUT /api/profile') {
      requireOwner()
      const { revision } = body
      if (!Number.isSafeInteger(revision) || revision < 0)
        throw new ClientError(400, '缺少有效的档案版本号。')
      let profile
      try {
        profile = validateProfile(body.profile)
      } catch (error) {
        throw new ClientError(400, error.message || '档案格式不正确。')
      }
      return store.transaction(() => {
        const id = requireOwner()
        // v0.5 can preserve the journey container while silently stripping
        // new labels and feature snapshots. A fresh revision isn't sufficient.
        if (body.clientVersion !== 6 && store.read(id).profile.journey)
          throw new ClientError(
            409,
            '当前页面版本过旧，请刷新后再试，以免丢失手记、原因反馈或康复计划。',
          )
        if (!store.replace(id, revision, profile))
          throw new ClientError(409, '档案在其他页面中已更新，请刷新后再试。')
        return { revision: revision + 1 }
      })
    }
    throw new ClientError(404, '请求的接口不存在。')
  }
}
