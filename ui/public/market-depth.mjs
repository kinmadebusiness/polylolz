import {dateTime, esc, outcomeLabel, selectableOutcomes} from './ui-helpers.mjs';
import {estimateDepth} from './market-book.mjs';
import {createMarketStream} from './market-stream.mjs';

const FRAME_MS = 250, AGE_MS = 1000, DISPLAY_LEVELS = 6;
const terminal = new Set(['paused','exhausted','unavailable','resolved']);
const statuses = {
  idle: ['En attente', 'muted'],
  connecting: ['Ouverture du carnet fictif', 'muted'],
  live: ['Carnet fictif actif', 'fresh'],
  stale: ['Carnet ancien — à vérifier', 'warning'],
  reconnecting: ['Reconnexion en cours', 'warning'],
  paused: ['Flux en pause', 'warning'],
  snapshot: ['Instantané fictif', 'muted'],
  exhausted: ['Limite de consultation atteinte', 'warning'],
  unavailable: ['Flux indisponible', 'warning'],
  resolved: ['Marché résolu — flux arrêté', 'muted'],
};
const numberText = value => value === null || value === undefined || value === '' ? 'Indisponible' : esc(String(value).replace('.', ','));
const priceText = value => value === null || value === undefined ? 'Indisponible' : `${numberText(value)} pUSD`;
const timeText = value => Number.isFinite(value) && value > 0 ? esc(new Date(value).toLocaleTimeString('fr-FR', {hour:'2-digit',minute:'2-digit',second:'2-digit'})) : 'non fournie';
const ageText = (value, now) => {
  if (!Number.isFinite(value) || value <= 0 || !Number.isFinite(now)) return 'âge inconnu';
  const seconds = Math.max(0, Math.floor((now-value)/1000));
  return seconds < 60 ? `il y a ${seconds} s` : `il y a ${Math.floor(seconds/60)} min`;
};
const usableBook = view => Boolean(view?.book?.fresh && view.book.synchronized && view.book.consistent && !view.book.resolved && !view.reading && ['live','snapshot'].includes(view.status));
const countText = value => Number.isSafeInteger(value) && value >= 0 ? numberText(value) : 'Indisponible';
const exhaustionDescriptions = Object.freeze({
  duration_ms: ['Durée maximale de cette consultation atteinte', 'ms'],
  total_bytes: ['Budget cumulé de données reçues dépassé', 'octets'],
  frame_bytes: ['Taille maximale d’un message public dépassée', 'octets'],
  frame_count: ['Nombre maximal de messages reçus dépassé', 'messages'],
  frame_rate: ['Rafale trop rapide pour cette vue mobile', 'messages sur une seconde'],
  batch_events: ['Nombre maximal d’événements dans un lot dépassé', 'événements'],
  empty_batch: ['Lot public vide reçu', 'événements'],
  snapshot_bytes: ['Taille maximale de la réponse ponctuelle dépassée', 'octets'],
});
function exhaustionMessage(detail) {
  if (!detail || !Object.hasOwn(exhaustionDescriptions, detail.code)) return 'Cause précise de l’arrêt indisponible. Aucune reconnexion ou lecture supplémentaire n’est lancée.';
  const [description, unit] = exhaustionDescriptions[detail.code];
  const threshold = detail.code === 'empty_batch' ? 'minimum attendu' : 'limite';
  return `${description} : ${countText(detail.observed)} ${unit} ; ${threshold} ${countText(detail.limit)}. Cette ouverture reste arrêtée. Aucune reconnexion ou lecture supplémentaire n’est lancée.`;
}

