import assert from 'node:assert/strict';
import {createDemoServer} from './server.mjs';
import {chromium} from 'playwright';
const server=createDemoServer();await new Promise(r=>server.listen(0,'127.0.0.1',r));const base='http://127.0.0.1:'+server.address().port+'/polylolz/';
const browser=await chromium.launch({headless:true});const errors=[],ext=[],checks=[];
try{
 for(const width of [1440,390]){
 const page=await browser.newPage({viewport:{width,height:900},serviceWorkers:'block'});page.setDefaultTimeout(5000);
 await page.route('**/*',r=>{if(r.request().url().startsWith(base))return r.continue();ext.push(r.request().url());return r.abort();});
 page.on('pageerror',e=>errors.push(String(e)));page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
 const current=(selector)=>page.locator(selector).filter({visible:true}).first();
 const route=async x=>{await page.evaluate(v=>{location.hash='/'+v},x);await page.waitForTimeout(600);};
 const section=async x=>{await page.locator('[data-int-space="'+x+'"]').click();await page.waitForTimeout(500);};
 const say=async(name,fn)=>{try{await fn();checks.push({width,name,ok:true});}catch(e){checks.push({width,name,ok:false,error:String(e).slice(0,400),main:(await page.locator('#main').innerText()).slice(-400)});}};
 await page.goto(base);await page.waitForTimeout(500);
 await say('catalog search',async()=>{await page.locator('#search-input').fill('Horizon');await page.locator('#search-input').press('Enter');await page.waitForTimeout(400);assert.match(await page.locator('#main').innerText(),/Horizon/);assert.equal(await page.locator('.card').count(),1);await page.locator('#search-input').fill('');await page.locator('#search-input').press('Enter');});
 await say('favorite',async()=>{await route('markets');await current('[data-favorite="1001"]').click();await route('favorites');assert.match(await page.locator('#main').innerText(),/Horizon/);});
 await say('replay catalog',async()=>{await route('live');assert.match(await page.locator('#main').innerText(),/Rejeu du catalogue fictif/);assert.equal(await page.locator('.card').count(),6);});
 await say('market chart + synthetic book',async()=>{await route('market/1001');await page.locator('[data-market-outcome="1"]').click();await page.waitForTimeout(350);assert.match(await page.locator('#chart').innerText(),/58|%/);assert.match(await page.locator('[data-depth-status]').innerText(),/fictif|fictive|ancien/);});
 await say('local report',async()=>{await current('[data-analyze]').click();await page.waitForTimeout(300);assert.match(await page.locator('#dot-body').innerText(),/EXEMPLE LOCAL/);});
 await say('map with event points',async()=>{await route('intelligence');await page.locator('.leaflet-container').waitFor();assert.match(await page.locator('#main').innerText(),/8 événements/);});
 await say('map search to event',async()=>{await section('map');const a=current('[data-geo-event]');if(await a.count()){await a.click();await page.waitForTimeout(300);assert.match(await page.locator('#main').innerText(),/Observation|événement/i);}else throw Error('missing event controls');});
 await say('evidence review',async()=>{await section('proofs');await current('[data-int-investigate] button').click();await page.waitForTimeout(300);assert.match(await page.locator('#main').innerText(),/Examen des preuves/);});
 await say('investigation report',async()=>{await section('investigations');await current('[data-int2-investigation]').click();await page.waitForTimeout(300);assert.match(await page.locator('#main').innerText(),/Rapport de démonstration/);});
 await say('rule details',async()=>{await section('rules');await current('[data-int2-market]').click();await page.waitForTimeout(300);assert.match(await page.locator('#main').innerText(),/seule la mise en service/);});
 await say('counterfactual replay',async()=>{await section('simulation');await page.locator('[data-demo-replay="0.5"]').click();assert.match(await page.locator('[data-demo-replay-result]').innerText(),/1 estimation/);await page.locator('[data-demo-replay="0.1"]').click();assert.match(await page.locator('[data-demo-replay-result]').innerText(),/0 estimation/);});
 await say('graph filter',async()=>{await section('network');await page.locator('[data-net-focus]').selectOption('agency');assert.match(await page.locator('#main').innerText(),/Relations de Agence Atlas/);});
 await say('alert ack',async()=>{await section('alerts');await current('[data-net-ack]').click();await page.waitForTimeout(250);assert.match(await page.locator('#main').innerText(),/Acquittée/);});
 await say('research query',async()=>{await section('research');await page.locator('[data-research-action="search"] input[name="q"]').fill('Horizon');await page.locator('[data-research-action="search"] button').click();await page.waitForTimeout(300);assert.match(await page.locator('#main').innerText(),/Annonce du programme Horizon/);});
 await say('weather station',async()=>{await section('weather');await page.locator('[data-edge-city="paris"]').click();await page.waitForTimeout(250);assert.match(await page.locator('#main').innerText(),/Analyse du jour/);});
 await say('weather replay',async()=>{await page.locator('[data-wa-city="paris"]').first().click();await page.waitForTimeout(400);assert.match(await page.locator('#main').innerText(),/Rejouer le 2026-11-18/);});
 await page.close();
 }
}finally{await browser.close();await new Promise(r=>server.close(r));}
console.log(JSON.stringify({checks,errors,ext},null,2));



assert.ok(checks.every(c=>c.ok) && errors.length===0 && ext.length===0, 'Browser smoke checks failed');
