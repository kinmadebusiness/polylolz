import http from 'node:http';
import {readFile,readdir} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
const root=fileURLToPath(new URL('./public/',import.meta.url));
const files=new Set(await readdir(root));
files.add('paper-engine.mjs');
const MIME={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.svg':'image/svg+xml','.png':'image/png','.txt':'text/plain; charset=utf-8'};
export function createDemoServer(){
  return http.createServer(async(req,res)=>{
    const headers={'Content-Security-Policy':"default-src 'self'; connect-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; object-src 'none'; frame-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",'X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','Cache-Control':'no-store'};
    if(!['GET','HEAD'].includes(req.method)){res.writeHead(405,headers);res.end('Read-only demo');return;}
    let route;try{route=new URL(req.url,'http://127.0.0.1').pathname;}catch{res.writeHead(400,headers);res.end();return;}
    if(route==='/'||route==='/polylolz'){res.writeHead(302,{...headers,Location:'/polylolz/'});res.end();return;}
    const name=route==='/polylolz/'?'index.html':route.startsWith('/polylolz/')?route.slice(10):'';
    if(!files.has(name)||!Object.hasOwn(MIME,path.extname(name))){res.writeHead(404,headers);res.end('Not found');return;}
    try{const bytes=await readFile(name==='paper-engine.mjs'?new URL('../src/paper-engine.mjs',import.meta.url):path.join(root,name));res.writeHead(200,{...headers,'Content-Type':MIME[path.extname(name)]});res.end(req.method==='HEAD'?undefined:bytes);}catch{res.writeHead(500,headers);res.end('Cannot load demo asset');}
  });
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const port=Number(process.env.PORT||4173);
 createDemoServer().listen(port,'127.0.0.1',()=>console.log('Polylolz demo — http://127.0.0.1:'+port+'/polylolz/'));
}