/** Presentation never upgrades a REST snapshot, heartbeat or stale book to live. */
export function depthStatus(view = {}, now = Date.now()) {
  const book = view.book;
  let status = statuses[view.status] ? view.status : 'unavailable';
  if (view.source === 'rest' && status === 'live') status = 'snapshot';
  if ((status === 'live' || status === 'snapshot' && book && !view.reading) && !usableBook(view)) status = 'stale';
  let [label, tone] = statuses[status];
  let message = status === 'live' ? 'Carnet synthétique rejoué localement. Aucune cotation réelle ni exécution.' :
    status === 'snapshot' ? 'Lecture ponctuelle, sans mise à jour continue. Reprenez le flux pour recevoir ses changements.' :
    status === 'reconnecting' ? 'La profondeur précédente n’est plus actuelle. Un nouveau carnet complet est nécessaire.' :
    status === 'stale' ? 'Le carnet n’est plus assez récent ou cohérent pour estimer un prix. Une cotation isolée ou une connexion encore ouverte ne suffit pas à rafraîchir sa profondeur.' :
    status === 'exhausted' ? exhaustionMessage(view.exhaustion) :
    status === 'resolved' ? 'Les données conservées sont historiques. Aucune estimation ni reconnexion automatique.' :
    status === 'unavailable' ? 'Aucun carnet actuel n’est confirmé. Une lecture ponctuelle publique reste possible si le budget le permet.' :
    status === 'connecting' ? 'En attente d’un carnet complet pour cette issue. Les anciennes données ne sont pas utilisées pour une estimation.' :
    status === 'paused' ? 'Les données conservées ne sont pas actuelles. La reprise du flux demande un clic explicite.' :
    'Le flux ne concerne que l’issue affichée, pendant cette consultation.';
  if (view.reason === 'offline') message = 'Hors connexion. Les données conservées sont anciennes ; reprenez le flux après votre retour en ligne.';
  if (view.reason === 'hidden') message = 'Onglet masqué : le flux a été fermé. Reprenez-le explicitement après votre retour.';
  if (view.reason === 'selection') message = 'Le changement d’issue n’a pas pu être confirmé. Le flux a été arrêté et les cotations effacées.';
  if (view.reason === 'closed') {if(status!=='resolved')label='Marché fermé ou inactif — flux arrêté';message='Marché fermé ou inactif : aucune connexion publique automatique.';}
  if (status === 'exhausted' && view.exhaustion?.code === 'empty_batch') label = 'Flux arrêté — lot public vide';
  if (view.reading) message = 'Lecture d’un instantané public en cours. Aucune estimation n’utilise le carnet précédent.';
  const source = view.source === 'ws' ? 'Rejeu local synthétique' : view.source === 'rest' ? 'Lecture REST publique ponctuelle' : 'Aucune donnée de carnet reçue';
  const retained = book && !usableBook(view);
  const timing = book?.bookTimestamp ? `${retained ? 'Dernier carnet conservé (historique), source' : 'Carnet source'} à ${timeText(book.bookTimestamp)} — ${ageText(book.bookTimestamp,now)}. Reçu à ${timeText(book.bookReceivedAt)}.${retained ? ' Cet horodatage récent ou ancien ne signifie pas que le flux est actif ni le carnet actuel.' : ''}` : 'Horodatage du carnet indisponible.';
  return {status,label:view.reading?'Lecture ponctuelle en cours':label,tone,message,source,timing};
}

