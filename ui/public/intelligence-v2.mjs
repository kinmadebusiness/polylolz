import {demoReplayMarkup,replayResult} from './replay-view.mjs';
import {esc} from './ui-helpers.mjs';

export const INTELLIGENCE_V2_UI_LIMITS=Object.freeze({requests:12,responseBytes:262144,totalBytes:2097152,timeoutMs:10000});
const rows=value=>Array.isArray(value)?value:[];
const topicId=value=>typeof value==='string'&&/^[a-z0-9][a-z0-9-]{0,79}$/.test(value);
const identifier=value=>typeof value==='string'&&/^[a-zA-Z0-9:_-]{1,100}$/.test(value);
const categories={resolution_50_50:'Résolution 50/50',withdrawal_retirement:'Forfait ou abandon',cancel_delay:'Annulation ou report',conditional_resolution:'Résolution conditionnelle'};
const date=value=>value&&Number.isFinite(Date.parse(value))?new Intl.DateTimeFormat('fr-FR',{dateStyle:'medium',...(/^\d{4}-\d{2}-\d{2}$/.test(value)?{}:{timeStyle:'short'}),timeZone:'Europe/Paris'}).format(new Date(value)):'Non renseignée';
const money=value=>typeof value==='number'&&Number.isFinite(value)?new Intl.NumberFormat('fr-FR',{style:'currency',currency:'EUR'}).format(value/100):'Non établi';
const amount=value=>typeof value==='number'&&Number.isFinite(value)?new Intl.NumberFormat('fr-FR',{maximumFractionDigits:2}).format(value):'Non renseigné';
const safeUrl=value=>{try{const url=new URL(value);return url.protocol==='https:'&&!url.username&&!url.password?url.href:null;}catch{return null;}};
const link=(value,label)=>safeUrl(value)?`<a href="${esc(safeUrl(value))}" target="_blank" rel="noopener noreferrer" referrerpolicy="no-referrer">${esc(label)} ↗</a>`:'';
const empty=text=>`<p class="int-empty">${esc(text)}</p>`;
const textList=value=>rows(value).length?`<ul class="int2-text-list">${value.map(text=>`<li>${esc(text)}</li>`).join('')}</ul>`:'';

