import test from 'node:test';
import assert from 'node:assert/strict';
import {demoApi,DEMO_AS_OF,markets,catalog} from './public/demo-api.mjs';
import {createMarketStream} from './public/market-stream.mjs';
import {createDemoServer} from './server.mjs';

test('local catalogue, search and market history are coherent',async()=>{
 const all=await demoApi('/catalog');
 assert.equal(all.events.length,catalog.length);
 const found=await demoApi('/catalog?q=Horizon');
 assert.equal(found.events.length,1);
 const id=found.events[0].markets[0].id;
 const {market}=await demoApi('/markets/'+id);
 const h=await demoApi('/markets/'+id+'/history?outcome=1&period=1w');
 assert.equal(h.tokenId,market.outcomes[1].tokenId);
 assert.equal(h.points.at(-1).p,market.outcomes[1].price);
 assert.equal(h.fetchedAt,DEMO_AS_OF);
});
test('mutations are local and real account or financial routes do not exist',async()=>{
 const id=markets[0].id;
 await demoApi('/favorites/'+id,{method:'PUT',body:{favorite:true}});
 assert.equal((await demoApi('/favorites')).markets[0].id,id);
 await demoApi('/favorites/'+id,{method:'PUT',body:{favorite:false}});
 assert.equal((await demoApi('/favorites')).markets.length,0);
 for(const p of ['/native','/account/positions','/trading/orders','https://example.org','//example.org/api']){
  await assert.rejects(demoApi(p),/Route non disponible|routes locales/);
  await assert.rejects(demoApi(p,{method:'POST',body:{}}),/routes locales|services exclus/);
 }
});
test('knowledge at a cutoff excludes later evidence',async()=>{
 const current=await demoApi('/intelligence/topics/public-research');
 const earlier=await demoApi('/intelligence/topics/public-research?asOf=2026-11-18T10%3A00%3A00Z');
 assert.ok(current.documents.length>earlier.documents.length);
 assert.ok(earlier.documents.every(d=>Date.parse(d.ingestedAt)<=Date.parse('2026-11-18T10:00:00Z')));
 const g=await demoApi('/intelligence/network/graph?asOf=2026-11-18T10%3A00%3A00Z');
 assert.equal(g.edges.length,1);
});
test('mock market book is scoped to the selected outcome and contains no socket',()=>{
 const m=markets[0]; const s=createMarketStream({conditionId:m.conditionId,assetId:m.tokenIds[0],now:()=>Date.parse(DEMO_AS_OF)});
 s.start();
 assert.equal(s.state().status,'snapshot');assert.equal(s.state().connected,false);
 assert.equal(s.state().book.assetId,m.tokenIds[0]);assert.equal(s.state().book.fresh,true);
 s.select({conditionId:m.conditionId,assetId:m.tokenIds[1]});assert.equal(s.state().book.assetId,m.tokenIds[1]);s.destroy();
});
test('local report and investigation have an explicit synthetic provenance',async()=>{
 const a=await demoApi('/analyses',{method:'POST',body:{marketId:markets[0].id,question:'Question de test'}});
 assert.match(a.analysis.report,/Aucun modèle appelé/);
 const inv=await demoApi('/intelligence/investigations',{method:'POST',body:{topicId:'public-research',question:'Test'}});
 assert.match(inv.report.summary,/Rapport de démonstration/);
 const run=await demoApi('/intelligence/investigate',{method:'POST',body:{topicId:'public-research',question:'Test du passé',asOf:'2026-11-18T10:00:00Z'}});
 assert.equal(run.evidence.length,1);
});
test('loopback server only provides approved assets; CSP blocks all browser connections',async(t)=>{
 const s=createDemoServer();await new Promise(r=>s.listen(0,'127.0.0.1',r));t.after(()=>{s.closeAllConnections();s.close();});
 const base='http://127.0.0.1:'+s.address().port;
 const page=await fetch(base+'/polylolz/');assert.equal(page.status,200);assert.match(page.headers.get('content-security-policy'),/connect-src 'none'/);
 assert.equal((await fetch(base+'/polylolz/paper-engine.mjs')).status,200);
 for(const p of ['/polylolz/account.mjs','/polylolz/trading.mjs','/polylolz/api/session','/README.md','/polylolz/%2e%2e/README.md'])assert.equal((await fetch(base+p)).status,404);
 assert.equal((await fetch(base+'/polylolz/',{method:'POST'})).status,405);
});
