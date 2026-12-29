import {esc} from './ui-helpers.mjs';

const labels={topic:'Dossier',entity:'Entité',geo:'Observation',rule:'Règle Polymarket',document:'Document'};
const safeUrl=value=>{try{const u=new URL(value);return u.protocol==='https:'&&!u.username&&!u.password?u.href:null;}catch{return null;}};
const formatter=new Intl.DateTimeFormat('fr-FR',{dateStyle:'short',timeStyle:'short'});
const when=t=>t&&Number.isFinite(Date.parse(t))?formatter.format(new Date(t)):'Date inconnue';
const pct=n=>typeof n==='number'?(100*n).toFixed(1)+' %':'—';
const number=n=>typeof n==='number'?n.toFixed(3):'—';
const link=(url,title)=>safeUrl(url)?`<a href="${esc(safeUrl(url))}" target="_blank" rel="noopener noreferrer" referrerpolicy="no-referrer">${esc(title)} ↗</a>`:esc(title);
const field=(text,name,max,attrs='')=>`<label>${text}<input name="${name}" maxlength="${max}" required ${attrs}></label>`;
const option=(v,t)=>`<option value="${esc(v)}">${esc(t)}</option>`;
const reference=r=>({kind:r.kind,id:r.id,...(r.kind==='document'?{topicId:r.topicId}:{})});
const eligible=r=>['document','geo','rule'].includes(r.kind);
const title='int-panel';
function chooseTopic(topics,id){return `<label>Dossier<select name="topicId" required>${topics.map(t=>`<option value="${esc(t.id)}" ${id===t.id?'selected':''}>${esc(t.title)}</option>`).join('')}</select></label>`;}
function findBox(q,kind='',asOf='',fixed=null){
  return `<form data-research-action="search"><label>Mots recherchés<input type="search" name="q" minlength="2" maxlength="120" value="${esc(q)}" required></label><label>Corpus<select name="kind">${Object.entries({'':'Tous les corpus',...labels}).map(([v,t])=>`<option value="${v}" ${kind===v?'selected':''}>${t}</option>`).join('')}</select></label>${fixed?`<p>Versions connues au ${esc(when(fixed))} · date de la sélection cartographique.</p>`:`<label>Données connues au <input type="datetime-local" name="asOf" value="${esc(asOf)}"></label>`}<button class="button">Rechercher</button></form>`;
}
function hits(state,select=false){
  if(!state.search)return '';
  if(!state.search.hits.length)return '<p>Aucun résultat dans les versions ingérées à cette date.</p>';
  return `<p>Versions connues au ${esc(when(state.search.asOf))}. ${state.search.moreIn.length?'Premiers résultats de chaque corpus. Affinez votre recherche.':''}</p><ul class="int2-ledger">${state.search.hits.map((r,i)=>`<li><strong>${link(r.url,r.title)}</strong><small>${esc(labels[r.kind])} · ${esc(r.source)} · ${esc(when(r.seenAt))}</small><p>${esc(r.summary)}</p>${r.topicId?`<button type="button" class="button" data-research-topic="${i}">Voir le dossier</button>`:''}${r.eventId?`<button type="button" class="button" data-research-event="${i}">Voir sur la carte</button>`:''}${select&&eligible(r)?`<label><input type="checkbox" name="hit" value="${i}"> Joindre cette version</label>`:''}</li>`).join('')}</ul>`;
}
function researchForm(s){
  const seed=s.geoVersion;
  const pinned=seed?`<fieldset><legend>Version jointe depuis la carte</legend><label><input type="checkbox" name="geoVersion" value="${esc(seed.id)}" checked> ${link(seed.url,seed.title)}</label><p>${esc(seed.source)} · version enregistrée le ${esc(when(seed.seenAt))}</p><small>Empreinte <code>${esc(seed.id)}</code></small><button type="button" class="button" data-research-detach>Retirer la version de la carte</button></fieldset>`:'';
  return `<h1>Recherche et enquêtes</h1>${findBox(s.q,s.kind,s.asOf,seed?.asOf||s.fixedSearchAt)}<form data-research-action="investigate">${pinned}${hits(s,true)}${(seed||s.search?.hits.some(eligible))&&s.topics.length?`<fieldset><legend>Enquête sur les versions sélectionnées</legend>${chooseTopic(s.topics,s.topicId)}${field('Question à instruire','question',1000,'minlength="3" value="'+esc(seed?.question||'')+'"')}<button class="button">Préparer l’enquête</button></fieldset>`:''}</form>${s.investigation?`<section class="${title}"><h2>Enquête préparée</h2><p>${esc(s.investigation.question)}</p><button class="button" data-research-dispatch>Consulter le rapport d’exemple</button><button class="button" data-research-read>Consulter la réponse</button>${s.report?`<p>${esc(s.report)}</p>`:''}</section>`:''}`;
}
function forecastBoard(s){
  const m=s.board?.metrics;
  if(!m)return '';
  return `<h2>Résultats prospectifs</h2><p>${m.total} inscrites · ${m.scored} notées · ${m.abstained} abstentions · ${m.pending} attendent un résultat · ${m.void} annulées.</p>${m.scored?`<table><caption>Scores moyens sur les mêmes résultats</caption><thead><tr><th>Méthode</th><th>Brier</th><th>Perte logarithmique</th></tr></thead><tbody><tr><th>Prévisions</th><td>${number(m.brier)}</td><td>${number(m.logLoss)}</td></tr><tr><th>Références fixées</th><td>${number(m.baselineBrier)}</td><td>${number(m.baselineLogLoss)}</td></tr></tbody></table><p>Pour ces deux scores, une valeur plus basse est meilleure. La perte logarithmique borne les probabilités extrêmes à 0,000001 et 0,999999.</p><p>${(s.board.methods||[]).filter(row=>row.scored).map(row=>(row.method==='owner'?'Estimation personnelle':'Fréquence historique')+' : '+row.scored+' notée(s), Brier '+number(row.brier)+' (référence '+number(row.baselineBrier)+').').join(' ')}</p><details><summary>Calibration par tranche</summary><ul>${m.bins.filter(b=>b.count).map(b=>`<li>${pct(b.low)}–${pct(b.high)} · ${b.count} résultat(s) · prédit ${pct(b.meanProbability)} · observé ${pct(b.observed)} · intervalle de Wilson à 95 % ${pct(b.interval95[0])}–${pct(b.interval95[1])}</li>`).join('')}</ul></details>`:'<p>Les scores apparaissent après la résolution documentée d’une prévision chiffrée.</p>'}`;
}
function scenarioHistory(s){
  const history=s.history,forecast=history?.forecast;
  if(!forecast)return '';
  const revisions=history.revisions||[],draft=s.revisionDraft||{};
  return `<section class="int-panel" data-research-history-panel><h2>Évolution du scénario</h2>
    <h3>${esc(forecast.question)}</h3><p>Critère de résolution · ${esc(forecast.criterion)}</p>
    <p>Estimation initiale · ${esc(forecast.probability==null?'Abstention':pct(forecast.probability))} · ${esc(when(forecast.createdAt))}</p>
    <p>${esc(forecast.reasoning)}</p>
    <ol class="int2-ledger">${revisions.map(r=>`<li><strong>Révision ${esc(r.number)} · ${r.probability==null?'Abstention':esc(pct(r.probability))}</strong><small>${esc(when(r.recordedAt))}</small><p>En faveur · ${esc(r.supporting)}</p><p>En défaveur · ${esc(r.opposing)}</p><ul>${(r.evidence||[]).map(e=>`<li>${link(e.url,e.title)} · ${esc(e.source)} · connue le ${esc(when(e.seenAt))}</li>`).join('')}</ul></li>`).join('')||'<li>Aucune révision enregistrée.</li>'}</ol>
    ${history.outcome?`<p>Résultat enregistré · ${esc(({yes:'Oui',no:'Non',void:'Annulé'})[history.outcome.outcome]||history.outcome.outcome)} · ${esc(history.outcome.rationale)}</p>`:''}
    ${history.canRevise?`<h3>Réviser à partir de preuves</h3>${findBox(s.q,s.kind,s.asOf)}<form data-research-action="revise">${hits(s,true)}
      <label>Arguments favorables<textarea name="supporting" rows="2" required minlength="8" maxlength="600">${esc(draft.supporting||'')}</textarea></label>
      <label>Arguments défavorables ou incertitudes<textarea name="opposing" rows="2" required minlength="8" maxlength="600">${esc(draft.opposing||'')}</textarea></label>
      <label>Probabilité révisée en % (facultatif)<input name="p" type="number" step="0.1" min="0" max="100" value="${esc(draft.p||'')}"></label>
      <button class="button" type="submit">Enregistrer la révision sourcée</button></form>`:''}</section>`;
}
function predictionsForm(s){
  const active=s.board?.recent.find(r=>r.id===s.resolving);
  return `<h1>Prévisions et scénarios</h1>${forecastBoard(s)}
    ${s.topics.length?`<details><summary>Inscrire une prévision binaire</summary><form data-research-action="forecast">
      ${chooseTopic(s.topics,s.topicId)}${field('Question oui/non','question',400,'minlength="8"')}${field('Critère de résolution','criterion',600,'minlength="12"')}
      ${field('Site de la source qui déterminera le résultat','origin',255,'type="url" placeholder="https://…"')}${field('Échéance dans votre fuseau','deadline',32,'type="datetime-local"')}
      <label>Méthode<select name="method"><option value="owner">Estimation personnelle</option><option value="historical_frequency_v1">Fréquence des résultats précédents</option></select></label><p>La méthode historique compare la même question, le même critère et la même source dans ce dossier. À partir de cinq issues documentées, elle utilise (oui + 1) / (résultats + 2). En dessous, elle enregistre une abstention.</p><label>Probabilité en % (vide pour une abstention)<input type="number" min="0" max="100" step="0.1" name="p"></label><label>Probabilité de référence en %<input type="number" min="0" max="100" step="0.1" name="baseline" required value="50"></label>
      ${field('Origine de la référence','reference',200,'value="Référence neutre à 50 %"')}${field('Arguments ou motif d’abstention','reasoning',600,'minlength="5"')}<button class="button">Figer la prévision</button></form></details>`:'<p>Ouvrez un dossier Intelligence pour inscrire une prévision.</p>'}
    <h2>Prévisions enregistrées</h2><button class="button" data-research-refresh>Actualiser</button><ul class="int2-ledger">${(s.board?.recent||[]).map(r=>`<li><strong>${esc(r.question)}</strong><p>${r.probability===null?'Abstention':pct(r.probability)} · référence ${pct(r.baseline)} (${esc(r.baselineReason)}) · figée le ${esc(when(r.createdAt))} · échéance ${esc(when(r.deadline))}</p><p>${r.method==='historical_frequency_v1'?`Fréquence historique figée sur ${esc(r.priorCount)} résultats (${esc(r.priorYes)} oui). `:''}${esc(r.reasoning)}</p><p>Critère : ${esc(r.criterion)} · ${esc(r.resolutionOrigin)}</p><button type="button" class="button" data-research-history="${esc(r.id)}">Historique et preuves</button>${r.outcome?`<p>Résultat documenté par le propriétaire : ${esc({yes:'oui',no:'non',void:'annulé'}[r.outcome])}. ${esc(r.rationale)} ${link(r.evidence?.url,r.evidence?.title||'Preuve')}</p>`:Date.parse(r.deadline)<=Date.now()?`<button class="button" data-research-resolve="${esc(r.id)}">Documenter le résultat</button>`:'<small>Échéance à venir</small>'}</li>`).join('')}</ul>
    ${(s.board?.offset||0)>0?'<button class="button" data-research-prev>Précédentes</button>':''}${s.board?.hasMore?'<button class="button" data-research-next>Suivantes</button>':''}
    ${scenarioHistory(s)}${active?`<section><h2>Résoudre « ${esc(active.question)} »</h2><p>Recherchez une preuve reçue après l’échéance provenant de ${esc(active.resolutionOrigin)}.</p>${findBox(s.q,s.kind,s.asOf)}<form data-research-action="resolve">${hits(s,true)}<label>Résultat<select name="outcome">${option('yes','Oui')}${option('no','Non')}${option('void','Annulé ou non évaluable')}</select></label>${field('Explication selon le critère fixé','rationale',600,'minlength="8"')}<button class="button">Figer le résultat avec la preuve sélectionnée</button></form></section>`:''}`;
}

