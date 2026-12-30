import test from 'node:test'
import assert from 'node:assert/strict'
import { readNote } from '../src/journey/language.ts'

const worry = '担心再痛'
function expectWorry(text, expected) {
  const { support, against, ambiguous } = readNote(text)
  assert.equal(Boolean(support[worry]), expected === 'support', text)
  assert.equal(Boolean(against[worry]), expected === 'against', text)
  assert.equal(ambiguous.includes(worry), expected === 'unclear', text)
  for (const quote of Object.values({ ...support, ...against })) assert.ok(text.includes(quote))
}

test('担心的对象和主体要匹配，不把别人担心或替别人担心归给本人', () => {
  for (const text of [
    '我担心队友的膝盖会疼',
    '朋友也怕再疼',
    '室友担心我再疼',
    '教练说，担心旧伤复发',
    '上次膝盖痛，今天我怕耽误队友',
    '膝盖疼怕迟到',
    '之前膝盖不疼担心赶不上考试',
    '上次疼，这次没时间',
  ])
    expectWorry(text, 'none')
  assert.ok(readNote('膝盖疼怕迟到').support.当时不适)
  expectWorry('队友没来，我也怕再疼', 'support')
})

test('事后和无关的顾虑不作为支持，事前怕事后疼仍可保留', () => {
  for (const text of [
    '离场后才开始担心膝盖会疼',
    '回到宿舍之后，我才担心复发',
    '担心再痛，但这没影响我的决定',
    '担心旧伤复发，跟决定没关系',
    '我不再担心受伤',
    '并不是怕再疼，而是要赶实验',
  ])
    expectWorry(text, 'against')
  expectWorry('上次我担心再疼', 'none')
  expectWorry('我当时担心打完以后又疼', 'support')
  expectWorry('怕再痛，但时间没影响我', 'support')
  expectWorry('不是不担心再痛', 'unclear')
  expectWorry('不确定是不是怕膝盖再疼', 'unclear')
})

test('当前症状与顾虑独立判断，保留两个因素以及明确否定', () => {
  const both = readNote('膝盖有点疼还担心加重')
  assert.ok(both.support.当时不适 && both.support[worry])
  const noPain = readNote('膝盖没疼也担忧旧伤复发')
  assert.ok(noPain.against.当时不适 && noPain.support[worry])
  expectWorry('当时不疼，我怕旧伤复发才缩短了训练', 'support')
  expectWorry('上次疼，现在不敢再跑了', 'support')
  expectWorry('上次疼，现在有点担心', 'none')
})
