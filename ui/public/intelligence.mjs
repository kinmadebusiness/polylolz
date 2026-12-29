import {esc} from './ui-helpers.mjs';

export const INTELLIGENCE_UI_LIMITS = Object.freeze({requests:12, responseBytes:262144, totalBytes:2097152, timeoutMs:10000});
const list = value => Array.isArray(value) ? value : [];
const date = value => value && Number.isFinite(Date.parse(value)) ? new Intl.DateTimeFormat('fr-FR',{dateStyle:'medium',...(/^\d{4}-\d{2}-\d{2}$/.test(value)?{}:{timeStyle:'short'}),timeZone:'Europe/Paris'}).format(new Date(value)) : 'Non renseignée';
const url = value => {try {const u=new URL(value);return u.protocol==='https:'&&!u.username&&!u.password?u.href:null;} catch {return null;}};
const link = (href,label) => url(href) ? `<a href="${esc(url(href))}" target="_blank" rel="noopener noreferrer" referrerpolicy="no-referrer">${esc(label)} ↗</a>` : esc(label);
const domainLabel = value => ({geopolitics:'Géopolitique','technology-policy':'Technologie et politiques publiques'}[value] || value);
const entityLabel = value => ({process:'Processus',policy:'Politique publique',organization:'Organisation',industry:'Secteur',government:'Gouvernement','organization-group':'Organisations',sector:'Secteur',country:'Pays',event:'Événement'}[value] || 'Entité');
const slug = value => typeof value==='string'&&/^[a-z0-9][a-z0-9_-]{0,99}$/.test(value);

