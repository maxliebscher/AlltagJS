import {createServer} from 'node:http'
import {readFile} from 'node:fs/promises'
import {resolve,extname,sep} from 'node:path'
import {fileURLToPath,pathToFileURL} from 'node:url'

const root=fileURLToPath(new URL('../',import.meta.url))
const types={'.html':'text/html; charset=utf-8','.css':'text/css','.bin':'application/octet-stream','.js':'text/javascript',
  '.svg':'image/svg+xml','.jpg':'image/jpeg','.png':'image/png','.webp':'image/webp','.mp4':'video/mp4','.json':'application/json'}
export async function serve({port=0,dist=false}={}) {
  const base=resolve(root,dist?'dist':'.')
  const server=createServer(async(req,res)=>{
    try {
      const url=new URL(req.url,'http://127.0.0.1')
      const key=decodeURIComponent(url.pathname.slice(1))||'index.html'
      if (key==='favicon.ico') return res.writeHead(204).end()
      const path=resolve(base,key), mime=types[extname(key)]
      if (!['GET','HEAD'].includes(req.method)||!mime||!path.startsWith(base+sep)||
        key.includes('..')||key.includes('\\')||key.includes(':')||
        !/^(?:index\.html$|example\.html$|demo\/|src\/|docs\/media\/|node_modules\/three\/(?:build|examples\/jsm)\/)/.test(key))
        throw Error('Unsupported request')
      const data=await readFile(path)
      res.writeHead(200,{'Content-Type':mime,'Content-Length':data.length,'Cache-Control':'no-cache','X-Content-Type-Options':'nosniff'})
      res.end(req.method==='HEAD'?undefined:data)
    } catch {res.writeHead(404).end('Not found')}
  })
  await new Promise((ok,fail)=>server.once('error',fail).listen(port,'127.0.0.1',ok))
  return {url:'http://127.0.0.1:'+server.address().port+'/',close:()=>new Promise(ok=>{server.close(ok);server.closeAllConnections()})}
}
if (process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url) {
  const port=Number(process.argv.slice(2).find(a=>!a.startsWith('--'))??4892)
  console.log((await serve({port,dist:process.argv.includes('--dist')})).url)
}
