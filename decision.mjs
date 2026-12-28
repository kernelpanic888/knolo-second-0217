// This demo models one local day with a single backward clock change.
// Offsets are signed minutes east of UTC. UTC minutes may fall on the previous date.
export function minute(text) {
  if (typeof text !== 'string' || !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(text)) {
    throw new Error('Expected HH:MM')
  }
  return Number(text.slice(0, 2)) * 60 + Number(text.slice(3))
}

export function records(texts) {
  const values = new Map()
  for (const text of texts) {
    const lines = text.split('\n').filter(line => line.startsWith('DATA '))
    if (lines.length !== 1) throw new Error('Expected one DATA record per hit')
    const row = JSON.parse(lines[0].slice(5))
    if (values.has(row.kind)) throw new Error('Duplicate record')
    values.set(row.kind, row)
  }
  const clock = values.get('clock')
  const ink = values.get('ink')
  const desk = values.get('desk')
  if (!clock || !ink || !desk || values.size !== 3) throw new Error('Incomplete or unexpected evidence')
  const {offsetBefore: early, offsetAfter: late} = clock
  if (![early, late].every(x => Number.isInteger(x) && Math.abs(x) < 1440)
      || early - late !== 60 || !/^\d{4}-\d{2}-\d{2}$/.test(clock.day)
      || !Number.isFinite(Date.parse(clock.day+'T00:00:00Z'))
      || new Date(clock.day+'T00:00:00Z').toISOString().slice(0,10) !== clock.day
      || minute(clock.transition) + late < 0 || minute(clock.transition) + early > 1440
      || minute(ink.announced) > minute(ink.effective)
      || ![ink.before,ink.after].every(x => typeof x === 'string' && /^[A-Z]+$/.test(x))
      || desk.split !== 'ASK' || desk.impossible !== 'REVIEW'
      || new Set([ink.before,ink.after,desk.split,desk.impossible]).size !== 4) {
    throw new Error('Invalid clock, policy or desk rule')
  }
  return {clock,ink,desk}
}

export function decide({clock,ink,desk}, wall, offset = undefined) {
  let m
  try { m = minute(wall) }
  catch { return {action: desk.impossible, candidates: []} }
  const t = minute(clock.transition)
  const start = Date.parse(clock.day + 'T00:00:00Z')
  const candidates = []
  for (const east of [clock.offsetBefore,clock.offsetAfter]) {
    if (offset !== undefined && offset !== east) continue
    const utc = m - east
    if ((utc < t) !== (east === clock.offsetBefore)) continue
    candidates.push({
      offset: east, utc: new Date(start + utc * 60000).toISOString(),
      ink: utc < minute(ink.effective) ? ink.before : ink.after
    })
  }
  const choices = new Set(candidates.map(x => x.ink))
  const action = choices.size === 0 ? desk.impossible : choices.size === 1 ? candidates[0].ink : desk.split
  return {action,candidates}
}