/** No background work. The server bounds its wire response; this second limit measures parsed JSON. */
export function createIntelligenceSession({api, onChange=()=>{}, available=()=>true}={}) {
  const state={topics:[],selectedTopic:null,view:null,run:null,filters:{query:'',entityId:'',asOf:''},busy:false,error:null,notice:null,budget:{requests:0,bytes:0,stopped:false}};
  let disposed=false,revision=0,controller=null,active=Promise.resolve();
  const reviewKeys=new Map();
  const emit=()=>{if(!disposed)onChange(state);};
  async function perform(work,requiredRequests=1) {
    if(disposed)return;
    const own=++revision;controller?.abort();
    const previous=active;
    state.error=null;state.notice=null;state.busy=true;emit();
    const task=(async()=>{
      await previous.catch(()=>{});
      if(disposed||own!==revision)return;
      if(!available()){state.busy=false;state.notice='Lecture en pause. Revenez sur cette page en ligne, puis actualisez.';emit();return;}
      if(state.budget.stopped||state.budget.requests+requiredRequests>INTELLIGENCE_UI_LIMITS.requests){state.busy=false;state.error='Budget de cette ouverture atteint. Rouvrez Intelligence pour reprendre.';emit();return;}
      controller=new AbortController();
      const signal=AbortSignal.any([controller.signal,AbortSignal.timeout(INTELLIGENCE_UI_LIMITS.timeoutMs)]);
      async function read(path,options={}) {
        if(disposed||own!==revision||signal.aborted||!available())throw new DOMException('Lecture interrompue','AbortError');
        if(state.budget.stopped||state.budget.requests>=INTELLIGENCE_UI_LIMITS.requests)throw new Error('Budget de cette ouverture atteint. Rouvrez Intelligence pour reprendre.');
        state.budget.requests++;
        const result=await api(path,{...options,signal});
        const bytes=new TextEncoder().encode(JSON.stringify(result)).byteLength;
        state.budget.bytes+=bytes;
        if(bytes>INTELLIGENCE_UI_LIMITS.responseBytes||state.budget.bytes>INTELLIGENCE_UI_LIMITS.totalBytes){state.budget.stopped=true;throw new Error('Réponse trop volumineuse. La lecture est arrêtée.');}
        if(disposed||own!==revision||signal.aborted||!available())throw new DOMException('Lecture interrompue','AbortError');
        return result;
      }
      try {await work(read);}
      catch(error) {
        if(disposed||own!==revision)return;
        if(error?.status===429||error?.status>=500)state.budget.stopped=true;
        state.error=error?.name==='AbortError'?'Lecture interrompue. Actualisez pour reprendre.':error?.name==='TimeoutError'?'Le délai de lecture est dépassé. Actualisez pour reprendre.':error?.message||'Lecture indisponible.';
      }
      finally {if(!disposed&&own===revision){controller=null;state.busy=false;emit();}}
    })();
    active=task;return task;
  }
  const topicPath=(filters=state.filters)=>{
    const params=new URLSearchParams();
    for(const [key,value] of Object.entries(filters))if(value)params.set(key,value);
    return `/intelligence/topics/${encodeURIComponent(state.selectedTopic)}${params.size?'?'+params:''}`;
  };
  async function topics(read) {
    const result=await read('/intelligence/topics');
    state.topics=list(result.topics);state.view=null;state.run=null;
    state.selectedTopic=state.topics.some(t=>t.id===state.selectedTopic)?state.selectedTopic:state.topics[0]?.id||null;
    if(state.selectedTopic)state.view=await read(topicPath());
  }
  async function displayRun(read,run) {
    if(run.topicId!==state.selectedTopic)throw new Error('Cette enquête appartient à un autre dossier.');
    const snapshot=await read(`/intelligence/topics/${encodeURIComponent(state.selectedTopic)}?asOf=${encodeURIComponent(run.asOf)}`);
    state.filters={query:'',entityId:'',asOf:run.asOf};state.view=snapshot;state.run=run;
    state.view.runs=[run,...list(state.view.runs).filter(item=>item.id!==run.id)].slice(0,10);
    state.notice='Enquête relue avec les preuves connues à sa date de référence. Le filtre temporel affiche cette date.';
  }
  return {
    state:()=>state,
    load:()=>perform(topics,2),
    selectTopic(id,asOf=''){if(!slug(id)||(asOf&&!Number.isFinite(Date.parse(asOf))))return;state.selectedTopic=id;state.filters={query:'',entityId:'',asOf};state.view=null;state.run=null;return perform(async read=>{state.view=await read(topicPath());});},
    filter(values){if(!state.selectedTopic)return;const asOf=String(values.asOf||'');if(asOf&&!Number.isFinite(Date.parse(asOf))){state.error='Choisissez une date valide.';emit();return;}const filters={query:String(values.query||'').slice(0,180),entityId:String(values.entityId||'').slice(0,100),asOf:asOf?new Date(asOf).toISOString():''};return perform(async read=>{const snapshot=await read(topicPath(filters));state.filters=filters;state.view=snapshot;state.run=null;});},
    importPilots:()=>perform(async read=>{await read('/intelligence/import',{method:'POST',body:{}});await topics(read);},3),
    investigate(question){if(!state.selectedTopic||state.busy)return;const body={topicId:state.selectedTopic,...(String(question||'').trim()?{question:String(question).trim().slice(0,1000)}:{}),...(state.filters.asOf?{asOf:state.filters.asOf}:{})};const key=JSON.stringify(body);if(!reviewKeys.has(key))reviewKeys.set(key,crypto.randomUUID());return perform(async read=>{const run=await read('/intelligence/investigate',{method:'POST',body:{...body,requestId:reviewKeys.get(key)}});reviewKeys.set(JSON.stringify({...body,asOf:run.asOf}),reviewKeys.get(key));await displayRun(read,run);if(!body.asOf)reviewKeys.delete(key);},2);},
    openRun(id){if(typeof id!=='string'||id.length>100)return;return perform(async read=>{const run=await read(`/intelligence/runs/${encodeURIComponent(id)}`);await displayRun(read,run);},2);},
    pause(){if(disposed)return;revision++;controller?.abort();controller=null;state.busy=false;state.notice='Lecture en pause. Aucune actualisation automatique ; utilisez Actualiser pour reprendre.';emit();},
    dispose(){if(disposed)return;disposed=true;revision++;controller?.abort();controller=null;reviewKeys.clear();state.topics=[];state.view=null;state.run=null;}
  };
}