/** A separate bounded opening for V2. No timers, polling or background writes. */
export function createIntelligenceV2Session({api,onChange=()=>{},available=()=>true,getTopics=()=>[],getTopicId=()=>null}={}){
  const state={section:'investigations',topics:[],topicId:null,investigations:[],investigation:null,sources:[],collections:[],collection:null,rules:null,rule:null,category:'',simulation:null,busy:false,error:null,notice:null,budget:{requests:0,bytes:0,stopped:false}};
  let disposed=false,revision=0,controller=null,active=Promise.resolve(),writing=false;
  const keys=new Map(),emit=()=>{if(!disposed)onChange(state);};
  const key=value=>{if(!keys.has(value))keys.set(value,crypto.randomUUID());return keys.get(value);};
  function invalid(message){state.error=message;emit();}
  function perform(work,needed=1){
    if(disposed)return Promise.resolve();
    const own=++revision;controller?.abort();const previous=active;
    state.error=null;state.notice=null;state.busy=true;emit();
    active=(async()=>{
      await previous.catch(()=>{});if(disposed||own!==revision)return;
      if(!available()){state.busy=false;state.notice='Lecture en pause. Actualisez lorsque cet espace est visible et en ligne.';emit();return;}
      if(state.budget.stopped||state.budget.requests+needed>INTELLIGENCE_V2_UI_LIMITS.requests){state.busy=false;state.error=state.budget.stopped?'Lectures arrêtées après une erreur ou une limite atteinte. Rouvrez Intelligence pour vérifier la disponibilité.':'Budget V2 atteint. Rouvrez Intelligence pour poursuivre.';emit();return;}
      controller=new AbortController();const signal=AbortSignal.any([controller.signal,AbortSignal.timeout(INTELLIGENCE_V2_UI_LIMITS.timeoutMs)]);
      async function call(path,options={}){
        if(disposed||own!==revision||signal.aborted||!available())throw new DOMException('Interrompu','AbortError');
        if(state.budget.requests>=INTELLIGENCE_V2_UI_LIMITS.requests)throw new Error('Budget V2 atteint. Rouvrez Intelligence pour poursuivre.');
        state.budget.requests++;writing=options.method==='POST';
        const result=await api(path,{...options,signal});
        const bytes=new TextEncoder().encode(JSON.stringify(result)).byteLength;state.budget.bytes+=bytes;
        if(bytes>INTELLIGENCE_V2_UI_LIMITS.responseBytes||state.budget.bytes>INTELLIGENCE_V2_UI_LIMITS.totalBytes){state.budget.stopped=true;throw new Error('Réponse au-delà du budget V2. Lecture arrêtée.');}
        if(disposed||own!==revision||signal.aborted||!available())throw new DOMException('Interrompu','AbortError');
        writing=false;return result;
      }
      try{await work(call);}catch(error){
        if(disposed||own!==revision)return;
        if(error?.status===429||error?.status>=500)state.budget.stopped=true;
        state.error=error?.name==='AbortError'||error?.name==='TimeoutError'?'Réponse interrompue. Actualisez pour vérifier le résultat.':error?.message||'Lecture indisponible.';
        if(writing)state.error+=' La demande peut avoir été enregistrée ; aucune relance automatique.';
      }finally{if(!disposed&&own===revision){controller=null;writing=false;state.busy=false;emit();}}
    })();return active;
  }
  async function investigations(call){
    if(!state.topics.length)state.topics=rows(getTopics());
    if(!state.topics.length)state.topics=rows((await call('/intelligence/topics')).topics);
    if(!state.topics.some(topic=>topic.id===state.topicId))state.topicId=state.topics.find(topic=>topic.id===getTopicId())?.id||state.topics[0]?.id||null;
    if(!state.topicId){state.investigations=[];state.sources=[];return;}
    const data=await call(`/intelligence/investigations?topicId=${encodeURIComponent(state.topicId)}`);
    state.investigations=rows(data.investigations);state.sources=rows(data.sources);state.collections=rows(data.collections);
  }
  async function ruleList(call,cursor,category=state.category){
    const params=new URLSearchParams();if(category)params.set('category',category);if(cursor)params.set('cursor',cursor);
    state.rules=await call('/intelligence/rules'+(params.size?'?'+params:''));
  }
  function refresh(){return perform(async call=>{if(state.section==='investigations'){await investigations(call);if(state.investigation)state.investigation=await call(`/intelligence/investigations/${encodeURIComponent(state.investigation.id)}`);}else if(state.section==='rules')await ruleList(call);else state.simulation=await call('/intelligence/simulation');},state.section==='investigations'?(state.investigation||!state.topics.length&&!getTopics().length?2:1):1);}
  return {
    state:()=>state,
    open(section){if(!['investigations','rules','simulation'].includes(section))return;state.topics=rows(getTopics()).length?rows(getTopics()):state.topics;state.section=section;return refresh();},
    refresh,
    selectTopic(value){if(!topicId(value))return invalid('Dossier invalide.');state.topicId=value;state.investigation=null;state.collection=null;state.collections=[];state.investigations=[];state.sources=[];return perform(investigations);},
    create(question){if(state.busy||!state.topicId)return;question=String(question||'').trim();if(!question||question.length>1000)return invalid('Saisissez une question de 1 à 1 000 caractères.');const body={topicId:state.topicId,question,requestId:key(`question:${state.topicId}:${question}`)};return perform(async call=>{const created=await call('/intelligence/investigations',{method:'POST',body});const detail=await call(`/intelligence/investigations/${encodeURIComponent(created.id)}`);state.investigation=detail;state.investigations=[detail,...state.investigations.filter(item=>item.id!==detail.id)].slice(0,20);state.notice='Demande enregistrée. Un résultat apparaît uniquement lorsqu’un agent a réellement remis son enquête.';},2);},
    openInvestigation(id){if(!identifier(id))return invalid('Enquête invalide.');return perform(async call=>{const result=await call(`/intelligence/investigations/${encodeURIComponent(id)}`);if(result.topicId!==state.topicId)throw new Error('Cette enquête appartient à un autre dossier.');state.investigation=result;});},
    dispatch(){
      if(state.busy || !canDispatch(state.investigation))return;
      const id=state.investigation.id;
      return perform(async call=>{
        await call(`/intelligence/investigations/${encodeURIComponent(id)}/dispatch`,{method:'POST',body:{}});
        const detail=await call(`/intelligence/investigations/${encodeURIComponent(id)}`);
        state.investigation=detail;
        state.investigations=state.investigations.map(item=>item.id===id?detail:item);
      },2);
    },
    collect(sourceKey){if(state.busy||!state.topicId||!state.sources.some(source=>source.key===sourceKey))return;const token=`collect:${state.topicId}:${sourceKey}`,body={topicId:state.topicId,sourceKey,requestId:key(token),...(state.investigation?{investigationId:state.investigation.id}:{})};return perform(async call=>{state.collection=await call('/intelligence/collect',{method:'POST',body});state.collections=[state.collection,...state.collections.filter(item=>item.id!==state.collection.id)].slice(0,20);keys.delete(token);state.notice='Résultat de collecte enregistré. La réception d’un document ne confirme pas son contenu.';});},
    filterCategory(category){if(category&&!Object.hasOwn(categories,category))return invalid('Catégorie inconnue.');return perform(async call=>{await ruleList(call,null,category);state.category=category;state.rule=null;});},
    movements(){return perform(async call=>{state.movements=await call('/intelligence/rules/movements');});},
    nextRules(){if(state.rules?.nextCursor)return perform(call=>ruleList(call,state.rules.nextCursor));},
    openRule(marketKey,asOf){if(!identifier(marketKey))return invalid('Marché invalide.');if(asOf&&!Number.isFinite(Date.parse(asOf)))return invalid('Date de règle invalide.');return perform(async call=>{state.rule=await call(`/intelligence/rules/${encodeURIComponent(marketKey)}`+(asOf?'?asOf='+encodeURIComponent(new Date(asOf).toISOString()):''));});},
    linkRule(topic){if(state.busy||!state.rule?.market?.marketKey||!state.rule?.rule?.id||!topicId(topic))return;const marketKey=state.rule.market.marketKey,ruleVersionId=state.rule.rule.id;return perform(async call=>{await call('/intelligence/rules/link',{method:'POST',body:{marketKey,ruleVersionId,topicId:topic,requestId:key(`link:${marketKey}:${ruleVersionId}:${topic}`)}});state.topicId=topic;state.notice='Règle liée au dossier. La liaison n’est pas une confirmation d’événement ; ouvrez Enquêtes pour poser votre question.';});},
    scan(){if(state.busy)return;return perform(async call=>{const result=await call('/intelligence/rules/scan',{method:'POST',body:{requestId:key('scan')}});keys.delete('scan');state.movements=null;await ruleList(call);state.notice=result.status==='degraded'?'Passage dégradé. Consultez les limites de couverture.':'Passage enregistré. La couverture est indiquée ci-dessous.';},2);},
    startSimulation(){if(state.busy||state.simulation?.session)return;return perform(async call=>{await call('/intelligence/simulation/start',{method:'POST',body:{requestId:key('simulation')}});state.simulation=await call('/intelligence/simulation');},2);},
    pause(){if(disposed)return;revision++;controller?.abort();controller=null;state.busy=false;state.notice=writing?'Réponse interrompue : la demande peut avoir été enregistrée. Actualisez pour vérifier.':'Lecture en pause. Aucune reprise automatique.';writing=false;emit();},
    dispose(){if(disposed)return;disposed=true;revision++;controller?.abort();keys.clear();state.topics=[];state.investigations=[];state.investigation=null;state.rules=null;state.rule=null;state.simulation=null;state.collection=null;state.collections=[];state.sources=[];},
  };
}

