import { reasons, type Reason } from './types.ts'

type Evidence = Partial<Record<Reason, string>>
export type NoteReading = { support: Evidence; against: Evidence; ambiguous: Reason[] }

// These are prompts for the writer to review, never training labels. Keep a
// verbatim clause for each cue so the UI can show why it was suggested.
const symptom = /疼(?!爱)|痛(?!快|苦|心)|不适(?!合|应|宜)|不(?:太)?舒服|酸胀|酸痛|扭伤|受伤/
const noSymptom =
  /不(?:再|怎么)?[疼痛]|没(?:有)?(?:出现|感觉到?|觉得|感到)?(?:什么|任何|明显)?(?:不适|不舒服|疼|痛|受伤)|无(?:明显)?(?:不适|疼|痛)|(?:身体|膝盖|膝关节)没(?:有)?(?:问题|影响|事)|身体(?:很)?舒服/
const concern = /害怕|担心|担忧|顾虑|不敢|(?<!哪|恐|可)怕(?!是)|有点怵/
const noConcern =
  /(?:不|没(?:有)?|并未)(?:再|在|什么|任何|过)?(?:怕|害怕|担心|担忧|顾虑)|(?:顾虑|担心|担忧)(?:已|已经)?消除/
const otherSpeaker = /队友|室友|朋友|同学|教练|家人|爸爸|妈妈|同伴|搭子|别人|他|她/
const afterDecision =
  /事后|第二天|(?:决定|放弃|取消|停下|退出|结束|离场|下场|打完|没去|回家|到家|回宿舍|回到宿舍).{0,6}(?:后|才)|后来才/
const unrelated =
  /(?:与|和|跟).{0,12}(?:无关|没(?:有)?关系|毫无关系)|(?:不|没(?:有)?|并未)(?:因此而?)?影响(?:我|决定|安排|参加|去|打|选择|$)|(?:不|没(?:有)?|并非)是?(?:我)?(?:改变|放弃|取消|缺席|没去|退出).{0,6}原因/
const refersBack =
  /^(?:我|这|个|件事|一点|点|种|份|顾虑|担忧|其实|也|并|完全|最终|当时)*(?:与|和|跟|没|不|并未)/
const otherWorry = /迟到|来不及|耽误|误课|赶不上|拖累|考试|作业|丢脸|输球|下雨|没时间|没空/
const otherPerson =
  /(?:队友|室友|朋友|同学|教练|家人|爸爸|妈妈|他|她)(?:说|觉得|也|的|有点|最近|今天)?(?:膝盖?|腿|脚踝?|腰|手腕?|肩膀?|身体|胳膊|肚子|头)?(?:很|又|有点)?(?:[疼痛]|受伤|不舒服|生病)/
const past = /上次|上回|以前|曾经|前几天|昨天|前天|上周|上个月|去年|之前那次/
const late =
  /(?:决定不去|取消|放弃|结束|打完|运动完|回家|回去|离场|下场|到家|回宿舍|停下|停了|第二天|后来|之后|以后|事后).{0,7}才.{0,10}(?:[疼痛]|不适|不舒服|酸胀)/
const timePressure =
  /没(?:有)?(?:时间|空)|抽不出|来不及|时间(?:不足|不够|冲突|不合适|不允许|太紧)|撞课|撞时间|赶(?:实验|作业|论文|报告|项目|进度|课)|临时(?:开会|有事|加课)|加班|补课|上课|有课|考试|实验课|(?<!帮|匆|赶)忙(?!着玩|活儿)|拖堂/
const noTimePressure =
  /(?:时间|日程|安排|课程|课表|课)(?:上)?(?:也|并|其实)?(?:不|没(?:有)?|无)(?:冲突|问题|影响)|(?:没(?:有)?|并不|不|无)(?:时间冲突|冲突|撞课|耽误|忙)|(?:时间(?:很)?(?:充足|够用|有的是)|(?<!没)(?:有|腾出)(?:时间|空)(?!间|冲突)|课(?:程)?取消了|老师(?:临时)?取消了课|已经调课|实际(?:上)?没课)/
const preference =
  /没(?:有)?兴趣|不再?喜欢|没那么喜欢|不感兴趣|失去兴趣|兴趣(?:变了|转移|改变|下降)|想换(?:个)?(?:爱好|兴趣)|更喜欢|更想(?:玩|打|学|练|做|去|拍|画|摄影)/
const stillInterested =
  /(?:还是|仍然?|依然|一直|照样|仍旧|还)(?:特别|真的|非常|很|挺|蛮)?(?:喜欢|热爱|有兴趣|想(?:打|去|参加|练|踢|跑|继续))|兴趣(?:没(?:有)?|未)变|没(?:有)?不喜欢/
const place =
  /没(?:有)?(?:场地|人组织|人约|队友|人陪|同伴)|(?:场地|场馆|球场|球馆|体育馆)(?:临时)?(?:关闭|关门|关了|不开|维修|被占|约不到)|(?:约|订|抢)不到场|(?:队友|同伴|搭子)(?:没来|临时有事|爽约|不来)|(?:球队|社团)(?:没(?:有)?组织|取消|停办)/
const energy =
  /心情(?:不好|很差|差|低落)|没(?:有)?(?:心情|精力|力气|动力)|(?:太|很|好|有点|特别|非常|实在|感觉)累|累得|累了|疲惫|疲劳|没睡好|熬夜|状态不好/

function physical(text: string) {
  return symptom.test(text) && !/心疼|痛心|悲痛|痛快|心痛/.test(text)
}
function historicalCue(text: string) {
  return past.test(text) && !/(?:这次|今天|当时|现在).{0,6}(?:[疼痛]|不舒服|不适|复发|再伤)/.test(text)
}

