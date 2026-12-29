import {esc} from './ui-helpers.mjs';

const zones={world:'Monde',europe:'Europe',middleEast:'Moyen-Orient',eastAsia:'Asie orientale',northAmerica:'Amérique du Nord',southAmerica:'Amérique du Sud',africa:'Afrique'};
const categories={'':'Toutes les catégories',earthquake:'Séismes',civil_alert:'Alertes civiles',hydrology:'Hydrologie',disaster:'Catastrophes',satellite:'Observations satellite',geopolitics:'Géopolitique',economy:'Économie',science:'Publications scientifiques',regulation:'Réglementation'};
const provenance={reported_alert:'Alerte publiée',institutional_observation:'Observation institutionnelle',attributed_statement:'Déclaration attribuée',unverified_report:'Signalement à vérifier',satellite_metadata:'Métadonnées satellite'};
const date=value=>Number.isFinite(Date.parse(value))?new Intl.DateTimeFormat('fr-FR',{dateStyle:'short',timeStyle:'short'}).format(new Date(value)):'Date inconnue';
const opt=(value,label,current)=>`<option value="${esc(value)}"${value===current?' selected':''}>${esc(label)}</option>`;
const options=(record,current)=>Object.entries(record).map(([key,label])=>opt(key,label,current)).join('');
const action=(attr,value,label)=>`<button class="button small" type="button" data-net-${attr}="${esc(value)}">${esc(label)}</button>`;
function sourceLink(href,label){
  try{const u=new URL(href);if(u.protocol==='https:'&&!u.username&&!u.password)return `<a href="${esc(u.href)}" rel="noopener noreferrer" referrerpolicy="no-referrer" target="_blank">${esc(label)} ↗</a>`;}catch{}
  return esc(label);
}
export function graphMarkup(view,focus=''){
  const nodes=view.nodes||[],edges=view.edges||[],active=nodes.find(n=>n.id===focus);
  if(!nodes.length)return '<p>Aucune relation documentée à cette date.</p>';
  const byId=new Map(nodes.map(n=>[n.id,n])),adjacent=new Map(nodes.map(n=>[n.id,new Set()]));
  const recorded=edges.filter(e=>byId.has(e.subject)&&byId.has(e.object));
  for(const e of recorded){adjacent.get(e.subject).add(e.object);adjacent.get(e.object).add(e.subject);}
  const ranked=[...nodes].sort((a,b)=>adjacent.get(b.id).size-adjacent.get(a.id).size||a.name.localeCompare(b.name,'fr'));
  const seeds=active?[active]:ranked,points=new Map(),ordered=[];let rows=0,columns=1;
  for(const seed of seeds){
    if(points.has(seed.id))continue;
    let frontier=[seed],level=0,height=1;
    const queued=new Set([seed.id]);
    while(frontier.length){
      const next=[];
      frontier.forEach((n,index)=>{
        ordered.push(n);points.set(n.id,{x:110+level*224,y:36+(rows+index)*69});
        if(active&&level>=1)return;
        for(const neighbor of adjacent.get(n.id)){
          if(!queued.has(neighbor)&&!points.has(neighbor)){queued.add(neighbor);next.push(byId.get(neighbor));}
        }
      });
      height=Math.max(height,frontier.length);columns=Math.max(columns,level+1);
      frontier=next.sort((a,b)=>a.name.localeCompare(b.name,'fr'));level++;
    }
    rows+=height+1;
  }
  const visibleEdges=recorded.filter(e=>points.has(e.subject)&&points.has(e.object)&&(!active||e.subject===focus||e.object===focus));
  const lines=visibleEdges.map(e=>{
    const a=points.get(e.subject),b=points.get(e.object);
    return `<line x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}" stroke="#7193ab" stroke-width="2"><title>${esc(e.text)}</title></line>`;
  });
  const dots=ordered.map(n=>{
    const p=points.get(n.id),selected=n.id===focus;
    return `<g role="button" tabindex="0" aria-label="${esc(n.name)}" data-net-node="${esc(n.id)}" aria-pressed="${selected}"><rect x="${p.x-94}" y="${p.y-22}" width="188" height="45" rx="6" fill="${selected?'#284b68':'#223547'}" stroke="${selected?'#74b9ff':'#426078'}"/><text x="${p.x}" y="${p.y+5}" text-anchor="middle" fill="#eef4fa" font-size="12">${esc(n.name.length>25?n.name.slice(0,24)+'…':n.name)}</text><title>${esc(n.name)}</title></g>`;
  });
  const width=columns*224,height=Math.max(84,rows*69-40);
  const proofs=visibleEdges.map(e=>{const d=view.documents.find(item=>item.versionId===e.versionId);return `<li><strong>${esc(byId.get(e.subject).name)} → ${esc(byId.get(e.object).name)}</strong><p>${esc(e.text)}</p>${d?sourceLink(d.url,d.title):''} · ${esc(e.originFamily)} · enregistrée le ${esc(date(e.ingestedAt))}</li>`;});
  return `<label>Explorer les voisins <select data-net-focus>${opt('','Toutes les entités',focus)}${nodes.map(n=>opt(n.id,n.name,focus)).join('')}</select></label>
    <div class="geo-graph-scroll" tabindex="0" aria-label="Zone de déplacement du graphe"><svg viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" role="group" aria-label="Relations du dossier">${lines.join('')}${dots.join('')}</svg></div>
    <h3>${active?'Relations de '+esc(active.name):'Relations et preuves'}</h3><ul>${proofs.join('')||'<li>Aucune relation documentée pour cette sélection.</li>'}</ul>`;
}
const fixing=value=>typeof value==='number'&&Number.isFinite(value)?value.toLocaleString('fr-FR',{maximumFractionDigits:6}):'Inconnu';
export function relationReason(reason){
  if(reason.kind==='official_reference')return `Référence CAP explicite · ${esc(reason.messageType==='Cancel'?'Annulation':'Mise à jour')} du message ${esc(reason.reference)}. Le lien est déclaré par l’émetteur.`;
  if(reason.kind==='statistical_reference'&&(!Number.isFinite(reason.nbp)||!Number.isFinite(reason.canadianCross)))return `Période ${esc(reason.period)} · ${esc(reason.baseSource)} ${fixing(reason.baseValue)} · ${esc(reason.otherSource)} ${fixing(reason.otherValue)} · Écart ${fixing(reason.signedDelta)} ${esc(reason.unit)}. Comparaison des références publiées.`;
  if(reason.kind==='statistical_reference')return `Période ${esc(reason.period)} · NBP ${fixing(reason.nbp)} · Taux croisé canadien ${fixing(reason.canadianCross)} · Écart (Canada moins Pologne) ${fixing(reason.difference)} ${esc(reason.unit)}. Les méthodes et les heures de référence peuvent différer.`;
  if(reason.kind==='document_reference')return `Référence commune ${esc(reason.reference)} · ${esc(reason.hours)} h d’écart. Vérifier l’indépendance des publications.`;
  return `${esc(reason.hazard)} · ${esc(reason.kilometres)} km et ${esc(reason.hours)} h d’écart. Vérifier l’indépendance des observations.`;
}
function graph(view,focus,historical){
  const topicSelect=`<label>Dossier <select name="topicId">${view.topics.map(t=>opt(t.id,t.title,view.topic?.id)).join('')}</select></label>`;
  if(view.event){
    const e=view.event;
    return `<div class="geo-network-event"><header><div><h2>${esc(e.title)}</h2><p>Version reçue le ${esc(date(e.observedAt))}</p></div>${action('map',e.id,'Voir sur la carte')}</header>
    <div class="geo-network-workspace"><section><h3>Liens documentés et rapprochements à vérifier</h3><div class="geo-proof-tree"><div class="geo-proof-origin"><small>Observation sélectionnée</small><strong>${esc(e.title)}</strong>${sourceLink(e.sourceUrl,'Publication originale')}</div>
    <ul>${view.related.map(r=>`<li><small>${esc(r.reason.kind==='official_reference'?'Lien documenté par l’émetteur':r.reason.kind==='statistical_reference'?'Même série et même journée':r.reason.kind==='document_reference'?'Référence documentaire commune':'Proximité géographique et temporelle')}</small>${action('event',r.id,r.title)}<p>${relationReason(r.reason)}</p>${sourceLink(r.sourceUrl,'Consulter la preuve')}</li>`).join('')||'<li>Aucun rapprochement trouvé dans les observations examinées.</li>'}</ul></div>${view.scanTruncated?'<p>Comparaison limitée aux 48 premières observations candidates.</p>':''}</section>
    <aside><h3>Dossiers reliés</h3>${view.topicLinks.map(l=>`<p>${action('topic',l.id,l.title)} · ${esc(l.reason)}${l.versionId!==e.versionId?' (autre version de cet événement)':''}</p>`).join('')||'<p>Aucun rattachement enregistré.</p>'}
    ${view.topics.length?`<form data-net-form="link">${topicSelect}<label>Pourquoi rattacher cette version ? <input name="reason" required minlength="3" maxlength="300"></label><button class="button">Relier au dossier</button></form>`:''}</aside></div></div>`;
  }
  if(!view.topic)return '<p>Aucun dossier connu sur cette période.</p>';
  return `<h2>Graphe des relations</h2><form data-net-form="filter">${topicSelect}<label>Connaissance au (UTC) <input name="asOf" type="datetime-local" value="${historical?esc(historical.slice(0,16)):''}"></label><button class="button">Afficher</button></form>
    <h3>${esc(view.topic.title)}</h3>${action('topic',view.topic.id,'Ouvrir le dossier')}${graphMarkup(view,focus)}${view.limits?.edgesTruncated||view.limits?.documentsTruncated?'<p>Le graphe représente la page de preuves chargée.</p>':''}
    <h3>Observations rattachées</h3>${view.events.map(e=>`<p>${action('map-version',e.versionId,e.title)} · ${esc(e.reason)} · ${esc(date(e.observedAt))}</p>`).join('')||'<p>Ouvrez une observation depuis la carte pour rattacher sa version à ce dossier.</p>'}`;
}
function alertKind(a){if(a.messageType==='Cancel'||a.sourceStatus==='cancelled')return 'Annulation';if(a.sourceStatus==='ended')return 'Alerte close';if(a.previousVersionId||a.messageType==='Update')return 'Mise à jour';return 'Nouvelle observation reçue';}
function inbox(view){
  return `<h2>Alertes internes</h2><details><summary>Suivis (${view.watches.filter(w=>!w.stopped).length} actifs)</summary>
    ${view.watches.map(w=>`<p>${esc(w.label)} · ${esc(zones[w.zone]||w.zone)} · ${esc(categories[w.category]||w.category)} ${esc(w.theme)} ${w.stopped?' · arrêté':action('stop',w.id,'Arrêter')}</p>`).join('')}
    <form data-net-form="watch"><label>Nom du suivi <input name="label" required maxlength="80"></label><label>Thème ou expression <input name="theme" maxlength="80"></label><label>Catégorie <select name="category">${options(categories,'')}</select></label><label>Zone <select name="zone">${options(zones,'world')}</select></label><button class="button">Suivre les prochaines observations</button></form></details>
    ${view.items.map(a=>`<article class="int-panel"><h3>${esc(a.title)}</h3><p>${esc(alertKind(a))} · ${esc(a.sourceId)} · ${esc(provenance[a.verification]||'Provenance à vérifier')}${a.severity?' · '+esc(a.severity):''}</p><p>Événement le ${esc(date(a.occurredAt))} · version reçue le ${esc(date(a.observedAt))}</p><p>Suivis correspondants · ${(a.watchIds||[]).map(id=>esc(view.watches.find(w=>w.id===id)?.label||'Suivi')).join(', ')}</p>${sourceLink(a.sourceUrl,'Source')} ${action('alert-event',a.versionId,'Explorer cette version')} ${a.acknowledgedAt?'Acquittée le '+esc(date(a.acknowledgedAt)):action('ack',a.versionId,'Acquitter')}</article>`).join('')||'<p>Aucune alerte reçue pour vos suivis.</p>'}
    ${view.next?action('next','','Page suivante'):''}`;
}