function canDispatch(investigation){
  if(!investigation || investigation.report || investigation.status==='completed')return false;
  const delivery=investigation.nativeDelivery;
  return !delivery || delivery.canRetry===true;
}

function investigationLabel(investigation){
  const delivery=investigation.nativeDelivery;
  if(investigation.report || investigation.status==='completed')return 'Synthèse enregistrée';
  if(!delivery)return 'Demande enregistrée';
  if(delivery.status==='CANCELLED')return 'Envoi annulé';
  if(delivery.expired)return delivery.readAt?'Lue par Agent de démonstration · délai écoulé':'Délai de réponse écoulé';
  if(delivery.readAt)return 'Lue par Agent de démonstration';
  const labels={DELIVERED:'Livrée · lecture en attente',PENDING:'Envoi en attente',SENDING:'Envoi en cours',NOT_SENT:'Envoi non effectué',UNCERTAIN:'Livraison à vérifier'};
  return labels[delivery.status] || 'État de livraison inconnu';
}

function deliveryMarkup(investigation){
  const delivery=investigation.nativeDelivery;
  if(!delivery)return '';
  const times=[];
  if(delivery.readAt)times.push('Lue par Agent de démonstration le '+date(delivery.readAt));
  if(delivery.repliedAt)times.push('Réponse confirmée dans Polylolz le '+date(delivery.repliedAt));
  else if(delivery.expired)times.push('Délai de réponse écoulé le '+date(delivery.expiresAt));
  else if(delivery.expiresAt && delivery.status!=='CANCELLED')times.push('Réponse attendue avant le '+date(delivery.expiresAt));
  if(!delivery.repliedAt && !delivery.expired && investigation.report)times.push('Confirmation de Agent de démonstration en attente');
  return times.length?`<p class="int-muted">${esc(times.join(' · '))}</p>`:'';
}

