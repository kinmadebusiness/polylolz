import {esc} from './ui-helpers.mjs';
import {relationReason} from './intelligence-network.mjs';

export const INTELLIGENCE_GEO_UI_LIMITS=Object.freeze({requests:32,responseBytes:262144,totalBytes:4194304,timeoutMs:10000,collectionTimeoutMs:20000,retainedEvents:1000,renderedSymbols:500});
const list=value=>Array.isArray(value)?value:[];
const stamp=value=>value&&Number.isFinite(Date.parse(value))?new Intl.DateTimeFormat('fr-FR',{timeZone:'Europe/Paris',dateStyle:'medium',...(/^\d{4}-\d{2}-\d{2}$/.test(value)?{}:{timeStyle:'short'})}).format(new Date(value)):'Non renseignée';
const https=value=>{try{const u=new URL(value);return u.protocol==='https:'&&!u.username&&!u.password?u.href:null;}catch{return null;}};
const id=value=>typeof value==='string'&&/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,99}$/.test(value);
const validDate=value=>!value||Number.isFinite(Date.parse(value));
const feedTabs=[['all','Tout'],['recent','Activité source · 24 h'],['received','Reçues · 24 h'],['revisions','Révisions'],['alerts','Alertes']];
const mapRegions=[
  ['world','Monde',[[-65,-170],[80,170]]],['europe','Europe',[[35,-12],[65,40]]],
  ['africa','Afrique',[[-36,-21],[39,53]]],['americas','Amériques',[[-55,-167],[72,-35]]],
  ['east-asia','Asie',[[15,65],[57,151]]],['middle-east','Moyen-Orient',[[12,25],[42,65]]]
];
export function afterVisit(observedAt,visitAt){
  const observed=Date.parse(observedAt),visit=Date.parse(visitAt);
  if(!Number.isFinite(observed)||!Number.isFinite(visit))return false;
  if(observed!==visit)return observed>visit;
  const micros=timestamp=>(timestamp.match(/\.(\d+)/)?.[1]||'').padEnd(6,'0').slice(3,6);
  return micros(observedAt)>micros(visitAt);
}
const labels={
 earthquake:'Séismes',earthquakes:'Séismes',disaster:'Catastrophes',disasters:'Catastrophes',natural_disaster:'Catastrophes',
 thermal:'Anomalies thermiques',thermal_anomaly:'Anomalies thermiques',wildfire:'Feux et observations thermiques',
 hydrology:'Hydrologie',economy:'Économie',science:'Science',
 regulation:'Réglementation',geopolitics:'Diplomatie',civil_alert:'Alertes civiles publiques',civil_alerts:'Alertes civiles publiques',weather_alert:'Alertes météorologiques',weather:'Alertes météorologiques',
 satellite:'Métadonnées satellite',satellite_metadata:'Métadonnées satellite',geopolitics:'Géopolitique',news:'Publications géolocalisées',conflict:'Conflits historiques',
 historical_conflict:'Conflits historiques',humanitarian:'Situation humanitaire',civil_air_alert:'Alertes civiles aériennes',
 institutional_observation:'Observation institutionnelle',attributed_statement:'Déclaration attribuée',unverified_report:'Information non vérifiée',reported_alert:'Alerte publiée par la source',
 point:'Point fourni par la source',area:'Zone fournie par la source',country:'Localisation au niveau du pays',unknown:'Localisation indisponible',
 success:'Collecte réussie',succeeded:'Collecte réussie',completed:'Collecte terminée',failed:'Indisponible',unavailable:'Indisponible',disabled:'Désactivée',idle:'En attente de collecte',not_collected:'Pas encore collectée',available:'Données disponibles',pending:'En attente',running:'En cours',degraded:'Collecte partielle',quota:'Quota atteint',quota_exhausted:'Quota atteint',not_configured:'Accès non configuré'
};
const label=value=>labels[value]||value||'Non renseigné';
const colors=['#5ea6ff','#f4bd5e','#7ad4b0','#ad98ed','#ed8a99','#7bc9dd','#c9cf82'];
const colorFor=value=>{let code=0;for(const char of String(value))code=(code*31+char.charCodeAt(0))>>>0;return colors[code%colors.length];};
const externalLink=(value,text)=>https(value)?`<a href="${esc(https(value))}" target="_blank" rel="noopener noreferrer" referrerpolicy="no-referrer">${esc(text)} ↗</a>`:'<span class="geo-muted">Lien source indisponible</span>';
const detailText=value=>typeof value==='string'?value:value&&typeof value==='object'?Object.entries(value).slice(0,8).map(([key,val])=>`${key} : ${typeof val==='object'?JSON.stringify(val):val}`).join(' · '):'Non renseigné';