const empty = text => `<p class="int-empty">${esc(text)}</p>`;
const badge = (text,kind='') => `<span class="int-badge ${kind}">${esc(text)}</span>`;
const evidenceButton = (id,label='Voir la preuve') => `<button type="button" class="int-text-button" data-int-evidence="${esc(id)}">${esc(label)}</button>`;
const bulletList = values => list(values).length?`<ul>${values.map(value=>`<li>${esc(typeof value==='string'?value:value.text||value.title||'Élément attribué')}${value.versionId?' '+evidenceButton(value.versionId):''}</li>`).join('')}</ul>`:empty('Aucun élément établi dans ce corpus.');

function documentMarkup(document) {
  const claims=list(document.claims);
  return `<details class="int-document" id="int-evidence-${esc(document.versionId||document.id)}"><summary><span><small>${esc(document.sourceName||document.sourceId||'Source')} · Publié le ${esc(date(document.publishedAt))}</small><strong>${esc(document.title)}</strong></span><span class="int-document-count">${claims.length} assertion${claims.length>1?'s':''}</span></summary><div class="int-document-body"><p>${esc(document.summary)}</p><dl class="int-dates"><div><dt>Événement rapporté</dt><dd>${esc(date(document.eventAt))}</dd></div><div><dt>Première découverte</dt><dd>${esc(date(document.firstSeenAt))}</dd></div><div><dt>Ingestion dans Polylolz</dt><dd>${esc(date(document.ingestedAt||document.recordedAt))}</dd></div>${document.updatedAt?`<div><dt>Document mis à jour</dt><dd>${esc(date(document.updatedAt))}</dd></div>`:''}</dl>${document.previousVersionId?`<p class="int-warning">Correction enregistrée le ${esc(date(document.correctionAt))}. La version antérieure reste consultable avec le filtre temporel.</p>`:''}<h4>Assertions attribuées à la source</h4>${claims.length?`<ul class="int-claims">${claims.map(claim=>`<li>${esc(claim.text)} <span class="int-muted">· Non vérifiée indépendamment</span></li>`).join('')}</ul>`:empty('Aucune assertion extraite.')}<div class="int-document-foot">${link(document.url,'Ouvrir le document original')}<small>Origine : ${esc(document.originFamily||document.sourceId||'Non renseignée')}</small></div></div></details>`;
}

function graphMarkup(view) {
  const nodes=list(view.graph?.nodes).length?view.graph.nodes:list(view.entities);
  const names=new Map(nodes.map(node=>[node.id,node.name||node.label||node.id]));
  const edges=list(view.graph?.edges).length?view.graph.edges:list(view.relationships);
  const paths=list(view.graph?.paths);
  return `<section class="panel int-graph"><div class="panel-body"><div class="int-section-heading"><h2>Relations documentées</h2>${badge(`${edges.length} relations`)}</div><p class="int-muted">Chaque lien est une assertion attribuée ; il ouvre sa preuve.</p><div class="int-nodes">${nodes.map(node=>`<button type="button" class="int-node" data-int-entity="${esc(node.id)}">${esc(node.name||node.label||node.id)}<small>${esc(entityLabel(node.type))}</small></button>`).join('')}</div>${edges.length?`<ul class="int-edges">${edges.map(edge=>`<li><div><strong>${esc(names.get(edge.subject||edge.source)||edge.subject||edge.source||'Entité')}</strong><span class="int-edge-arrow">→</span><strong>${esc(names.get(edge.object||edge.target)||edge.object||edge.target||'Entité')}</strong><small>${esc(edge.text||'Relation attribuée à la source')}</small></div>${evidenceButton(edge.versionId||edge.documentVersionId||edge.evidenceId||'', 'Preuve')}</li>`).join('')}</ul>`:empty('Aucune relation disponible pour ces filtres.')}${paths.length?`<details class="int-paths"><summary>Parcours du graphe (${paths.length})</summary><ol>${paths.map(path=>`<li>${list(path.nodes||path.path||path.entityIds).map(id=>esc(names.get(id)||id)).join(' <span aria-hidden="true">→</span> ')}${path.depth?` <small>${esc(path.depth)} lien${path.depth>1?'s':''}</small>`:''}</li>`).join('')}</ol></details>`:''}</div></section>`;
}