function reportMarkup(investigation,busy=false){
  if(!investigation)return '';
  const report=investigation.report;
  const status=investigationLabel(investigation);
  const evidence=[...rows(report?.evidence),...rows(report?.ruleEvidence).map(item=>({...item,title:item.data?.question||'Règle contractuelle',summary:item.data?.excerpt,url:item.data?.officialUrl,isRule:true,textTruncated:item.data?.textTruncated}))],byId=new Map(evidence.map(item=>[item.versionId||item.id,item]));
  const citations=ids=>rows(ids).map(id=>{const item=byId.get(id);return item?`<a class="int-text-button" href="#int2-proof-${esc(id)}" data-int2-proof="${esc(id)}">${esc(item.title||'Voir la preuve')}</a>`:`<span class="int-muted">Preuve non disponible dans ce rapport</span>`;}).join(' · ');
  return `<section class="panel"><div class="panel-body"><div class="int-section-heading"><h2>${esc(investigation.question)}</h2><span class="int-badge">${status}</span></div><p class="int-muted">Demande du ${esc(date(investigation.createdAt))}</p>${deliveryMarkup(investigation)}${canDispatch(investigation)?`<button type="button" class="button primary" data-int2-dispatch${busy?' disabled':''}>${investigation.nativeDelivery?'Réessayer l’envoi':'Consulter le rapport d’exemple'}</button>`:''}${report?`<p>${esc(report.summary)}</p><p class="int-muted">${esc(report.author?.name||'Auteur non précisé')} · ${esc(report.author?.kind==='local_research'?'Recherche locale enregistrée':'Réponse d’agent enregistrée')} · Preuves au ${esc(date(report.evidenceAsOf))}</p><h3>Observations attribuées</h3><ul class="int2-text-list">${rows(report.observations).map(item=>`<li>${esc(item.text)}<div>${citations(item.evidenceIds)}</div></li>`).join('')}</ul><div class="int-hypotheses">${rows(report.hypotheses).map(h=>`<article><h3>${esc(h.title)}</h3><p>${esc(h.interpretation)}</p><h4>Éléments favorables</h4><p>${citations(h.supportingEvidenceIds)||'Aucun élément cité.'}</p><h4>Éléments défavorables</h4><p>${citations(h.opposingEvidenceIds)||'Aucun élément cité ; cela ne confirme pas l’hypothèse.'}</p><h4>Faiblesses et contre-arguments</h4>${textList(h.weaknesses)}</article>`).join('')}</div><div class="int-conclusion"><strong>${report.abstained?'Abstention motivée':'Conclusion de l’enquête'}</strong><p>${esc(report.conclusion)}</p><small>Aucune probabilité calibrée n’est établie par cette synthèse.</small></div><h3>Inconnues</h3>${textList(report.unknowns)}${textList(report.limitations)}<h3>Documents et règles cités</h3>${evidence.map(item=>`<details class="int-document" id="int2-proof-${esc(item.versionId||item.id)}"><summary><strong>${esc(item.title||'Document attribué')}</strong></summary><div class="int-document-body">${item.isRule?`<pre class="int2-rule-text">${esc(item.summary||'Texte indisponible')}</pre><p class="int-muted">${item.textTruncated?'Extrait tronqué : lire la règle complète avant de conclure.':'Version de règle citée dans cette enquête.'}</p>`:`<p>${esc(item.summary||'')}</p>`}<p class="int-muted">Publié : ${esc(date(item.publishedAt))} · Connu depuis : ${esc(date(item.ingestedAt))}</p>${link(item.url,'Document original')}</div></details>`).join('')}`:empty('La synthèse sourcée apparaîtra ici après son enregistrement.')}<details class="int2-events"><summary>Journal de l’enquête (${rows(investigation.events).length})</summary><ul>${rows(investigation.events).map(event=>`<li>${esc(date(event.createdAt))} · ${esc(event.kind)}${event.payload?.reason?` — ${esc(event.payload.reason)}`:''}</li>`).join('')}</ul></details></div></section>`;
}

