// Shell-side identity validation stays independent of the lazy public-book
// module so the cached shell can still open offline. The book uses the same
// uint256 contract in its standalone five-file public probe.
export function canonicalAssetId(value){
  if(typeof value!=='string'||!/^(?:0|[1-9]\d{0,77}|0x[a-f0-9]{64})$/i.test(value))throw Error('invalid_asset');
  const parsed=BigInt(value);if(parsed>(1n<<256n)-1n)throw Error('invalid_asset');return parsed.toString();
}
// Both the chart and the public book must admit exactly the same identities.
// A separate token list corroborates the outcome; it never supplies a fallback.
export function selectableOutcomes(market) {
  return (Array.isArray(market?.outcomes)?market.outcomes:[]).slice(0,32).flatMap((outcome,index)=>{
    try {
      const assetId=canonicalAssetId(outcome?.tokenId);
      if(market.tokenIds!==undefined && (!Array.isArray(market.tokenIds)||canonicalAssetId(market.tokenIds[index])!==assetId))return [];
      return [{index,assetId,tokenId:outcome.tokenId,name:String(outcome.name || `Issue ${index+1}`).slice(0,200)}];
    }catch{return [];}
  });
}
export const categories = [
  ['', 'Tous les marchés'], ['sports', 'Sport'], ['politics', 'Politique'],
  ['breaking', 'Actualité'], ['crypto', 'Crypto'], ['economy', 'Économie'],
  ['tech', 'Tech'], ['culture', 'Culture'], ['geopolitics', 'Géopolitique'],
  ['elections', 'Élections'], ['finance', 'Finance'], ['weather', 'Météo'],
];
export const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function nativeConnectionMarkup(data = {}) {
  data ??= {};
  const status=data.status || {};
  const labels={
    VAULT_LOCKED:['Accès privé verrouillé','Déverrouillez votre espace Kinmade pour utiliser cette connexion.'],
    FACTORY_STOP_ACTIVE:['Envois suspendus','Les envois sont arrêtés dans votre espace Kinmade.'],
    CONNECTED:['Connexion active','Les demandes peuvent être transmises à votre Dotlolz.'],
    EVENT_LIMIT_REACHED:['Limite d’envoi atteinte','Aucune nouvelle demande ne peut être envoyée pour le moment.'],
    DAILY_LIMIT_REACHED:['Limite quotidienne atteinte','Les 50 demandes du jour ont été utilisées. Une nouvelle demande sera possible après minuit UTC.'],
    OWNER_ARCHIVE_REQUIRED:['Capacité de conservation atteinte','Les 2 000 demandes sont conservées. Un archivage validé est nécessaire avant de nouvelles analyses.'],
    AWAITING_CHATGPT_SUBSCRIPTION:['Activation nécessaire dans Dotlolz','Activez l’événement « polylolz.message.created » dans votre Dotlolz existant pour recevoir les demandes.'],
    VERIFYING_CALLBACK:['Vérification en cours','ChatGPT doit encore confirmer la connexion avant de recevoir les demandes.'],
    DISCONNECTED:['Aucune connexion sélectionnée','Choisissez la connexion de votre Dotlolz existant.'],
  };
  const known=Object.hasOwn(labels,status.reason)?labels[status.reason]:null;
  const [label,message]=(status.reason==='CONNECTED' && status.available!==true ? null : known) || ['État de connexion indisponible','L’état actuel de la connexion n’a pas pu être confirmé.'];
  const connections=(Array.isArray(data.connections)?data.connections:[]).filter(c=>c && typeof c.id==='string' && c.id);
  return `<div class="status-row"><span>Votre assistant</span><div><strong>${esc(label)}</strong><p class="subtitle">${esc(message)}</p>${status.expiresAt?`<p class="subtitle">Connexion valable jusqu’au ${esc(dateTime(status.expiresAt))}.</p>`:''}</div></div><form id="native-form" class="spaced"><label for="native-grant">Connexion de votre Dotlolz</label><select class="select wide" id="native-grant" name="grantId" required${connections.length?'':' disabled'}><option value="" selected>Choisir une connexion existante</option>${connections.map(c=>`<option value="${esc(c.id)}">${esc(c.clientName || 'Connexion ChatGPT')} · ${esc(dateTime(c.createdAt))}</option>`).join('')}</select>${connections.length?'':'<p class="subtitle">Aucune connexion existante n’est disponible.</p>'}<div class="save-row"><button class="button primary wide" type="submit" disabled>Utiliser cette connexion</button></div></form>${status.grantId?'<p class="spaced"><button class="button" type="button" data-native-disconnect>Déconnecter</button></p>':''}<p class="error-box" data-native-error role="alert" hidden></p>`;
}
export function safeUrl(value) {
  try { const url = new URL(String(value)); return ['https:', 'http:'].includes(url.protocol) && !url.username && !url.password ? url.href : ''; } catch { return ''; }
}
export function finiteNumber(value) {
  if(typeof value!=='number' && (typeof value!=='string'||!value.trim()||!/^[-+]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[-+]?\d+)?$/i.test(value.trim())))return null;
  const parsed=Number(value);return Number.isFinite(parsed)?parsed:null;
}
export function pct(value) {
  const number = finiteNumber(value);
  if(number===null)return '—';
  return number < 0 || number > 1 ? '—' : `${new Intl.NumberFormat('fr-FR', {maximumFractionDigits: number > 0 && number < .01 ? 1 : 0}).format(number * 100)} %`;
}
export function amount(value) {
  const number=finiteNumber(value);if(number===null)return 'Indisponible';
  return `${new Intl.NumberFormat('fr-FR', {notation: 'compact', maximumFractionDigits: 1}).format(number)} $`;
}
export function dateTime(value, short = false) {
  const date = new Date(value);
  if (!value || !Number.isFinite(date.getTime())) return 'Indisponible';
  return new Intl.DateTimeFormat('fr-FR', {timeZone:'Europe/Paris', day:'numeric',month:'short', ...(short ? {} : {year:'numeric',hour:'2-digit',minute:'2-digit'})}).format(date);
}
export const outcomeLabel = value => ({yes:'Oui',no:'Non'}[String(value).toLowerCase()] ?? value ?? 'Issue');
export function stateLabel(market) {
  if (market.resolved) return 'Résolu';
  if (market.closed) return 'Fermé';
  if (market.archived) return 'Archivé';
  if (market.active === false) return 'Inactif';
  if (market.acceptingOrders === false) return 'Négociation suspendue';
  return 'Ouvert';
}
export const pending = status => ['pending', 'queued', 'accepted', 'running', 'processing', 'submitted', 'dispatching'].includes(status);
export const analysisDeadlineLabel = analysis => analysis.expiresAt ? `Réponse possible jusqu’au ${dateTime(analysis.expiresAt)} (heure de Paris).` : 'Échéance de réponse indisponible.';
export const POLL_MAX_READS = 60;
export const POLL_WINDOW_MS = 20 * 60 * 1000;
export const POLL_INTERVAL_MS = 20 * 1000;
export const canPollAnalysis = ({status,hidden,online,attempts,elapsed}) => pending(status) && !hidden && online && attempts < POLL_MAX_READS && elapsed < POLL_WINDOW_MS;
export const LIVE_REFRESH_MS = 60 * 1000;
export const LIVE_MAX_REFRESHES = 20;
export const LIVE_WINDOW_MS = 20 * 60 * 1000;
const inactiveLiveStates = new Set(['suspended','sus','postponed','pst','canceled','cancelled','can','abandoned','abd','final','ft','ftot','ftnr','fot','ended','finished','completed','notstarted','scheduled','ns','tbd','delayed','pregame']);
export function isLiveEvent(event, now = Date.now()) {
  if(event?.live !== true || event?.ended === true || event?.closed === true || event?.archived === true)return false;
  if([event.gameStatus,event.period].some(value=>typeof value==='string' && inactiveLiveStates.has(value.toLowerCase().replace(/[\s_/-]/g,''))))return false;
  const date = value => typeof value==='string' ? Date.parse(value) : NaN;
  const finished=date(event.finishedTimestamp),start=date(event.startTime),end=date(event.endDate);
  return !(Number.isFinite(finished)&&finished<=now+300000 || Number.isFinite(start)&&start>now+300000 || Number.isFinite(end)&&end<now-86400000);
}
export function liveEventMarkup(event, paused = false) {
  if (!isLiveEvent(event)) return '';
  const supplied = value => (typeof value === 'string' && value.trim()) || (typeof value === 'number' && Number.isFinite(value));
  const details = [['Score', event.score], ['Période', event.period], ['Temps annoncé', event.elapsed], ['Statut', event.gameStatus]].filter(([,value]) => supplied(value));
  return `<div class="live-meta"><span class="live-tag${paused?' paused':''}">${paused?'Relevé Live':'Live'}</span>${details.length?`<span>${details.map(([label,value])=>`${esc(label)} : ${esc(value)}`).join(' · ')}</span>`:''}</div>`;
}
export const discoveryCriteria = 'Le meilleur potentiel argumenté, avec liquidité, règles claires et risques détaillés';
export function analysisHref(analysis) {
  return analysis.kind==='discovery' ? `#/discovery?analysis=${encodeURIComponent(analysis.id)}` : `#/market/${encodeURIComponent(analysis.marketId)}?analysis=${encodeURIComponent(analysis.id)}`;
}
export function discoveryRequest({requestId,horizon='today',criteria=discoveryCriteria,question='',parent=null}) {
  const scope=parent?.discovery || {horizon,criteria};
  return {kind:'discovery',requestId,horizon:scope.horizon,criteria:scope.criteria || discoveryCriteria,...(parent?{parentId:parent.id}:{}),...(question?{question}:{})};
}
export function discoveryScopeMarkup(scope) {
  if(!scope)return '';
  const coverage=scope.coverage || {};
  const number=(...values)=>values.find(value=>Number.isInteger(value)&&value>=0);
  const examined=number(coverage.examined,coverage.scanned,coverage.considered);
  const retained=number(coverage.retained,coverage.included,coverage.eligible,coverage.candidates);
  const counts=[examined!=null?`${examined} marchés examinés`:null,retained!=null?`${retained} dossiers retenus`:null].filter(Boolean).join(' · ');
  return `<div class="discovery-scope"><strong>${scope.horizon==='week'?'Cette semaine':'Aujourd’hui'} · Échéances annoncées</strong><p>${esc(dateTime(scope.startsAt))} → ${esc(dateTime(scope.endsAt))} exclu<br>Europe/Paris</p><p>${esc(scope.criteria || discoveryCriteria)}</p><p class="notice warning">Sélection parmi les marchés examinés ; couverture partielle.${counts?` ${esc(counts)}.`:''}${coverage.message?` ${esc(coverage.message)}`:''}</p>${Array.isArray(scope.candidates)&&scope.candidates.length?`<details class="disclosure"><summary>${scope.candidates.length} dossiers transmis, sans classement automatique</summary><ul>${scope.candidates.slice(0,20).map(item=>`<li><a href="#/market/${encodeURIComponent(item.id)}">${esc(item.question || item.id)}</a> · ${esc(dateTime(item.endDate))}${item.status?` · ${esc(item.status==='closed'?'Désormais fermé':item.status==='absent'?'Indisponible':item.status)}`:''}</li>`).join('')}</ul></details>`:''}${Array.isArray(scope.excluded)&&scope.excluded.length?`<details class="disclosure"><summary>${scope.excluded.length} exclusions documentées</summary><ul>${scope.excluded.slice(0,20).map(item=>`<li>${esc(item.question || item.marketId || item.id || 'Marché')} : ${esc(item.reason || item.message || 'Dossier incomplet')}</li>`).join('')}</ul></details>`:''}</div>`;
}
export const analysisLabel = status => ({pending:'En attente',queued:'En attente',accepted:'Demande acceptée',running:'En cours',processing:'En cours',submitted:'Transmise à Dotlolz',dispatching:'Transmission',completed:'Terminée',succeeded:'Terminée',failed:'Échouée',error:'Échouée',expired:'Délai dépassé',timed_out:'Délai dépassé',blocked:'Indisponible'}[status] ?? status ?? 'Indisponible');
export function chartPoints(points) {
  return (Array.isArray(points) ? points : []).map(p=>({t:finiteNumber(p?.t),p:finiteNumber(p?.p)})).filter(p=>p.t!==null&&p.p!==null&&p.p>=0&&p.p<=1).sort((a,b)=>a.t-b.t);
}
export function isStale(value, maxAge = 300000) {
  const time = new Date(value).getTime();
  return !Number.isFinite(time) || Date.now() - time > maxAge;
}
export function reportText(value) {
  if (typeof value === 'string') return value;
  if (!value) return '';
  if (typeof value.markdown === 'string') return value.markdown;
  if (typeof value.content === 'string') return value.content;
  return JSON.stringify(value, null, 2);
}
export function mergeAnalysis(summary, detail) {
  return {...summary,...detail,rulesChanged:detail?.rulesChanged ?? summary?.rulesChanged ?? false};
}
export function mergeCatalogEvents(previous, incoming) {
  const events=new Map(previous.map(event=>[String(event.id),event]));
  for (const event of incoming) {
    const existing=events.get(String(event.id));
    const markets=new Map((existing?.markets || []).map(market=>[String(market.id),market]));
    for (const market of event.markets || []) markets.set(String(market.id),{...markets.get(String(market.id)),...market});
    events.set(String(event.id),{...existing,...event,markets:[...markets.values()]});
  }
  return [...events.values()];
}
export function catalogOnReturn(cache, filters, returning) {
  return returning && cache?.key===JSON.stringify(filters) ? cache : null;
}
const publicFields=new Set(['key','data','events','markets','market','event','marketCount','nextCursor','coverage','status','message','fetchedAt','id','title','slug','image','category','eventId','question','groupItemTitle','outcomes','name','price','volume','liquidity','endDate','closed','resolved','active','acceptingOrders','archived','description','rules','resolutionSource','clarifications','clarificationStatus','officialUrl','conditionId','tokenId','tokenIds','version','lastTradePrice','bestBid','bestAsk','url','text']);
export function publicCacheData(value) {
  if(Array.isArray(value))return value.map(publicCacheData);
  if(!value || typeof value!=='object')return value;
  return Object.fromEntries(Object.entries(value).filter(([key])=>publicFields.has(key)).map(([key,item])=>[key,publicCacheData(item)]));
}
/** Bound decoded response bytes while streaming; Content-Length alone is not trusted. */
export async function boundedResponseJson(response,maximum){
  if(!Number.isSafeInteger(maximum)||maximum<1||maximum>1048576)throw new Error('Budget de réponse invalide.');
  const tooLarge=()=>Object.assign(new Error('Réponse au-delà du budget de lecture.'),{status:413});
  if(Number(response.headers.get('content-length'))>maximum){await response.body?.cancel();throw tooLarge();}
  if(!response.body)throw new Error('Réponse vide.');
  const reader=response.body.getReader(),chunks=[];let total=0;
  try{
    for(;;){const {done,value}=await reader.read();if(done)break;total+=value.byteLength;if(total>maximum)throw tooLarge();chunks.push(value);}
    const bytes=new Uint8Array(total);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.byteLength;}
    return JSON.parse(new TextDecoder().decode(bytes));
  }finally{await reader.cancel().catch(()=>{});reader.releaseLock();}
}