export function mountIntelligenceNetwork(root,{api,win=window,doc=document,onNavigateTopic=()=>{},onNavigateEvent=()=>{}}={}){
  let section='network',context={},view=null,focus='',controller=null,revision=0,paused=true,disposed=false,requests=0,bytes=0,blocked=false,notice='';
  function paint(){
    if(disposed||paused)return;
    root.innerHTML=`<section class="int-panel">${view?(section==='alerts'?inbox(view):graph(view,focus,context.asOf)):''}${controller?'<p role="status">Chargement…</p>':''}${notice?`<p role="status">${esc(notice)}</p>`:''}${!controller?action('refresh','','Actualiser'):''}</section>`;
  }
  async function run(mutation,body){
    if(disposed||paused||controller)return;
    if(doc.hidden||win.navigator.onLine===false){notice='Lecture en pause. Revenez en ligne pour actualiser.';paint();return;}
    if(blocked||requests+(mutation?2:1)>32){notice='Limite de cette ouverture atteinte.';paint();return;}
    const own=++revision;controller=new AbortController();notice='';paint();
    const signal=AbortSignal.any([controller.signal,AbortSignal.timeout(10000)]);
    async function call(path,opts={}){
      if(signal.aborted||own!==revision||doc.hidden||win.navigator.onLine===false)throw new Error('Lecture interrompue.');
      requests++;const result=await api('/intelligence/network/'+path,{...opts,signal});
      const size=new TextEncoder().encode(JSON.stringify(result)).length;bytes+=size;
      if(size>262144||bytes>4194304){blocked=true;throw new Error('Limite de données atteinte.');}return result;
    }
    try{
      if(mutation)await call(mutation,{method:'POST',body});
      const path=section==='alerts'?'alerts':'graph',query=new URLSearchParams(Object.entries(context).filter(([,v])=>v));
      const result=await call(path+(query.size?'?'+query:''));
      if(own===revision){view=result;if(mutation==='links'&&context.asOf)notice='Rattachement enregistré maintenant. La vue historique conserve son horodatage.';}
    }catch(e){if(own===revision){if(e.status===402||e.status===429||e.status>=500)blocked=true;notice=e.message||'Lecture indisponible.';}}
    finally{if(own===revision){controller=null;paint();}}
  }
  function pause(){revision++;controller?.abort();controller=null;paused=true;}
  function open(value,input={}){
    pause();section=value==='alerts'?'alerts':'network';context={...(input||{})};view=null;focus='';notice='';paused=false;return run();
  }
  function click(evt){
    const el=evt.target.closest?.('button,[data-net-node]');if(!el||!root.contains(el)||paused||controller||el.disabled)return;
    const d=el.dataset;
    if('netRefresh' in d){if(section==='alerts')context={};void run();}
    else if('netNode' in d){focus=focus===d.netNode?'':d.netNode;paint();}
    else if(d.netMap&&view.event)onNavigateEvent(d.netMap,view.asOf,view.event.versionId);
    else if(d.netMapVersion){const e=view.events.find(v=>v.versionId===d.netMapVersion);if(e)onNavigateEvent(e.id,view.asOf,e.versionId);}
    else if(d.netTopic)onNavigateTopic(d.netTopic,context.asOf);
    else if(d.netEvent){const e=view.related.find(v=>v.id===d.netEvent);if(e)void open('network',{eventId:e.id,asOf:view.asOf,versionId:e.versionId});}
    else if(d.netAlertEvent){const e=view.items.find(v=>v.versionId===d.netAlertEvent);if(e)void open('network',{eventId:e.id,asOf:e.observedAt});}
    else if(d.netAck)void run('alerts/ack',{versionId:d.netAck});
    else if(d.netStop)void run('watches/stop',{id:d.netStop});
    else if('netNext' in d&&view.next){context=view.next;void run();}
  }
  function submit(evt){
    const form=evt.target;if(!form.dataset.netForm||!root.contains(form))return;evt.preventDefault();if(paused||controller)return;
    const data=Object.fromEntries(new FormData(form));
    if(form.dataset.netForm==='filter')void open('network',{topicId:data.topicId,...(data.asOf?{asOf:new Date(data.asOf+'Z').toISOString()}:{})});
    if(form.dataset.netForm==='watch')void run('watches',{...data,requestId:win.crypto.randomUUID()});
    if(form.dataset.netForm==='link'&&view.event)void run('links',{topicId:data.topicId,versionId:view.event.versionId,reason:data.reason});
  }
  function key(evt){if(evt.target.hasAttribute?.('data-net-node')&&['Enter',' '].includes(evt.key)){evt.preventDefault();click(evt);}}
  function change(evt){if(evt.target.hasAttribute?.('data-net-focus')){focus=evt.target.value;paint();}}
  function inactive(){if(controller){revision++;controller.abort();controller=null;notice='Lecture interrompue. Actualisez pour reprendre.';paint();}}
  function visibility(){if(doc.hidden)inactive();}
  root.addEventListener('click',click);root.addEventListener('submit',submit);root.addEventListener('keydown',key);root.addEventListener('change',change);
  doc.addEventListener('visibilitychange',visibility);win.addEventListener('offline',inactive);
  return {open,pause,dispose(){pause();disposed=true;root.removeEventListener('click',click);root.removeEventListener('submit',submit);root.removeEventListener('keydown',key);root.removeEventListener('change',change);doc.removeEventListener('visibilitychange',visibility);win.removeEventListener('offline',inactive);root.innerHTML='';}};
}