function collectionHistoryMarkup(state){
  if(!rows(state.collections).length)return '';
  const labels={success:'Document reçu',unchanged:'Document inchangé',failed:'Échec',abstained:'Abstention'};
  return `<details class="int2-events"><summary>Historique des collectes (${state.collections.length})</summary><ul class="int2-ledger">${state.collections.map(item=>`<li><strong>${esc(labels[item.status]||'État inconnu')} · ${esc(state.sources.find(source=>source.key===item.sourceKey)?.label||item.sourceKey)}</strong><small>${esc(date(item.receivedAt))} · ${esc(item.receivedBytes??0)} octets reçus</small><p>${esc(item.reason||'Aucun détail supplémentaire.')}</p></li>`).join('')}</ul></details>`;
}

function investigationsMarkup(state){
  const busy=state.busy?' disabled':'';
  return `<section class="panel"><div class="panel-body"><h2>Enquêter avec les preuves du dossier</h2><p class="int-muted">Enregistrez une question, consultez les sources officielles autorisées et retrouvez la synthèse remise par l’agent.</p><label>Dossier de l’enquête<select data-int2-topic${busy}>${state.topics.map(topic=>`<option value="${esc(topic.id)}"${state.topicId===topic.id?' selected':''}>${esc(topic.title)}</option>`).join('')}</select></label>${state.topicId?`<form data-int2-create class="int-investigate"><label>Question à investiguer<textarea name="question" maxlength="1000" rows="3" required placeholder="Qu’est-ce qui a changé et quelles preuves pourraient contredire notre hypothèse ?"></textarea></label><button class="button primary"${busy}>Enregistrer la demande d’enquête</button></form>`:empty('Importez les dossiers depuis l’onglet Preuves avant de créer une enquête.')}${state.sources.length?`<div class="int2-sources"><h3>Sources autorisées</h3>${state.sources.map(source=>`<div><span>${esc(source.label)}</span><button type="button" class="button secondary" data-int2-collect="${esc(source.key)}"${busy}>Actualiser cette source</button></div>`).join('')}</div>`:''}${collectionHistoryMarkup(state)}${state.collection?`<p class="int-status">Collecte du ${esc(date(state.collection.receivedAt))} : ${esc({success:'document reçu',unchanged:'document inchangé',failed:'échec',abstained:'abstention'}[state.collection.status]||'état non établi')}. ${esc(state.collection.reason||'')} · ${esc(state.collection.receivedBytes??0)} octets reçus.</p>`:''}</div></section><section class="panel"><div class="panel-body"><h2>Demandes et résultats</h2>${state.investigations.length?`<ul class="int-runs">${state.investigations.map(item=>`<li><button type="button" data-int2-investigation="${esc(item.id)}"${busy}><strong>${esc(item.question)}</strong><small>${esc(date(item.createdAt))} · ${esc(investigationLabel(item))}</small></button></li>`).join('')}</ul>`:empty('Aucune demande enregistrée pour ce dossier.')}</div></section>${reportMarkup(state.investigation,state.busy)}`;
}