function runMarkup(run) {
  if(!run)return '';
  const evidence=new Map(list(run.evidence).map(item=>[item.id,item]));
  const resolve=ids=>list(ids).map(id=>evidence.get(id)||{text:'Preuve absente de cet instantané.'});
  return `<section class="panel int-review" id="int-review"><div class="panel-body"><div class="int-section-heading"><h2>Examen des preuves</h2>${badge('Enregistré','positive')}</div><p class="int-question">${esc(run.question)}</p><p class="int-muted">${esc(date(run.createdAt))} · Revue déterministe des preuves · Connaissance au ${esc(date(run.asOf))}</p><p class="int-muted">Les familles d’origine sont regroupées selon la provenance déclarée du corpus ; leur indépendance n’est pas vérifiée automatiquement.</p><div class="int-hypotheses">${list(run.hypotheses).map(h=>`<article><h3>${esc(h.title)}</h3><h4>Éléments favorables</h4>${bulletList(resolve(h.supportingEvidence))}<p class="int-muted">${esc(h.independentSupportingOrigins??0)} famille(s) d’origine distincte(s)</p><h4>Éléments défavorables</h4>${bulletList(resolve(h.opposingEvidence))}<p class="int-muted">${esc(h.independentOpposingOrigins??0)} famille(s) d’origine distincte(s)</p><h4>Ce qui permettrait de départager</h4>${bulletList(h.discriminators)}</article>`).join('')}</div><div class="int-conclusion"><strong>Conclusion</strong><p>${esc(run.conclusion)}</p><small>Probabilité interne : ${run.probability==null?'abstention, estimation non établie':esc(run.probability)}. Cette revue ne démontre pas une prévision calibrée.</small></div><details><summary>Inconnues et limites</summary>${bulletList(run.unknowns)}</details></div></section>`;
}

function sourceHealthMarkup(view) {
  const runs=list(view?.sourceRuns);
  const clipped=view?.limits?.documentsTruncated||view?.limits?.edgesTruncated||view?.limits?.pathsMayBeTruncated;
  return `${clipped?'<p class="int-warning int-muted">Périmètre partiel : une limite de documents, relations ou parcours est atteinte. Affinez les filtres.</p>':''}<section class="panel"><div class="panel-body"><h2>Dernières collectes</h2>${runs.length?`<ul class="int-sources">${runs.slice(0,5).map(run=>`<li><strong>${esc(list(view.sources).find(source=>source.id===run.sourceId)?.name||run.sourceId)}</strong><small>${esc(date(run.receivedAt))} · ${esc(run.status)}</small><p>${esc(run.documentCount??0)} document(s) · ${esc(run.reason||'Résultat de la collecte enregistré.')}</p></li>`).join('')}</ul>`:empty('Corpus importé. Aucune collecte périodique active ; la fraîcheur ne peut pas être déduite de l’ouverture de cette page.')}</div></section>`;
}