function metric(label, value, key, note = '') {
  return `<div class="depth-metric"><dt>${esc(label)}</dt><dd><strong data-depth-${key}>${priceText(value)}</strong>${note?`<small>${esc(note)}</small>`:''}</dd></div>`;
}
function levelTable(levels, side) {
  const list = Array.isArray(levels) ? levels.slice(0,DISPLAY_LEVELS) : [];
  return `<section class="depth-side ${side==='BUY'?'depth-bids':'depth-asks'}"><h3>${side==='BUY'?'Achats — bid':'Ventes — ask'}</h3><table><thead><tr><th scope="col">Prix pUSD</th><th scope="col">Parts</th></tr></thead><tbody>${list.length?list.map(level=>`<tr><td>${numberText(level.price)}</td><td>${numberText(level.size)}</td></tr>`).join(''):'<tr><td colspan="2">Aucun niveau reçu</td></tr>'}</tbody></table></section>`;
}
function estimateMarkup(view, side, quantity) {
  if (!String(quantity).trim()) return '<p class="depth-help">Saisissez une quantité pour simuler son prix moyen sur la profondeur reçue.</p>';
  if (!usableBook(view)) return '<p class="depth-warning" data-depth-estimate-unavailable>Estimation indisponible : un carnet récent, cohérent et synchronisé est nécessaire.</p>';
  let estimate;
  try { estimate = estimateDepth(view.book, {side,quantity}); } catch { /* Only a safe input hint reaches the page. */ }
  if (!estimate?.available) return `<p class="depth-warning" data-depth-estimate-unavailable>${estimate?.reason==='invalid_quantity'?'Quantité invalide. Utilisez un nombre positif avec au plus six décimales.':'Aucune estimation disponible pour cette quantité et ce carnet.'}</p>`;
  const partial = estimate.complete !== true;
  return `<div class="depth-estimate-result${partial?' depth-incomplete':''}"><h3>${side==='BUY'?'Simulation d’achat':'Simulation de vente'}</h3><dl><div><dt>Prix moyen estimé${partial?' des parts couvertes':''}</dt><dd><strong data-depth-average>${priceText(estimate.averagePrice)}</strong></dd></div><div><dt>Quantité couverte / demandée</dt><dd><span data-depth-filled>${numberText(estimate.filled)}</span> / ${numberText(estimate.requested)} parts</dd></div><div><dt>Quantité sans profondeur reçue</dt><dd><span data-depth-remaining>${numberText(estimate.remaining)}</span> parts</dd></div><div><dt>${side==='BUY'?'Montant estimé couvert':'Produit estimé couvert'}</dt><dd>${priceText(estimate.notional ?? estimate.total)}</dd></div><div><dt>Dernier prix utilisé</dt><dd>${priceText(estimate.worstPrice)}</dd></div><div><dt>Niveaux utilisés</dt><dd>${numberText(estimate.levelsUsed)}</dd></div></dl>${partial?'<p class="depth-warning">Profondeur insuffisante pour toute la quantité. Le prix moyen porte uniquement sur les parts couvertes.</p>':''}<p class="depth-help">Simulation sur les niveaux reçus, hors frais. La liquidité peut changer ou disparaître ; aucune exécution ni ce prix ne sont garantis. Aucun ordre n’est créé.</p></div>`;
}

const MICRO=1_000_000n;
const simulationNumber=new Intl.NumberFormat('fr-FR',{maximumFractionDigits:4});
const simulationText=value=>simulationNumber.format(value);
function micros(value) {
  if(!/^(?:0|[1-9]\d{0,9})(?:\.\d{1,6})?$/.test(value))return 0n;
  const [whole,fraction='']=value.split('.');
  return BigInt(whole)*MICRO+BigInt(fraction.padEnd(6,'0'));
}
function buyQuantity(asks,budget) {
  let remainder=budget*MICRO,filled=0n;
  for(const level of asks){
    const price=micros(level.price),size=micros(level.size);
    const affordable=price===0n?size:remainder/price;
    const take=affordable<size?affordable:size;
    filled+=take;
    remainder-=take*price;
    if(take<size)break;
  }
  return `${filled/MICRO}.${String(filled%MICRO).padStart(6,'0')}`;
}