function movementsMarkup(state){
  const data=state.movements;
  const pct=value=>(Number(value)*100).toLocaleString('fr-FR',{maximumFractionDigits:1})+' pts';
  return `<section class="panel"><div class="panel-body"><h3>Variations de marché</h3><p>Relevés Gamma des dernières 24 h. Seuils : variation du milieu de fourchette d’au moins 10 points, écart acheteur-vendeur d’au moins 15 points ou cotation croisée.</p><button type="button" class="button" data-int2-movements${state.busy?' disabled':''}>Comparer les relevés</button>${data?`<p>${esc(data.markets)} marchés observés · ${esc(data.pairs)} comparaisons de prix possibles · ${esc(data.detected)} marchés signalés.</p><ul>${rows(data.items).map(item=>`<li><button type="button" data-int2-market="${esc(item.marketKey)}">${esc(item.question)}</button> · ${item.movement==null?'Variation inconnue':esc(pct(item.movement))} · Écart ${item.spread==null?'inconnu':esc(pct(item.spread))} · ${esc(date(item.observedAt))}</li>`).join('')}</ul>`:''}</div></section>`;
}
function rulesMarkup(state){
  const busy=state.busy?' disabled':'',result=state.rules||{},coverage=result.coverage||{};
  const markets=rows(result.items),detail=state.rule;
  return `<section class="panel"><div class="panel-body"><div class="int-section-heading"><div><h2>Règles et exceptions contractuelles</h2><p class="int-muted">Toutes catégories, petits volumes conservés. Une clause particulière est une piste à vérifier.</p></div><button type="button" class="button primary" data-int2-scan${busy}>Explorer le lot suivant</button></div><label>Type de clause<select data-int2-category${busy}><option value="">Toutes les règles</option>${Object.entries(categories).map(([key,label])=>`<option value="${key}"${state.category===key?' selected':''}>${label}</option>`).join('')}</select></label><div class="int2-coverage"><strong>Couverture ${coverage.inventoryComplete===true?'du passage déclarée complète':'partielle'}</strong><p>${esc(coverage.reason||'Le nombre total de marchés accessibles n’est pas établi. Aucun pourcentage global n’est certifié.')}</p><small>Dernier passage réussi : ${esc(date(coverage.lastSuccessAt))}</small><div class="int-metrics"><span class="int-badge">${esc(coverage.inventoriedMarkets??0)} marchés enregistrés</span><span class="int-badge">V1 : ${esc(coverage.v1??0)} · V2 : ${esc(coverage.v2??0)}</span><span class="int-badge">${esc(coverage.pagesCovered??0)} pages couvertes</span><span class="int-badge">${esc(coverage.zeroVolume??0)} sans volume</span></div></div>${markets.length?`<div class="int2-market-list">${markets.map(market=>`<button type="button" class="int2-market" data-int2-market="${esc(market.marketKey)}"${busy}><strong>${esc(market.question)}</strong><span>${rows(market.categories).map(category=>esc(categories[category]||category)).join(' · ')||'Aucune clause classée'}</span><small>Volume : ${esc(amount(market.volume))} · Liquidité : ${esc(amount(market.liquidity))} · Observé ${esc(date(market.observedAt))}</small></button>`).join('')}</div>`:empty('Aucun marché dans ce périmètre. Un passage explicite peut importer les pages accessibles ; une liste vide ne prouve pas l’absence de marchés.')}${result.nextCursor?`<button type="button" class="button secondary" data-int2-next${busy}>Page suivante des marchés enregistrés</button>`:''}</div></section>${detail?ruleDetailMarkup(detail,state):''}${movementsMarkup(state)}`;
}

function ruleDetailMarkup(detail,state){
  const market=detail.market||{},rule=detail.rule,snapshot=detail.snapshot;
  return `<section class="panel"><div class="panel-body"><h2>${esc(market.question||'Règle du contrat')}</h2>
    <p class="int-muted">${esc(market.marketKey||'')} · Aucune conséquence de résolution n’est appliquée automatiquement.</p>
    ${market.marketId?`<a href="#/market/${encodeURIComponent(market.marketId)}" class="int-text-button">Ouvrir la fiche Polylolz</a>`:''} ${link(market.officialUrl,'Contrat original')}
    ${snapshot?`<dl class="int-dates"><div><dt>Snapshot observé</dt><dd>${esc(date(snapshot.observedAt))}</dd></div><div><dt>Meilleur prix vendeur</dt><dd>${esc(amount(snapshot.bestAsk))}</dd></div><div><dt>Liquidité rapportée</dt><dd>${esc(amount(snapshot.liquidity))}</dd></div><div><dt>Profondeur vérifiée</dt><dd>Non disponible dans ce relevé Gamma</dd></div></dl>`:''}
    ${rule?`<h3>Règle connue depuis le ${esc(date(rule.ingestedAt))}</h3><pre class="int2-rule-text">${esc(rule.text||'Texte indisponible')}</pre><p class="int-muted">${esc(rows(rule.categories).map(category=>categories[category]||category).join(' · '))}</p>${rule.resolutionSource?`<p class="int-muted">Source de résolution : ${esc(rule.resolutionSource)}</p>`:''}`:empty('Aucune règle disponible pour cet instant de connaissance.')}
    <details class="int2-events"><summary>Historique des règles (${rows(detail.history).length})</summary><ul class="int-runs">${rows(detail.history).map(version=>`<li><button type="button" data-int2-market="${esc(market.marketKey)}" data-int2-rule-at="${esc(version.ingestedAt)}"><strong>${version.previousVersionId?'Modification de règles':'Première version enregistrée'}</strong><small>Connue depuis ${esc(date(version.ingestedAt))}</small></button></li>`).join('')}</ul></details>
    ${state.topics.length?`<form data-int2-link-rule class="int2-link-form"><label>Dossier à relier<select name="topicId">${state.topics.map(topic=>`<option value="${esc(topic.id)}">${esc(topic.title)}</option>`).join('')}</select></label><button class="button secondary"${state.busy?' disabled':''}>Lier cette règle au dossier</button></form>`:''}
    <p class="int-warning int-muted">Un forfait avant le début, un abandon après le début et un marché secondaire doivent être examinés avec la règle de ce contrat précis et une chronologie sourcée.</p>
  </div></section>`;
}

