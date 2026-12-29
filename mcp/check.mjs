import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {createMcpHttpServer} from './server.mjs';
const require=createRequire(import.meta.url);
const {Client}=require('@modelcontextprotocol/sdk/client/index.js');
const {StreamableHTTPClientTransport}=require('@modelcontextprotocol/sdk/client/streamableHttp.js');
const {StdioClientTransport}=require('@modelcontextprotocol/sdk/client/stdio.js');
async function prove(client){
 const listed=await client.listTools();assert.equal(listed.tools.length,7);
 assert.ok(listed.tools.every(t=>t.annotations.readOnlyHint && !t.annotations.openWorldHint));
 const read=async(name,args={})=>{const r=await client.callTool({name,arguments:args});assert.equal(r.isError??false,false);const obj=JSON.parse(r.content[0].text);assert.equal(obj.mode,'SYNTHETIC_OFFLINE_DEMO');return obj.data;};
 assert.equal((await read('polylolz_catalog',{query:'Horizon'})).events.length,1);
 assert.equal((await read('polylolz_market_snapshot',{id:'1001',outcome:1})).history.outcomeIndex,1);
 assert.equal((await read('polylolz_topics')).topics.length,2);
 assert.equal((await read('polylolz_evidence',{topicId:'public-research',asOf:'2026-11-18T10:00:00Z'})).documents.length,1);
 assert.ok((await read('polylolz_search_evidence',{query:'Horizon'})).hits.length>0);
 assert.deepEqual((await read('polylolz_compare_hypotheses')).map(x=>x.simulatedFills),[1,0]);
 assert.equal((await read('polylolz_weather_replay',{city:'paris'})).city,'paris');
}
test('real MCP SDK client can use the loopback HTTP bridge',async t=>{
 const s=createMcpHttpServer();await new Promise(r=>s.listen(0,'127.0.0.1',r));t.after(()=>{s.closeAllConnections();s.close();});
 const endpoint=new URL('http://127.0.0.1:'+s.address().port+'/mcp');
 const client=new Client({name:'test',version:'1.0.0'}),transport=new StreamableHTTPClientTransport(endpoint);
 try{await client.connect(transport);await prove(client);}finally{await client.close();}
 assert.equal((await fetch(endpoint,{method:'POST',headers:{Origin:'https://example.invalid'},body:'{}'})).status,403);
});
test('real MCP SDK client can use stdio without network',async()=>{
 const client=new Client({name:'test',version:'1.0.0'});
 const transport=new StdioClientTransport({command:process.execPath,args:[fileURLToPath(new URL('./server.mjs',import.meta.url)),'--stdio'],env:process.env});
 try{await client.connect(transport);await prove(client);}finally{await client.close();}
});