// Identify the object of the concern, not just a symptom somewhere nearby.
// A pain before the verb can be current discomfort, independent of the worry.
function painConcern(object: string, prefix: string, previousBody: boolean, verb: string) {
  const target = object.split(/所以|导致|于是|才决定|就没去|而|因为/)[0]
  if (otherSpeaker.test(prefix) || otherSpeaker.test(target) || otherWorry.test(target)) return false
  if (physical(target) || /复发|再伤|旧伤|伤势|伤口/.test(target)) return true
  if (/加重|恶化/.test(target) && (previousBody || physical(prefix + target) || /膝盖|伤/.test(target)))
    return true
  // Only carry a symptom into an adjacent clause with explicit activity avoidance.
  // E.g. “上次膝盖疼，现在不敢打了”. Bare worry has no clear object.
  return previousBody && verb === '不敢' && /^(?:再|继续)?(?:打|踢|跑|跳|去|练|参加|运动)/.test(target)
}

export function readNote(text: string): NoteReading {
  const support: Evidence = {}
  const against: Evidence = {}
  const unclear = new Set<Reason>()
  for (const sentence of text.split(/[。；;！!\n]/)) {
    let previousBody = false
    let previousCue: Reason | undefined
    let previousPart = ''
    const question = /[？?]|不确定是|不知道是|说不清是/.test(sentence)
    // Split contrast and conjunctions, but keep negations with their object.
    const clauses = sentence.split(
      /[，、,:：]|但是?|不过|只是|就是|而是|而且|并且|同时|再加上|(?<!不)(?=是因为)|(?=(?:也|又|还)(?:要赶|要上|没空|没时间|没课))/,
    )
    for (const raw of clauses) {
      const quote = raw.trim()
      const part = quote.replace(/\s/g, '')
      if (!part) continue
      const lastCue = previousCue
      const prior = previousPart
      previousPart = part
      previousCue = undefined
      if (/如果|假如|(?<!主)要是|假设|万一|即使|倘若/.test(part)) {
        previousBody = false
        continue
      }
      const uncertain = question || /可能|也许|大概|好像|说不准|不确定|记不清|不知道|说不清/.test(part)
      const denied =
        /不是(?:因为)?|并非|并不因为|与.+无关|(?:没有|没|不)影响(?:我|决定|安排|参加|去|打|$)/.test(
          part,
        )
      let cueCount = 0
      const mark = (reason: Reason, negative = false) => {
        previousCue = ++cueCount === 1 ? reason : undefined
        if (uncertain) unclear.add(reason)
        else if (negative || denied) against[reason] ??= quote
        else support[reason] ??= quote
      }
      // A bare "but it didn't affect me" can only qualify a single cue.
      // Leave the conflicting pair unknown rather than suggest a cause.
      if (lastCue === '担心再痛' && refersBack.test(part) && unrelated.test(part)) {
        if (!uncertain) delete support[lastCue]
        mark(lastCue, true)
      } else if (
        lastCue &&
        /^(?:这|其实|也|并)?(?:不|没(?:有)?)影响(?:我|决定|安排|参加|去|打|$)/.test(part)
      )
        mark(lastCue, true)

      const fear = concern.exec(part)
      const prefix = fear ? part.slice(0, fear.index) : part
      const body = physical(prefix)
      const historical = historicalCue(part)
      if (!otherPerson.test(prefix) && !historicalCue(prefix)) {
        if (/不是不[疼痛]|会(?:再|又)?[疼痛]/.test(prefix)) unclear.add('当时不适')
        else if (late.test(prefix) || noSymptom.test(prefix)) mark('当时不适', true)
        else if (body) mark('当时不适')
      }
      if (fear && !historical) {
        const object = part.slice(fear.index + fear[0].length)
        const reported =
          otherSpeaker.test(prior) && /说|表示|提到|告诉我/.test(prior) && !prefix.includes('我')
        if (!reported && painConcern(object, prefix, previousBody, fear[0])) {
          const lateFear =
            afterDecision.test(prefix) ||
            (afterDecision.test(prior) && !/当时|之前|做决定时/.test(prefix))
          if (/不是不(?:怕|担心|担忧|害怕)/.test(part)) unclear.add('担心再痛')
          else mark('担心再痛', lateFear || noConcern.test(part) || unrelated.test(part))
        }
      }
      previousBody = body && !otherPerson.test(prefix) && !noSymptom.test(prefix)

      if (historical) continue
      // A calendar entry alone does not mean it was a barrier.
      const scheduled =
        /课表|日历|原本|本来|显示|原定/.test(part) && !/赶不上|来不及|只能|导致/.test(part)
      if (noTimePressure.test(part)) mark('时间冲突', true)
      else if (
        timePressure.test(part) &&
        !/没(?:有)?(?:上课|考试|实验课)|不(?:用|需要)(?:上课|考试)|考试结束/.test(part)
      ) {
        if (scheduled) unclear.add('时间冲突')
        else mark('时间冲突')
      }
      if (stillInterested.test(part)) mark('兴趣变化', true)
      else if (preference.test(part)) mark('兴趣变化')
      if (place.test(part)) mark('场地或同伴')
      if (/(?:并不|不|没(?:有)?)累|心情很好|精力充沛/.test(part)) mark('情绪或精力', true)
      else if (energy.test(part)) mark('情绪或精力')
    }
  }
  const ambiguous: Reason[] = []
  for (const reason of reasons) {
    if (support[reason] && against[reason]) {
      delete support[reason]
      delete against[reason]
      ambiguous.push(reason)
    } else if (unclear.has(reason) && !support[reason] && !against[reason]) ambiguous.push(reason)
  }
  return { support, against, ambiguous }
}
