/** 设备和手动记录共用的日汇总。date 为本地日历日期 YYYY-MM-DD，sleep 单位为小时。 */
export type Day = {
  date: string
  rhr?: number | null
  sleep?: number | null
  steps?: number | null
}

/** 由用户填写，1–5 分，越高代表精力越充足、心情越好。 */
export type CheckIn = { energy: number; mood: number }
export type Feedback = { activityId: string; rating: -1 | 0 | 1 }
export type Activity = {
  id: string
  title: string
  category: string
  minutes: number
  description: string
  steps: string[]
}

export type Metric = {
  value: number | null
  baseline: number | null
  delta: number | null
  count: number
}
type MetricName = 'rhr' | 'sleep' | 'steps'
export type Analysis = {
  title: string
  summary: string
  metrics: Record<MetricName, Metric>
  changes: string[]
}

const dayMs = 86_400_000
const round = (value: number) => Math.round(value * 10) / 10

function read(day: Day | undefined, key: MetricName): number | null {
  const value = day?.[key]
  if (value == null || !Number.isFinite(value) || value < 0) return null
  if (key === 'rhr' && value === 0) return null
  if (key === 'sleep' && value > 24) return null
  return value
}

function compare(current: Day | undefined, prior: Day[], key: MetricName): Metric {
  const value = read(current, key)
  const values = prior
    .map((day) => read(day, key))
    .filter((v): v is number => v !== null)
    .sort((a, b) => a - b)
  const count = values.length
  if (count < 3) return { value, baseline: null, delta: null, count }

  const mid = Math.floor(count / 2)
  const median = count % 2 ? values[mid]! : (values[mid - 1]! + values[mid]!) / 2
  const normalize = (v: number) => (key === 'sleep' ? Math.round(v * 60) / 60 : round(v))
  const baseline = normalize(median)
  return { value, baseline, delta: value === null ? null : normalize(value - baseline), count }
}

function headline(checkIn?: CheckIn): string {
  if (!checkIn) return '记录一下今天的感受'
  if (checkIn.energy <= 2) return '今天可以慢一点'
  if (checkIn.mood <= 2) return '给心情留一点空间'
  if (checkIn.energy >= 4) return '精力充足，试点新鲜事'
  if (checkIn.mood >= 4) return '心情不错，按自己的节奏来'
  return '给自己留几分钟'
}

// Flag a statistical outlier for review only. A short or constant reference
// series cannot supply a useful interquartile range.
function unusual(current: Day | undefined, prior: Day[], key: 'sleep' | 'rhr') {
  const today = read(current, key)
  const sorted = prior
    .map((day) => read(day, key))
    .filter((v) => v != null)
    .sort((a, b) => a - b)
  if (today == null || sorted.length < 7) return false
  const quantile = (p: number) => {
    const pos = (sorted.length - 1) * p
    const i = Math.floor(pos)
    return sorted[i] + (pos - i) * (sorted[Math.ceil(pos)] - sorted[i])
  }
  const lo = quantile(0.25),
    hi = quantile(0.75),
    margin = 1.5 * (hi - lo)
  return margin > 0 && (today < lo - margin || today > hi + margin)
}

/** 最新一天单独展示，过去 14 个日历日按指标独立计算中位数。重复日期以最后一条为准。 */
export function analyze(days: Day[], checkIn?: CheckIn): Analysis {
  const byDate = new Map<number, Day>()
  for (const day of days) {
    const time = Date.parse(day.date + 'T00:00:00Z')
    if (Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === day.date)
      byDate.set(time, day)
  }
  const dates = [...byDate.keys()].sort((a, b) => b - a)
  const last = dates[0]
  const current = last === undefined ? undefined : byDate.get(last)
  const prior =
    last === undefined
      ? []
      : dates
          .slice(1)
          .filter((time) => last - time <= 14 * dayMs)
          .map((time) => byDate.get(time)!)
  const metrics = {
    rhr: compare(current, prior, 'rhr'),
    sleep: compare(current, prior, 'sleep'),
    steps: compare(current, prior, 'steps'),
  }

  // 当天步数可能还在增长，不将它与完整日的步数直接比较后给出建议。
  const changes: string[] = []
  for (const key of ['sleep', 'rhr'] as const) {
    const { count, delta } = metrics[key]
    if (delta === null) continue
    const subject = key === 'sleep' ? '睡眠' : '静息心率'
    const diff =
      key === 'sleep'
        ? (delta > 0 ? '多 ' : '少 ') + Math.round(Math.abs(delta) * 60) + ' 分钟'
        : (delta > 0 ? '高 ' : '低 ') + Math.abs(delta) + ' 次/分'
    changes.push(subject + '与此前 ' + count + ' 天的中位数相比' + (delta === 0 ? '持平' : diff))
  }
  let summary = changes.join('，') + '。'
  if (!changes.length) {
    summary =
      metrics.sleep.value === null && metrics.rhr.value === null
        ? '暂无当天的睡眠或静息心率记录，可以先记录自己的感受。'
        : '过去两周同一指标至少有 3 天记录后，就能和自己平时的水平比较。'
  }
  const outliers = (['sleep', 'rhr'] as const)
    .filter((key) => unusual(current, prior, key))
    .map((k) => (k === 'sleep' ? '睡眠时长' : '静息心率'))
  return { title: headline(checkIn), summary, metrics, changes: outliers }
}