function simulationDetailsMarkup(metrics){
  return `<p class="int-muted">Sorties fictives : ${metrics.simulatedExitPnlUsd==null?'Non établies':`${esc(amount(metrics.simulatedExitPnlUsd))} USD`} · Erreurs d’interprétation : ${esc(metrics.interpretationErrors??0)} · Faux positifs : ${esc(metrics.falsePositives??0)}.</p>${rows(metrics.byCategory).length?`<h3>Résultats par type de clause</h3><ul class="int2-ledger">${metrics.byCategory.map(item=>`<li><strong>${esc(categories[item.category]||item.category)}</strong><p>${esc(item.accepted)} position(s) fictive(s) · ${esc(item.resolved)} résolution(s) documentée(s) · net réalisé ${esc(amount(item.realizedNetUsd))} USD.</p></li>`).join('')}</ul>`:''}`;
}

function simulationMarkup(state){
  if(!state.simulation)return empty('Le bilan de simulation n’est pas encore disponible. Actualisez pour le consulter.');
  const value=state.simulation||{},session=value.session,metrics=value.metrics||{},busy=state.busy?' disabled':'';
  const labels={accepted:'Position fictive retenue',abstained:'Abstention',resolved:'Résolution documentée',marked:'Valorisation intermédiaire',correction:'Rectification ajoutée'};
  return `<section class="panel"><div class="panel-body"><div class="int-section-heading"><h2>Expérience fictive de 14 jours</h2><span class="int-badge">Simulation uniquement</span></div><p class="int-muted">800 € fictifs au départ · 40 € maximum par position · 160 € d’exposition simultanée. Les décisions sont conservées sans réécrire le passé.</p>${session?`<p>Du ${esc(date(session.startedAt))} au ${esc(date(session.endsAt))} · ${value.status==='window_complete'?'Fenêtre de collecte terminée':'Expérience en cours'}</p>`:`<p>Aucune expérience démarrée. Une clause détectée ne crée pas de position fictive et ne démontre aucun gain.</p><button type="button" class="button primary" data-int2-start-simulation${busy}>Démarrer l’expérience fictive</button>`}<div class="int2-metrics"><div><span>Capital initial fictif</span><strong>${esc(money(session?.parameters?.initialCapitalEurCents??80000))}</strong></div><div><span>Exposition ouverte</span><strong>${esc(money(metrics.exposureEurCents))}</strong></div><div><span>Exposition maximale observée</span><strong>${esc(money(metrics.maxObservedExposureEurCents))}</strong></div><div><span>Résultat net réalisé</span><strong>${esc(money(metrics.realizedNetEurCents))}</strong></div><div><span>Résultat brut réalisé</span><strong>${esc(money(metrics.realizedGrossEurCents))}</strong></div><div><span>Valorisation non réalisée</span><strong>${esc(money(metrics.unrealizedEurCents))}</strong></div></div>${metrics.realizedGrossUsd!=null||metrics.realizedNetUsd!=null?`<p class="int-muted">Résultats documentés en dollars : brut ${esc(amount(metrics.realizedGrossUsd))} USD · net ${esc(amount(metrics.realizedNetUsd))} USD. Leur conversion en euros peut rester non établie.</p>`:''}<p class="int-muted">${esc(metrics.accepted??0)} position(s) fictive(s) retenue(s) · ${esc(metrics.rejected??0)} signal(s) rejeté(s) · ${esc(metrics.openPositions??0)} position(s) ouverte(s). Un résultat nul sans décisions reste une absence d’observations.</p><p class="int-muted">Référence : ${esc(metrics.baseline?.name||'Conserver 800 euros fictifs en espèces')} · résultat de référence ${esc(money(metrics.baseline?.pnlEurCents??0))}.</p>${simulationDetailsMarkup(metrics)}${textList(value.limitations)}<h3>Journal des décisions</h3>${value.journalTruncated?'<p class="int-muted">Les 50 dernières entrées sont affichées ; les métriques portent sur tout le journal conservé.</p>':''}${rows(value.events).length?`<ul class="int2-ledger">${value.events.map(event=>`<li><strong>${esc(labels[event.kind]||'Événement enregistré')}</strong><small>${esc(date(event.recordedAt))} · ${esc(event.marketKey||'Expérience')}</small><p>${esc(event.reason||event.data?.reason||'Données enregistrées pour cette décision.')}</p></li>`).join('')}</ul>`:empty('Aucune décision simulée enregistrée. Les données de prix, profondeur, frais et preuves doivent être disponibles à l’instant du signal.')}</div></section>`;
}

