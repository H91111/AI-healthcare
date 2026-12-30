import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import logo from './art/naiwa.png'

export const productTitle = '奶蛙——一款基于个人反馈与活动记录的 AI 健康陪伴工具'
const favicon = document.querySelector<HTMLLinkElement>('link[rel=icon]')
if (favicon) favicon.href = logo

export const embedded = location.pathname === '/frame' || window.self !== window.top

export function Mark() {
  return <img src={logo} className="nw-logo" width="42" height="42" alt="" />
}

const Motion = createContext({ enabled: false, reduced: false, set: (_value: boolean) => {} })
export function VisualProvider({ children }: { children: ReactNode }) {
  const [reduced, reduce] = useState(() => matchMedia('(prefers-reduced-motion: reduce)').matches)
  const [on, setOn] = useState(() => {
    try {
      return embedded || localStorage.getItem('naiwa.motion') !== 'off'
    } catch {
      return true
    }
  })
  useEffect(() => {
    const media = matchMedia('(prefers-reduced-motion: reduce)')
    const change = () => reduce(media.matches)
    media.addEventListener('change', change)
    return () => media.removeEventListener('change', change)
  }, [])
  function set(value: boolean) {
    setOn(value)
    if (!embedded) {
      try {
        localStorage.setItem('naiwa.motion', value ? 'on' : 'off')
      } catch {
        /* This tab only. */
      }
    }
  }
  return <Motion.Provider value={{ enabled: on && !reduced, reduced, set }}>{children}</Motion.Provider>
}

export function MotionOption() {
  const { enabled, reduced, set } = useContext(Motion)
  return (
    <label className="switch">
      <span>
        背景动效
        <small>{reduced ? '已跟随系统减少动态效果' : '控制粒子和线条的缓慢流动，更改立即生效'}</small>
      </span>
      <input
        type="checkbox"
        checked={enabled}
        disabled={reduced}
        onChange={(e) => set(e.target.checked)}
      />
    </label>
  )
}

type Paint = (ctx: CanvasRenderingContext2D, w: number, h: number, time: number) => void
const tau = 2 * Math.PI
// Seed the decoration once. It has no dependency on health records.
function dust(count: number) {
  let seed = 847
  const rand = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296
  return Array.from({ length: count }, () => ({
    x: rand(),
    y: rand(),
    phase: rand() * tau,
    size: rand() ** 3,
  }))
}
const specks = dust(560)
function Surface({ className, paint }: { className: string; paint: Paint }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const { enabled } = useContext(Motion)
  useEffect(() => {
    const el = ref.current!
    const ctx = el.getContext('2d')
    if (!ctx) return
    let visible = true,
      animation = 0,
      last = 0,
      seconds = 0
    function draw() {
      const w = el.clientWidth,
        h = el.clientHeight
      if (!w || !h) return
      const ratio = Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(3000000 / (w * h)))
      if (el.width !== Math.round(w * ratio) || el.height !== Math.round(h * ratio)) {
        el.width = Math.round(w * ratio)
        el.height = Math.round(h * ratio)
      }
      ctx!.setTransform(ratio, 0, 0, ratio, 0, 0)
      ctx!.clearRect(0, 0, w, h)
      ctx!.save()
      paint(ctx!, w, h, seconds)
      ctx!.restore()
    }
    function tick(now: number) {
      if (now - last >= 1000 / (paint === background ? 10 : 20)) {
        seconds += Math.min(now - last, 100) / 1000
        last = now
        draw()
      }
      animation = requestAnimationFrame(tick)
    }
    function sync() {
      cancelAnimationFrame(animation)
      if (!document.hidden && visible && enabled && !document.querySelector('dialog[open]'))
        animation = requestAnimationFrame(tick)
    }
    const size = new ResizeObserver(draw)
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting
      sync()
    })
    // Pause behind an open dialog, including while typing in the journal.
    const modal = new MutationObserver(sync)
    modal.observe(document.body, { attributeFilter: ['open'], childList: true, subtree: true })
    size.observe(el)
    observer.observe(el)
    document.addEventListener('visibilitychange', sync)
    draw()
    return () => {
      cancelAnimationFrame(animation)
      modal.disconnect()
      size.disconnect()
      observer.disconnect()
      document.removeEventListener('visibilitychange', sync)
    }
  }, [paint, enabled])
  return <canvas className={className} aria-hidden="true" ref={ref} />
}

const background: Paint = (ctx, w, h, t) => {
  ctx.fillStyle = '#191919'
  const count = Math.min(230, Math.round((w * h) / 5100))
  for (let i = 0; i < count; i++) {
    const a = specks[i]
    const x = a.x * w + 9 * Math.cos(t * 0.17 + a.phase)
    const y = a.y * h + 17 * Math.sin(t * 0.22 + a.phase)
    ctx.globalAlpha = 0.14 + 0.24 * a.size
    ctx.beginPath()
    ctx.arc(x, y, 0.5 + 1.2 * a.size, 0, tau)
    ctx.fill()
  }
}

