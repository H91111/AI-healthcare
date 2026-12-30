import { useState, type FormEvent } from 'react'
import {
  ArrowRight,
  ChevronRight,
  Eye,
  EyeOff,
  HardDrive,
  KeyRound,
  LogOut,
  ShieldCheck,
  Trash2,
  FileJson,
  Sheet,
} from 'lucide-react'
import { Dialog } from './Dialog'
import { dateKey, now, type Profile } from './model'
import { request, type Session } from './session'
import { exportCSV } from './Import'
import { Landscape } from './HealthArt'

function Password({ label, name, fresh = false }: { label: string; name: string; fresh?: boolean }) {
  const [visible, toggle] = useState(false)
  return (
    <label className="field">
      {label}
      <span className="pass">
        <input
          required
          minLength={8}
          maxLength={128}
          name={name}
          autoComplete={fresh ? 'new-password' : 'current-password'}
          type={visible ? 'text' : 'password'}
          placeholder="8 至 128 位"
        />
        <button
          type="button"
          aria-label={(visible ? '隐藏' : '显示') + label}
          onClick={() => toggle(!visible)}
        >
          {visible ? <EyeOff /> : <Eye />}
        </button>
      </span>
    </label>
  )
}
type Accepted = (s: Session | null, message: string) => void
export function SignIn({
  accepted,
  initialRegister = false,
  pending,
  wait,
}: {
  pending: boolean
  wait: (value: boolean) => void
  accepted: Accepted
  initialRegister?: boolean
}) {
  const [register, change] = useState(initialRegister)
  const [error, setError] = useState('')
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (pending) return
    const data = new FormData(e.currentTarget)
    const username = String(data.get('username')).trim()
    const password = String(data.get('password'))
    if (register && data.get('repeat') !== password) return setError('两次输入的密码不一致。')
    setError('')
    wait(true)
    try {
      const s = await request<Session>(register ? 'register' : 'login', { username, password })
      accepted(s, register ? '账户已创建，可以开始填写档案了' : '已登录 ' + s.user.username)
    } catch (err) {
      setError((err as Error).message)
    } finally {
      wait(false)
    }
  }
  return (
    <section className="access">
      <div className="accessStory">
        <Landscape />
        <div>
          <h1>我的健康档案</h1>
          <p>奶蛙帮你记录每天的活动与感受。</p>
        </div>
        <div className="row">
          <HardDrive size={17} />
          仅保存在这台电脑上
        </div>
      </div>
      <form className="accessForm" onSubmit={submit} onInput={() => setError('')}>
        <h2>{register ? '创建本机账户' : '登录本机账户'}</h2>
        <p className="hint">
          {register ? '新账户将从一份空白档案开始。' : '登录后可管理资料、导入数据和备份记录。'}
        </p>
        <label className="field">
          用户名
          <input
            name="username"
            required
            minLength={3}
            maxLength={32}
            placeholder="3 至 32 位，可用中文、字母和数字"
            autoComplete="username"
          />
        </label>
        <Password key={register ? 'new' : 'old'} label="密码" name="password" fresh={register} />
        {register && <Password label="再次输入密码" name="repeat" fresh />}
        {error && <p role="alert">{error}</p>}
        <button disabled={pending} className="primary full">
          {pending ? '请稍候…' : register ? '注册并登录' : '登录'}
          <ArrowRight />
        </button>
        <button
          type="button"
          className="swapAuth"
          disabled={pending}
          onClick={() => {
            change(!register)
            setError('')
          }}
        >
          {register ? '已有账户，去登录' : '还没有账户？立即注册'}
        </button>
        <small className="accessHint">
          <ShieldCheck size={16} />
          使用共享电脑时，请在离开前退出登录。
        </small>
      </form>
    </section>
  )
}