export function intelligenceV2Markup(state){
  const titles={investigations:'Enquêtes sourcées',rules:'Recherche des règles',simulation:'Simulation et résultats'};
  return `<div class="intelligence-page int2-page" aria-busy="${state.busy}"><header class="int-header"><div><div class="int-eyebrow">POLYLOLZ · INTELLIGENCE</div><h1>${titles[state.section]}</h1></div><button type="button" class="button" data-int2-refresh${state.busy?' disabled':''}>Actualiser</button></header><div role="status" aria-live="polite">${state.busy?'<p class="int-status">Lecture en cours…</p>':''}${state.notice?`<p class="int-status">${esc(state.notice)}</p>`:''}</div>${state.error?`<p class="int-error" role="alert">${esc(state.error)}</p>`:''}${state.section==='investigations'?investigationsMarkup(state):state.section==='rules'?rulesMarkup(state):(demoReplayMarkup()+simulationMarkup(state))}<footer class="int-budget">V2 : ${state.budget.requests} / ${INTELLIGENCE_V2_UI_LIMITS.requests} requêtes · ${Math.ceil(state.budget.bytes/1024)} Kio de JSON traité · budget distinct de l’onglet Preuves. Aucun rafraîchissement automatique.</footer></div>`;
}

export function mountIntelligenceV2(root,{api,win=window,doc=document,getTopics,getTopicId}={}){
  let active=true;
  const session=createIntelligenceV2Session({api,getTopics,getTopicId,available:()=>active&&!doc.hidden&&win.navigator.onLine!==false,onChange:state=>{root.innerHTML=intelligenceV2Markup(state);}});
  const click=event=>{
    const replay=event.target.closest('[data-demo-replay]');if(replay&&root.contains(replay)){root.querySelector('[data-demo-replay-result]').innerHTML=replayResult(replay.dataset.demoReplay);return;}
    const button=event.target.closest('[data-int2-refresh],[data-int2-investigation],[data-int2-collect],[data-int2-market],[data-int2-next],[data-int2-scan],[data-int2-movements],[data-int2-start-simulation],[data-int2-dispatch],[data-int2-proof]');
    if(!button||!root.contains(button)||button.disabled)return;
    if(button.hasAttribute('data-int2-refresh'))void session.refresh();
    else if(button.hasAttribute('data-int2-investigation'))void session.openInvestigation(button.dataset.int2Investigation);
    else if(button.hasAttribute('data-int2-collect'))void session.collect(button.dataset.int2Collect);
    else if(button.hasAttribute('data-int2-market'))void session.openRule(button.dataset.int2Market,button.dataset.int2RuleAt);
    else if(button.hasAttribute('data-int2-next'))void session.nextRules();
    else if(button.hasAttribute('data-int2-movements'))void session.movements();
    else if(button.hasAttribute('data-int2-scan'))void session.scan();
    else if(button.hasAttribute('data-int2-start-simulation'))void session.startSimulation();
    else if(button.hasAttribute('data-int2-dispatch'))void session.dispatch();
    else {event.preventDefault();const proof=doc.getElementById('int2-proof-'+button.dataset.int2Proof);if(proof&&root.contains(proof)){proof.open=true;proof.scrollIntoView({behavior:'smooth',block:'center'});proof.querySelector('summary')?.focus();}}
  };
  const change=event=>{const el=event.target;if(!root.contains(el))return;if(el.hasAttribute('data-int2-topic'))void session.selectTopic(el.value);else if(el.hasAttribute('data-int2-category'))void session.filterCategory(el.value);};
  const submit=event=>{if(!root.contains(event.target))return;if(event.target.hasAttribute('data-int2-create')){event.preventDefault();void session.create(new FormData(event.target).get('question'));}else if(event.target.hasAttribute('data-int2-link-rule')){event.preventDefault();void session.linkRule(new FormData(event.target).get('topicId'));}};
  const pause=()=>session.pause(),visibility=()=>{if(doc.hidden)pause();};
  root.addEventListener('click',click);root.addEventListener('change',change);root.addEventListener('submit',submit);doc.addEventListener('visibilitychange',visibility);win.addEventListener('offline',pause);
  return {open(section){active=true;return session.open(section);},pause(){active=false;session.pause();},dispose(){active=false;session.dispose();root.removeEventListener('click',click);root.removeEventListener('change',change);root.removeEventListener('submit',submit);doc.removeEventListener('visibilitychange',visibility);win.removeEventListener('offline',pause);root.innerHTML='';}};
}
