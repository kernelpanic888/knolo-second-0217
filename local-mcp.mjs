import { spawn } from 'node:child_process'
import { createInterface } from 'node:readline'
import { once } from 'node:events'

// Minimal newline-delimited stdio client. No configuration is installed in the host.
export async function search(bin, config, options, query) {
  const child = spawn(process.execPath, [bin,'--config',config], {
    ...options, stdio: ['pipe','pipe','inherit']
  })
  const finished = once(child, 'close')
  const lines = createInterface({input: child.stdout})[Symbol.asyncIterator]()
  const timeout = setTimeout(() => child.kill(), 20000)
  let id = 0
  function send(message) {
    child.stdin.write(JSON.stringify({jsonrpc:'2.0',...message})+'\n')
  }
  async function rpc(method,params) {
    const serial = ++id
    send({id:serial, method, params})
    for (;;) {
      const row = await lines.next()
      if (row.done) throw new Error('MCP ended before '+method)
      const msg = JSON.parse(row.value)
      if (msg.id !== serial) continue
      if (msg.error || msg.result?.isError) throw new Error(JSON.stringify(msg))
      return msg.result
    }
  }
  try {
    await rpc('initialize',{protocolVersion:'2025-11-25', capabilities:{},
      clientInfo:{name:'second-0217',version:'1.0.0'}})
    send({method:'notifications/initialized'})
    const tool = async (name,args) => (await rpc('tools/call',{name,arguments:args})).structuredContent
    const result = await tool('knolo_search',{query,limit:8})
    const texts = []
    for (const {imageId,objectId,stateRoot} of result.hits) {
      const full = await tool('knolo_get',{imageId,objectId,stateRoot})
      if (typeof full.content !== 'string') throw new Error('Missing chunk text. Fields: '+Object.keys(full))
      texts.push(full.content)
    }
    return {result,texts}
  } finally {
    child.stdin.end()
    try {
      const [code] = await finished
      if (code !== 0) throw new Error('MCP subprocess did not exit cleanly')
    } finally { clearTimeout(timeout) }
  }
}