function ticketEstimate(view, market, outcomeIndex, side, input) {
  const outcome=market.outcomes?.[outcomeIndex];
  if(!outcome||view.book?.resolved||view.status==='resolved')return '<p class="subtitle">Simulation indisponible pour cette issue.</p>';
  if(!input)return '<p class="subtitle">Saisissez un montant ou une quantité.</p>';
  const requested=micros(input);
  if(requested===0n)return '<p class="subtitle">Saisissez un nombre positif avec au plus six décimales.</p>';
  const fromBook=usableBook(view);
  const buy=side==='BUY';
  let filled,notional,average;
  if(fromBook){
    const size=buy?buyQuantity(view.book.asks,requested):input;
    const estimate=estimateDepth(view.book,{side,quantity:size});
    if(!estimate.available||Number(estimate.filled)<=0)return '<p class="subtitle">Aucune profondeur disponible pour cette simulation.</p>';
    filled=Number(estimate.filled);notional=Number(estimate.notional);average=Number(estimate.averagePrice);
  }else{
    average=outcome.price;
    if(typeof average!=='number'||!(average>0&&average<=1))return '<p class="subtitle">Aucun carnet utilisable ni prix de référence pour cette issue.</p>';
    const amount=Number(requested)/Number(MICRO);
    filled=buy?Math.floor(amount/average*Number(MICRO))/Number(MICRO):amount;
    notional=filled*average;
    if(filled===0)return '<p class="subtitle">Montant trop faible pour cette simulation.</p>';
  }
  const spare=Math.max(0,Number(input)-(buy?notional:filled));
  const value=(label,content)=>`<div><dt>${label}</dt><dd>${content}</dd></div>`;
  return `<p class="subtitle">${fromBook?'Carnet récent':`Prix de référence du ${esc(dateTime(market.fetchedAt))} · profondeur non vérifiée`}</p>
    <dl class="market-simulation-values">${value('Parts estimées',simulationText(filled))}
    ${value('Prix moyen',priceText(simulationText(average)))}${value(buy?'Coût estimé':'Produit estimé',priceText(simulationText(notional)))}
    ${spare>=.0001?value(buy?'Budget inutilisé':'Parts sans liquidité',buy?priceText(simulationText(spare)):simulationText(spare)):''}
    ${buy?value('Gain si l’issue paie 1 pUSD',priceText(simulationText(filled-notional)))+value('Perte si l’issue paie 0',priceText(simulationText(notional))):''}</dl>`;
}

export function depthReadoutMarkup(view = {}, {side='BUY',quantity='',now=Date.now()} = {}) {
  const status = depthStatus(view,now), book = view.book;
  const quotesActive = ['live','snapshot','stale'].includes(status.status) && !view.reading;
  const topFresh = Boolean(book?.topFresh && quotesActive);
  const topNote = book ? topFresh ? 'Cotation reçue récemment' : 'Cotation conservée — ancienne ou non vérifiée' : 'En attente';
  const tradeFresh = Boolean(book?.tradeFresh && quotesActive);
  const quotes = `<dl class="depth-quotes${topFresh?'':' depth-aged'}">${metric('Meilleur achat (bid)',book?.bestBid,'bid',topNote)}${metric('Meilleure vente (ask)',book?.bestAsk,'ask',topNote)}${metric('Milieu bid / ask',book?.midpoint,'mid','Point milieu, pas un prix d’exécution')}${metric('Écart bid / ask',book?.spread,'spread')}${metric('Dernier échange',book?.lastTradePrice,'last',book?.lastTradePrice!==null&&book?.lastTradePrice!==undefined?`${tradeFresh?'Échange récent':'Échange historique'} — ${ageText(book.tradeTimestamp,now)}`:'Aucun échange reçu')}</dl>`;
  const depth = book?.depth;
  const bookMarkup = `<div class="depth-orderbook${usableBook(view)?'':' depth-aged'}">${levelTable(book?.bids,'BUY')}${levelTable(book?.asks,'SELL')}</div><p class="depth-help">${DISPLAY_LEVELS} premiers niveaux par côté au maximum. Profondeur reçue : ${numberText(depth?.bidSize)} parts à l’achat (${numberText(depth?.bidLevels)} niveaux), ${numberText(depth?.askSize)} à la vente (${numberText(depth?.askLevels)} niveaux). Cette profondeur n’est pas une promesse de liquidité disponible au moment d’un ordre.</p>`;
  const stats = view.stats;
  const budget = stats ? `<p class="depth-budget">Cette consultation : ${countText(stats.connections)} / ${countText(stats.maxConnections)} connexions, ${countText(stats.reads)} / ${countText(stats.maxReads)} lectures ponctuelles ; ${countText(stats.bytes)} / ${countText(stats.maxBytes)} octets reçus, ${countText(stats.frames)} / ${countText(stats.maxFrames)} messages. ${Number.isSafeInteger(stats.remainingMs)&&stats.remainingMs>=0?`${Math.ceil(stats.remainingMs/60000)} min ${status.status==='exhausted'?'de durée restante théorique ; le flux reste arrêté pour la cause indiquée':'de durée disponibles'}.`:''}</p>` : '';
  return {
    status:`<div class="depth-status depth-status-${status.tone}"><strong data-depth-status-label>${esc(status.label)}</strong><p>${esc(status.message)}</p></div>`,
    timing:`<p class="depth-time">${esc(status.source)} · ${status.timing}</p>${budget}`,
    quotes,book:bookMarkup,estimate:estimateMarkup(view,side,quantity),
  };
}

