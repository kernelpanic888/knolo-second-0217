import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {mkdtempSync,mkdirSync,readFileSync,writeFileSync,copyFileSync,rmSync} from 'node:fs'
import {records,decide} from './decision.mjs'
import {search} from './local-mcp.mjs'

const root=fileURLToPath(new URL('.',import.meta.url))
const bin=(pkg,file) => join(root,'node_modules','@knolo',pkg,'bin',file+'.mjs')
const mode=process.argv[2] ?? 'check'
if (!['check','decide','rebuild','create'].includes(mode)) throw new Error('Unknown command')
const home=mkdtempSync(join(tmpdir(),'two-clocks-'))
const options={cwd:home,env:{HOME:home,USERPROFILE:home,PATH:process.env.PATH,
  ...(process.platform==='win32' ? {SystemRoot:process.env.SystemRoot} : {})}}
const run=(file,...args) => execFileSync(process.execPath,[file,...args],
  {...options,timeout:30000,encoding:'utf8',stdio:['ignore','pipe','pipe']})
const cli=(...args)=>run(bin('cli','knolo'),...args)
const box=(...args)=>run(bin('box','knolo-box'),...args)
const read=f=>JSON.parse(readFileSync(f,'utf8'))
const save=(f,obj)=>writeFileSync(f,JSON.stringify(obj,null,2)+'\n',{flag:'wx'})
const stored=join(root,'evidence')
const query='Morrowpress'
const artifact=dir=>({
  pack:join(dir,'skills.v5'),pin:join(dir,'pin.json'),policy:join(dir,'policy.json'),
  receipt:join(dir,'receipt.json'),verification:join(dir,'verify.json'),citation:join(dir,'cite.json')
})

function build(dir) {
  const b=join(home,'box.config.json')
  const target=artifact(dir)
  mkdirSync(dir)
  mkdirSync(join(home,'empty'))
  box('init','--config',b,'--skills',join(root,'skills'),'--managed-skills',join(home,'empty'),'--agent','publisher')
  box('build','--config',b)
  const built=join(home,'.knolo','box')
  const pin=read(join(built,'pins.json')).scopes
  assert.deepEqual(Object.keys(pin),['skills'])
  const {sha256,stateRoot}=pin.skills
  save(target.pin,{sha256,stateRoot})
  box('export','--config',b,'--out',dir,'--license','Apache-2.0')
  assert.deepEqual(readFileSync(target.pack),readFileSync(join(built,'skills.v5')))
  copyFileSync(join(built,'policy.json'),target.policy)
  return target
}

async function replay() {
  const rebuild=mode==='rebuild' || mode==='create'
  const a=rebuild ? build(join(home,'export')) : artifact(stored)
  const pin=read(a.pin)
  cli('verify',a.pack)
  const config=join(home,'consumer.json')
  const auditDir=join(home,'audit')
  save(config,{agentId:'reader',auditDir,mounts:[{
    id:'skills',path:a.pack,...pin,policyPath:a.policy,agents:['reader'],principal:'box:reader'
  }]})
  const {result,texts}=await search(bin('mcp','knolo-mcp'),config,options,query)
  assert.equal(result.hits.length,3)
  assert.equal(result.receipts.length,1)
  const ids=result.hits.map(x=>x.objectId)
  assert.equal(new Set(ids).size,3)
  const evidence=result.receipts[0]
  assert.equal(evidence.stateRoot,pin.stateRoot)
  const source=['clock','desk','ink'].map(name=>readFileSync(join(root,'skills',name,'SKILL.md'),'utf8').trim())
  assert.deepEqual(texts.map(s=>s.slice(s.indexOf('\n\n')+2).trim()).sort(),source.sort(),
    'All three retrieved records must match their public source files')
  const fresh=join(home,'fresh.json')
  cli('receipt','export',evidence.receiptId,'--config',config,'--redact','--out',fresh)
  function checkBundle(file) {
    const verification=JSON.parse(cli('receipt','verify',file,'--pack',a.pack))
    const citation=JSON.parse(cli('receipt','cite',file,'--pack',a.pack))
    assert.equal(verification.ok,true)
    assert.equal(verification.decision,'allow')
    assert.equal(verification.redactedCaller,true)
    assert.equal(verification.integrity,'record-and-replay')
    assert.equal(citation.pack.byteSha256,pin.sha256)
    assert.equal(citation.pack.stateRoot,pin.stateRoot)
    const {receipt}=read(file)
    assert.equal(receipt.query,query)
    assert.equal(receipt.hitCount,3)
    assert.deepEqual(receipt.returned.map(x=>x.objectId),ids)
    assert.equal(receipt.queryResult.resultRoot,evidence.resultRoot)
    return {verification,citation}
  }
  const {verification,citation}=checkBundle(fresh)
  if (rebuild) {
    copyFileSync(fresh,a.receipt)
    save(a.verification,verification)
    save(a.citation,citation)
    if (mode==='create') {
      mkdirSync(stored)
      for (const [key,path] of Object.entries(a)) copyFileSync(path,artifact(stored)[key])
    }
  } else {
    const checked=checkBundle(a.receipt)
    assert.deepEqual(checked.verification,read(a.verification))
    assert.deepEqual(checked.citation,read(a.citation))
  }
  const facts=records(texts)
  console.log('Verified MCP search, all three source records, export, verify and cite.')
  if (mode==='decide') {
    const [label,east]=process.argv.slice(3)
    if (!label || (east!==undefined && !/^[+-]?\d+$/.test(east))) throw new Error('Expected HH:MM and optional signed offset in minutes')
    console.log(JSON.stringify(decide(facts,label,east===undefined?undefined:Number(east)),null,2))
    return
  }
  for(const [wall,offset,expected] of [
    ['02:16',undefined,'INDIGO'],['02:17',undefined,'ASK'],['02:17',120,'INDIGO'],
    ['02:17',60,'AMBER'],['03:00',120,'REVIEW'],['03:00',undefined,'AMBER']]) {
    const r=decide(facts,wall,offset)
    assert.equal(r.action,expected)
    console.log(wall,offset??'unspecified',r.action)
  }
  console.log('Evidence pin',pin)
}
try { await replay() } catch(e) {
  if(e.stderr) console.error(String(e.stderr).slice(0,600))
  throw e
} finally { rmSync(home,{recursive:true,force:true}) }