export function mountIntelligenceResearch(root,{api,win=window,doc=document,getTopics=()=>[],getTopicId=()=>null,onNavigateTopic,onNavigateEvent}={}){
  let active=false,disposed=false,controller=null,revision=0,requests=0,bytes=0,blocked=false,busy=false;
  const s={geoVersion:null,section:'research',topics:[],topicId:null,board:null,search:null,q:'',kind:'',asOf:'',investigation:null,report:null,resolving:null,notice:''};
  const keys=new Map();
  const stableKey=(name,shape)=>{const key=name+JSON.stringify(shape);if(!keys.has(key))keys.set(key,crypto.randomUUID());return keys.get(key);};
  function ready(){return active&&!disposed&&!doc.hidden&&win.navigator.onLine!==false;}
  function render(){if(!active||disposed)return;root.innerHTML=`<div class="intelligence-page" aria-busy="${busy}"><div role="status">${esc(s.notice)}</div>${s.section==='research'?researchForm(s):predictionsForm(s)}</div>`;for(const el of root.querySelectorAll('button'))el.disabled=el.disabled||busy||blocked;}
  function pause(){active=false;revision++;controller?.abort();controller=null;busy=false;}
  async function action(work){
    if(busy||blocked||!ready())return;
    const own=++revision;controller=new AbortController();busy=true;
    const signal=AbortSignal.any([controller.signal,AbortSignal.timeout(10000)]);
    const call=async(path,options={})=>{
      if(!ready()||own!==revision||signal.aborted)throw new Error('Lecture interrompue.');
      if(requests>=24){blocked=true;throw new Error('Budget de consultation atteint. Rouvrez Intelligence pour poursuivre.');}
      requests++;const data=await api('/intelligence'+path,{...options,signal});
      if(!ready()||own!==revision||signal.aborted)throw new Error('Lecture interrompue.');
      const n=new TextEncoder().encode(JSON.stringify(data)).length;bytes+=n;
      if(n>256*1024||bytes>2*1024*1024){blocked=true;throw new Error('Réponse trop volumineuse.');}return data;
    };
    try{s.notice='';await work(call);}catch(e){if(own===revision){s.notice=e.message||'Données indisponibles.';if(e.status===429||e.status===402)blocked=true;}}
    finally{if(own===revision){busy=false;controller=null;render();}}
  }
  const post=(call,path,body)=>call(path,{method:'POST',body});
  const board=(call,offset=0)=>call('/research/forecasts?offset='+offset);
  const historyPath=id=>'/research/forecasts/'+encodeURIComponent(id)+'/history';
  async function open(section='research',context=null){
    const geo=context?.geoVersion;
    if(section==='research'&&geo?.kind==='geo'&&/^[a-f0-9]{64}$/.test(geo.id)&&Number.isFinite(Date.parse(geo.seenAt))&&Number.isFinite(Date.parse(geo.asOf))){
      s.geoVersion=geo;s.search=null;s.q='';s.kind='';s.asOf='';s.investigation=null;s.report=null;s.notice='';
    }
    const query=section==='research'&&typeof context?.query==='string'?context.query.trim().slice(0,120):'';
    s.fixedSearchAt=query&&context.asOf?context.asOf:null;
    if(query){s.geoVersion=null;s.search=null;s.q=query;s.kind='';s.asOf=context.asOf?new Date(context.asOf).toISOString().slice(0,23):'';s.investigation=null;s.report=null;}
    pause();active=true;s.section=section==='predictions'?'predictions':'research';render();
    await action(async call=>{s.topics=getTopics()||[];if(!s.topics.length)s.topics=(await call('/topics')).topics;s.topicId=getTopicId();if(query){const params=new URLSearchParams({q:query});if(context.asOf)params.set('asOf',context.asOf);s.search=await call('/research/search?'+params);}if(s.section==='predictions')s.board=await board(call);});
  }
  const submit=e=>{
    const kind=e.target.dataset.researchAction;if(!kind)return;e.preventDefault();
    const form=new FormData(e.target),value=name=>String(form.get(name)||'').trim();
    const refs=form.getAll('hit').map(i=>s.search?.hits[Number(i)]).filter(r=>r&&eligible(r)).map(reference);
    const seed=kind==='investigate'&&s.geoVersion&&value('geoVersion')===s.geoVersion.id?s.geoVersion:null;
    if(seed&&!refs.some(ref=>ref.kind==='geo'&&ref.id===seed.id))refs.unshift(reference(seed));
    if(kind==='revise')s.revisionDraft={supporting:value('supporting'),opposing:value('opposing'),p:value('p')};
    void action(async call=>{
      if(kind==='search'){s.q=value('q');s.kind=value('kind');s.asOf=value('asOf');const p=new URLSearchParams({q:s.q});if(s.kind)p.set('kind',s.kind);if(s.section==='research'&&(s.geoVersion||s.fixedSearchAt))p.set('asOf',s.geoVersion?.asOf||s.fixedSearchAt);else if(s.asOf)p.set('asOf',new Date(s.asOf).toISOString());s.search=await call('/research/search?'+p);return;}
      if(kind==='investigate'){if(!refs.length||refs.length>6)throw new Error('Choisissez une à six versions.');const body={topicId:value('topicId'),question:value('question'),asOf:seed?.asOf||s.search?.asOf,refs};s.investigation=await post(call,'/research/investigations',{...body,requestId:stableKey('inv',body)});s.report=null;return;}
      if(kind==='forecast'){
        if(value('method')==='historical_frequency_v1'&&value('p'))throw new Error('Laissez la probabilité vide pour le calcul historique.');
        const body={method:value('method'),topicId:value('topicId'),question:value('question'),criterion:value('criterion'),resolutionOrigin:value('origin'),deadline:new Date(value('deadline')).toISOString(),reasoning:value('reasoning'),baseline:Number(value('baseline'))/100,baselineReason:value('reference'),probability:value('p')===''?null:Number(value('p'))/100};
        await post(call,'/research/forecasts',{...body,requestId:stableKey('forecast',body)});s.board=await board(call);s.notice='Prévision enregistrée.';return;
      }
      if(kind==='revise'&&s.history?.canRevise){
        if(!refs.length||refs.length>3)throw Error('Joignez une à trois versions de preuve.');
        const id=s.history.forecast.id,expectedRevision=s.history.latestRevision??Math.max(0,...s.history.revisions.map(r=>r.number));
        const body={expectedRevision,probability:value('p')===''?null:Number(value('p'))/100,supporting:value('supporting'),opposing:value('opposing'),refs};
        await post(call,'/research/forecasts/'+encodeURIComponent(id)+'/revisions',{...body,requestId:stableKey('rev'+id,body)});
        s.history=await call(historyPath(id));s.revisionDraft=null;s.search=null;s.notice='Révision enregistrée.';return;
      }
      if(kind==='resolve'){if(refs.length!==1)throw new Error('Choisissez une seule version pour la résolution.');await post(call,'/research/outcomes',{forecastId:s.resolving,outcome:value('outcome'),rationale:value('rationale'),evidence:refs[0]});s.board=await board(call,s.board.offset);s.resolving=null;s.notice='Résultat enregistré.';}
    });
  };
  const click=e=>{const b=e.target.closest('button');if(!b||!root.contains(b)||busy)return;
    if(b.hasAttribute('data-research-detach')){s.geoVersion=null;s.search=null;s.notice='Version retirée de la préparation.';render();}
    else if(b.hasAttribute('data-research-topic')){const r=s.search?.hits[Number(b.dataset.researchTopic)];if(r?.topicId)onNavigateTopic?.(r.topicId);}
    else if(b.hasAttribute('data-research-event')){const r=s.search?.hits[Number(b.dataset.researchEvent)];if(r?.kind==='geo'&&r.eventId)onNavigateEvent?.(r.eventId,s.search.asOf,r.id);}
    else if(b.hasAttribute('data-research-history')){const id=b.dataset.researchHistory;if(!s.board?.recent.some(f=>f.id===id))return;void action(async call=>{s.history=await call(historyPath(id));s.resolving=null;s.revisionDraft=null;s.search=null;s.q='';s.kind='';s.asOf='';});}
    else if(b.hasAttribute('data-research-resolve')){s.history=null;s.revisionDraft=null;s.resolving=b.dataset.researchResolve;s.search=null;render();}
    else if(b.hasAttribute('data-research-dispatch'))void action(async call=>{const d=await post(call,'/investigations/'+s.investigation.id+'/dispatch',{});s.notice=d.eventAccepted?'Demande livrée. La réponse apparaîtra après l’enquête de Agent de démonstration.':'Livraison à vérifier dans Enquêtes.';});
    else if(b.hasAttribute('data-research-read'))void action(async call=>{const inv=await call('/investigations/'+s.investigation.id);s.report=inv.report?.conclusion||'En attente du rapport.';});
    else if(['researchPrev','researchNext','researchRefresh'].some(k=>k in b.dataset))void action(async call=>{s.resolving=null;s.history=null;s.revisionDraft=null;s.board=await board(call,('researchPrev' in b.dataset)?Math.max(0,s.board.offset-20):('researchNext' in b.dataset)?s.board.offset+20:s.board?.offset||0);});
  };
  const interrupt=()=>{if(controller){revision++;controller.abort();controller=null;busy=false;s.notice='Lecture interrompue. Vous pouvez reprendre explicitement.';render();}};
  const hidden=()=>{if(doc.hidden)interrupt();};
  root.addEventListener('submit',submit);root.addEventListener('click',click);doc.addEventListener('visibilitychange',hidden);win.addEventListener('offline',interrupt);
  return {open,pause,dispose(){pause();disposed=true;root.removeEventListener('submit',submit);root.removeEventListener('click',click);doc.removeEventListener('visibilitychange',hidden);win.removeEventListener('offline',interrupt);root.innerHTML='';}};
}
