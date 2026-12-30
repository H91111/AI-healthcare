import type { Profile } from './model'
import { validateProfile } from '../server/schema.ts'

export type Session = { user: { id: string; username: string }; revision: number; profile: Profile }
export class RequestError extends Error {
  status: number
  constructor(message: string, status: number) {
    super(message)
    this.status = status
  }
}
export async function request<T>(route: string, body?: unknown): Promise<T> {
  const res = await fetch('/api/' + route, {
    method: body === undefined ? 'GET' : route === 'profile' ? 'PUT' : 'POST',
    headers: body === undefined ? {} : { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    cache: 'no-store',
    signal: AbortSignal.timeout(15000),
  }).catch(() => {
    throw new RequestError('无法连接本机服务，请检查启动窗口后重试。', 0)
  })
  const data = await res.json().catch(() => {
    throw new RequestError('本机服务没有返回有效数据。', res.status)
  })
  if (!res.ok) throw new RequestError(data.error || '操作未完成，请重试。', res.status)
  return data as T
}
export async function currentSession() {
  const result = await request<Session | { user: null }>('session')
  return result.user === null ? null : (result as Session)
}
export function announceSession() {
  try {
    localStorage.setItem('zhiwei.sessionChanged', crypto.randomUUID())
  } catch {
    /* Session is still checked on each write. */
  }
}

// The server checks ownership and revision inside the transaction. Serialize
// consecutive changes (including timer events) against the last committed state.
export function makeWriter(session: Session | null, demo: Profile, memoryOnly = false) {
  let current = session?.profile ?? demo
  let version = session?.revision
  let tail = Promise.resolve()
  return function write(change: (v: Profile) => Profile) {
    const next = tail.then(async () => {
      const desired = change(current)
      if (session) {
        const profile = validateProfile(desired)
        const result = await request<{ revision: number }>('profile', {
          clientVersion: 9,
          userId: session.user.id,
          revision: version,
          profile,
        })
        version = result.revision
        current = profile
      } else {
        if (!memoryOnly) localStorage.setItem('zhiwei.v4.demo', JSON.stringify(desired))
        current = desired
      }
      return current
    })
    tail = next.then(
      () => {},
      () => {},
    )
    return next
  }
}