export function intelligenceMarkup(state) {
  const view=state.view,topic=view?.topic;
  const documents=list(view?.documents).map(document=>({...document,claims:list(view?.relationships).filter(claim=>claim.versionId===document.versionId)}));
  const sources=list(view?.sources||topic?.sources);
  const busy=state.busy?' disabled':'';
  return `<div class="intelligence-page" aria-busy="${state.busy}"><header class="int-header"><div><div class="int-eyebrow">POLYLOLZ · INTELLIGENCE</div><h1>Relier les preuves.<br>Examiner les hypothèses.</h1><p>Des dossiers suivis dans le temps, des sources identifiées et des conclusions que vous pouvez vérifier.</p></div><button class="button" type="button" data-int-refresh${busy}>Actualiser</button></header><div role="status" aria-live="polite">${state.busy?'<p class="int-status">Lecture du dossier…</p>':''}${state.notice?`<p class="int-status">${esc(state.notice)}</p>`:''}</div>${state.error?`<p class="int-error" role="alert">${esc(state.error)}</p>`:''}<nav class="int-topic-grid" aria-label="Dossiers d’intelligence">${state.topics.map(item=>`<button type="button" class="int-topic${item.id===state.selectedTopic?' selected':''}" data-int-topic="${esc(item.id)}" aria-pressed="${item.id===state.selectedTopic}"><span>${esc(domainLabel(item.domain))}</span><strong>${esc(item.title)}</strong><small>${esc(item.question||'Ouvrir les documents et les relations')}</small></button>`).join('')}</nav>${!state.topics.length&&!state.busy?`<section class="panel"><div class="panel-body"><h2>Ouvrir les dossiers pilotes</h2><p class="int-muted">Importer le corpus public préparé : diplomatie Israël–Iran et réglementation de l’intelligence artificielle. Les dates d’origine sont conservées.</p><button class="button primary" type="button" data-int-import${busy}>Importer les deux dossiers</button></div></section>`:''}${topic?`<section class="int-dossier-heading"><div><h2>${esc(topic.title)}</h2><p>${esc(topic.question)}</p></div><div class="int-metrics">${badge(`${documents.length} documents`)}${badge(`${list(view.relationships).length} relations`)}${badge('Assertions attribuées')}</div></section><form class="int-filters" data-int-filter><label>Rechercher dans les preuves<input name="query" type="search" maxlength="180" value="${esc(state.filters.query)}" placeholder="Acteur, déclaration, événement…"></label><label>Entité<select name="entityId"><option value="">Toutes les entités</option>${list(view.entities).map(entity=>`<option value="${esc(entity.id)}"${entity.id===state.filters.entityId?' selected':''}>${esc(entity.name)}</option>`).join('')}</select></label><label>Connaissance avant le (UTC)<input name="asOf" type="datetime-local" step="0.001" value="${esc(state.filters.asOf?state.filters.asOf.slice(0,23):'')}"></label><button class="button" type="submit"${busy}>Filtrer</button></form><p class="int-time-note">Les filtres temporels utilisent la connaissance acquise par Polylolz. La publication d’un document ancien ne le transforme pas en actualité du jour.</p><div class="int-workspace"><div class="int-evidence-column"><section class="panel"><div class="panel-body int-section-heading"><h2>Documents & preuves</h2>${badge(`${documents.length}`)}</div>${documents.length?documents.map(documentMarkup).join(''):empty('Aucun document connu dans ce périmètre. Une absence de résultat ne démontre pas une absence d’événement.')}</section><section class="panel"><div class="panel-body"><h2>Examiner ce dossier</h2><p class="int-muted">La revue confronte les hypothèses configurées aux assertions du dossier et conserve son résultat. Votre question nomme l’enquête ; elle ne modifie pas ces règles. Aucun modèle n’est appelé par ce calcul.</p><form class="int-investigate" data-int-investigate><label for="int-question">Question de l’enquête</label><textarea id="int-question" name="question" rows="3" maxlength="1000">${esc(topic.question)}</textarea><button class="button primary" type="submit"${busy}>Examiner les preuves</button></form></div></section>${runMarkup(state.run)}</div><aside class="int-side-column">${graphMarkup(view)}<section class="panel"><div class="panel-body"><h2>Enquêtes enregistrées</h2>${list(view.runs).length?`<ul class="int-runs">${view.runs.map(run=>`<li><button type="button" data-int-run="${esc(run.id)}"${busy}><strong>${esc(run.question||'Examen des preuves')}</strong><small>${esc(date(run.createdAt))}</small></button></li>`).join('')}</ul>`:empty('La première revue apparaîtra ici après son calcul.')}</div></section>${sources.length?`<section class="panel"><div class="panel-body"><h2>Sources & droits</h2><ul class="int-sources">${sources.map(source=>`<li><strong>${esc(source.name)}</strong><small>${esc(source.originFamily)}</small><p>${source.rights?.commercial==='allowed'?'Réutilisation autorisée dans le périmètre vérifié.':'Redistribution commerciale non activée.'}</p>${source.rights?.termsUrl?link(source.rights.termsUrl,'Conditions de la source'):''}</li>`).join('')}</ul></div></section>`:''}${sourceHealthMarkup(view)}</aside></div>`:''}<footer class="int-budget">${state.budget.requests} / ${INTELLIGENCE_UI_LIMITS.requests} requêtes · ${Math.ceil(state.budget.bytes/1024)} Kio de JSON traité · aucune collecte automatique. Budget renouvelé à la réouverture de cet espace.</footer></div>`;
}