// A twisted band of projected ellipses. The thin sections, moving motes
// and orbit lines share a coordinate system, independent of the viewport.
const ribbon =
  (silk: boolean): Paint =>
  (ctx, w, h, t) => {
    const { sin, cos, PI } = Math
    ctx.scale(w / 660, h / 290)
    ctx.fillStyle = '#141414'
    ctx.strokeStyle = '#111'
    const bend = 0.24 * sin(t * 0.24)
    const point = (u: number, v: number) => {
      if (silk) {
        const shift = 0.12 * sin(t * 0.32)
        const phase = v + 1.6 * sin(u + bend) + shift
        const minor = 32 + 12 * sin(2 * u + shift)
        return [
          330 + 199 * cos(u) + 49 * cos(phase) * cos(u) + 24 * sin(phase) * sin(u),
          145 + 65 * sin(2 * u + shift) - 22 * cos(u) + minor * sin(phase) + 13 * cos(phase) * sin(u),
          sin(phase),
        ]
      }
      const a = u + 0.3
      const twist = 1.5 * u + 0.6 + bend
      const z = 0.93 * cos(v) * cos(twist) - sin(v) * sin(twist)
      const y = 0.93 * cos(v) * sin(twist) + sin(v) * cos(twist)
      const radius = 42 + 18 * cos(2 * u - 0.4) + 7 * sin(3 * u + t * 0.25)
      return [
        330 + 192 * cos(a) + z * radius * cos(a) - y * radius * 0.26,
        146 + 55 * sin(2 * a + bend) - 21 * cos(a) + y * radius + z * radius * 0.38 * sin(a),
        sin(a) + z * 0.5,
      ]
    }
    // Slender orbits and satellites.
    for (const tilt of [-0.32, 0.19]) {
      ctx.globalAlpha = 0.3
      ctx.lineWidth = 0.65
      ctx.beginPath()
      ctx.ellipse(334, 143, 326, 68, tilt, 0, tau)
      ctx.stroke()
      ctx.globalAlpha = 0.92
      for (const phase of [0.17, 3.35, 5.54]) {
        const u = phase + t * 0.045
        const x = 326 * cos(u),
          y = 68 * sin(u)
        ctx.beginPath()
        ctx.arc(
          334 + x * cos(tilt) - y * sin(tilt),
          143 + x * sin(tilt) + y * cos(tilt),
          phase > 5 ? 1.5 : 3.3,
          0,
          tau,
        )
        ctx.fill()
      }
    }
    const sections = silk ? 56 : 146
    const steps = silk ? 196 : 48
    for (let i = 0; i < sections; i++) {
      const u = (i * tau) / sections
      const [, , depth] = point(u, 0)
      ctx.globalAlpha = Math.min(0.96, 0.62 + 0.24 * depth)
      ctx.lineWidth = 0.88 + 0.24 * depth
      ctx.beginPath()
      for (let j = 0; j <= steps; j++) {
        const angle = (tau * j) / steps
        const [x, y] = silk ? point(angle, u) : point(u, angle)
        if (j === 0) ctx.moveTo(x, y)
        else ctx.lineTo(x, y)
      }
      ctx.stroke()
    }
    for (const s of specks) {
      const [x, y] = point(s.x * tau + 0.02 * t, s.phase + 0.2 * t)
      const spread = s.y ** 2
      ctx.globalAlpha = 0.2 + 0.7 * s.size
      ctx.beginPath()
      ctx.arc(
        x + spread * 113 * cos(s.phase + PI / 3 + t * 0.08),
        y + spread * 73 * sin(s.phase + t * 0.09),
        0.42 + s.size * 1.32,
        0,
        tau,
      )
      ctx.fill()
    }
  }

const strands = ribbon(true)
const coil = ribbon(false)
export const Flow = ({ silk = false }: { silk?: boolean }) => (
  <Surface className="nw-flow" paint={silk ? strands : coil} />
)
export function Atmosphere() {
  return (
    <div className="nw-atmosphere" aria-hidden="true">
      <svg viewBox="0 0 1440 900" preserveAspectRatio="none" fill="none">
        {Array.from({ length: 23 }, (_, i) => (
          <path
            key={i}
            d={
              'M-60 ' +
              (120 + i * 13) +
              ' C140 ' +
              (300 + i * 4) +
              ' 42 ' +
              (700 - i * 23) +
              ' 540 ' +
              (770 - i * 4) +
              ' S1260 ' +
              (150 + i * 26) +
              ' 1520 ' +
              (100 + i * 18)
            }
          />
        ))}
      </svg>
      <Surface className="nw-dust" paint={background} />
    </div>
  )
}