export function geoGeometry(event){
  const geometry=event?.geometry,precision=event?.spatialPrecision;
  if(!geometry)return null;
  const c=geometry.coordinates;
  if(!Array.isArray(c)||c.some(n=>typeof n!=='number'||!Number.isFinite(n)))return null;
  if(geometry.type==='Point'&&precision==='point'&&c.length===2&&Math.abs(c[0])<=180&&Math.abs(c[1])<=90)return {type:'Point',coordinates:[...c]};
  if(geometry.type==='BBox'&&c.length===4&&Math.abs(c[0])<=180&&Math.abs(c[2])<=180&&Math.abs(c[1])<=90&&Math.abs(c[3])<=90&&c[1]<=c[3])return {type:'BBox',coordinates:[...c]};
  return null;
}
function filtersPath(filters,cursor){
  const search=new URLSearchParams();
  for(const key of ['bbox','from','to','category','sourceId','query','asOf','order','verification'])if(filters[key])search.set(key,Array.isArray(filters[key])?filters[key].join(','):filters[key]);
  if(cursor)search.set('cursor',cursor);
  return '/intelligence/geo/events'+(search.size?'?'+search:'');
}
export function createIntelligenceGeoSession({api,onChange=()=>{},available=()=>true,visitStorage=null}={}){
  const state={sources:[],runs:[],events:[],detail:null,relations:null,coverage:null,nextCursor:null,filters:{bbox:'',from:'',to:'',category:'',sourceId:'',query:'',asOf:'',order:'source',verification:''},feedView:'all',snapshotAt:null,hiddenCategories:[],busy:false,error:null,notice:null,budget:{requests:0,bytes:0,stopped:false},lastReceipt:null};
  const collectKeys=new Map();let closed=false,revision=0,controller=null,active=null;
  let visitScope=null,previousVisit=null,homeReadAt=0;
  state.desk=null;state.deskView='priorities';
  const emit=()=>{if(!closed)onChange(state);};
  async function perform(operation,needed=1,timeoutMs=INTELLIGENCE_GEO_UI_LIMITS.timeoutMs){
    if(closed)return;
    if(active)return active;
    if(!available()){state.notice='Lecture en pause. Revenez sur cette page en ligne, puis actualisez.';emit();return;}
    if(state.budget.stopped||state.budget.requests+needed>INTELLIGENCE_GEO_UI_LIMITS.requests){state.error='Budget de cette ouverture atteint. Rouvrez Intelligence pour reprendre.';emit();return;}
    const own=++revision;state.busy=true;state.error=null;state.notice=null;controller=new AbortController();emit();
    const signal=AbortSignal.any([controller.signal,AbortSignal.timeout(timeoutMs)]);
    const ensure=()=>{if(closed||own!==revision||signal.aborted||!available())throw new DOMException('Lecture interrompue','AbortError');};
    let writePending=false;
    async function read(path,options={}){
      ensure();
      if(state.budget.requests>=INTELLIGENCE_GEO_UI_LIMITS.requests||state.budget.stopped)throw new Error('Budget de cette ouverture atteint. Rouvrez Intelligence pour reprendre.');
      state.budget.requests++;if(options.method&&options.method!=='GET')writePending=true;
      const data=await api(path,{...options,signal});writePending=false;
      const bytes=new TextEncoder().encode(JSON.stringify(data)).byteLength;state.budget.bytes+=bytes;
      if(bytes>INTELLIGENCE_GEO_UI_LIMITS.responseBytes||state.budget.bytes>INTELLIGENCE_GEO_UI_LIMITS.totalBytes){state.budget.stopped=true;throw new Error('Réponse trop volumineuse. La lecture est arrêtée.');}
      ensure();return data;
    }
    const task=(async()=>{try{await operation(read);}
      catch(error){if(closed||own!==revision)return;if(error?.status===402||error?.status===429||error?.status>=500)state.budget.stopped=true;
        state.error=writePending?'La demande peut avoir été enregistrée. Consultez le registre avant de la relancer ; aucune relance automatique.':error?.name==='AbortError'?'Lecture interrompue. Actualisez pour reprendre.':error?.name==='TimeoutError'?'Le délai de lecture est dépassé. Actualisez pour reprendre.':error?.message||'Lecture indisponible.';
      }finally{if(!closed&&own===revision){controller=null;state.busy=false;emit();}}})();
    active=task;try{return await task;}finally{if(active===task)active=null;}
  }
  async function sources(read){const data=await read('/intelligence/geo/sources');state.sources=list(data.sources);state.background=data.background;state.runs=list(data.runs).slice(0,20);}
  async function briefing(read,asOf=''){
    state.desk=null;
    const data=await read('/intelligence/network/briefing'+(asOf?'?asOf='+encodeURIComponent(asOf):''));
    if(!Array.isArray(data.items)||!Number.isFinite(Date.parse(data.snapshotAt)))return;
    const checkpoint=data.snapshotAt;
    state.previousVisit=null;state.visitStatus='unavailable';
    if(!asOf&&visitStorage&&/^[a-f0-9]{64}$/.test(data.visitScope)){
      const key='polylolz:briefing:visit:'+data.visitScope;
      try{
        const stored=visitStorage.getItem(key);
        if(visitScope!==key){
          visitScope=key;
          previousVisit=Number.isFinite(Date.parse(stored))&&Date.parse(stored)<=Date.parse(checkpoint)?stored:null;
        }
        state.previousVisit=previousVisit;
        if(!Number.isFinite(Date.parse(stored))||afterVisit(checkpoint,stored))visitStorage.setItem(key,checkpoint);
        state.visitStatus='ready';
      }catch{state.previousVisit=null;}
    }
    state.desk=data;
  }
  async function loadHome(read){
    await sources(read);await events(read);await briefing(read,state.filters.asOf);
    if(state.desk)homeReadAt=Date.now();
  }
  async function events(read,filters=state.filters,cursor=null){
    const data=await read(filtersPath(filters,cursor));
    const items=list(data.items).slice(0,200);
    const joined=cursor?[...state.events,...items]:items;
    state.events=[...new Map(joined.filter(event=>event&&id(event.id)).map(event=>[event.id,event])).values()].slice(0,INTELLIGENCE_GEO_UI_LIMITS.retainedEvents);
    state.filters={...filters};state.coverage=data.coverage||null;state.snapshotAt=data.snapshotAt||null;
    if(!cursor){state.detail=null;state.detailAsOf=null;state.relations=null;}
    state.nextCursor=state.events.length>=INTELLIGENCE_GEO_UI_LIMITS.retainedEvents?null:data.nextCursor||null;
    if(state.events.length>=INTELLIGENCE_GEO_UI_LIMITS.retainedEvents)state.notice='Limite de 1 000 événements chargés. Affinez la période ou la zone.';
  }
  function collect(sourceId,requestId){
    return perform(async read=>{
      const receipt=await read('/intelligence/geo/collect',{method:'POST',body:{sourceId,requestId}});
      state.lastReceipt=receipt;if(receipt.status!=='running')collectKeys.delete(sourceId);
      state.notice=`${label(receipt.status)} : ${receipt.newCount??0} version(s) nouvelle(s), ${receipt.knownCount??0} déjà connu(s). ${receipt.reason||''}`;
      await loadHome(read);
    },4,INTELLIGENCE_GEO_UI_LIMITS.collectionTimeoutMs);
  }
  return {
    state:()=>state,
    open(){
      if(!closed&&available()&&state.desk&&!state.error&&!state.budget.stopped&&Date.now()-homeReadAt<60000){
        state.notice=null;emit();return;
      }
      return perform(loadHome,3);
    },
    refresh:()=>perform(loadHome,3),
    filter(values={}){
      const next={...state.filters,...values};next.query=String(next.query||'').trim().slice(0,180);
      if(!validDate(next.from)||!validDate(next.to)||!validDate(next.asOf)||next.from&&next.to&&Date.parse(next.from)>Date.parse(next.to)){state.error='Choisissez une période valide.';emit();return;}
      if(next.bbox){
        const box=Array.isArray(next.bbox)?next.bbox:String(next.bbox).split(',').map(Number);
        if(box.length!==4||box.some(n=>!Number.isFinite(n))||Math.abs(box[0])>180||Math.abs(box[2])>180||Math.abs(box[1])>90||Math.abs(box[3])>90||box[1]>box[3]){state.error='La zone géographique est invalide.';emit();return;}
        next.bbox=box.join(',');
      }
      const changeClock=next.asOf!==state.filters.asOf;
      return perform(async read=>{await events(read,next);if(changeClock)await briefing(read,next.asOf);},changeClock?2:1);
    },
    more(){if(!state.nextCursor||state.events.length>=INTELLIGENCE_GEO_UI_LIMITS.retainedEvents)return;return perform(read=>events(read,state.filters,state.nextCursor));},
    select(eventId,asOf='',versionId){
      if(!id(eventId)||!validDate(asOf)||(versionId!==undefined&&!/^[a-f0-9]{64}$/.test(versionId)))return;
      const params=new URLSearchParams();if(asOf)params.set('asOf',asOf);if(versionId)params.set('versionId',versionId);
      if(state.detail){state.detail=null;state.detailAsOf=null;state.relations=null;emit();}
      return perform(async read=>{
        const detail=await read('/intelligence/geo/events/'+encodeURIComponent(eventId)+(params.size?'?'+params:''));
        if(detail.event?.id!==eventId||(versionId&&detail.event.versionId!==versionId))throw new Error('La version demandée est indisponible.');
        state.detail=detail;state.detailAsOf=asOf;
      });
    },
    inspectRelations(){
      const selected=state.detail?.event;
      if(!selected||state.relations||!id(selected.id)||!id(selected.versionId))return;
      return perform(async read=>{
        const params=new URLSearchParams({eventId:selected.id,versionId:selected.versionId,
          asOf:state.detailAsOf||selected.observedAt});
        const graph=await read('/intelligence/network/graph?'+params);
        if(graph.event?.id!==selected.id||graph.event?.versionId!==selected.versionId)throw Error('Recoupements indisponibles pour cette version.');
        if(state.detail?.event!==selected)return;
        state.relations={items:list(graph.related).slice(0,8),partial:graph.scanTruncated||list(graph.related).length>8};
      });
    },
    collect(sourceId){
      const source=state.sources.find(source=>source.id===sourceId);
      if(!source||source.enabled!==true||source.operational===false)return;
      if(state.runs.some(run=>run.sourceId===sourceId&&run.status==='running')){state.notice='Une collecte est déjà enregistrée. Consultez le journal et reprenez la même demande après son échéance.';emit();return;}
      if(!collectKeys.has(sourceId))collectKeys.set(sourceId,crypto.randomUUID());
      return collect(sourceId,collectKeys.get(sourceId));
    },
    resume(runId){const run=state.runs.find(run=>run.id===runId&&run.status==='running'),source=state.sources.find(source=>source.id===run?.sourceId);if(!run||!source||source.enabled!==true||source.operational===false||!Number.isFinite(Date.parse(run.leaseUntil))||Date.parse(run.leaseUntil)>Date.now())return;collectKeys.set(run.sourceId,run.id);return collect(run.sourceId,run.id);},
    setSourceEnabled(sourceId,enabled){if(!state.sources.some(source=>source.id===sourceId))return;return perform(async read=>{await read('/intelligence/geo/sources/'+encodeURIComponent(sourceId),{method:'POST',body:{enabled:Boolean(enabled)}});await sources(read);state.notice=enabled?'Source activée.':'Source désactivée. Les événements conservés restent consultables.';},2);},
    clearDetail(){state.detail=null;state.detailAsOf=null;state.relations=null;emit();},
    showDesk(view){if(['priorities','unseen','watching'].includes(view)){state.deskView=view;emit();}},
    showFeed(view){if(feedTabs.some(([key])=>key===view)){state.feedView=view;emit();}},
    toggleCategory(category){state.hiddenCategories=state.hiddenCategories.includes(category)?state.hiddenCategories.filter(value=>value!==category):[...state.hiddenCategories,category];emit();},
    pause(){if(closed)return;revision++;controller?.abort();controller=null;state.busy=false;state.notice='Lecture en pause. Aucune actualisation automatique.';emit();},
    dispose(){if(closed)return;closed=true;revision++;controller?.abort();controller=null;collectKeys.clear();state.sources=[];state.runs=[];state.events=[];state.detail=null;state.relations=null;state.desk=null;state.previousVisit=null;}
  };
}
const freshnessLabel=value=>({recent:'À jour',unknown:'Aucun passage confirmé',stale:'En retard',disabled:'Désactivée',unavailable:'Indisponible',never:'Aucun passage',manual:'Sur demande'}[value]||'À vérifier');
function sourceMarkup(source,busy,runs=[]){
  const pending=runs.some(run=>run.sourceId===source.id&&run.status==='running');
  const unavailable=source.operational===false;
  return `<article class="geo-source"><div class="geo-source-title"><strong>${esc(source.label||source.id)}</strong><span class="geo-chip ${unavailable||source.error?'warning':''}">${esc(unavailable?'Accès indisponible':label(source.status||'idle'))}</span></div><p class="geo-muted">${esc(label(source.category))} · ${esc(source.coverage||'Couverture non renseignée')}</p><dl class="geo-dates"><div><dt>Dernier succès</dt><dd>${esc(stamp(source.lastSuccessAt))}</dd></div><div><dt>Dernier ajout</dt><dd>${esc(stamp(source.lastNewAt))}</dd></div><div><dt>État de la veille</dt><dd>${esc(freshnessLabel(source.freshness?.status))}</dd></div><div><dt>Prochain passage prévu</dt><dd>${esc(stamp(source.freshness?.nextScheduledAt))}</dd></div><div><dt>Dernière tentative</dt><dd>${esc(stamp(source.lastAttemptAt))}</dd></div><div><dt>Cadence de la source</dt><dd>${esc(source.updateFrequency||'Non renseignée')}</dd></div><div><dt>Latence du collecteur</dt><dd>${Number.isFinite(source.latencyMs)?esc(source.latencyMs)+' ms':'Non mesurée'}</dd></div></dl><p class="geo-muted">Quota : ${esc(detailText(source.quota))}</p><p class="geo-muted">Dernier passage : ${esc(source.newCount??0)} version(s) nouvelle(s) · ${esc(source.knownCount??0)} déjà connu(s)</p>${source.error||source.unavailableReason?`<p class="geo-warning">${esc(source.error||source.unavailableReason)}</p>`:''}<div class="geo-source-actions"><button type="button" class="button" data-geo-source-toggle="${esc(source.id)}" data-enabled="${source.enabled===true?'false':'true'}"${busy?' disabled':''}>${source.enabled===true?'Désactiver':'Activer'}</button><button type="button" class="button primary" data-geo-collect="${esc(source.id)}"${busy||source.enabled!==true||unavailable||pending?' disabled':''}>${pending?'Collecte enregistrée':'Recharger l’exemple'}</button></div><details><summary>Accès, droits et limites</summary><p>${esc(source.accessMethod||'Non renseigné')}</p><p>${esc(detailText(source.rights))}</p><p>${esc(source.commercialRestrictions||'Droits commerciaux à vérifier auprès du fournisseur.')}</p><p>${esc(source.precision||'Précision non renseignée')}</p>${externalLink(source.endpoint,'Endpoint du fournisseur')} · ${externalLink(source.rightsUrl,'Conditions et droits')}</details></article>`;
}
function layerMarkup(state){
  const categories=[...new Set(state.events.map(event=>event.category).filter(Boolean))];
  return `<div class="geo-section-title"><h2>Couches</h2><span class="geo-chip">${categories.length}</span></div><p class="geo-muted">Catégories présentes dans la sélection chargée.</p><div class="geo-layers">${categories.map(category=>`<button type="button" data-geo-layer="${esc(category)}" class="geo-layer" aria-pressed="${!state.hiddenCategories.includes(category)}"><span class="geo-layer-dot geo-tone-${colors.indexOf(colorFor(category))}"></span><span>${esc(label(category))}</span><strong>${state.events.filter(event=>event.category===category).length}</strong></button>`).join('')||'<p class="geo-empty">Aucune couche dans la sélection chargée.</p>'}</div>`;
}
function publicClock(event, asOf) {
  const cutoff=Date.parse(asOf);
  const clocks=[[event.updatedAt,'Révision source'],[event.publishedAt,'Publication'],[event.observationDay?null:event.occurredAt,'Événement']];
  return clocks.filter(([at])=>Number.isFinite(Date.parse(at))&&(!Number.isFinite(cutoff)||Date.parse(at)<=cutoff))
    .sort(([a],[b])=>Date.parse(b)-Date.parse(a))[0]||[null,'Heure source inconnue'];
}
function currentEvents(state){
  return state.events.filter(event=>!state.hiddenCategories.includes(event.category));
}
export function feedEvents(state){
  const snapshot=Date.parse(state.snapshotAt);
  return currentEvents(state).filter(event=>{
    if(state.feedView==='revisions')return Boolean(event.previousVersionId);
    if(state.feedView==='alerts')return event.verification==='reported_alert';
    if(state.feedView!=='recent'&&state.feedView!=='received')return true;
    const date=Date.parse(state.feedView==='recent'?publicClock(event,state.snapshotAt)[0]:event.observedAt);
    return date<=snapshot&&date>snapshot-86400000;
  });
}
export function geoBriefing(state){
  const events=currentEvents(state),reference=Date.parse(state.snapshotAt);
  const changes=events.filter(event=>event.previousVersionId);
  const dated=events.map(event=>({event,at:publicClock(event,state.snapshotAt)[0]})).filter(item=>item.at);
  const lastDay=dated.filter(item=>Number.isFinite(reference)&&reference-Date.parse(item.at)<=86400000);
  const seen=new Set(),headlines=[];
  for(const {event,at} of lastDay.sort((a,b)=>Date.parse(b.at)-Date.parse(a.at))){
    if(seen.has(event.sourceId))continue;
    seen.add(event.sourceId);headlines.push({event,at});if(headlines.length===4)break;
  }
  return {events,changes,lastDay,headlines,undated:events.length-dated.length};
}
const investigationAngles={
  context:'Explique le contexte de cette observation et retrouve les publications officielles qui la documentent.',
  chronology:'Reconstitue la chronologie et distingue les faits, les publications et les corrections.',
  contradictions:'Recherche les contradictions et compare les hypothèses avec des sources indépendantes.',
  outlook:'Identifie les acteurs concernés et les prochaines évolutions observables qui changeraient l’analyse.'
};
const deskTabs=[['priorities','À examiner'],['unseen','Depuis ma dernière visite'],['watching','Mes suivis']];
function deskMarkup(state,compact){
  const desk=state.desk,view=state.deskView,asOf=state.filters.asOf;
  const tabs=deskTabs.filter(([key])=>!asOf||key!=='unseen');
  const active=tabs.some(([key])=>key===view)?view:'priorities';
  const watches=list(desk?.watches).filter(w=>!w.stopped);
  const observed=list(desk?.items);
  const items=observed.filter(item=>{
    if(active==='watching')return list(item.watchIds).some(id=>watches.some(watch=>watch.id===id));
    if(active==='unseen')return state.previousVisit&&afterVisit(item.observedAt,state.previousVisit);
    return true;
  });
  const card=(item,index)=>{
    const source=state.sources.find(s=>s.id===item.sourceId)?.label||item.sourceId;
    const related=list(item.references).length;
    return `<article class="geo-story ${index===0?'geo-lead':''}"><div class="geo-story-byline"><span class="geo-indicator" aria-hidden="true"></span>${esc(source)}<span>${esc(label(item.category))}</span></div>
      <button type="button" class="geo-story-title" data-geo-signal="${esc(item.id)}" data-seen="${esc(item.observedAt)}"${state.busy?' disabled':''}>${esc(item.title)}</button>
      ${item.area?`<span class="geo-story-area">${esc(item.area)}</span>`:''}<p>${esc(item.reason)}</p><div class="geo-story-foot">${item.activeAtSnapshot===false?'Hors de la période annoncée · ':''}Reçu le ${esc(stamp(item.observedAt))}${related?' · '+related+' référence'+(related>1?'s':'')+' liée'+(related>1?'s':''):''}</div></article>`;
  };
  const featured=[],titles=new Set();
  for(const item of items){
    if(titles.has(item.title))continue;
    featured.push(item);titles.add(item.title);if(featured.length===(compact?1:3))break;
  }
  const others=items.filter(item=>!featured.includes(item));
  const empty=active==='unseen'&&state.visitStatus==='unavailable'?'Le repère de visite est indisponible sur ce navigateur.':active==='unseen'&&!state.previousVisit?'La première consultation sur ce navigateur sert de repère pour votre prochaine visite.':active==='watching'&&!watches.length?'Choisissez un thème ou une zone pour retrouver ici les changements qui vous concernent.':'Aucun changement significatif dans cette sélection.';
  const recent=active==='priorities'&&desk&&!items.length?geoBriefing(state).headlines.slice(0,3):[];
  return `<div class="geo-desk-bar"><div class="geo-desk-tabs" role="group" aria-label="Priorités de veille">${tabs.map(([key,name])=>`<button type="button" aria-pressed="${key===active}" data-geo-desk-view="${key}">${esc(name)}</button>`).join('')}</div><span class="geo-desk-date">${asOf?'Archives · ':''}${desk?'Arrêté au '+esc(stamp(desk.snapshotAt)):'Synthèse mondiale'}</span></div>
    ${active==='watching'?`<p class="geo-desk-note">${watches.map(w=>esc(w.label)).join(' · ')} <button type="button" class="geo-inline" data-geo-workspace="alerts">Gérer les suivis</button></p>`:''}
    ${active==='unseen'&&state.previousVisit?`<p class="geo-desk-note">Versions reçues depuis le ${esc(stamp(state.previousVisit))} sur ce navigateur.</p>`:''}
    ${items.length?`<div class="geo-stories">${featured.map(card).join('')}</div>${others.length?`<details class="geo-more-stories"><summary>${others.length} autres changements</summary><div class="geo-stories">${others.map((item,n)=>card(item,n+3)).join('')}</div></details>`:''}`:`<p class="geo-desk-empty">${desk?esc(empty):state.busy?'Lecture des changements…':'Synthèse indisponible. Les observations chargées restent consultables ci-dessous.'}</p>`}
    ${recent.length?`<h2 class="geo-latest-title">Activité des sources sur 24 h</h2><div class="geo-stories">${recent.map(({event,at},index)=>card({...event,reason:publicClock(event,state.snapshotAt)[1]+' · '+stamp(at)},index)).join('')}</div>`:''}
    ${desk?.coverage?`<small class="geo-desk-scope">${esc(desk.coverage.examined)} versions examinées${desk.coverage.truncated?' · Sélection partielle':''}.</small>`:''}`;
}
function listMarkup(state){
  const events=feedEvents(state);
  const scope=[state.filters.bbox?'Zone cartographique filtrée':'Monde',state.filters.from||state.filters.to?`Du ${stamp(state.filters.from)} au ${stamp(state.filters.to)}`:'',state.filters.asOf?`Connu au ${stamp(state.filters.asOf)}`:''].filter(Boolean).join(' · ');
  return `<div class="geo-section-title"><h2>Fil des observations</h2><span class="geo-chip">${events.length}</span></div>
    <div class="geo-feed-tabs" role="group" aria-label="Carte et fil des observations">${feedTabs.map(([key,name])=>`<button type="button" data-geo-feed="${key}" aria-pressed="${state.feedView===key}">${name}</button>`).join('')}</div>
    <p class="geo-muted" data-geo-loaded-scope>${esc(scope)} · ${state.filters.order==='received'?'Par réception dans Polylolz':'Par date source ou période de référence'}</p>
    ${state.feedView==='recent'?'<p class="geo-muted">Heure de l’événement, de sa publication ou de sa révision fournie par la source.</p>':state.feedView==='received'?'<p class="geo-muted">Publications reçues dans la dernière journée, avec leur date d’origine.</p>':''}
    <div class="geo-event-list">${events.map(event=>{
      const [at,kind]=publicClock(event,state.snapshotAt),source=state.sources.find(s=>s.id===event.sourceId);
      return `<button type="button" class="geo-event${state.detail?.event?.id===event.id?' selected':''}" data-geo-event="${esc(event.id)}"${state.busy?' disabled':''}><span class="geo-event-source"><i class="geo-layer-dot geo-tone-${colors.indexOf(colorFor(event.category))}"></i>${esc(source?.label||event.sourceId)}${event.previousVersionId?' · Version modifiée':''}</span><strong>${esc(event.title)}</strong><span>${esc(at?kind+' · '+stamp(at):event.publicationDay?'Publication · '+stamp(event.publicationDay):event.observationDay?'Événement · '+stamp(event.observationDay):event.referencePeriod?'Période de référence · '+event.referencePeriod:kind)}</span><small>Reçu le ${esc(stamp(event.observedAt))} · ${esc(label(event.spatialPrecision))}</small></button>`;
    }).join('')||'<p class="geo-empty">Aucune observation de ce type dans la sélection chargée.</p>'}</div>
    ${state.nextCursor?`<button class="button geo-more" type="button" data-geo-more${state.busy?' disabled':''}>Charger la page suivante</button>`:''}
    <p class="geo-coverage">${esc(state.coverage?.reason||'Couverture en cours de lecture.')}${state.coverage?` ${esc(state.coverage.matchedCount??'?')} événements correspondants sur ${esc(state.coverage.totalRetained??'?')} conservés.`:''}</p>`;
}
function sourceStrip(state){
  const sources=state.sources.filter(source=>source.enabled&&source.operational&&source.freshness?.nextScheduledAt).slice(0,7);
  if(!sources.length)return '';
  return sources.map(source=>{
    const status=source.status==='degraded'?'Dernière tentative en échec':freshnessLabel(source.freshness?.status);
    const name=source.label?.split(' · ')[0]||source.id;
    return `<li><strong>${esc(name)}</strong><span>${esc(status)}</span><time>${esc(stamp(source.lastSuccessAt))}</time></li>`;
  }).join('');
}
function inlineRelations(state){
  if(!state.detail?.event)return '';
  const records=state.relations;
  return `<section class="geo-inline-relations" aria-label="Recoupements de cette version">
    <h3>Recoupements</h3>
    ${!records?`<button class="button" type="button" data-geo-inspect${state.busy?' disabled':''}>Examiner les observations liées</button>`:
      `<ul>${records.items.filter(row=>row&&id(row.id)&&id(row.versionId)&&row.reason).map(row=>`<li>
        <small>${row.reason.kind==='official_reference'?'Lien documenté par l’émetteur':'Rapprochement à vérifier'}</small>
        <button type="button" class="geo-history-version" data-geo-version="${esc(state.detailAsOf||state.detail.event.observedAt)}" data-geo-version-event="${esc(row.id)}" data-geo-version-id="${esc(row.versionId)}">${esc(row.title)}</button>
        <p>${relationReason(row.reason)}</p>${externalLink(row.sourceUrl,'Consulter la publication liée')}</li>`).join('')||'<li>Aucun rapprochement dans les observations examinées.</li>'}</ul>
        ${records.partial?'<p class="geo-muted">Sélection partielle. Ouvrez le graphe pour consulter les autres liens trouvés.</p>':''}`}
  </section>`;
}
function briefingMarkup(state){
  const {events,changes,lastDay,headlines,undated}=geoBriefing(state);
  return `<div class="geo-detail-content geo-digest"><h2>Point de situation</h2><p class="geo-muted">${state.snapshotAt?'Données connues le '+esc(stamp(state.snapshotAt)):'En attente d’un instantané horodaté'}</p>
    <dl class="geo-brief-stats"><div><dt>Activité source sur 24 h</dt><dd>${lastDay.length}</dd></div><div><dt>Versions modifiées</dt><dd>${changes.length}</dd></div></dl>
    <p class="geo-muted">Sur ${events.length} observations chargées, dont ${undated} sans horaire source exploitable.</p>
    <h3>Dernières nouvelles par source</h3>
    ${headlines.map(({event,at})=>`<button type="button" data-geo-headline="${esc(event.id)}" class="geo-headline"><small>${esc(label(event.category))} · ${esc(stamp(at))}</small><strong>${esc(event.title)}</strong></button>`).join('')||'<p class="geo-muted">Aucune observation horodatée dans les dernières 24 heures de cet instantané.</p>'}
    <h3>Couverture des sources</h3><ul class="geo-health">${state.sources.map(s=>`<li><strong>${esc(s.label||s.id)}</strong><span>${esc(freshnessLabel(s.freshness?.status))}</span></li>`).join('')}</ul></div>`;
}
function changeMarkup(value){
  if(!value.event.previousVersionId)return '';
  const fields={title:'Titre',summary:'Résumé',occurredAt:'Date de l’événement',publishedAt:'Publication',updatedAt:'Révision source',geometry:'Emprise',sourceUrl:'Adresse de la preuve',status:'État',severity:'Sévérité',certainty:'Certitude',urgency:'Urgence',endsAt:'Fin',magnitude:'Magnitude',depthKm:'Profondeur',value:'Valeur',unit:'Unité',period:'Période'};
  return `<section class="geo-revisions"><h3>Changements depuis la version précédente</h3>${list(value.changes).length?list(value.changes).map(c=>`<p><strong>${esc(fields[c.field]||c.field)}</strong><del>${esc(c.before||'Non renseigné')}</del><ins>${esc(c.after||'Non renseigné')}</ins></p>`).join(''):'<p class="geo-muted">Une nouvelle version a été enregistrée. Le détail des champs comparables est indisponible.</p>'}</section>`;
}
function observationDetailsMarkup(event){
  const fields={series:'Série',period:'Période de référence',value:'Valeur',unit:'Unité',region:'Territoire',method:'Méthode',magnitude:'Magnitude',depthKm:'Profondeur (km)',cloudCover:'Couverture nuageuse (%)',area:'Zone annoncée',event:'Type d’avertissement',severity:'Sévérité publiée',certainty:'Certitude publiée',urgency:'Urgence publiée',status:'État publié',expiresAt:'Expiration',endsAt:'Fin publiée',datePrecision:'Précision temporelle'};
  const values={reported:'Publié par la source',ended:'Terminé selon la date publiée',cancelled:'Annulé par la source',as_provided:'Selon la source',may_be_day_only:'La date peut être précise au jour seulement'};
  const details=event.details||{};
  const items=Object.entries(fields).filter(([key])=>details[key]!==null&&details[key]!==undefined&&['string','number','boolean'].includes(typeof details[key]));
  return items.length?`<dl class="geo-dates">${items.map(([key,name])=>`<div><dt>${esc(name)}</dt><dd>${esc(key.endsWith('At')?stamp(details[key]):values[details[key]]||String(details[key]).slice(0,600))}</dd></div>`).join('')}</dl>`:'';
}
function investigationVersion(state) {
  const event=state.detail?.event;
  if(!event||!/^([a-f0-9]{64})$/.test(event.versionId)||!Number.isFinite(Date.parse(event.observedAt)))return null;
  return {kind:'geo',id:event.versionId,eventId:event.id,seenAt:event.observedAt,asOf:state.detailAsOf||event.observedAt,
    title:event.title,summary:event.summary,source:state.detail.source?.label||event.sourceId,url:event.sourceUrl};
}
function detailMarkup(state){
  const value=state.detail,event=value?.event;
  if(!event)return briefingMarkup(state);
  const source=value.source||state.sources.find(source=>source.id===event.sourceId);
  const geometry=geoGeometry(event);
  return `<div class="geo-detail-content"><button class="geo-back" type="button" data-geo-back>← Point de situation</button><span class="geo-eyebrow">ÉVÉNEMENT · ${esc(label(event.category))}</span><h2>${esc(event.title)}</h2><div class="geo-detail-badges"><span class="geo-chip">${esc(label(event.verification))}</span><span class="geo-chip">${esc(label(event.spatialPrecision))}</span></div><p class="geo-summary">${esc(event.summary||'Résumé indisponible. Consultez la publication originale.')}</p>${observationDetailsMarkup(event)}${changeMarkup(value)}<button type="button" class="button" data-geo-network="${esc(event.id)}">Explorer les relations</button>${investigationVersion(state)?`<div class="geo-ask"><label>Angle de l’enquête de démonstration<select data-geo-angle><option value="context">Contexte et sources officielles</option><option value="chronology">Chronologie des faits</option><option value="contradictions">Contradictions et hypothèses</option><option value="outlook">Acteurs et signaux à surveiller</option></select></label><button type="button" class="button primary" data-geo-research>Joindre cette version à une enquête</button></div>`:''}${!geometry?'<p class="geo-warning">La source ne fournit pas de géométrie suffisamment précise pour afficher une épingle. L’événement reste consultable dans ce flux.</p>':geometry.type==='BBox'?'<p class="geo-muted">Le rectangle représente l’emprise fournie par la source, pas le lieu exact d’un incident.</p>':''}<dl class="geo-dates"><div><dt>Date de l’événement</dt><dd>${esc(stamp(event.observationDay||event.occurredAt))}</dd></div><div><dt>Publication source</dt><dd>${esc(stamp(event.publishedAt||event.publicationDay))}</dd></div><div><dt>Mise à jour source</dt><dd>${esc(stamp(event.updatedAt))}</dd></div><div><dt>Première découverte</dt><dd>${esc(stamp(event.firstSeenAt))}</dd></div><div><dt>Version collectée</dt><dd>${esc(stamp(event.observedAt))}</dd></div><div><dt>Dernière vérification de cette version</dt><dd>${event.lastVerifiedAt?esc(stamp(event.lastVerifiedAt)):'Heure exacte inconnue. Présence attestée le '+esc(stamp(event.verifiedAtLeastAt||event.observedAt))}</dd></div><div><dt>Fournisseur</dt><dd>${esc(source?.label||event.sourceId)}</dd></div></dl><p>${externalLink(event.sourceUrl,'Ouvrir la source originale')}</p><p class="geo-muted">La présence d’une source institutionnelle décrit la provenance. Elle ne confirme pas automatiquement toute interprétation de cet événement.</p>${event.category==='thermal'||event.category==='thermal_anomaly'||event.category==='wildfire'?'<p class="geo-warning">Une anomalie thermique ne démontre ni frappe ni explosion.</p>':''}<div class="geo-detail-actions">${geometry?'<button class="button" type="button" data-geo-focus>Situer sur la carte</button>':''}${list(value.topicLinks).filter(link=>id(link.topicId||link.id)).map(link=>`<button class="button" type="button" data-geo-topic="${esc(link.topicId||link.id)}">Dossier : ${esc(link.title||'Intelligence')}</button>`).join('')}${list(value.marketLinks).filter(link=>/^\d{1,32}$/.test(link.marketId)).map(link=>`<button class="button" type="button" data-geo-market="${esc(link.marketId)}">Ouvrir le marché et Agent de démonstration</button>`).join('')}</div>${inlineRelations(state)}<details open class="geo-history"><summary>Versions enregistrées (${list(value.history).length})</summary><p class="geo-muted">Chaque lecture historique conserve la connaissance acquise à cette date.</p>${list(value.history).slice(0,20).map(version=>`<button class="geo-history-version" type="button" data-geo-version="${esc(version.observedAt||'')}" data-geo-version-event="${esc(event.id)}" data-geo-version-id="${esc(version.versionId)}"${state.busy?' disabled':''}>${esc(stamp(version.observedAt))}${version.previousVersionId?' · Correction enregistrée':' · Première version'}${version.versionId===event.versionId?' · Affichée':''}</button>`).join('')||'<p class="geo-muted">Historique indisponible.</p>'}</details></div>`;
}
function scheduleMarkup(background,sources){
  if(!background?.lastCheckpointAt)return '<p>Aucun passage planifié enregistré.</p>';
  const missing=list(background.slots).filter(slot=>['missed','blocked','failed','interrupted'].includes(slot.status));
  const slotStatus={missed:'manqué',blocked:'bloqué',failed:'en échec',interrupted:'interrompu'};
  return `<p>Dernier passage planifié enregistré le ${esc(stamp(background.lastCheckpointAt))}. ${esc(background.reason||'')}</p>${missing.length?`<details><summary>${missing.length} passage(s) en retard ou incomplets</summary><ul>${missing.map(slot=>`<li>${esc(stamp(slot.scheduledAt))} · ${esc(sources.find(s=>s.id===slot.sourceId)?.label||slot.sourceId)} · ${esc(slotStatus[slot.status])}</li>`).join('')}</ul></details>`:''}`;
}
function receiptMarkup(state){
  const receipts=state.lastReceipt&&!state.runs.some(run=>run.id===state.lastReceipt.id)?[state.lastReceipt,...state.runs]:state.runs;
  return `<h2>Journal des collectes</h2>${scheduleMarkup(state.background,state.sources)}${receipts.length?`<ul class="geo-run-list">${receipts.slice(0,20).map(run=>{
    const source=state.sources.find(source=>source.id===run.sourceId),resumable=run.status==='running'&&Number.isFinite(Date.parse(run.leaseUntil))&&Date.parse(run.leaseUntil)<=Date.now();
    return `<li><strong>${esc(source?.label||run.sourceId)} · ${esc(label(run.status))}</strong><span>${esc(stamp(run.completedAt||run.startedAt||run.createdAt))}</span><span>${esc(run.newCount??0)} version(s) nouvelle(s), ${esc(run.knownCount??0)} déjà connu(s) · ${esc(run.receivedBytes??0)} octets reçus${Number.isFinite(run.latencyMs)?' · '+esc(run.latencyMs)+' ms':''}</span>${run.reason?`<p class="geo-warning">${esc(run.reason)}</p>`:''}${run.status==='running'?`<p class="geo-muted">Échéance de la réservation : ${esc(stamp(run.leaseUntil))}. Une reprise conserve l’identité de cette demande.</p>${resumable?`<button type="button" class="button" data-geo-resume="${esc(run.id)}"${state.busy||source?.enabled!==true||source?.operational===false?' disabled':''}>Reprendre cette collecte</button>`:'<p class="geo-muted">Actualisez le registre après cette échéance pour vérifier si une reprise est nécessaire.</p>'}`:''}</li>`;
  }).join('')}</ul>`:'<p class="geo-empty">Aucune collecte enregistrée. La navigation ne lance pas les fournisseurs.</p>'}`;
}
export function intelligenceGeoMarkup(state){
  return `<div class="geo-page">
    <header class="geo-header"><div><h1>Veille mondiale</h1><p data-geo-home-status>Ouverture du registre des sources…</p></div><form class="geo-global-search" data-geo-search><label>Recherche dans tous les corpus<input type="search" name="query" required minlength="2" maxlength="120" placeholder="Document, événement, institution…"></label><button class="button" type="submit">Rechercher</button></form><button class="button" type="button" data-geo-refresh${state.busy?' disabled':''}>Recharger les exemples</button><nav class="geo-jumps" aria-label="Accéder à la veille"><button type="button" data-geo-jump="map">Carte mondiale ↓</button><button type="button" data-geo-jump="feed">Fil des observations ↓</button><button type="button" data-geo-jump="filters">Filtres ↓</button></nav></header>
    <div data-geo-status role="status" aria-live="polite"></div>
    <ul class="geo-source-strip" data-geo-source-strip aria-label="Dernières collectes automatiques"></ul>
    <section class="geo-desk" data-geo-desk aria-label="Changements significatifs"></section>
    <form class="geo-filters" data-geo-filter>
      <label>Rechercher dans les événements<input type="search" name="query" maxlength="180" placeholder="Lieu, publication, institution…"></label>
      <label>Source<select name="sourceId" data-geo-source-filter><option value="">Toutes les sources</option></select></label>
      <label>Catégorie<select name="category" data-geo-category><option value="">Toutes les catégories</option></select></label>
      <label>Classer par<select name="order"><option value="source">Activité de la source</option><option value="received">Réception par Polylolz</option></select></label>
      <button type="submit" class="button primary">Filtrer</button>
      <details class="geo-time-advanced"><summary>Période, provenance et historique</summary><div class="geo-extra-filters"><label>Depuis (UTC)<input type="date" name="from"></label><label>Jusqu’au (UTC)<input type="date" name="to"></label>
        <label>Nature de la preuve<select name="verification"><option value="">Toutes les provenances</option><option value="institutional_observation">Observation institutionnelle</option><option value="reported_alert">Alerte publiée</option><option value="attributed_statement">Déclaration attribuée</option><option value="satellite_metadata">Métadonnées satellite</option><option value="unverified_report">Signalement à vérifier</option></select></label>
        <label>Connaissance avant le (UTC)<input type="datetime-local" name="asOf" step="0.001"></label></div></details>
    </form>
    <div class="geo-workspace"><section class="geo-events" data-geo-events aria-label="Fil des observations"></section>
      <section class="geo-map-panel" aria-label="Explorateur cartographique"><div class="geo-map-toolbar"><div class="geo-regions" role="group" aria-label="Régions cartographiques">${mapRegions.map(([key,name])=>`<button type="button" data-geo-region="${key}" class="geo-region">${name}</button>`).join('')}</div><button type="button" class="button" data-geo-zone>Charger cette zone</button></div>
      <div class="geo-map" data-geo-map aria-label="Carte mondiale interactive"></div><div class="geo-map-foot"><span data-geo-map-count>Ouverture de la carte…</span><span>Natural Earth</span></div><div class="geo-layer-panel" data-geo-layers></div></section>
      <aside class="geo-detail-panel" data-geo-detail aria-label="Détail et preuve de l’événement"></aside></div>
    <details class="geo-registry"><summary>Catalogue des sources et état des collecteurs</summary><p class="geo-muted">Heure de Paris.</p><div class="geo-source-grid" data-geo-sources></div><section class="geo-run-panel" data-geo-runs></section></details><footer class="geo-budget" data-geo-budget></footer></div>`;
}
export function mountIntelligenceGeo(root,{api,onNavigateTopic=()=>{},onNavigateMarket=()=>{},onNavigateNetwork=()=>{},onNavigateResearch=()=>{},onNavigateWorkspace=()=>{},win=window,doc=document}={}){
  let disposed=false,map=null,vendor=null,index=null,layerGroup=null,regions=null,loadedSignature='',mapViewKey=null,vendorPromise=null;
  const by=selector=>root.querySelector(selector);
  let visitStorage=null;try{visitStorage=win.localStorage;}catch{}
  const session=createIntelligenceGeoSession({api,visitStorage,available:()=>!disposed&&!doc.hidden&&win.navigator.onLine!==false,onChange:render});
  root.innerHTML=intelligenceGeoMarkup(session.state());
  function render(state){
    if(disposed)return;
    by('[data-geo-home-status]').textContent=state.coverage?`${state.coverage.totalRetained??'—'} événements conservés · ${state.sources.filter(s=>s.enabled).length} sources activées`:'Registre de veille publique';
    by('[data-geo-source-strip]').innerHTML=sourceStrip(state);
    by('[data-geo-desk]').innerHTML=deskMarkup(state,win.matchMedia('(max-width:760px)').matches);
    by('[data-geo-status]').innerHTML=`${state.busy?'<p class="geo-status">Lecture des données…</p>':''}${state.notice?`<p class="geo-status">${esc(state.notice)}</p>`:''}${state.error?`<p class="geo-error" role="alert">${esc(state.error)}</p>`:''}`;
    by('[data-geo-layers]').innerHTML=layerMarkup(state);by('[data-geo-events]').innerHTML=listMarkup(state);by('[data-geo-detail]').innerHTML=detailMarkup(state);
    by('[data-geo-sources]').innerHTML=state.sources.map(source=>sourceMarkup(source,state.busy,state.runs)).join('');by('[data-geo-runs]').innerHTML=receiptMarkup(state);
    by('[data-geo-budget]').textContent=`Carte : ${state.budget.requests} / ${INTELLIGENCE_GEO_UI_LIMITS.requests} requêtes · ${Math.ceil(state.budget.bytes/1024)} Kio JSON traités · ${state.events.length} / ${INTELLIGENCE_GEO_UI_LIMITS.retainedEvents} événements chargés. Aucun polling, aucune actualisation fournisseur automatique.`;
    const categorySelect=by('[data-geo-category]'),sourceSelect=by('[data-geo-source-filter]');
    if(doc.activeElement!==categorySelect){const current=categorySelect.value;categorySelect.innerHTML='<option value="">Toutes les catégories</option>'+[...new Set(state.sources.map(source=>source.category).filter(Boolean))].map(category=>`<option value="${esc(category)}">${esc(label(category))}</option>`).join('');categorySelect.value=current;}
    if(doc.activeElement!==sourceSelect){const current=sourceSelect.value;sourceSelect.innerHTML='<option value="">Toutes les sources</option>'+state.sources.map(source=>`<option value="${esc(source.id)}">${esc(source.label||source.id)}</option>`).join('');sourceSelect.value=current;}
    for(const button of root.querySelectorAll('[data-geo-refresh],[data-geo-zone],[data-geo-filter] button[type="submit"]'))button.disabled=state.busy;
    renderMap(state);
  }
  function renderMap(state){
    if(!map||!vendor)return;
    const visible=feedEvents(state);
    const signature=visible.map(event=>event.id+':'+event.versionId).join('|');
    if(signature!==loadedSignature){loadedSignature=signature;
      const points=visible.flatMap(event=>{const geometry=geoGeometry(event);return geometry?.type==='Point'?[{type:'Feature',geometry,properties:{eventId:event.id,category:event.category}}]:[];});
      index=new vendor.Supercluster({radius:50,maxZoom:16}).load(points);
      regions=visible.filter(event=>geoGeometry(event)?.type==='BBox');
    }
    const viewKey=signature+'|'+map.getZoom()+'|'+map.getBounds().toBBoxString();
    if(mapViewKey===viewKey)return;
    mapViewKey=viewKey;layerGroup.clearLayers();
    const bounds=map.getBounds(),west=Math.max(-180,bounds.getWest()),east=Math.min(180,bounds.getEast()),south=Math.max(-90,bounds.getSouth()),north=Math.min(90,bounds.getNorth());
    let clusters=index?.getClusters([west,south,east,north],Math.max(0,Math.floor(map.getZoom())))||[];
    const regionParts=(regions||[]).flatMap(event=>{const [w,s,e,n]=event.geometry.coordinates;return (w<=e?[[w,s,e,n]]:[[w,s,180,n],[-180,s,e,n]]).map(coordinates=>({event,coordinates}));});
    const clipped=clusters.length+regionParts.length>INTELLIGENCE_GEO_UI_LIMITS.renderedSymbols;
    clusters=clusters.slice(0,INTELLIGENCE_GEO_UI_LIMITS.renderedSymbols);
    for(const feature of clusters){
      const [lon,lat]=feature.geometry.coordinates,cluster=feature.properties.cluster;
      const count=feature.properties.point_count;
      const marker=cluster?
        vendor.L.marker([lat,lon],{title:count+' observations · zoomer',alt:count+' observations',icon:vendor.L.divIcon({className:'geo-cluster',html:String(count),iconSize:[32,32],iconAnchor:[16,16]})}):
        vendor.L.circleMarker([lat,lon],{radius:6,weight:1,color:colorFor(feature.properties.category),fillColor:colorFor(feature.properties.category),fillOpacity:.85});
      marker.on('click',()=>{if(cluster){const zoom=index.getClusterExpansionZoom(feature.properties.cluster_id);map.setView([lat,lon],Math.min(zoom,16));}else void openFeedEvent(feature.properties.eventId);});
      marker.bindTooltip(cluster?`${feature.properties.point_count} événements — cliquer pour zoomer`:'Ouvrir l’événement');marker.addTo(layerGroup);
    }
    const renderedRegions=new Set();
    for(const {event,coordinates:[w,s,e,n]} of regionParts.slice(0,Math.max(0,INTELLIGENCE_GEO_UI_LIMITS.renderedSymbols-clusters.length))){
      const region=vendor.L.rectangle([[s,w],[n,e]],{color:colorFor(event.category),weight:1,dashArray:'4 5',fillOpacity:.07});
      region.on('click',()=>void openFeedEvent(event.id));region.bindTooltip('Emprise de la source — ouvrir la preuve');region.addTo(layerGroup);region.bringToBack();renderedRegions.add(event.id);
    }
    const noGeometry=visible.filter(event=>!geoGeometry(event)).length;
    by('[data-geo-map-count]').textContent=`${clusters.length} symbole(s) et ${renderedRegions.size} zone(s) · ${noGeometry} sans géométrie exploitable${clipped?' · Rendu partiel : zoomez ou affinez les filtres.':''}`;
  }
  async function ensureMap(){
    if(map||disposed)return;
    try{
      vendor=await(vendorPromise??=import('./geo-vendor.mjs'));
      if(disposed||map)return;
      map=vendor.L.map(by('[data-geo-map]'),{preferCanvas:true,zoomControl:true,attributionControl:false,center:[12,0],zoom:1,zoomSnap:.25,minZoom:0,maxZoom:16,worldCopyJump:false,maxBounds:[[-85,-180],[85,180]]});
      map.fitBounds([[-60,-172],[75,172]],{padding:[10,10],maxZoom:2,animate:false});
      const canvas=vendor.L.canvas({padding:.2});
      vendor.L.geoJSON(vendor.worldCountries,{renderer:canvas,interactive:false,style:{color:'#465668',weight:.6,fillColor:'#27384a',fillOpacity:1}}).addTo(map);
      layerGroup=vendor.L.layerGroup().addTo(map);
      map.on('moveend',()=>{if(!disposed)renderMap(session.state());});
      loadedSignature='__unloaded';renderMap(session.state());
      map.invalidateSize();
    }catch{
      if(!disposed){by('[data-geo-map]').innerHTML='<p class="geo-error" role="alert">Le moteur cartographique est indisponible. Les événements et leurs preuves restent consultables dans la liste.</p>';by('[data-geo-map-count]').textContent='Carte indisponible · Liste et registre utilisables';}
    }
  }
  function focusEvent(){
    const event=session.state().detail?.event,geometry=geoGeometry(event);
    if(!map||!geometry)return;
    if(geometry.type==='Point')map.setView([geometry.coordinates[1],geometry.coordinates[0]],Math.max(map.getZoom(),6));
    else{const [w,s,e,n]=geometry.coordinates;map.fitBounds([[s,w],[n,e<w?e+360:e]],{maxZoom:7,padding:[20,20]});}
  }
  async function openObservation(eventId,asOf,versionId){
    await session.select(eventId,asOf,versionId);
    const event=session.state().detail?.event;
    if(disposed||event?.id!==eventId||(versionId&&event.versionId!==versionId))return;
    const heading=by('[data-geo-detail] h2');
    if(heading){heading.tabIndex=-1;heading.focus({preventScroll:true});const bounds=heading.getBoundingClientRect();if(bounds.top<0||bounds.bottom>win.innerHeight)heading.scrollIntoView({block:'center'});}
  }
  function openFeedEvent(eventId){
    const state=session.state();
    const loaded=state.events.find(item=>item.id===eventId);
    return openObservation(eventId,state.snapshotAt||state.filters.asOf,loaded?.versionId);
  }
  const onClick=event=>{
    const button=event.target.closest('[data-geo-jump],[data-geo-signal],[data-geo-workspace],[data-geo-desk-view],[data-geo-feed],[data-geo-back],[data-geo-headline],[data-geo-refresh],[data-geo-zone],[data-geo-layer],[data-geo-event],[data-geo-more],[data-geo-collect],[data-geo-resume],[data-geo-source-toggle],[data-geo-region],[data-geo-focus],[data-geo-version],[data-geo-network],[data-geo-inspect],[data-geo-research],[data-geo-topic],[data-geo-market]');
    if(!button||!root.contains(button)||button.disabled)return;
    if(button.hasAttribute('data-geo-jump')){
      const target=by({map:'[data-geo-map]',feed:'[data-geo-events]',filters:'[data-geo-filter]'}[button.dataset.geoJump]);
      if(target){target.tabIndex=0;target.focus({preventScroll:true});target.scrollIntoView({block:'start'});}
    }else if(button.hasAttribute('data-geo-workspace'))onNavigateWorkspace(button.dataset.geoWorkspace);
    else if(button.hasAttribute('data-geo-desk-view'))session.showDesk(button.dataset.geoDeskView);
    else if(button.hasAttribute('data-geo-signal'))void openObservation(button.dataset.geoSignal,button.dataset.seen);
    else if(button.hasAttribute('data-geo-feed'))session.showFeed(button.dataset.geoFeed);
    else if(button.hasAttribute('data-geo-back'))session.clearDetail();
    else if(button.hasAttribute('data-geo-headline'))void openObservation(button.dataset.geoHeadline,session.state().filters.asOf);
    else if(button.hasAttribute('data-geo-refresh'))void session.refresh();
    else if(button.hasAttribute('data-geo-layer'))session.toggleCategory(button.dataset.geoLayer);
    else if(button.hasAttribute('data-geo-event'))void openFeedEvent(button.dataset.geoEvent);
    else if(button.hasAttribute('data-geo-more'))void session.more();
    else if(button.hasAttribute('data-geo-collect'))void session.collect(button.dataset.geoCollect);
    else if(button.hasAttribute('data-geo-resume'))void session.resume(button.dataset.geoResume);
    else if(button.hasAttribute('data-geo-source-toggle'))void session.setSourceEnabled(button.dataset.geoSourceToggle,button.dataset.enabled==='true');
    else if(button.hasAttribute('data-geo-version'))void openObservation(button.dataset.geoVersionEvent,button.dataset.geoVersion,button.dataset.geoVersionId);
    else if(button.hasAttribute('data-geo-focus'))focusEvent();
    else if(button.hasAttribute('data-geo-network')){const state=session.state();onNavigateNetwork(button.dataset.geoNetwork,state.detailAsOf||undefined,state.detail?.event?.versionId);}
    else if(button.hasAttribute('data-geo-inspect'))void session.inspectRelations();
    else if(button.hasAttribute('data-geo-research')){const version=investigationVersion(session.state());if(version){const angle=by('[data-geo-angle]')?.value;onNavigateResearch({...version,question:investigationAngles[angle]||investigationAngles.context});}}
    else if(button.hasAttribute('data-geo-topic'))onNavigateTopic(button.dataset.geoTopic);
    else if(button.hasAttribute('data-geo-market'))onNavigateMarket(button.dataset.geoMarket);
    else if(button.hasAttribute('data-geo-zone')&&map){const b=map.getBounds();void session.filter({bbox:[Math.max(-180,b.getWest()),Math.max(-90,b.getSouth()),Math.min(180,b.getEast()),Math.min(90,b.getNorth())]});}
    else if(button.hasAttribute('data-geo-region')&&map){
      const region=mapRegions.find(([key])=>key===button.dataset.geoRegion);
      if(region)map.fitBounds(region[2],{padding:[10,10]});
      if(region?.[0]==='world'&&session.state().filters.bbox)void session.filter({bbox:''});
    }
  };
  const onSubmit=event=>{const form=event.target;if(form.hasAttribute('data-geo-search')&&root.contains(form)){event.preventDefault();const query=String(new FormData(form).get('query')||'').trim();if(query.length>=2)onNavigateWorkspace('research',{query:query.slice(0,120),asOf:session.state().filters.asOf});return;}if(!form.hasAttribute('data-geo-filter')||!root.contains(form))return;event.preventDefault();const data=new FormData(form);void session.filter({order:data.get('order')==='received'?'received':'source',verification:String(data.get('verification')||''),query:String(data.get('query')||''),sourceId:String(data.get('sourceId')||''),category:String(data.get('category')||''),from:data.get('from')?data.get('from')+'T00:00:00.000Z':'',to:data.get('to')?data.get('to')+'T23:59:59.999999Z':'',asOf:data.get('asOf')?data.get('asOf')+'Z':''});};
  const pause=()=>session.pause(),hidden=()=>{if(doc.hidden)pause();};
  root.addEventListener('click',onClick);root.addEventListener('submit',onSubmit);doc.addEventListener('visibilitychange',hidden);win.addEventListener('offline',pause);
  render(session.state());
  return {
    select:openObservation,
    async open(){if(disposed)return;await Promise.all([ensureMap(),session.open()]);if(!disposed)map?.invalidateSize();},
    pause,
    dispose(){if(disposed)return;disposed=true;session.dispose();map?.remove();map=null;index=null;vendor=null;regions=null;root.removeEventListener('click',onClick);root.removeEventListener('submit',onSubmit);doc.removeEventListener('visibilitychange',hidden);win.removeEventListener('offline',pause);root.innerHTML='';}
  };
}
