import test from 'node:test'
import assert from 'node:assert/strict'
import { readNote } from '../src/journey/language.ts'
import { reasons } from '../src/journey/types.ts'

function check(text, yes, no = [], ambiguous = []) {
  const result = readNote(text)
  for (const [evidence, expected] of [
    [result.support, yes],
    [result.against, no],
  ]) {
    assert.deepEqual(
      reasons.filter((reason) => evidence[reason]),
      expected,
      text,
    )
    for (const quote of Object.values(evidence)) assert.ok(text.includes(quote), quote)
  }
  assert.deepEqual(result.ambiguous, ambiguous, text)
}

test('中文证据保留原话，并列的身体、时间和顾虑可以共存', () => {
  check('临时补课，同时膝盖不舒服，又担心再疼。', ['当时不适', '担心再痛', '时间冲突'])
  check('没有时间，也有点累', ['时间冲突', '情绪或精力'])
  check('主要是没空，这两天没睡好。', ['时间冲突', '情绪或精力'])
  check('球场关闭，队友没来', ['场地或同伴'])
  assert.deepEqual(readNote('赶实验，也确实膝盖不舒服，两个都影响了。').support, {
    时间冲突: '赶实验',
    当时不适: '也确实膝盖不舒服',
  })
})

test('否定只作用于对应线索，过去的疼痛与这一次担心分开', () => {
  check('现在不疼，就是怕再疼。', ['担心再痛'], ['当时不适'])
  check('最近期末忙，上次打球膝盖疼，现在有点不敢打了。', ['担心再痛', '时间冲突'])
  check('不是因为疼，是要考试', ['时间冲突'], ['当时不适'])
  check('不是因为疼是因为要赶实验', ['时间冲突'], ['当时不适'])
  check('不是没时间，而是担心膝盖会疼', ['担心再痛'], ['时间冲突'])
  check('不担心膝盖疼，我只是想换个兴趣', ['兴趣变化'], ['担心再痛'])
  check('都没有不适，我也不怕疼了', [], ['当时不适', '担心再痛'])
  check('上次疼，今天没有疼', [], ['当时不适'])
  check('膝盖不疼也不怕再受伤', [], ['当时不适', '担心再痛'])
})

test('事后才出现的不适不能解释先前的退出，假设、他人和非身体语义不当作个人不适', () => {
  check('赶作业，回宿舍之后才膝盖疼', ['时间冲突'], ['当时不适'])
  check('我决定不去以后才开始疼。', [], ['当时不适'])
  check('如果那天疼，我可能就不参加了', [])
  check('队友膝盖疼，我帮忙找人', [])
  check('打得很痛快，这个场地不适合我们', [])
  check('我只是心疼队友', [])
  check('不知道。', [])
  check('   ', [])
})

test('课表和活动替代本身不等于时间冲突或兴趣转移', () => {
  check('课表上有课', [], [], ['时间冲突'])
  check('课表上有课，但老师取消了课。', [], ['时间冲突'])
  check('我还是很喜欢篮球，只是暂时改拍照。', [], ['兴趣变化'])
  check('不是没兴趣，就是没时间', ['时间冲突'], ['兴趣变化'])
  check('改去打羽毛球了', [])
  check('没时间，另外最近更喜欢摄影', ['时间冲突', '兴趣变化'])
})

test('同一因素正反冲突、说不清及疑问句回到待核实，其他明确因素不丢失', () => {
  check('有空，但我没时间，右膝很疼。', ['当时不适'], [], ['时间冲突'])
  check('膝盖疼，但没有影响我，是因为没时间', ['时间冲突'], [], ['当时不适'])
  check('不是不疼', [], [], ['当时不适'])
  check('今天膝盖痛，今天没痛', [], [], ['当时不适'])
  check('不知道是没时间还是膝盖疼', [], [], ['当时不适', '时间冲突'])
  check('可能是怕再痛', [], [], ['担心再痛'])
  check('是不是最近没兴趣了？', [], [], ['兴趣变化'])
})