export function mountIntelligence(root,{api,win=window,doc=document,v2=false,v3=false,weather=false}={}) {
  let closed=false,currentSection=v3?'map':'proofs',navigationRevision=0,v2Mount=null,v2Module=null,geoMount=null,geoModule=null;
  let proofRoot=root,v2Root=null,geoRoot=null,weatherRoot=null,weatherCleanup=null,weatherModule=null;
  const extensions = {
    network:{section:'network',label:'Graphe'}, alerts:{section:'network',label:'Alertes'},
    research:{section:'research',label:'Recherche'}, predictions:{section:'research',label:'Prévisions'}
  };
  const panels=new Map(), mounts=new Map();
  let extensionRequests=0, extensionBytes=0;
  async function extensionApi(path,options){
    if(doc.hidden||win.navigator.onLine===false||closed)throw new Error('Consultation en pause.');
    if(extensionRequests>=32||extensionBytes>=4*1024*1024)throw Object.assign(new Error('Limite de consultation atteinte. Rouvrez Intelligence pour reprendre.'),{status:429});
    extensionRequests++;
    const data=await api(path,options);
    extensionBytes+=new TextEncoder().encode(JSON.stringify(data)).length;
    if(extensionBytes>4*1024*1024)throw Object.assign(new Error('Limite de données atteinte.'),{status:429});
    return data;
  }
  const styles=[],styleTimers=new Set();
  if(v2||v3){
    root.innerHTML=`<nav class="int2-nav${v3?' int3-nav':''}" aria-label="Espaces Intelligence">${v3?'<button type="button" data-int-space="map" aria-pressed="true">Carte mondiale</button>':''}<button type="button" data-int-space="proofs" aria-pressed="${!v3}">Preuves</button>${v2?'<button type="button" data-int-space="investigations" aria-pressed="false">Enquêtes</button><button type="button" data-int-space="rules" aria-pressed="false">Règles</button><button type="button" data-int-space="simulation" aria-pressed="false">Simulation</button>':''}</nav><div data-int-proof-root${v3?' hidden':''}></div><div data-int-v2-root hidden></div>${v3?'<div data-int-geo-root></div>':''}`;
    proofRoot=root.querySelector('[data-int-proof-root]');v2Root=root.querySelector('[data-int-v2-root]');geoRoot=root.querySelector('[data-int-geo-root]');
    if(v3) for(const [id,{section,label}] of Object.entries(extensions)){
      const button=doc.createElement('button');
      button.type='button';button.dataset.intSpace=id;button.textContent=label;button.setAttribute('aria-pressed','false');
      root.querySelector('[aria-label="Espaces Intelligence"]').append(button);
      if(!panels.has(section)){
        const panel=doc.createElement('div');panel.hidden=true;root.append(panel);panels.set(section,panel);
      }
    }
    if(v2&&weather){
      const button=doc.createElement('button');button.type='button';button.dataset.intSpace='weather';button.setAttribute('aria-pressed','false');button.textContent='Weather Lab';root.querySelector('[aria-label="Espaces Intelligence"]').append(button);
      weatherRoot=doc.createElement('div');weatherRoot.hidden=true;root.append(weatherRoot);
    }
  }
  const session=createIntelligenceSession({api,available:()=>currentSection==='proofs'&&!doc.hidden&&win.navigator.onLine!==false,onChange:state=>{proofRoot.innerHTML=intelligenceMarkup(state);}});
  let geoStyles;
  const loadGeoStyles=()=>geoStyles??=(async()=>{
    for(const file of ['geo-vendor.css','intelligence-geo.css']){if(closed)return;await new Promise((resolve,reject)=>{
      const link=doc.createElement('link');link.rel='stylesheet';link.href=new URL(file,import.meta.url).href;
      const timer=setTimeout(()=>{styleTimers.delete(timer);reject(new Error('Styles de la carte indisponibles.'));},10000);styleTimers.add(timer);
      link.onload=()=>{clearTimeout(timer);styleTimers.delete(timer);resolve();};link.onerror=()=>{clearTimeout(timer);styleTimers.delete(timer);reject(new Error('Styles de la carte indisponibles.'));};
      styles.push(link);doc.head.append(link);
    });}
  })();
  const selectSection=async(section,topic)=>{
    if(!['proofs',...(v2?['investigations','rules','simulation']:[]),...(v3?['map',...Object.keys(extensions)]:[]),...(v2&&weather?['weather']:[])].includes(section))return;
    const own=++navigationRevision;currentSection=section;
    for(const item of root.querySelectorAll('[data-int-space]'))item.setAttribute('aria-pressed',String(item.dataset.intSpace===section));
    const extension=extensions[section]?.section;
    proofRoot.hidden=section!=='proofs';if(v2Root)v2Root.hidden=Boolean(extension)||['proofs','map','weather'].includes(section);if(geoRoot)geoRoot.hidden=section!=='map';
    for(const [key,panel] of panels){panel.hidden=key!==extension;mounts.get(key)?.pause();}
    if(weatherRoot)weatherRoot.hidden=section!=='weather';
    weatherCleanup?.();weatherCleanup=null;
    if(section!=='map')geoMount?.pause();
    if(section==='proofs'){v2Mount?.pause();if(topic)void session.selectTopic(typeof topic==='string'?topic:topic.topicId,topic.asOf);else if(!session.state().topics.length)void session.load();return;}
    session.pause();
    if(extension){
      v2Mount?.pause();
      const panel=panels.get(extension);
      try{
        if(!mounts.has(extension)){
          const mount=extension==='network'?(await import('./intelligence-network.mjs')).mountIntelligenceNetwork:(await import('./intelligence-research.mjs')).mountIntelligenceResearch;
          if(closed||own!==navigationRevision)return;
          mounts.set(extension,mount(panel,{api:extensionApi,win,doc,getTopics:()=>session.state().topics,getTopicId:()=>session.state().selectedTopic,
            onNavigateTopic:(topicId,asOf)=>void selectSection('proofs',{topicId,asOf}),onNavigateEvent:(eventId,asOf,versionId)=>void selectSection('map',{eventId,asOf,versionId})}));
        }
        await mounts.get(extension).open(section,topic);
      }catch{if(!closed&&own===navigationRevision)panel.textContent='Cet espace est indisponible. Rouvrez-le pour réessayer.';}
      return;
    }
    if(section==='weather'){
      v2Mount?.pause();weatherRoot.innerHTML='<p class="int-status" role="status">Ouverture de Weather Lab…</p>';
      try{
        const module=await(weatherModule??=import('./weather-lab.mjs'));
        if(closed||own!==navigationRevision)return;
        if(!styles.some(link=>link.href===new URL('weather-lab.css',import.meta.url).href)){
          const link=doc.createElement('link');link.rel='stylesheet';link.href=new URL('weather-lab.css',import.meta.url).href;styles.push(link);doc.head.append(link);
        }
        weatherCleanup=module.mountWeatherLab(weatherRoot,{api,win,doc,available:()=>!closed&&currentSection==='weather'&&!doc.hidden&&win.navigator.onLine!==false});
      }catch{if(!closed&&own===navigationRevision)weatherRoot.innerHTML='<p class="int-error" role="alert">Weather Lab est indisponible. Les autres espaces restent accessibles.</p>';}
      return;
    }
    if(section==='map'){
      v2Mount?.pause();
      if(!geoMount)geoRoot.innerHTML='<p class="int-status" role="status">Ouverture de la carte…</p>';
      try{
        const [module]=await Promise.all([geoModule??=import('./intelligence-geo.mjs'),loadGeoStyles()]);
        if(closed||own!==navigationRevision)return;
        geoMount??=module.mountIntelligenceGeo(geoRoot,{api,win,doc,onNavigateTopic:id=>{void selectSection('proofs',id);},onNavigateNetwork:(eventId,asOf,versionId)=>void selectSection('network',{eventId,asOf,versionId}),onNavigateResearch:version=>void selectSection('research',{geoVersion:version}),onNavigateWorkspace:(section,context)=>void selectSection(section,context),onNavigateMarket:id=>{if(/^[0-9]{1,40}$/.test(id))win.location.hash=`/market/${id}`;}});
        await geoMount.open();
        if(!closed&&own===navigationRevision&&topic?.eventId)await geoMount.select(topic.eventId,topic.asOf,topic.versionId);
      }catch{if(!closed&&own===navigationRevision)geoRoot.innerHTML='<p class="int-error" role="alert">La carte n’a pas pu être chargée. Les autres espaces Intelligence restent disponibles.</p>';}
      return;
    }
    if(!v2Mount)v2Root.innerHTML='<p class="int-status" role="status">Ouverture de cet espace…</p>';
    try{
      const module=await(v2Module??=import('./intelligence-v2.mjs'));
      if(closed||own!==navigationRevision)return;
      v2Mount??=module.mountIntelligenceV2(v2Root,{api,win,doc,getTopics:()=>session.state().topics,getTopicId:()=>session.state().selectedTopic});
      void v2Mount.open(section);
    }catch{if(!closed&&own===navigationRevision)v2Root.innerHTML='<p class="int-error" role="alert">Cet espace n’a pas pu être chargé. Rouvrez Intelligence pour reprendre.</p>';}
  };
  const navigate=event=>{const button=event.target.closest('[data-int-space]');if(button&&root.contains(button))void selectSection(button.dataset.intSpace);};
  const onClick=event=>{
    const button=event.target.closest('[data-int-topic],[data-int-refresh],[data-int-import],[data-int-run],[data-int-entity],[data-int-evidence]');
    if(!button||!root.contains(button)||button.disabled)return;
    if(button.hasAttribute('data-int-topic'))void session.selectTopic(button.dataset.intTopic);
    else if(button.hasAttribute('data-int-refresh'))void session.load();
    else if(button.hasAttribute('data-int-import'))void session.importPilots();
    else if(button.hasAttribute('data-int-run'))void session.openRun(button.dataset.intRun);
    else if(button.hasAttribute('data-int-entity'))void session.filter({...session.state().filters,entityId:button.dataset.intEntity});
    else if(button.hasAttribute('data-int-evidence')){
      const element=doc.getElementById(`int-evidence-${button.dataset.intEvidence}`);
      if(element&&root.contains(element)){element.open=true;element.scrollIntoView({behavior:'smooth',block:'center'});element.querySelector('summary')?.focus();}
    }
  };
  const onSubmit=event=>{
    const form=event.target;if(!root.contains(form))return;
    if(form.hasAttribute('data-int-filter')){event.preventDefault();const data=new FormData(form);const asOf=String(data.get('asOf')||'');void session.filter({query:data.get('query'),entityId:data.get('entityId'),asOf:asOf?asOf+'Z':''});}
    else if(form.hasAttribute('data-int-investigate')){event.preventDefault();void session.investigate(new FormData(form).get('question'));}
  };
  const visibility=()=>{if(doc.hidden)session.pause();};
  const offline=()=>session.pause();
  root.addEventListener('click',onClick);root.addEventListener('submit',onSubmit);if(v2||v3)root.addEventListener('click',navigate);doc.addEventListener('visibilitychange',visibility);win.addEventListener('offline',offline);
  proofRoot.innerHTML=intelligenceMarkup(session.state());if(v3)void selectSection('map');else void session.load();
  return ()=>{if(closed)return;closed=true;navigationRevision++;session.dispose();v2Mount?.dispose();geoMount?.dispose();for(const mount of mounts.values())mount.dispose();weatherCleanup?.();styleTimers.forEach(clearTimeout);styleTimers.clear();styles.forEach(link=>link.remove());root.removeEventListener('click',onClick);root.removeEventListener('submit',onSubmit);if(v2||v3)root.removeEventListener('click',navigate);doc.removeEventListener('visibilitychange',visibility);win.removeEventListener('offline',offline);root.innerHTML='';};
}