function marketOptions(market) {
  return selectableOutcomes(market).map(({tokenId,index,name})=>({assetId:tokenId,index,name}));
}

/** A single selected outcome; input nodes survive every streamed repaint.
 * Initial selection, callbacks and cleanup.selectOutcome use original market
 * indices. Only an omitted initial index defaults to the first valid token. */
export function mountMarketDepth(root, {market,initialOutcomeIndex,simulationRoot,onOutcomeChange=()=>{},win=window,doc=document,streamFactory=createMarketStream,streamOptions={},now=Date.now,setTimer=setTimeout,clearTimer=clearTimeout} = {}) {
  const options=marketOptions(market);
  const conditionId=market?.conditionId;
  const initialSelection=initialOutcomeIndex===undefined?0:options.findIndex(option=>option.index===initialOutcomeIndex);
  const initialSelectionInvalid=!options[initialSelection];
  const valid=typeof conditionId==='string' && /^0x(?:[0-9a-f]{62}|[0-9a-f]{64})$/i.test(conditionId) && !initialSelectionInvalid;
  const closed=market?.closed===true || market?.resolved===true || market?.archived===true || market?.active===false;
  let destroyed=false,selectionFailed=initialSelectionInvalid,stream=null,paintTimer=null,ageTimer=null,lastPaint=-Infinity,selected=initialSelectionInvalid?-1:initialSelection,quantity='',side='BUY';
  let current={status:initialSelectionInvalid?'unavailable':market?.resolved===true?'resolved':closed?'paused':valid?'idle':'unavailable',reason:initialSelectionInvalid?'selection':closed?'closed':'',source:null,book:null};
  const available=()=>!destroyed && !doc.hidden && win.navigator.onLine!==false;
  root.innerHTML=`<section class="panel market-depth" data-market-depth-panel aria-label="Carnet public de l’issue sélectionnée"><div class="panel-body"><div class="depth-heading"><h2>Carnet et prix du marché</h2><span class="depth-public">Simulation locale</span></div><p class="depth-help">Une seule issue à la fois. Ce panneau n’utilise ni compte privé ni portefeuille et ne place aucun ordre.</p><label class="depth-outcome-label">Issue affichée<select class="select" data-depth-outcome${options.length>1?'':' disabled'}>${options.map((option,index)=>`<option value="${index}">${esc(outcomeLabel(option.name))}</option>`).join('')}</select></label><div data-depth-status role="status" aria-live="polite" aria-atomic="true"></div><div data-depth-timing aria-live="off"></div><div class="depth-controls"><button class="button" type="button" data-depth-pause>Mettre le flux en pause</button><button class="button" type="button" data-depth-resume>Reprendre le flux</button><button class="button" type="button" data-depth-snapshot>Relire le carnet fictif</button></div><p class="depth-help">La lecture ponctuelle interrompt le flux. Les données anciennes restent signalées ; une reconnexion exige un nouveau carnet complet.</p><div data-depth-quotes></div><div data-depth-book></div><section class="depth-simulation" aria-label="Simulation sans ordre"><h3>Estimer un volume</h3><div class="depth-inputs"><label>Sens simulé<select class="select" data-depth-side><option value="BUY">Acheter</option><option value="SELL">Vendre</option></select></label><label>Quantité en parts<input class="account-input" data-depth-quantity inputmode="decimal" autocomplete="off" maxlength="24" placeholder="Ex. 10"></label></div><div data-depth-estimate></div></section></div></section>`;
  const regions=Object.fromEntries(['status','timing','quotes','book','estimate'].map(name=>[name,root.querySelector(`[data-depth-${name}]`)]));
  const buttons={pause:root.querySelector('[data-depth-pause]'),resume:root.querySelector('[data-depth-resume]'),snapshot:root.querySelector('[data-depth-snapshot]')};
  const outcomeControl=root.querySelector('[data-depth-outcome]');
  let simulationInput,simulationSide,simulationLabel,simulationResult;
  if(simulationRoot){
    simulationRoot.innerHTML='<div class="market-simulation-controls"><label>Sens<select class="select" data-simulation-side><option value="BUY">Acheter</option><option value="SELL">Vendre</option></select></label><label><span data-simulation-label>Montant en pUSD</span><input class="account-input" data-simulation-size inputmode="decimal" autocomplete="off" maxlength="17" placeholder="0"></label></div><div data-simulation-result></div><p class="subtitle">Estimation hors frais. Aucun ordre transmis.</p>';
    simulationInput=simulationRoot.querySelector('[data-simulation-size]');
    simulationSide=simulationRoot.querySelector('[data-simulation-side]');
    simulationLabel=simulationRoot.querySelector('[data-simulation-label]');
    simulationResult=simulationRoot.querySelector('[data-simulation-result]');
  }
  // DOM option values remain filtered indices; the shared selection API always
  // takes original market indices, so rejected token IDs cannot shift an issue.
  if(initialSelectionInvalid)outcomeControl.insertAdjacentHTML?.('afterbegin','<option value="" disabled selected>Issue indisponible</option>');
  outcomeControl.value=selected<0?'':String(selected);
  function render() {
    if(destroyed)return;lastPaint=now();
    if(stream)current=stream.state();
    const markup=depthReadoutMarkup(current,{side,quantity,now:lastPaint});
    for(const [name,node] of Object.entries(regions))if(node.innerHTML!==markup[name])node.innerHTML=markup[name];
    if(simulationRoot?.parentElement.open){
      const estimate=ticketEstimate(current,market,selectionFailed?-1:options[selected]?.index,simulationSide.value,simulationInput.value.trim().replace(',','.'));
      if(simulationResult.innerHTML!==estimate)simulationResult.innerHTML=estimate;
    }
    const exhausted=current.status==='exhausted',resolved=current.status==='resolved'||current.book?.resolved;
    const canAct=Boolean(stream)&&valid&&!closed&&available()&&!exhausted&&!resolved;
    outcomeControl.disabled=options.length<2||selectionFailed;
    buttons.pause.disabled=!stream || (!current.connected && !['connecting','reconnecting'].includes(current.status) && !current.reading);
    buttons.resume.disabled=!canAct||current.reading||['live','connecting','reconnecting'].includes(current.status)||Boolean(current.stats&&current.stats.connections>=current.stats.maxConnections);
    buttons.snapshot.disabled=!canAct||current.reading||Boolean(current.stats&&(current.stats.readsStopped||current.stats.reads>=current.stats.maxReads));
    clearTimer(ageTimer);ageTimer=null;
    if(stream&&!terminal.has(current.status)&&available())ageTimer=setTimer(()=>{ageTimer=null;schedule();},AGE_MS);
  }
  function schedule() {
    if(destroyed||paintTimer!==null)return;
    const wait=Math.max(0,FRAME_MS-(now()-lastPaint));
    if(wait===0){render();return;}
    paintTimer=setTimer(()=>{paintTimer=null;render();},wait);
  }
  function action(callback) {
    if(!stream||destroyed)return;
    try {Promise.resolve(callback()).catch(()=>{if(!destroyed&&stream){current=stream.state();schedule();}});}catch{current=stream.state();}
    // User and lifecycle transitions immediately remove the previous outcome's
    // data. Only streamed repaints are coalesced; controls never show the wrong book.
    clearTimer(paintTimer);paintTimer=null;render();
  }
  function selectOption(next) {
    if(destroyed||selectionFailed||!Number.isSafeInteger(next)||!options[next]){outcomeControl.value=selected<0?'':String(selected);return false;}
    if(next===selected){outcomeControl.value=String(selected);return true;}
    try {
      if(stream)stream.select({conditionId,assetId:options[next].assetId});
      else current={...current,source:null,book:null};
      selected=next;outcomeControl.value=String(selected);
    }catch{
      // A failed selection may have partially changed controller state. Never
      // retain its book under another label or recreate it with a fresh budget.
      selectionFailed=true;outcomeControl.value=String(selected);
      const failedStream=stream;stream=null;
      current={status:'unavailable',source:null,book:null,reason:'selection'};
      try {failedStream?.destroy();}catch{ /* Keep this view closed on failure. */ }
    }
    clearTimer(paintTimer);paintTimer=null;render();
    if(selectionFailed)return false;
    // Notify only after the controller and label agree. A presentation callback
    // cannot undo the selection or recreate a controller with a fresh budget.
    try {onOutcomeChange({outcomeIndex:options[selected].index,assetId:options[selected].assetId});}catch{ /* Selection remains valid. */ }
    return true;
  }
  const click=event=>{
    const button=event.target.closest('button');if(!button||!root.contains(button)||button.disabled)return;
    if(button.hasAttribute('data-depth-pause'))action(()=>stream.pause('paused'));
    if(button.hasAttribute('data-depth-resume')&&available()&&!closed)action(()=>stream.resume());
    if(button.hasAttribute('data-depth-snapshot')&&available()&&!closed)action(()=>stream.readSnapshot());
  };
  const edit=event=>{
    if(event.target.matches('[data-depth-quantity]')){quantity=event.target.value.trim().replace(',','.');schedule();}
    if(event.target.matches('[data-depth-side]')){side=event.target.value==='SELL'?'SELL':'BUY';schedule();}
    if(event.type==='change'&&event.target.matches('[data-depth-outcome]')){
      const value=outcomeControl.value;
      selectOption(/^(0|[1-9]\d*)$/.test(value)?Number(value):-1);
    }
  };
  const lifecycle=()=>{
    if(!available())action(()=>stream.pause(doc.hidden?'hidden':'offline'));
    schedule();
  };
  const simulationEdit=event=>{
    if(event.target===simulationSide){
      simulationInput.value='';
      simulationLabel.textContent=simulationSide.value==='SELL'?'Quantité en parts':'Montant en pUSD';
    }
    schedule();
  };
  simulationInput?.addEventListener('input',simulationEdit);
  simulationSide?.addEventListener('change',simulationEdit);
  simulationRoot?.parentElement.addEventListener('toggle',simulationEdit);
  root.addEventListener('click',click);root.addEventListener('input',edit);root.addEventListener('change',edit);
  doc.addEventListener('visibilitychange',lifecycle);win.addEventListener('offline',lifecycle);win.addEventListener('online',lifecycle);
  if(valid&&!closed){
    try {
      stream=streamFactory({...streamOptions,conditionId,assetId:options[selected].assetId,now,available,onChange:value=>{if(!destroyed&&!selectionFailed){current=value;schedule();}}});
      if(available())action(()=>stream.start());else action(()=>stream.pause(doc.hidden?'hidden':'offline'));
    }catch{current={status:'unavailable',source:null,book:null,reason:'configuration'};}
  }
  render();
  const cleanup=()=>{
    if(destroyed)return;destroyed=true;clearTimer(paintTimer);clearTimer(ageTimer);stream?.destroy();
    root.removeEventListener('click',click);root.removeEventListener('input',edit);root.removeEventListener('change',edit);
    simulationInput?.removeEventListener('input',simulationEdit);
    simulationSide?.removeEventListener('change',simulationEdit);
    simulationRoot?.parentElement.removeEventListener('toggle',simulationEdit);
    doc.removeEventListener('visibilitychange',lifecycle);win.removeEventListener('offline',lifecycle);win.removeEventListener('online',lifecycle);
    root.innerHTML='<p class="notice">Flux arrêté. Rouvrez la fiche pour actualiser le carnet.</p>';
  };
  cleanup.selectOutcome=outcomeIndex=>selectOption(Number.isSafeInteger(outcomeIndex)?options.findIndex(option=>option.index===outcomeIndex):-1);
  return cleanup;
}
