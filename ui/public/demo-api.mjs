// Polylolz public UI: a closed, deterministic demonstration dataset.
// All entities, observations, prices, forecasts and agent reports below are synthetic.
// No fetch, sockets, secrets, credentials or side effects outside this module.
const clone = value => structuredClone(value);
export const DEMO_AS_OF = '2026-11-18T16:00:00Z';
const prior = '2026-11-18T09:00:00Z', later = '2026-11-18T13:00:00Z';
const timestamp = Date.parse(DEMO_AS_OF);
const topic = {id:'public-research',title:'Infrastructure de recherche — dossier fictif',question:'Une capacité annoncée est-elle déjà opérationnelle ?',domain:'technology-policy'};
const topic2={id:'weather-demo',title:'Observations météo — dossier fictif',question:'Quand une nouvelle mesure devient-elle disponible ?',domain:'science'};
const topics=[topic,topic2];
const nodes=[{id:'agency',name:'Agence Atlas (fictive)',type:'organization'},{id:'lab',name:'Laboratoire Nova (fictif)',type:'organization'},{id:'programme',name:'Programme Horizon',type:'policy'},{id:'facility',name:'Centre Orbe',type:'entity'}];
const doc=(id,title,summary,ingestedAt,originFamily)=>({id,versionId:id+'-v1',title,summary,sourceName:'Corpus de démonstration',sourceId:'demo',originFamily,ingestedAt,publishedAt:ingestedAt,firstSeenAt:ingestedAt,eventAt:ingestedAt,claims:[]});
const documents=[doc('doc-a','Annonce du programme Horizon','L’Agence Atlas annonce un objectif de capacité pour l’année suivante. Ce n’est pas encore une installation.',prior,'agency'),doc('doc-b','Bulletin de mise en service','Le laboratoire annonce la mise en service d’une première installation. La capacité totale reste inconnue.',later,'lab'),doc('doc-c','Registre des mesures','Une station publie des observations à des heures distinctes des heures de réception.',later,'station')];
const edges=[{id:'edge-a',subject:'agency',object:'programme',text:'L’agence annonce le programme, sans confirmer la réalisation.',versionId:'doc-a-v1',originFamily:'agency',ingestedAt:prior},{id:'edge-b',subject:'lab',object:'facility',text:'Le laboratoire indique une première installation opérationnelle.',versionId:'doc-b-v1',originFamily:'lab',ingestedAt:later},{id:'edge-c',subject:'programme',object:'facility',text:'Le centre est attribué au programme Horizon.',versionId:'doc-b-v1',originFamily:'lab',ingestedAt:later}];
const source=(id,label,category)=>({id,label,name:label,category,enabled:true,operational:true,status:'ok',lastSuccessAt:later,lastAttemptAt:later,coverage:'Données fictives, aucune collecte réseau',updateFrequency:'Instantané local',rights:'Exemples originaux',quota:{perDay:5,usedToday:0,reset:'00:00 UTC'},newCount:1,knownCount:0});
const sources=[source('demo-seismic','Observatoire géologique fictif','earthquake'),source('demo-weather','Station météo fictive','civil_alert'),source('demo-satellite','Observation satellite fictive','satellite'),source('demo-policy','Registre public fictif','regulation')];
const event=(number,title,sourceIndex,coords,summary,at=prior)=>({id:String(number).padStart(64,'a'),versionId:String(number).padStart(64,'b'),title,summary,category:sources[sourceIndex].category,sourceId:sources[sourceIndex].id,occurredAt:at,publishedAt:at,updatedAt:at,observedAt:at,firstSeenAt:at,geometry:{type:'Point',coordinates:coords},spatialPrecision:'point',verification:'institutional_observation'});
const events=[event(1,'Séisme de démonstration près du Pacifique',0,[142,35],'Observation instrumentale entièrement fictive.'),event(2,'Bulletin météo fictif · Manche',1,[-2,49],'Avis synthétique de vent fort.',later),event(3,'Observation satellite de démonstration',2,[-70,-15],'Exemple de métadonnée géographique.'),event(4,'Publication du programme Horizon',3,[-0.1,51.5],'Objectif déclaré, pas encore mesuré.'),event(5,'Station météo fictive · Paris',1,[2.35,48.85],'Nouvelle mesure reçue après son horodatage.',later),event(6,'Activité géologique fictive · Chili',0,[-72,-35],'Exemple de comparaison spatiale.'),event(7,'Observation fictive dans l’océan Indien',2,[78,-8],'Registre synthétique.'),event(8,'Bulletin météo fictif · Tokyo',1,[139.7,35.6],'Exemple d’une mise à jour horodatée.',later)];
const visibleAt=(rows,asOf)=>rows.filter(r=>!asOf||Date.parse(r.ingestedAt||r.observedAt||r.createdAt)<=Date.parse(asOf));
const eventView=(e)=>({event:e,source:sources.find(s=>s.id===e.sourceId),history:[{versionId:e.versionId,observedAt:e.observedAt,updatedAt:e.updatedAt,previousVersionId:null}]});
const watches=[{id:'demo-watch',label:'Bulletins météo fictifs',category:'civil_alert',zone:'world'}],acked=new Set();
const bulletin=()=>events.filter(e=>e.category==='civil_alert').map(e=>({...e,reason:'Observation locale à examiner',watchIds:['demo-watch'],references:[],acknowledgedAt:acked.has(e.versionId)?DEMO_AS_OF:null}));
const forecasts=[{id:'forecast-demo',question:'Un deuxième bulletin fictif sera-t-il publié ?',topicId:topic.id,criterion:'Une seconde version est enregistrée dans ce corpus',probability:.5,baseline:.5,deadline:'2026-11-19T17:00:00Z',createdAt:prior,reasoning:'Exemple pédagogique, non calibré.'}];
const ruleMarket={marketKey:'demo:1001',marketId:'1001',question:'Le programme Horizon sera-t-il mis en service ?',protocol:'demo',categories:['resolution_50_50'],observedAt:DEMO_AS_OF,ingestedAt:prior,volume:0,liquidity:3,bestAsk:.42};
const rule={id:'rule-demo-v1',hash:'demo-only',text:'Règle fictive : seule la mise en service documentée du centre entier résout la question positivement ; une annonce ne suffit pas.',categories:['resolution_50_50'],ingestedAt:prior};
const ruleDetail={market:ruleMarket,rule,snapshot:{observedAt:DEMO_AS_OF,bestAsk:.42,liquidity:3},history:[{id:rule.id,ingestedAt:prior}]};
const ruleList={items:[ruleMarket],nextCursor:null,coverage:{inventoriedMarkets:1,v1:0,v2:1,zeroVolume:1,pagesCovered:1,lastSuccessAt:DEMO_AS_OF,inventoryComplete:true,verifiedCoveragePercent:null,reason:'Corpus fictif limité à un contrat.'}};
const simulations={session:null,status:'not_started',metrics:{accepted:0,rejected:0,exposureEurCents:0,maxObservedExposureEurCents:0,realizedGrossEurCents:0,realizedNetEurCents:0,unrealizedEurCents:null,baseline:{name:'Capital fictif de démonstration',pnlEurCents:0}},events:[],limitations:['Exemple local : aucun ordre, aucun gain réel.']};
const invReport={summary:'Rapport de démonstration : une annonce ne démontre pas à elle seule une capacité opérationnelle.',observations:[{text:'Le programme est annoncé dans le premier document.',evidenceIds:['doc-a-v1']},{text:'Une première installation est annoncée dans le second.',evidenceIds:['doc-b-v1']}],hypotheses:[{title:'La capacité annoncée dépasse la capacité attestée.',text:'Hypothèse pédagogique à vérifier.'}],unknowns:['Capacité totale effectivement mesurée.'],evidence:documents.slice(0,2).map(d=>({versionId:d.versionId,title:d.title,ingestedAt:d.ingestedAt,summary:d.summary})),ruleEvidence:[],conclusion:'Les deux affirmations doivent être séparées ; aucune estimation calibrée.',abstained:true,limitations:['Rapport préparé, aucun modèle appelé.']};
const investigations=[{id:'investigation-demo',topicId:topic.id,question:topic.question,status:'completed',createdAt:prior,report:invReport,events:[]}];
const runs=[{id:'review-demo',topicId:topic.id,question:topic.question,createdAt:DEMO_AS_OF,asOf:DEMO_AS_OF,hypotheses:[{title:'Annonce et mise en service sont deux faits distincts',supportingEvidence:['doc-a-v1','doc-b-v1'],opposingEvidence:[],independentSupportingOrigins:2,discriminators:['Une mesure datée de capacité totale.']}],evidence:documents.map(d=>({id:d.versionId,text:d.summary,versionId:d.versionId})),unknowns:['La capacité totale n’est pas établie.'],conclusion:'Exemple d’examen des preuves, pas une prédiction.',probability:null}];
const makeMarket=(id,category,question,price,groupItemTitle,eventId=id,idx=0)=>({id:String(id),eventId:String(eventId),conditionId:'0x'+String(id).padStart(64,'a'),version:'demo',category,question,groupItemTitle,active:true,closed:false,resolved:false,fetchedAt:DEMO_AS_OF,endDate:'2026-11-19T20:00:00Z',volume:1500+id*3,liquidity:600,description:'Règle entièrement fictive. La résolution exige une observation enregistrée avant l’échéance.',rules:'Démonstration en lecture seule.',outcomes:[{name:'Yes',price,tokenId:String(id*10+1)},{name:'No',price:1-price,tokenId:String(id*10+2)}],tokenIds:[String(id*10+1),String(id*10+2)],clarifications:[]});
const markets=[makeMarket(1001,'tech','Le programme Horizon sera-t-il mis en service ?',.42,'Mise en service'),makeMarket(1002,'economy','Une décision fictive de taux sera-t-elle annoncée ?',.37,'Annonce'),makeMarket(1003,'weather','Le maximum fictif à Paris sera-t-il de 16 °C ?',.48,'16 °C',1003),makeMarket(1004,'weather','Le maximum fictif à Paris sera-t-il de 17 °C ?',.31,'17 °C',1003),makeMarket(1005,'weather','Le maximum fictif à Paris sera-t-il de 18 °C ?',.21,'18 °C',1003),makeMarket(1006,'breaking','Un deuxième bulletin de recherche sera-t-il publié ?',.63,'Deuxième bulletin'),makeMarket(1007,'sports','Un match fictif sera-t-il reporté ?',.18,'Report'),makeMarket(1008,'politics','Une loi fictive sera-t-elle adoptée ?',.52,'Adoption')];
const catalog=[...new Set(markets.map(m=>m.eventId))].map(id=>{const ms=markets.filter(m=>m.eventId===id);return {id,title:id==='1003'?'Température maximale fictive à Paris':ms[0].question,category:ms[0].category,markets:ms,marketCount:ms.length,fetchedAt:DEMO_AS_OF,volume:ms.reduce((n,m)=>n+m.volume,0),endDate:ms[0].endDate};});
const favorite=new Set();
const analysisReport='EXEMPLE LOCAL — Aucun modèle appelé.\n\nLa formulation exige une mise en service attestée. Une annonce seule ne confirme pas le résultat.\n\nPreuves : document A (objectif), document B (première installation).\n\nInconnue : capacité totale effectivement mesurée. Rejouez le même instantané en changeant une hypothèse ; aucun ordre ou gain réel.';
const analyses=[];
const weatherCities=[['taipei','Taipei',21],['tokyo','Tokyo',16],['new-york','New York',13],['paris','Paris',16],['london','Londres',14],['hong-kong','Hong Kong',23]].map(([key,name,temp])=>({key,name,weather:{readings:[{at:prior,tempC:temp-2,temperatureC:temp-2},{at:later,tempC:temp,temperatureC:temp}],forecasts:[]},status:'observation_only',auxiliary:{stations:[]}}));
const weatherSummary={mode:'paper_only',initialized:true,trial:{id:'demo-trial',status:'completed',firstDay:'2026-11-17',lastDay:'2026-11-23'},worker:{lastCompletedAt:DEMO_AS_OF,stale:false,guaranteedContinuous:false},report:{cashUsd:800,realizedPnlUsd:0,unrealizedPnlUsd:null,initialEur:800,fxUsdPerEur:1,realizedRoiPctOfInitial:0,investedUsd:0,winningPositions:0,losingPositions:0,detectedSignals:0,rejected:0,paperFills:0},cities:weatherCities,edgeOverview:{cities:[]},budget:{requestsToday:0,requestsLimit:0,bytesToday:0,reset:'Démo hors ligne'}};
const baseSeconds=Date.parse('2026-11-18T07:00:00Z')/1000;
const weatherDay={date:'2026-11-18',markets:[{id:'demo-weather',label:'16 °C'}],market:{id:'demo-weather',label:'16 °C',yes:[[baseSeconds,.3],[baseSeconds+10800,.42],[baseSeconds+25200,.63]],no:[],trades:[],winningSide:'YES (fictif)'},weather:{maxC:16,observations:[9,10,12,14,16,15,13].map((v,i)=>[baseSeconds+i*3600,v]),archiveAtSeconds:[0,1,2,3,4,5,6].map(i=>baseSeconds+i*3600+600),firstPeakAt:'2026-11-18T11:00:00Z',forecasts:[]}};
const weatherAudit=city=>({city,station:city==='paris'?'LFPB':'Station fictive',days:[{date:weatherDay.date,quality:'complete'}],day:weatherDay});
const detailWeather=city=>({city,prospective:{latest:[],shadow:{status:'completed'}},current:{view:{bands:[],strategies:[],clocks:{},forecast:[],readings:[],asOf:DEMO_AS_OF}},forecastCoverage:{hours:[{hour:8,captured:1,resolved:1}]}});
const forecastJournal={initialized:true,protocol:{hours:[8,12,16],firstDay:'2026-11-18',lastDay:'2026-11-18',hash:'demo'},coverage:{targetCityDays:6,targetSlots:18,captured:1,forecast:1,abstained:0,missed:0,pending:17,scored:1},byHour:[8,12,16].map(hour=>({hour,expected:6,forecast:hour===8?1:0,correct:hour===8?1:0,incorrect:0,unresolved:0,abstained:0,missed:0,pending:hour===8?5:6})),rows:[{key:'paris:demo:08',city:'paris',day:'2026-11-18',hour:8,scheduledAt:prior,capturedAt:prior,status:'forecast',favored:{label:'16 °C'},alternatives:[{label:'17 °C',votes:1}],models:[{model:'fictional-model',bucket:'16 °C',maxC:16,receivedAt:prior}],outcome:'correct'}],nextCursor:null};
function fail(message,status=404){throw Object.assign(new Error(message),{status});}
function route(path,{method='GET',body={}}={}){
 const u=new URL(path,'http://demo.invalid'),p=u.pathname,q=u.searchParams,asOf=q.get('asOf');
 if(u.origin!=='http://demo.invalid')fail('Seules les routes locales de démonstration sont autorisées.',403);
 if(method!=='GET'){
  if(method==='PUT'&&p.startsWith('/favorites/')){const id=p.split('/').at(-1);if(!markets.some(m=>m.id===id))fail('Marché inconnu');body.favorite?favorite.add(id):favorite.delete(id);return {ok:true};}
  if(method==='POST'&&p==='/analyses'){
    const selected=markets.find(m=>m.id===String(body.marketId));
    const a={id:crypto.randomUUID(),kind:selected?'market':'discovery',marketId:selected?.id,question:String(body.question||selected?.question||'Lecture du catalogue fictif').slice(0,1000),status:'completed',createdAt:DEMO_AS_OF,updatedAt:DEMO_AS_OF,title:'Exemple de rapport local',report:analysisReport,parentId:body.parentId||null};analyses.unshift(a);return{analysis:a};
  }
  if(method==='POST'&&p==='/intelligence/investigate'){const t=topics.find(x=>x.id===body.topicId)||topic;const run={...runs[0],id:crypto.randomUUID(),topicId:t.id,question:String(body.question||t.question).slice(0,1000),asOf:body.asOf||DEMO_AS_OF,evidence:visibleAt(documents,body.asOf).map(d=>({id:d.versionId,text:d.summary,versionId:d.versionId}))};runs.unshift(run);return run;}
  if(method==='POST'&&p==='/intelligence/investigations'){const inv={...investigations[0],id:crypto.randomUUID(),topicId:String(body.topicId),question:String(body.question||topic.question).slice(0,1000)};investigations.unshift(inv);return inv;}
  if(method==='POST'&&p==='/intelligence/research/investigations'){const inv={...investigations[0],id:crypto.randomUUID(),topicId:String(body.topicId),question:String(body.question||topic.question).slice(0,1000)};investigations.unshift(inv);return inv;}
  if(p.endsWith('/dispatch'))return {eventAccepted:false,deliveryStatus:'DEMO_ONLY',message:'Aucun agent externe : rapport fictif déjà préparé.'};
  if(method==='POST'&&p==='/intelligence/geo/collect')return {status:'completed',receivedAt:DEMO_AS_OF,reason:'Relecture locale uniquement',sourceId:body.sourceId,newCount:0};
  if(method==='POST'&&p==='/intelligence/network/alerts/ack'){acked.add(body.versionId);return {ok:true};}
  if(method==='POST'&&p==='/intelligence/simulation/start'){simulations.session={id:'demo-simulation',status:'completed',startedAt:DEMO_AS_OF};simulations.status='completed';return simulations;}
  fail('Cette action dépend de services exclus de la démonstration autonome.',403);
 }
 if(p==='/session')return {user:{name:'Démo'},mode:'demo',features:{intelligence:true,intelligenceV2:true,intelligenceV3:true,weatherLab:true},trading:{readOnly:true,enabled:false,cancellationEnabled:false}};
 if(p==='/settings')return {categories:['tech','weather','sports','politics'],compact:false,dotlolz:{available:true,message:'Rapport d’exemple local, aucun agent externe'},sync:{message:'Catalogue fictif figé'}};
 if(p==='/catalog'||p==='/live'){
  let es=catalog.filter(e=>(!q.get('q')||e.title.toLowerCase().includes(q.get('q').toLowerCase()))&&(!q.get('category')||e.category===q.get('category'))&&q.get('closed')!=='true');
  if(q.get('sort')==='volume')es=[...es].sort((a,b)=>b.volume-a.volume);
  return{events:es,nextCursor:null,fetchedAt:DEMO_AS_OF,coverage:{status:'complete',message:'Catalogue de démonstration · données synthétiques'}};
 }
 if(p==='/favorites')return{markets:markets.filter(m=>favorite.has(m.id))};
 if(p==='/analyses')return{analyses:analyses.filter(a=>!q.get('kind')||q.get('kind')===a.kind),nextCursor:null};
 if(p.startsWith('/analyses/')){const a=analyses.find(x=>x.id===p.split('/').at(-1));if(!a)fail('Analyse inconnue');return{analysis:a};}
 if(p.startsWith('/markets/')){
  const id=p.split('/')[2],m=markets.find(x=>x.id===id);if(!m)fail('Marché de démonstration inconnu');
  if(p.endsWith('/history')){const outcomeIndex=Number(q.get('outcome')||0),o=m.outcomes[outcomeIndex];if(!o)fail('Issue inconnue');return {marketId:id,outcomeIndex,tokenId:o.tokenId,outcome:o.name,points:Array.from({length:18},(_,i)=>({t:Math.floor(timestamp/1000)-(17-i)*3600,p:i===17?o.price:Math.max(.01,Math.min(.99,o.price-.07+Math.sin(i*.65)*.05+i*.004))})),fetchedAt:DEMO_AS_OF,partial:false};}
  return{market:m,event:catalog.find(e=>e.id===m.eventId),analyses:analyses.filter(a=>a.marketId===id)};
 }
 if(p==='/intelligence/topics')return{topics};
 if(p.startsWith('/intelligence/topics/')){
  const t=topics.find(x=>x.id===p.split('/').at(-1))||topic,ds=visibleAt(documents,asOf).filter(d=>!q.get('query')||(d.title+d.summary).toLowerCase().includes(q.get('query').toLowerCase()));
  const rel=visibleAt(edges,asOf).filter(e=>ds.some(d=>d.versionId===e.versionId));
  return{topic:t,documents:ds,entities:nodes,relationships:rel,sources:[],runs:runs.filter(r=>r.topicId===t.id),limits:{}};
 }
 if(p.startsWith('/intelligence/runs/'))return runs.find(run=>run.id===p.split('/').at(-1))||runs[0];
 if(p==='/intelligence/geo/sources')return{sources,runs:[]};
 if(p==='/intelligence/geo/events'){
  const items=visibleAt(events,asOf).filter(e=>(!q.get('category')||e.category===q.get('category'))&&(!q.get('sourceId')||e.sourceId===q.get('sourceId'))&&(!q.get('q')||(e.title+e.summary).toLowerCase().includes(q.get('q').toLowerCase())));
  return{items,snapshotAt:asOf||DEMO_AS_OF,nextCursor:null,coverage:{partial:false,totalRetained:events.length,matchedCount:items.length,reason:'Corpus fictif complet'}};
 }
 if(p.startsWith('/intelligence/geo/events/')){const e=events.find(e=>e.id===p.split('/').at(-1));if(!e)fail('Observation inconnue');return eventView(e);}
 if(p==='/intelligence/network/briefing'||p==='/intelligence/network/alerts')return{snapshotAt:asOf||DEMO_AS_OF,visitScope:'d'.repeat(64),items:bulletin(),watches,coverage:{examined:events.length,truncated:false}};
 if(p==='/intelligence/network/graph'){
  const e=events.find(e=>e.id===q.get('eventId'));
  if(e)return {event:e,topics,topicLinks:[{...topic,versionId:e.versionId,reason:'Rattachement d’exemple'}],related:[],asOf:asOf||DEMO_AS_OF};
  return{topic:topics.find(t=>t.id===q.get('topicId'))||topic,topics,nodes,edges:visibleAt(edges,asOf),documents:visibleAt(documents,asOf),events:visibleAt(events,asOf).slice(0,3).map(e=>({...e,reason:'Observation du corpus'})),asOf:asOf||DEMO_AS_OF,limits:{}};
 }
 if(p==='/intelligence/investigations')return {investigations:investigations.filter(i=>!q.get('topicId')||q.get('topicId')===i.topicId),sources:[],collections:[]};
 if(p.startsWith('/intelligence/investigations/')||p.startsWith('/intelligence/research/investigations/'))return investigations.find(i=>i.id===p.split('/').at(-1))||investigations[0];
 if(p==='/intelligence/rules')return ruleList;
 if(p==='/intelligence/rules/movements')return{items:[],coverage:{}};
 if(p.startsWith('/intelligence/rules/'))return ruleDetail;
 if(p==='/intelligence/simulation')return simulations;
 if(p==='/intelligence/research/search'){
  const term=(q.get('q')||'').toLowerCase();const ds=visibleAt(documents,asOf).filter(d=>(d.title+d.summary).toLowerCase().includes(term)).map(d=>({kind:'document',id:d.versionId,topicId:topic.id,title:d.title,source:d.sourceName,seenAt:d.ingestedAt,summary:d.summary}));const es=visibleAt(events,asOf).filter(e=>(e.title+e.summary).toLowerCase().includes(term)).map(e=>({kind:'geo',id:e.versionId,eventId:e.id,title:e.title,source:e.sourceId,seenAt:e.observedAt,summary:e.summary}));return {hits:[...ds,...es].filter(x=>!q.get('kind')||x.kind===q.get('kind')),asOf:asOf||DEMO_AS_OF,moreIn:[]};
 }
 if(p==='/intelligence/research/forecasts')return{recent:forecasts,offset:0,metrics:{total:1,scored:0,pending:1,abstained:0,void:0}};
 if(p.startsWith('/intelligence/research/forecasts/')&&p.endsWith('/history'))return{forecast:forecasts[0],revisions:[],canRevise:false};
 if(p==='/intelligence/weather/summary')return weatherSummary;
 if(p==='/intelligence/weather/history')return{items:[],nextCursor:null};
 if(p==='/intelligence/weather/edge-terminal')return detailWeather(q.get('city')||'paris');
 if(p==='/intelligence/weather/history-audit')return weatherAudit(q.get('city')||'paris');
 if(p==='/intelligence/weather/forecast-journal')return forecastJournal;
 if(p==='/intelligence/weather/opportunities')return{cities:[],coverage:{},asOf:DEMO_AS_OF};
 fail('Route non disponible dans la démonstration : '+p);
}
export async function demoApi(path,options={}){
 if(options.signal?.aborted)throw new DOMException('Lecture interrompue','AbortError');
 return clone(route(path,options));
}
export {markets,catalog};