export function AccountDialog({
  session,
  accepted,
  close,
}: {
  session: Session
  accepted: Accepted
  close: () => void
}) {
  const [task, select] = useState<'menu' | 'password' | 'delete'>('menu')
  const [error, setError] = useState('')
  const [busy, wait] = useState(false)
  async function send(route: 'password' | 'delete' | 'logout', data?: FormData) {
    if (busy) return
    const password = data?.get('password')
    const newPassword = data?.get('newPassword')
    if (route === 'password' && newPassword !== data?.get('repeat'))
      return setError('两次输入的新密码不一致。')
    wait(true)
    setError('')
    try {
      const userId = session.user.id
      if (route === 'password') {
        const s = await request<Session>(route, { userId, currentPassword: password, newPassword })
        accepted(s, '密码已更新，其他会话已退出')
      } else {
        await request(route, { userId, password })
        accepted(null, route === 'delete' ? '已删除本机账户及其档案' : '已退出，当前为演示模式')
      }
    } catch (e) {
      setError((e as Error).message)
    } finally {
      wait(false)
    }
  }
  return (
    <Dialog
      title={task === 'menu' ? '账户与安全' : task === 'password' ? '修改密码' : '删除账户'}
      close={() => {
        if (!busy) close()
      }}
    >
      <p className="accountId">
        当前账户　<b>{session.user.username}</b>
      </p>
      {task === 'menu' ? (
        <>
          <button disabled={busy} className="modeOption" onClick={() => select('password')}>
            <KeyRound />
            <span>修改密码</span>
            <ChevronRight />
          </button>
          <button disabled={busy} className="modeOption" onClick={() => send('logout')}>
            <LogOut />
            <span>退出登录</span>
            <ChevronRight />
          </button>
          <button className="deleteAccount" disabled={busy} onClick={() => select('delete')}>
            删除本机账户
          </button>
        </>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault()
            send(task, new FormData(e.currentTarget))
          }}
        >
          {task === 'delete' && (
            <p>账户、健康档案与所有记录将一并删除。此操作无法撤销，请先保存需要的备份。</p>
          )}
          <Password label="当前密码" name="password" />
          {task === 'password' ? (
            <>
              <Password label="新密码" name="newPassword" fresh />
              <Password label="确认新密码" name="repeat" fresh />
            </>
          ) : (
            <label className="deleteCheck">
              <input type="checkbox" required />
              我确认删除此账户及全部记录
            </label>
          )}
          <div className="row two accountActions">
            <button
              type="button"
              className="secondary"
              disabled={busy}
              onClick={() => {
                select('menu')
                setError('')
              }}
            >
              返回
            </button>
            <button className={'primary' + (task === 'delete' ? ' destructive' : '')} disabled={busy}>
              {task === 'password' ? (
                '更新密码'
              ) : (
                <>
                  <Trash2 />
                  确认删除
                </>
              )}
            </button>
          </div>
        </form>
      )}
      {error && <p role="alert">{error}</p>}
    </Dialog>
  )
}
export function backup(profile: Profile) {
  const link = document.createElement('a')
  const file = JSON.stringify({ ...profile, mode: 'personal', version: 9, exportedAt: now() })
  link.href = URL.createObjectURL(new Blob([file], { type: 'application/json' }))
  link.download = '奶蛙-个人备份-' + dateKey() + '.json'
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 1500)
}
export function BackupDialog({ profile, close }: { profile: Profile; close: () => void }) {
  return (
    <Dialog title="导出备份" close={close}>
      <p className="hint">文件包含个人数据，请保存在可信位置。两种导出均不包含登录密码。</p>
      <button className="modeOption" onClick={() => backup(profile)}>
        <FileJson />
        <span>
          <b>完整备份 · JSON</b>
          <small>
            包含健康档案、活动手记、学习排除标记、原因反馈与对照快照、试用设置与答卷、兴趣、康复安排及跟踪复测。请勿用作团队训练文件。
          </small>
        </span>
        <ChevronRight />
      </button>
      <button className="modeOption" disabled={!profile.days.length} onClick={() => exportCSV(profile)}>
        <Sheet />
        <span>
          <b>身体数据 · CSV</b>
          <small>
            {profile.days.length
              ? '导出 ' + profile.days.length + ' 天的身体指标，不含单独保存的复测记录。'
              : '还没有身体数据可导出。'}
          </small>
        </span>
        <ChevronRight />
      </button>
    </Dialog>
  )
}
