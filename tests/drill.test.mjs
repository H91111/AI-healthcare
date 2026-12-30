import test from 'node:test'
import assert from 'node:assert/strict'
import { advance, ready, milestones, canSOS } from '../src/drill.ts'

const tick = (ms, auto = true) => ({ kind: 'tick', ms, auto })
const run = (...actions) => {
  let state = ready()
  const events = []
  const send = (action) => {
    const result = advance(state, action)
    state = result.state
    if (result.event) events.push(result.event)
    return state
  }
  for (const a of actions) send(a)
  return {
    send,
    events,
    get state() {
      return state
    },
  }
}

test('发出、送达、确认和接通分别需要对应步骤，重复点击不重复记账', () => {
  const flow = run('sos', 'sos', 'ack', 'connect')
  assert.deepEqual(flow.state.marks, { sending: 0 })
  assert.equal(flow.events.length, 1)
  assert.equal(flow.send(tick(500)).phase, 'sent')
  assert.equal(flow.send('ack').phase, 'sent')
  assert.equal(flow.send(tick(849)).phase, 'sent')
  assert.equal(flow.send(tick(1)).phase, 'delivered')
  assert.equal(flow.send('connect').phase, 'delivered')
  assert.equal(flow.send('ack').phase, 'confirmed')
  assert.equal(flow.send('ack').phase, 'confirmed')
  assert.equal(flow.send(tick(4000)).phase, 'confirmed')
  assert.equal(flow.send('connect').phase, 'connected')
  flow.send(tick(3100))
  assert.equal(flow.send('hangUp').phase, 'ended')
  flow.send('hangUp')
  assert.equal(flow.events.length, 6)
  assert.deepEqual(Object.keys(flow.state.marks), milestones)
  assert.match(flow.events.at(-1), /3 秒/)
  assert.ok(canSOS(flow.state.phase))
})

test('离线只标记已发出，重试和改用备用联系人各自重新计时', () => {
  const start = [{ kind: 'offline', value: true }, 'sos', tick(500), tick(850)]
  const failed = run(...start, 'ack', 'connect')
  assert.equal(failed.state.phase, 'failed')
  assert.deepEqual(failed.state.marks, { sending: 0, sent: 500 })
  assert.match(failed.events.at(-1), /未送达/)
  assert.equal(failed.send('retry').attempt, 2)
  assert.equal(failed.state.offline, false)
  assert.deepEqual(failed.state.marks, { sending: 1350 })
  failed.send(tick(500))
  assert.equal(failed.send(tick(850)).phase, 'delivered')
  const backup = run(...start, 'backup', tick(500), tick(850), 'ack')
  assert.equal(backup.state.phase, 'confirmed')
  assert.equal(backup.state.target, '备用联系人')
  assert.equal(backup.state.attempt, 2)
  assert.equal(backup.send('backup').phase, 'confirmed')
  assert.equal(backup.send('finish').phase, 'stopped')
  assert.equal(backup.state.marks.connected, undefined)
})

test('联系人十秒未回应保持未确认，可模拟迟到回执、重发或转备用', () => {
  const delivered = ['sos', tick(500), tick(850)]
  const manual = run(...delivered, 'noReply', 'retry')
  assert.equal(manual.state.phase, 'sending')
  assert.equal(manual.state.attempt, 2)
  const slow = run(...delivered, tick(9999))
  assert.equal(slow.state.phase, 'delivered')
  assert.equal(slow.send(tick(1)).phase, 'unanswered')
  assert.equal(slow.state.marks.confirmed, undefined)
  assert.equal(slow.send(tick(20000)).phase, 'unanswered')
  assert.equal(slow.send('ack').phase, 'confirmed')
  const transfer = run(...delivered, tick(10000), 'backup')
  assert.equal(transfer.state.target, '备用联系人')
  assert.equal(transfer.state.marks.delivered, undefined)
  assert.equal(transfer.send('ack').phase, 'sending')
})

test('腕部样本有确认和取消分支，关闭超时后须主动操作；走动回放时也能直接模拟 SOS', () => {
  const fall = ['play', tick(3320)]
  const safe = run(...fall, 'safe', tick(15000))
  assert.equal(safe.state.phase, 'safe')
  assert.equal(safe.state.attempt, 0)
  const manual = run(...fall, tick(12000, false))
  assert.equal(manual.state.phase, 'confirm')
  assert.equal(manual.send(tick(1000)).phase, 'confirm')
  assert.equal(manual.send('sos').phase, 'sending')
  const auto = run(...fall, tick(9999))
  assert.equal(auto.state.phase, 'confirm')
  assert.equal(auto.send(tick(1)).phase, 'sending')
  assert.match(auto.events.at(-1), /超时/)
  assert.equal(auto.send('safe').phase, 'sending')
  const walk = [{ kind: 'select', index: 1 }, 'play']
  assert.equal(run(...walk, tick(6000)).state.phase, 'done')
  assert.equal(run(...walk, tick(1000), 'sos').state.phase, 'sending')
})

test('转入后台暂停演练，停止后旧时钟无效；离开页面不产生模拟送达', () => {
  const flow = run('play', tick(3500), tick(9000), 'hidden', 'hidden')
  assert.equal(flow.state.paused, true)
  assert.equal(flow.send(tick(50000)).phase, 'confirm')
  assert.equal(flow.events.filter((e) => e.includes('后台')).length, 1)
  flow.send('resume')
  assert.equal(flow.send(tick(1000)).phase, 'sending')
  flow.send('pause')
  assert.equal(flow.send(tick(1000)).phase, 'sending')
  flow.send('stop')
  assert.equal(flow.send(tick(5000)).phase, 'stopped')
  const cancelled = run('sos', tick(500), 'leave', tick(5000))
  assert.equal(cancelled.state.marks.delivered, undefined)
  assert.equal(cancelled.state.phase, 'stopped')
  assert.equal(run('play', 'hidden', 'sos').state.phase, 'sending')
})