export const activities: Activity[] = [
  {
    id: 'walk',
    title: '树影漫步',
    category: '自然',
    minutes: 10,
    description: '找一条熟悉的小路，看看树影在路上留下的形状。',
    steps: [
      '选一段方便往返的校园小路。',
      '按舒服的速度走，在安全的地方停下看看树影。',
      '回程时找一处刚才没注意到的变化。',
    ],
  },
  {
    id: 'listen',
    title: '听一首熟悉的歌',
    category: '音乐',
    minutes: 5,
    description: '重听一首喜欢的歌，试着听清藏在主旋律背后的声音。',
    steps: [
      '找个舒适的位置，选一首自己喜欢的歌。',
      '试着跟着鼓点或和声听一小段。',
      '想想这次最喜欢哪个细节。',
    ],
  },
  {
    id: 'sketch',
    title: '一笔速写',
    category: '创作',
    minutes: 5,
    description: '拿起笔，用一条连续的线勾出眼前的小物件。',
    steps: [
      '选一个身边的小物件，比如杯子。',
      '从轮廓任意一点出发，尽量不抬笔画一圈。',
      '给这幅速写起一个有趣的名字。',
    ],
  },
  {
    id: 'photo',
    title: '收集三种颜色',
    category: '摄影',
    minutes: 10,
    description: '拍下身边的三种颜色，拼成一组今天的校园色卡。',
    steps: [
      '选一处光线喜欢的地方。',
      '找三种能代表此刻心情的颜色，分别拍下来。',
      '翻看照片，挑出最想保留的一张。',
    ],
  },
  {
    id: 'sound',
    title: '声音地图',
    category: '自然',
    minutes: 3,
    description: '坐在原地，听一听身边由近及远的声音。',
    steps: [
      '找一个可以安静坐下的地方。',
      '先听最近的声音，再听远处的声音。',
      '选出一个让你愿意多听一会儿的声音。',
    ],
  },
  {
    id: 'journal',
    title: '写给今天的一句话',
    category: '创作',
    minutes: 3,
    description: '挑一个想记住的瞬间，用一句话把它留下。',
    steps: ['回想今天的一件小事。', '用纸笔或备忘录，写下当时的感受。', '读一遍，决定是否想把它留下。'],
  },
]

// 设计初值只决定活动顺序，不是健康评分。每行依次为默认偏好、精力权重、心情权重。
const weights: Record<string, [number, number, number]> = {
  walk: [6, 1, 1],
  listen: [6, -0.5, 0],
  sketch: [5, 0.5, 0.5],
  photo: [4, 2, 1],
  sound: [4, -2, -0.5],
  journal: [4, -0.5, -1],
}

/** 按时间从早到晚传入反馈。近期同活动反馈影响最大，同类活动只获得小幅加权。 */
export function recommend(checkIn?: CheckIn, history: Feedback[] = [], minutes = Infinity) {
  const energy = checkIn?.energy ?? 3
  const mood = checkIn?.mood ?? 3
  const recent = history.slice(-12)
  return activities
    .filter((activity) => activity.minutes <= minutes)
    .map((activity) => {
      const [base, energyWeight, moodWeight] = weights[activity.id]!
      let score = base + (energy - 3) * energyWeight + (mood - 3) * moodWeight
      let personal = 0
      let related = 0
      recent.forEach(({ activityId, rating }, i) => {
        const influence = rating * 0.85 ** (recent.length - i - 1)
        if (activityId === activity.id) personal += influence
        else if (activities.find((item) => item.id === activityId)?.category === activity.category)
          related += influence
      })
      score += 4 * personal + related
      let reason = '留出 ' + activity.minutes + ' 分钟，试试' + activity.category + '活动'
      if (personal > 0.1) reason = '你之前喜欢这项活动'
      else if (related > 0.1 && personal >= 0) reason = '你喜欢过类似的' + activity.category + '活动'
      else if (energy <= 2 && energyWeight < 0) reason = '今天精力不多，坐着就能完成'
      else if (mood <= 2 && moodWeight <= 0) reason = '留点独处时间，给心情腾个空'
      else if (energy >= 4 && energyWeight > 0) reason = '今天精力不错，可以多探索一点'
      else if (activity.id === 'walk') reason = '换个环境，看看校园里的光影'
      return { ...activity, reason, score: round(score) }
    })
    .sort((a, b) => b.score - a.score)
}
