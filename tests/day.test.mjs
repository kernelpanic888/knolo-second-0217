import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {records,decide} from '../decision.mjs'

const texts=['ink','desk','clock'].map(name=>
  readFileSync(new URL('../skills/'+name+'/SKILL.md',import.meta.url),'utf8'))
const data=records(texts)
const show=m=>String(Math.floor(m/60)).padStart(2,'0')+':'+String(m%60).padStart(2,'0')

// Oracle walks forward through all real minutes, independently of the inverse
// lookup in decide(). The clock rolls back after 180 elapsed minutes. The
// switch is 197 elapsed minutes from local midnight. No Date or host zone needed.
function oracle() {
  const day=Array.from({length:1440},()=>[])
  for (let elapsed=0;elapsed<1500;elapsed++) {
    const label=elapsed<180?elapsed:elapsed-60
    day[label].push({offset:elapsed<180?120:60,ink:elapsed<197?'INDIGO':'AMBER'})
  }
  return day
}

test('all 1,440 labels and 1,500 possible instants, plus both explicit offsets',()=>{
  let ambiguous=0, agreed=0, split=0,instants=0,impossible=0
  for (const [m,expected] of oracle().entries()) {
    const label=show(m)
    const result=decide(data,label)
    assert.deepEqual(result.candidates.map(({offset,ink})=>({offset,ink})),expected,label)
    const options=new Set(expected.map(x=>x.ink))
    const answer=options.size===1?expected[0].ink:'ASK'
    assert.equal(result.action,answer,label)
    if(expected.length===2) {
      ambiguous++
      if(answer==='ASK') split++
      else agreed++
    }
    for (const off of [60,120]) {
      const match=expected.find(x=>x.offset===off)
      assert.equal(decide(data,label,off).action,match?.ink??'REVIEW',label)
      if(match) instants++
      else impossible++
    }
  }
  assert.deepEqual({ambiguous,agreed,split,instants,impossible},
    {ambiguous:60,agreed:17,split:43,instants:1500,impossible:1380})
})

test('two tickets share a label and evidence but demand opposite actions',()=>{
  assert.equal(decide(data,'02:16').action,'INDIGO')
  assert.deepEqual(decide(data,'02:17'),{action:'ASK',candidates:[
    {offset:120,utc:'2030-10-27T00:17:00.000Z',ink:'INDIGO'},
    {offset:60,utc:'2030-10-27T01:17:00.000Z',ink:'AMBER'}
  ]})
  assert.equal(decide(data,'02:59').action,'ASK')
  assert.equal(decide(data,'03:00').action,'AMBER')
  assert.equal(decide(data,'00:00').candidates[0].utc,'2030-10-26T22:00:00.000Z')
})

test('announcement is not a switch, and moving the switch moves the boundary',()=>{
  assert.equal(decide(data,'02:10',120).action,'INDIGO')
  const changed=structuredClone(data)
  changed.ink.announced='00:09'
  assert.deepEqual(decide(changed,'02:10'),decide(data,'02:10'))
  changed.ink.effective='01:18'
  assert.equal(decide(changed,'02:17').action,'INDIGO')
  assert.equal(decide(changed,'02:18').action,'ASK')
})

test('refuse impossible tickets, missing evidence and inconsistent policy',()=>{
  for (const invalid of ['24:00','02:60','02:7','-2:17',null,217]) {
    assert.equal(decide(data,invalid).action,'REVIEW')
  }
  for(const off of [0,90,null,'120',NaN]) assert.equal(decide(data,'02:17',off).action,'REVIEW')
  assert.equal(decide(data,'03:17',120).action,'REVIEW')
  assert.throws(()=>records(texts.slice(1)),/Incomplete/)
  assert.throws(()=>records([...texts,texts[0]]),/Duplicate/)
  assert.throws(()=>records(texts.map(s=>s.replace('"effective":"01:17"','"effective":"00:01"'))),/Invalid/)
  assert.deepEqual(records([...texts].reverse()),data)
})

test('explicit loss from silent guessing versus unnecessary questions',()=>{
  let earlyErrors=0, lateErrors=0, unnecessary=0
  for (const choices of oracle().filter(r=>r.length===2)) {
    if (choices[0].ink===choices[1].ink) unnecessary++
    for (const actual of choices) {
      if (choices[0].ink!==actual.ink) earlyErrors++
      if (choices[1].ink!==actual.ink) lateErrors++
    }
  }
  assert.deepEqual({earlyErrors,lateErrors,unnecessary},{earlyErrors:43,lateErrors:43,unnecessary:17})
})
