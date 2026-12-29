import {categories, esc, safeUrl, pct, amount, dateTime, outcomeLabel, stateLabel, pending, canPollAnalysis, POLL_MAX_READS, POLL_WINDOW_MS, POLL_INTERVAL_MS, analysisDeadlineLabel, analysisLabel, chartPoints, isStale, reportText, mergeAnalysis, mergeCatalogEvents, catalogOnReturn, publicCacheData,  discoveryCriteria, discoveryRequest, discoveryScopeMarkup, analysisHref, LIVE_REFRESH_MS, LIVE_MAX_REFRESHES, LIVE_WINDOW_MS, isLiveEvent, liveEventMarkup} from './ui-helpers.mjs';

import {demoApi as api} from './demo-api.mjs';
import {boundedResponseJson} from './ui-helpers.mjs';
import {canonicalAssetId, selectableOutcomes} from './ui-helpers.mjs';

const API = '/polylolz/api';
const icons = {
  search:'<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 4.5 4.5"/>',
  live:'<circle cx="12" cy="12" r="2"/><path d="M7 7a7 7 0 0 0 0 10m10-10a7 7 0 0 1 0 10M4 4a11 11 0 0 0 0 16M20 4a11 11 0 0 1 0 16"/>',
  market:'<path d="M4 20V11m5 9V4m5 16v-7m5 7V8"/>',
  bookmark:'<path d="M6 4h12v17l-6-4-6 4V4Z"/>',
  analysis:'<path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9l-6-6Z"/><path d="M14 3v6h6M8 13h8m-8 4h5"/>',
  settings:'<path d="m9 3-1 3-3 1-2 3 2 2-1 3 2 3 3-1 2 3h3l1-3 3-1 2-3-2-2 1-3-2-3-3 1-2-3Z"/><circle cx="11" cy="11.5" r="3"/>',
  spark:'<path d="m12 3 2.2 6.8L21 12l-6.8 2.2L12 21l-2.2-6.8L3 12l6.8-2.2L12 3Zm7 0v4m-2-2h4"/>',
  arrow:'<path d="m14 5-7 7 7 7M7 12h14"/>',
  clock:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  external:'<path d="M14 3h7v7m0-7L10 14M9 4H5a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h13a2 2 0 0 0 2-2v-4"/>',
  lock:'<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V6a4 4 0 0 1 8 0v4"/>',
  check:'<path d="m5 12 4 4L19 6"/>',
  refresh:'<path d="M20 7v5h-5M4 17v-5h5"/><path d="M6 6a8 8 0 0 1 13 3M5 15a8 8 0 0 0 13 3"/>',
  chevron:'<path d="m9 5 7 7-7 7"/>',
  globe:'<circle cx="12" cy="12" r="9"/><ellipse cx="12" cy="12" rx="4" ry="9"/><path d="M3 12h18"/>',
};
const icon = name => `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true">${icons[name] || icons.market}</svg>`;
const stored = (key, fallback) => { try { return JSON.parse(sessionStorage.getItem(key)) ?? fallback; } catch { return fallback; } };
const filters = {...{q:'',category:'',closed:false,sort:'volume'}, ...stored('polylolz-filters', {})};
const state = {session:null,settings:null,favorites:new Set(),favoriteMarkets:[],events:[],nextCursor:null,filters,route:'markets',market:null,event:null,analyses:[],analysis:null,period:'1w',outcomeIndex:null,chartRevision:0,navToken:0,controller:null,poll:null,pollCount:0,pollStarted:0,submitting:false,scroll:0,requests:new Map(),catalogOffline:false,catalogCache:null,discovery:{horizon:'today',criteria:discoveryCriteria},discoveryError:null,live:null,marketOrigin:'markets'};
const inFlight = new Map();
let toastTimer, navigationTimer, pollController, nativeSaving=false, liveRead=null, liveStartToken=null;
let chartView=null;

function toast(message) {
  const element = document.querySelector('#toast');
  element.textContent = message; element.classList.add('visible');
  clearTimeout(toastTimer); toastTimer = setTimeout(()=>element.classList.remove('visible'), 5000);
}
function persistFilters() { try { sessionStorage.setItem('polylolz-filters',JSON.stringify(state.filters)); } catch {} }
function publicCache(key, value) {
  try {
    const storageKey=`polylolz-public-${key}`;
    const raw=value !== undefined ? value : JSON.parse(localStorage.getItem(storageKey));
    const projected=publicCacheData(raw);
    if(raw !== null)localStorage.setItem(storageKey,JSON.stringify(projected));
    if(value === undefined)return projected;
  } catch {} return null;
}
function stopPolling() { clearTimeout(state.poll); state.poll = null; pollController?.abort(); pollController=null; }

function image(market, large=false) {
  const url=safeUrl(market?.image);
  return url ? `<img class="market-image${large?' large':''}" src="${esc(url)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer">` : `<span class="market-image image-fallback" aria-hidden="true">${icon('market')}</span>`;
}
function bookmark(market) { const id=String(market.id); const selected=state.favorites.has(id); return `<button class="icon-button bookmark${selected?' on':''}" data-favorite="${esc(id)}" aria-label="${selected?'Retirer des favoris':'Ajouter aux favoris'} : ${esc(market.question || market.title || 'marché')}" aria-pressed="${selected}">${icon('bookmark')}</button>`; }
const marketLink = id => `#/market/${encodeURIComponent(String(id))}`;
const categoryName = value => categories.find(x=>x[0]===value)?.[1] || value || 'Tous les marchés';
function sortedCategories() { const favorites=state.settings?.categories || ['sports','politics','breaking']; return [...categories].sort((a,b)=>(a[0]?favorites.indexOf(a[0])<0?50:favorites.indexOf(a[0]):-1)-(b[0]?favorites.indexOf(b[0])<0?50:favorites.indexOf(b[0]):-1)); }
function renderCategories() {
  const wrap=document.querySelector('#categories'); if (!wrap) return;
  wrap.parentElement.hidden=['live','account','market','intelligence'].includes(state.route);
  wrap.innerHTML=sortedCategories().map(([value,label])=>`<button class="category${state.filters.category===value?' active':''}" data-category="${esc(value)}" aria-pressed="${state.filters.category===value}">${value===''?icon('globe'):''}${esc(label)}</button>`).join('');
}
function renderShell() {
  const name=state.session?.user?.name || state.session?.user?.email || 'Personnel';
  const initial=name.slice(0,1).toUpperCase();
  const nav=[['markets','market','Marchés'],['live','live','Rejeu'],['discovery','spark','Découvrir'],['favorites','bookmark','Favoris'],['analyses','analysis','Analyses']];
  if(state.session?.features?.intelligence===true)nav.splice(2,0,['intelligence','globe','Intelligence']);
  document.querySelector('#app').innerHTML=`<header class="topbar"><div class="top-inner"><a class="brand" href="#/markets" aria-label="Polylolz, accueil"><img src="/polylolz/icon.svg" alt=""><div><div class="brand-name">Polylolz</div><div class="brand-sub">Atelier de recherche · Démo locale</div></div></a><form class="search" id="search-form" role="search">${icon('search')}<label class="sr-only" for="search-input">Rechercher dans le catalogue complet</label><input id="search-input" type="search" placeholder="Rechercher un marché, un sujet…" value="${esc(state.filters.q)}" autocomplete="off" maxlength="180"><kbd>/</kbd></form><nav class="top-nav" aria-label="Navigation principale">${nav.map(([route,i,label])=>`<a class="nav-link" data-nav="${route}" href="#/${route}" aria-label="${label}">${icon(i)}<span>${label}</span></a>`).join('')}<a class="nav-link settings-link" data-nav="settings" href="#/settings" aria-label="Paramètres">${icon('settings')}</a><span class="profile" title="Démo locale">D</span></nav></div></header><div class="category-wrap"><nav id="categories" class="categories" aria-label="Catégories de marchés"></nav></div><div id="connection"></div><main class="page" id="main" tabindex="-1"></main><footer class="footer"><span>Polylolz · Votre lecture des marchés</span><span>Recherche et simulation uniquement</span><span>Données fictives · aucune connexion</span></footer><nav class="bottom-nav" aria-label="Navigation mobile">${nav.map(([route,i,label])=>`<a data-nav="${route}" href="#/${route}" aria-label="${label}">${icon(i)}${label}</a>`).join('')}</nav>`;
  renderCategories(); connectionStatus();
}
function connectionStatus() {
 const element=document.querySelector('#connection');
 if(element)element.innerHTML='<div class="offline-bar demo-banner">DÉMONSTRATION LOCALE · Données fictives, relecture et simulation uniquement. Aucun compte, flux externe ou ordre réel.</div>';
}
function renderError(message, retry=true) { return `<div class="empty"><div class="empty-icon">${icon('globe')}</div><h2>Connexion indisponible</h2><p>${esc(message)}</p>${retry?'<button class="button" data-retry>Réessayer</button>':''}</div>`; }
function renderEmpty(title,message,i='market') { return `<div class="empty"><div class="empty-icon">${icon(i)}</div><h2>${esc(title)}</h2><p>${esc(message)}</p></div>`; }
function loading() { return `<div class="grid" aria-label="Chargement des marchés" aria-busy="true">${Array.from({length:8},()=>'<div class="skeleton"></div>').join('')}</div>`; }
function catalogToolbar(title,count) {
  return `<div class="toolbar"><div><div class="heading-line"><h1>${esc(title)}</h1>${count!=null?`<span class="count">${count}</span>`:''}</div><p class="subtitle">Des contrats de démonstration pour explorer les données et le raisonnement.</p></div><div class="controls"><div class="segmented" aria-label="État des marchés"><button data-closed="false" class="${!state.filters.closed?'active':''}" aria-pressed="${!state.filters.closed}">Ouverts</button><button data-closed="true" class="${state.filters.closed?'active':''}" aria-pressed="${state.filters.closed}">Terminés</button></div><label class="sr-only" for="sort">Trier les marchés</label><select class="select" id="sort">${[['volume','Volume décroissant'],['newest','Les plus récents'],['ending','Échéance proche']].map(([value,label])=>`<option value="${value}"${state.filters.sort===value?' selected':''}>${label}</option>`).join('')}</select></div></div>`;
}
function card(event) {
  const markets=(event.markets || []).filter(m=>m.id!=null);
  if (!markets.length) {
    if(state.route!=='live')return '';
    const detail=event.detailMarketId!=null;
    return `<article class="card"><div class="card-head">${image(event)}${detail?`<button class="card-title" data-market="${esc(event.detailMarketId)}">${esc(event.title)}</button>`:`<h2 class="card-title">${esc(event.title)}</h2>`}</div>${liveEventMarkup(event,Boolean(state.live?.paused || state.live?.busy)||!navigator.onLine)}<p class="subtitle">${detail?'Les marchés de cet aperçu sont fermés ou indisponibles.':'Aucun marché disponible dans ce relevé.'}</p>${detail?`<button class="more-markets" data-market="${esc(event.detailMarketId)}">Voir les autres marchés</button>`:''}</article>`;
  }
  const total=Number.isSafeInteger(event.marketCount)&&event.marketCount>=markets.length?event.marketCount:markets.length;
  const first=markets[0], multi=total>1;
  const outcomes=first.outcomes || [];
  const probability=outcomes.find(o=>String(o.name).toLowerCase()==='yes')?.price ?? outcomes[0]?.price;
  const status=stateLabel(first);
  return `<article class="card"><div class="card-head">${image(event.image?event:first)}<button class="card-title" data-market="${esc(first.id)}">${esc(event.title || first.question)}</button>${!multi?bookmark(first):''}</div>${state.route==='live'?liveEventMarkup(event,Boolean(state.live?.paused || state.live?.busy)||!navigator.onLine):''}${multi?`<div class="outcome-list">${markets.slice(0,4).map(m=>`<div class="outcome-row"><button class="market-pick" data-market="${esc(m.id)}" title="${esc(m.question)}">${esc(m.groupItemTitle || m.question)}</button><strong class="row-probability">${pct(m.outcomes?.find(o=>String(o.name).toLowerCase()==='yes')?.price ?? m.outcomes?.[0]?.price)}</strong><button class="small-yes" data-market="${esc(m.id)}" aria-label="Consulter ${esc(m.question)}">Voir</button>${bookmark(m)}</div>`).join('')}</div>${total>Math.min(4,markets.length)?`<button class="more-markets" data-market="${esc(first.id)}">+ ${total-Math.min(4,markets.length)} autres marchés</button>`:''}`:`<div class="binary"><span class="binary-name">${esc(outcomeLabel(outcomes[0]?.name || 'Oui'))}</span><div class="big-probability">${pct(probability)}<small>prix de référence</small></div></div><div class="outcome-buttons">${outcomes.slice(0,2).map((outcome,index)=>`<button class="outcome-button${index?' no':''}" data-market="${esc(first.id)}" aria-label="Consulter ${esc(first.question)}, issue ${esc(outcomeLabel(outcome.name))}"><span>${esc(outcomeLabel(outcome.name))}</span><span>${pct(outcome.price)}</span></button>`).join('')}</div>`}${markets.some(m=>m.fetchedAt&&isStale(m.fetchedAt,900000))?'<div class="analysis-hint">Instantané fictif · Ouvrir pour explorer</div>':''}${markets.some(m=>m.analysisStatus)?`<div class="analysis-hint">${icon('spark')} ${markets.some(m=>pending(m.analysisStatus))?'Analyse en cours':'Analyse disponible'}</div>`:''}<div class="card-foot"><span>${icon('market')}${amount(event.volume ?? first.volume)} vol.</span><span>${first.closed || first.resolved?esc(status):`${icon('clock')}${dateTime(event.endDate || first.endDate,true)}`}</span></div></article>`;
}
function renderCatalog(title,data,offline=false) {
  const coverage=data.coverage?.message || 'Catalogue public · Chargement progressif des événements et marchés associés.';
  document.querySelector('#main').innerHTML=catalogToolbar(title)+`<div class="coverage${data.coverage?.status!=='complete'?' partial':''}"><span class="dot"></span><span>${offline?'Données conservées hors connexion · ':''}${esc(coverage)}${data.fetchedAt?` · ${dateTime(data.fetchedAt)}`:''}</span><a href="#/settings">État de synchronisation</a></div>`+(state.events.length?`<div class="grid">${state.events.map(card).join('')}</div>${state.nextCursor?'<button class="button load-more" data-more>Afficher plus de marchés</button>':'<p class="subtitle end-results">Fin des résultats de cette recherche.</p>'}`:renderEmpty('Aucun marché trouvé','Essayez un autre terme, une autre catégorie ou les marchés terminés.'));
}
async function loadCatalog(append=false,returning=false) {
  const token=state.navToken;
  const main=document.querySelector('#main');
  const title=state.filters.q ? `Résultats pour « ${state.filters.q} »` : state.filters.category ? categoryName(state.filters.category) : 'Explorer les marchés';
  const cacheKey=JSON.stringify(state.filters);
  const saved=catalogOnReturn(state.catalogCache,state.filters,returning);
  if (!append && saved) {
    state.events=saved.data.events;state.catalogOffline=saved.offline || !navigator.onLine;
    state.nextCursor=state.catalogOffline?null:saved.data.nextCursor;
    renderCatalog(title,saved.data,state.catalogOffline);
    const scroll=saved.scroll || state.scroll;state.scroll=0;
    requestAnimationFrame(()=>{if(token===state.navToken)window.scrollTo(0,scroll);});
    return;
  }
  if (!append) {main.innerHTML=catalogToolbar(title)+loading();state.catalogCache=null;}
  else { const button=main.querySelector('[data-more]'); if (button) {button.disabled=true;button.textContent='Chargement…';} }
  const params=new URLSearchParams({...state.filters,closed:String(state.filters.closed)});
  if (append && state.nextCursor) params.set('cursor',typeof state.nextCursor==='string'?state.nextCursor:JSON.stringify(state.nextCursor));
  try {
    let data, offline=false;
    try { data=await api(`/catalog?${params}`,{signal:state.controller.signal}); }
    catch(error) {
      const cache=publicCache('catalog');
      if (!append && !error.status && cache?.key===cacheKey) {data=cache.data;offline=true;}
      else throw error;
    }
    if (token!==state.navToken) return;
    state.catalogOffline=offline;
    state.events=mergeCatalogEvents(append?state.events:[],data.events || []);
    state.nextCursor=offline?null:data.nextCursor;
    if (!append && !offline) publicCache('catalog',{key:cacheKey,data:{...data,events:(data.events||[]).slice(0,24)}});
    state.catalogCache={key:cacheKey,data:{...data,events:state.events,nextCursor:state.nextCursor},offline,scroll:state.scroll};
    renderCatalog(title,data,offline);
    if (!append && state.scroll) {window.scrollTo(0,state.scroll);state.scroll=0;}
  } catch(error) {if (token===state.navToken && error.name!=='AbortError') {if (append) {toast(error.message);const button=main.querySelector('[data-more]');if(button){button.disabled=false;button.textContent='Réessayer le chargement';}} else main.innerHTML=catalogToolbar(title)+renderError(error.message);}}
}
function renderLive() {
  if(state.route!=='live')return;
  const live=state.live;
  const labels={hidden:'Actualisation en pause après masquage de cet onglet.',offline:'Hors connexion : le direct est indisponible.',error:'Actualisation arrêtée après une erreur.',pagination:'Actualisation en pause pendant la consultation des pages suivantes.',limit:'Actualisation arrêtée après vingt minutes ou vingt lectures supplémentaires.',empty:'Aucun événement en cours à actualiser. Relancez la recherche quand vous le souhaitez.',navigation:'Actualisation en pause.'};
  const paused=live?.paused;
  const status=live?.busy||live?.prefilling?'Chargement des événements…':paused?labels[paused] || 'Actualisation en pause.':'Actualisation chaque minute · pause après vingt minutes.';
  const snapshot=live?.receivedAt?`Relevé reçu à ${dateTime(live.data?.fetchedAt || live.receivedAt)} · Les scores peuvent être décalés.`:'Aucun relevé reçu.';
  const toolbar=`<div class="toolbar"><div><div class="heading-line"><h1>Live</h1><span class="count">Toutes catégories</span></div><p class="subtitle">Les événements en cours et leurs marchés, toutes catégories.</p></div><button class="button" data-live-refresh${live?.busy || live?.prefilling || !navigator.onLine || document.hidden?' disabled':''}>${icon('refresh')} ${paused?'Reprendre / Actualiser':'Actualiser'}</button></div>`;
  const coverage=live?.data?.coverage?.message || 'Couverture partielle : seuls les événements examinés sont affichés.';
  const notices=`<div class="live-status${paused?' paused':''}" role="status"><p>${esc(status)}</p><p class="subtitle">${esc(snapshot)}</p>${paused==='pagination'?`<p class="subtitle">${liveMarketIds(live).length>100?'Reprendre revient à une nouvelle sélection.':'Reprendre actualise les événements affichés.'}</p>`:''}</div><div class="coverage partial"><span class="dot"></span><span>${esc(coverage)}</span></div>${live?.error?`<p class="notice warning" role="alert">${esc(live.error)}</p>`:''}`;
  let content;
  if(!navigator.onLine)content=renderEmpty('Live indisponible hors connexion','Revenez en ligne puis choisissez Reprendre / Actualiser.');
  else if(live?.busy && !live.receivedAt)content=loading();
  else if(!live?.receivedAt && !live?.error)content=renderEmpty('Direct à actualiser','Choisissez Reprendre / Actualiser pour recevoir un relevé.');
  else if(live?.events.length)content=`<div class="grid">${live.events.map(card).join('')}</div>`;
  else content=renderEmpty(live?.error?'Le direct ne peut pas être confirmé':'Aucun événement en direct dans les résultats examinés',live?.error?'Une reprise explicite est nécessaire.':live?.nextCursor?'La couverture est partielle. Vous pouvez examiner la page suivante.':'Cette liste n’établit pas l’absence de direct sur toute la plateforme.');
  const more=live?.nextCursor?`<button class="button load-more" data-live-more${live.busy || live.prefilling || !navigator.onLine || document.hidden || ['error','hidden','offline','limit','navigation'].includes(paused)?' disabled':''}>${live.busy||live.prefilling?'Chargement…':'Afficher plus d’événements'}</button>`:'';
  document.querySelector('#main').innerHTML=toolbar+notices+content+more;
}
function stopLiveRefresh(reason='navigation') {
  const live=state.live;if(!live)return;
  clearTimeout(live.timer);live.timer=null;live.paused=reason;
  live.controller?.abort();
  if(reason==='navigation'){live.events=[];live.data=null;live.nextCursor=null;live.receivedAt=null;}
}
function liveMarketIds(live) {
  return [...new Set((live?.events || []).flatMap(event=>event.markets || []).filter(market=>market.id!=null).map(market=>String(market.id)))];
}
function liveWithinBudget(live) {
  return live.attempts<LIVE_MAX_REFRESHES && Date.now()-live.startedAt<LIVE_WINDOW_MS;
}
function scheduleLiveRefresh() {
  const live=state.live;if(!live)return;
  clearTimeout(live.timer);live.timer=null;
  if(state.route!=='live' || live.navToken!==state.navToken || live.busy || live.prefilling || live.paused || !live.initialDone)return;
  if(document.hidden || !navigator.onLine){stopLiveRefresh(document.hidden?'hidden':'offline');renderLive();return;}
  if(!liveWithinBudget(live)){stopLiveRefresh('limit');renderLive();return;}
  if(!liveMarketIds(live).length){stopLiveRefresh('empty');renderLive();return;}
  const token=state.navToken;
  live.timer=setTimeout(async()=>{
    live.timer=null;
    if(state.route!=='live' || token!==state.navToken || state.live!==live || live.busy || live.paused)return;
    if(document.hidden || !navigator.onLine){stopLiveRefresh(document.hidden?'hidden':'offline');renderLive();return;}
    if(!liveWithinBudget(live)){stopLiveRefresh('limit');renderLive();return;}
    await loadLive({refresh:true});
  },LIVE_REFRESH_MS);
}
async function loadLive({append=false,refresh=false,prefill=false}={}) {
  const live=state.live,token=state.navToken;
  if(state.route!=='live' || !live || live.navToken!==token || live.busy || liveRead || live.prefilling&&!prefill)return;
  if(document.hidden || !navigator.onLine){stopLiveRefresh(document.hidden?'hidden':'offline');renderLive();return;}
  const additional=live.initialDone || append || refresh;
  if(additional && !liveWithinBudget(live)){stopLiveRefresh('limit');renderLive();return;}
  if(append && (!live.nextCursor || ['error','hidden','offline','limit','navigation'].includes(live.paused)))return;
  if(!append && live.paused)return;
  clearTimeout(live.timer);live.timer=null;
  const ids=refresh?liveMarketIds(live):[];
  if(refresh && (!ids.length || ids.length>100)){stopLiveRefresh(ids.length?'pagination':'empty');renderLive();return;}
  if(append && !prefill)live.paused='pagination';
  if(additional)live.attempts++;
  live.initialDone=true;live.busy=true;live.error='';
  const controller=new AbortController();live.controller=controller;
  const cursor=append?live.nextCursor:null;
  const path=refresh?`/live?${new URLSearchParams({ids:ids.join(',')})}`:append?`/live?${new URLSearchParams({cursor})}`:'/live';
  renderLive();
  const request=api(path,{signal:AbortSignal.any([state.controller.signal,controller.signal])});liveRead=request;
  try {
    const data=await request;
    if(token!==state.navToken || state.route!=='live' || state.live!==live || controller.signal.aborted)return;
    if(!Array.isArray(data.events))throw new Error('Le relevé Live reçu est invalide.');
    const next=typeof data.nextCursor==='string' && data.nextCursor?data.nextCursor:null;
    if(!refresh && next && (next===cursor || live.cursors.has(next)))throw new Error('La pagination ne progresse plus. Relancez explicitement la recherche.');
    if(cursor)live.cursors.add(cursor);
    const previous=new Map(live.events.map(event=>[String(event.id),event]));
    const incoming=data.events.filter(event=>isLiveEvent(event,Date.now())).map(event=>{
      const previousEvent=previous.get(String(event.id));
      return {...event,detailMarketId:event.markets?.[0]?.id ?? previousEvent?.detailMarketId ?? previousEvent?.markets?.[0]?.id,
        ...(event.marketCount==null&&previousEvent?.marketCount!=null?{marketCount:previousEvent.marketCount}:{})};
    });
    live.events=append?mergeCatalogEvents(live.events,incoming):incoming;
    if(!refresh)live.nextCursor=next;
    live.data={coverage:data.coverage,fetchedAt:data.fetchedAt};
    live.receivedAt=new Date(Date.now()).toISOString();
  } catch(error) {
    if(token!==state.navToken || state.route!=='live' || state.live!==live)return;
    if(error.name==='AbortError' && live.paused)return;
    live.paused='error';live.error=error.name==='AbortError'?'Lecture interrompue. Reprenez explicitement le direct.':error.message;
  } finally {
    if(liveRead===request)liveRead=null;
    live.busy=false;live.controller=null;
    if(token===state.navToken && state.route==='live' && state.live===live){renderLive();scheduleLiveRefresh();}
  }
}
async function startLive({preserveBudget=false}={}) {
  const token=state.navToken,previous=preserveBudget?state.live:null,startedAt=previous?.startedAt ?? Date.now();
  if(state.route!=='live' || liveStartToken===token || state.live?.busy && state.live.navToken===token)return;
  liveStartToken=token;
  try {
    if(liveRead){try{await liveRead;}catch{}}
    if(token!==state.navToken || state.route!=='live')return;
    stopLiveRefresh();
    const live=state.live={navToken:token,events:[],nextCursor:null,data:null,receivedAt:null,startedAt,attempts:previous?.attempts || 0,timer:null,controller:null,busy:false,prefilling:true,paused:null,error:'',initialDone:previous?.initialDone || false,cursors:new Set()};
    renderLive();
    try {
      for(let page=0;page<3;page++) {
        if(token!==state.navToken || state.live!==live || live.paused || page&&(!live.nextCursor || live.events.length>=12))break;
        await loadLive({append:page>0,prefill:true});
      }
    } finally {live.prefilling=false;if(token===state.navToken&&state.live===live){renderLive();scheduleLiveRefresh();}}
  } finally {if(liveStartToken===token)liveStartToken=null;}
}
async function resumeLive() {
  if(state.route!=='live' || state.live?.busy || state.live?.prefilling || document.hidden || !navigator.onLine)return;
  const live=state.live;
  if(!live || !liveWithinBudget(live))return startLive();
  const ids=liveMarketIds(live);
  if(!ids.length || ids.length>100)return startLive({preserveBudget:true});
  live.paused=null;live.error='';
  return loadLive({refresh:live.initialDone});
}
function reportHtml(value) {
  const text=reportText(value);
  return text.split(/\n\s*\n/).filter(Boolean).map(block=>{
    const heading=block.match(/^#{1,4}\s+([^\n]+)\n?([\s\S]*)$/);
    if (heading) return `<h3>${esc(heading[1])}</h3>${heading[2]?`<p>${inlineReport(heading[2])}</p>`:''}`;
    if (block.split('\n').every(line=>/^[-*]\s/.test(line))) return `<ul>${block.split('\n').map(line=>`<li>${inlineReport(line.slice(2))}</li>`).join('')}</ul>`;
    return `<p>${inlineReport(block)}</p>`;
  }).join('');
}
function inlineReport(value) {
  return esc(value).replace(/\*\*([^*\n]+)\*\*/g,'<strong>$1</strong>').replace(/\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)/g,(match,label,encoded)=>{
    const raw=encoded.replace(/&amp;/g,'&').replace(/&quot;/g,'"').replace(/&#39;/g,"'").replace(/&lt;/g,'<').replace(/&gt;/g,'>');
    const url=safeUrl(raw); return url?`<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${label}</a>`:label;
  });
}
function dotBody() {
  const a=state.analysis;
  const discovery=state.route==='discovery';
  const available=state.settings?.dotlolz?.available;
  const disabled=state.submitting || !navigator.onLine || available===false;
  const intro=discovery?`<p class="intro">Cette interface présente une comparaison d’exemple, entièrement locale. Elle n’effectue aucune recherche web.</p><p class="notice spaced">Le rapport peut conclure qu’aucun avantage n’est suffisamment établi.</p>`:`<p class="intro">Comprendre ce que le marché mesure vraiment, avant de tirer une conclusion.</p><div class="dot-checks"><span>${icon('check')} Règles, clauses et conditions de résolution</span><span>${icon('check')} Faits vérifiés et sources datées</span><span>${icon('check')} Arguments contraires et limites du prix</span></div>`;
  const unavailable=available===false?`<div class="notice warning spaced">${esc(state.settings.dotlolz.message || 'Le raccordement à votre Dotlolz n’est pas encore disponible sur ce serveur.')}</div>`:'';
  if (!a && discovery)return `${intro}${unavailable}${state.discoveryError?`<div class="error-box spaced">${esc(state.discoveryError.message)}</div>${discoveryScopeMarkup(state.discoveryError.discovery)}`:'<p class="dot-note">Lancez une recherche avec le formulaire. Son résultat restera disponible dans vos analyses.</p>'}`;
  if (!a) return `${intro}${unavailable}<button class="button primary wide" data-analyze${disabled?' disabled':''}>${icon('spark')}Voir l’analyse d’exemple</button><p class="dot-note">Le contexte et votre méthode sont transmis automatiquement.<br>Vous pouvez fermer cette page après l’envoi.</p><a class="dot-method-link" href="#/settings">Consulter les consignes d’analyse</a>`;
  const isPending=pending(a.status);
  const failed=['failed','error','expired','timed_out','blocked'].includes(a.status);
  const report=reportText(a.report);
  return `${discovery?discoveryScopeMarkup(a.discovery):''}${discovery&&a.report?'<p class="subtitle spaced">Référez-vous aux sources datées et aux limites de confiance du rapport.</p>':''}<div class="analysis-status${failed?' failed':!isPending?' completed':''}">${isPending?'<span class="spinner"></span>':'<span class="status-dot"></span>'}${esc(analysisLabel(a.status))}</div><div class="analysis-date">${dateTime(a.createdAt)} · Heure de Paris${a.instructionVersion?`<br>Méthode ${esc(a.instructionVersion)}`:''}</div>${a.question?`<div class="notice spaced">${esc(a.question)}</div>`:''}${a.rulesChanged?'<div class="notice warning spaced">Les règles ont changé depuis ce rapport. Cette analyse doit être réexaminée.</div>':''}${isPending?`<p class="intro">Votre demande est enregistrée. L’état affiché provient du serveur ; le rapport apparaîtra dès son retour.</p><p class="subtitle">${esc(analysisDeadlineLabel(a))} Le suivi automatique dure au plus 20 minutes.</p><button class="button wide" data-resume-analysis>Vérifier la transmission</button>`:failed?`<div class="error-box">${esc(a.error?.message || a.error || 'Cette analyse n’a pas abouti. Vous pouvez demander une nouvelle tentative.')}</div>`:report?`<div class="report">${reportHtml(a.report)}</div>`:'<div class="notice">Le rapport n’est pas encore disponible.</div>'}${Array.isArray(a.sources)&&a.sources.length?`<div class="versions"><h3>Sources du rapport</h3>${a.sources.map(source=>{const url=safeUrl(typeof source==='string'?source:source.url);return url?`<p class="subtitle"><a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(source.title || url)} ↗</a></p>`:'';}).join('')}</div>`:''}${unavailable}${failed?`<button class="button primary wide" data-analyze${disabled?' disabled':''}>${icon('refresh')}Réessayer l’analyse</button>`:''}${!isPending&&!failed?`<div class="followup"><h3>Explorer les questions suivantes</h3><div class="chips">${['Quel est le meilleur argument contraire ?','Quelle clause est décisive ?','Qu’est-ce qui manque pour conclure ?'].map(q=>`<button class="chip" data-question="${esc(q)}"${disabled?' disabled':''}>${esc(q)}</button>`).join('')}</div><form id="question-form"><label class="sr-only" for="followup-question">Votre question complémentaire</label><textarea class="question-field" id="followup-question" placeholder="Posez votre question sur cette analyse…" maxlength="2000" required${disabled?' disabled':''}></textarea><button class="button primary wide" type="submit"${disabled?' disabled':''}>${icon('spark')}Voir la réponse d’exemple</button></form><button class="button wide" data-update${disabled?' disabled':''}>${icon('refresh')}${discovery?'Réexaminer cette sélection':'Actualiser l’analyse'}</button></div>`:''}${state.analyses.length>1?`<div class="versions"><h3>${discovery?'Historique des recherches':'Historique de ce marché'} · ${state.analyses.length} versions</h3>${state.analyses.map(item=>`<button class="version${item.id===a.id?' active':''}" data-analysis="${esc(item.id)}"><span>${dateTime(item.createdAt)}${item.question?' · Question':''}</span><span>${esc(analysisLabel(item.status))} ${icon('chevron')}</span></button>`).join('')}</div>`:''}`;
}
function renderDot() {
  const el=document.querySelector('#dot-body'); if(el)el.innerHTML=dotBody();
  const submit=document.querySelector('#discovery-form button[type=submit]');
  if(submit){submit.disabled=state.submitting || !navigator.onLine || state.settings?.dotlolz?.available===false;submit.textContent=state.submitting?'Enregistrement…':state.analyses.some(a=>pending(a.status))?'Retrouver la recherche en cours':'Rechercher et comparer';}
}
function discoveryPage() {
  return `<div class="discovery-view"><div class="toolbar"><div><div class="heading-line"><h1>Recherche de démonstration</h1></div><p class="subtitle">Une comparaison argumentée parmi les marchés examinés à échéance proche.</p></div></div><div class="discovery-layout"><section class="panel"><div class="panel-body"><h2 class="panel-title">Votre prochaine recherche</h2><form id="discovery-form"><label for="discovery-horizon">Échéance annoncée</label><select class="select" id="discovery-horizon" name="horizon"><option value="today"${state.discovery.horizon==='today'?' selected':''}>Aujourd’hui</option><option value="week"${state.discovery.horizon==='week'?' selected':''}>Cette semaine</option></select><p class="subtitle spaced">À partir de la demande, jusqu’à minuit ou au prochain lundi à 00 h, heure de Paris. Les bornes exactes sont conservées avec le rapport.</p><label for="discovery-criteria">Vos critères <span class="text-muted">(facultatif)</span></label><textarea class="question-field" id="discovery-criteria" name="criteria" maxlength="3000" placeholder="${esc(discoveryCriteria)}">${esc(state.discovery.criteria)}</textarea><button class="button primary wide" type="submit">${icon('spark')}Rechercher et comparer</button><p class="dot-note">Le catalogue de démonstration et ses rapports sont figés, sans requête réseau.</p></form><a class="dot-method-link" href="#/settings">Consulter la méthode d’analyse</a></div></section><aside class="dot-panel" id="dot-panel" aria-label="Recherche comparative locale"><div class="dot-header"><div class="dot-logo">${icon('spark')}</div><div><h2>Dotlolz · exemple</h2><p>Comparaison, sources et objections.</p></div><span class="private-badge">${icon('lock')}Privé</span></div><div class="dot-body" id="dot-body">${dotBody()}</div></aside></div></div>`;
}
async function loadDiscovery(selectedAnalysis) {
  const token=state.navToken,main=document.querySelector('#main');
  state.market=null;state.event=null;state.analysis=null;state.analyses=[];state.discoveryError=null;
  main.innerHTML=loading();
  try {
    const data=await api('/analyses?kind=discovery',{signal:state.controller.signal});
    if(token!==state.navToken)return;
    state.analyses=(data.analyses || []).filter(a=>a.kind==='discovery');
    const selected=selectedAnalysis || state.analyses.find(a=>pending(a.status))?.id || state.analyses[0]?.id;
    main.innerHTML=discoveryPage();renderDot();
    if(selected)await selectAnalysis(selected);
    document.title='Recherche de démonstration — Polylolz';
  }catch(error){if(token===state.navToken&&error.name!=='AbortError')main.innerHTML=renderError(error.message);}
}
async function submitDiscovery(question='',parent=null,resume=null) {
  if(state.submitting||state.route!=='discovery')return;
  const current=state.analyses.find(a=>pending(a.status));
  if(current&&!resume){state.analysis=current;renderDot();resetPoll();document.querySelector('#dot-panel')?.scrollIntoView({behavior:'smooth',block:'start'});return;}
  const token=state.navToken;
  const scope=resume?.discovery || parent?.discovery || state.discovery;
  const key=JSON.stringify(['discovery',scope.horizon,scope.criteria,question,resume?.parentId || parent?.id || '']);
  const requestId=resume?.id || state.requests.get(key) || crypto.randomUUID();state.requests.set(key,requestId);
  const body=discoveryRequest({requestId,horizon:scope.horizon,criteria:scope.criteria,question,parent});
  if(resume?.parentId)body.parentId=resume.parentId;
  state.submitting=true;state.discoveryError=null;renderDot();
  try {
    const data=await api('/analyses',{method:'POST',body});state.requests.delete(key);
    if(token!==state.navToken){toast('Recherche enregistrée. Retrouvez-la dans Analyses.');return;}
    state.analysis=data.analysis;state.analyses=[data.analysis,...state.analyses.filter(a=>a.id!==data.analysis.id)];
    history.replaceState(null,'',`#/discovery?analysis=${encodeURIComponent(data.analysis.id)}`);
    renderDot();resetPoll();toast('Recherche enregistrée. Vous pouvez quitter cette page.');
  }catch(error){if(token===state.navToken){state.discoveryError={message:error.message,discovery:error.data?.discovery};if(error.data?.discovery)state.analysis=null;renderDot();}toast(error.message);}
  finally{state.submitting=false;renderDot();}
}
function currentOutcome() {return selectableOutcomes(state.market).find(item=>item.index===state.outcomeIndex) || null;}
function updateOutcomePresentation() {
  const selected=currentOutcome(),outcome=state.market?.outcomes?.[state.outcomeIndex];
  document.querySelectorAll('[data-market-outcome]').forEach(button=>{
    const active=Number(button.dataset.marketOutcome)===state.outcomeIndex;
    button.setAttribute('aria-pressed',String(active));button.classList.toggle('active',active);
  });
  const label=document.querySelector('[data-market-selected-label]');
  if(label)label.textContent=selected?outcomeLabel(outcome?.name):'Issue non disponible';
  const price=document.querySelector('[data-market-reference-price]');
  if(price)price.textContent=selected?pct(outcome?.price):'Indisponible';
}
function acceptOutcomeSelection({outcomeIndex,assetId},marketId=state.market?.id) {
  if(state.route!=='market'||String(marketId)!==String(state.market?.id))return;
  const selected=selectableOutcomes(state.market).find(item=>item.index===outcomeIndex);
  if(!selected)return;
  try{if(selected.assetId!==canonicalAssetId(assetId))return;}catch{return;}
  if(state.outcomeIndex===outcomeIndex)return;
  state.outcomeIndex=outcomeIndex;updateOutcomePresentation();void loadChart();
}
function selectMarketOutcome(index) {
  if(!Number.isInteger(index)||index===state.outcomeIndex)return;
  const selected=selectableOutcomes(state.market).find(item=>item.index===index);
  if(!selected)return;
  if(state.marketCleanup?.selectOutcome){
    if(state.marketCleanup.selectOutcome(index)!==true){toast('Cette issue ne peut pas être affichée. La sélection précédente est conservée.');return;}
  }
  // Before the lazy book module is ready, retain the selection it must mount.
  acceptOutcomeSelection({outcomeIndex:index,assetId:selected.tokenId});
}
function outcomeTone(name) {
  const value=String(name).toLowerCase();
  if (value==='yes'||value==='oui') return 'yes';
  if (value==='no'||value==='non') return 'no';
  return 'neutral';
}
const centsFormat=new Intl.NumberFormat('fr-FR',{maximumFractionDigits:2});
function cents(price) {
  if(typeof price!=='number'||!Number.isFinite(price)||price<0||price>1)return '—';
  return `${centsFormat.format(price*100)} ¢`;
}
function siblingsOf(market,event) {
  if(!market?.eventId || String(event?.id)!==String(market.eventId) || !Array.isArray(event.markets))return [];
  return event.markets.filter(child=>String(child.eventId)===String(event.id)).toSorted((a,b)=>
    (Date.parse(a.endDate)||Infinity)-(Date.parse(b.endDate)||Infinity));
}
function relatedMarketRow(child,market) {
  const current=String(child.id)===String(market.id);
  const quotes=selectableOutcomes(child).filter(outcome=>outcomeTone(outcome.name)!=='neutral').slice(0,2);
  const yes=quotes.find(outcome=>outcomeTone(outcome.name)==='yes');
  const volume=child.volume==null?'':`${amount(child.volume)} vol. · `;
  return `<div class="market-group-row${current?' active':''}">
    <button type="button" class="market-related-item" data-market="${esc(child.id)}"${current?' aria-current="page"':''}>
    <strong>${esc(child.groupItemTitle || child.question)}</strong><small>${volume}${esc(stateLabel(child))}</small></button>
    <strong class="market-group-probability">${pct(child.outcomes?.[yes?.index]?.price)}</strong>
    <div class="market-group-quotes">${quotes.map(outcome=>{
      const label=outcomeLabel(outcome.name);
      return `<button type="button" class="market-group-quote tone-${outcomeTone(outcome.name)}"
        ${current?`data-market-outcome="${outcome.index}" aria-pressed="${state.outcomeIndex===outcome.index}"`:`data-market="${esc(child.id)}" data-event-asset="${esc(outcome.assetId)}"`}
        aria-label="${esc(label)} · ${esc(child.groupItemTitle || child.question)}"><span>${esc(label)}</span><strong>${cents(child.outcomes[outcome.index].price)}</strong></button>`;
    }).join('')}</div>
  </div>`;
}
function detailHtml({market:m,event}) {
  const sourceUrl=safeUrl(m.resolutionSource),official=safeUrl(m.officialUrl);
  const outcomes=m.outcomes || [],selectable=new Set(selectableOutcomes(m).map(item=>item.index));
  const selected=outcomes[state.outcomeIndex],stale=isStale(m.fetchedAt);
  const eventMatches=event && m.eventId && String(event.id)===String(m.eventId);
  const related=siblingsOf(m,event).map(child=>String(child.id)===String(m.id)?m:child);
  const eventTitle=eventMatches?event.title:'';
  const activeMarkets=related.filter(child=>!child.closed&&!child.resolved);
  const settledMarkets=related.filter(child=>child.closed||child.resolved);
  return `<section class="market-workspace"><a class="back-link" href="#/${state.marketOrigin==='live'?'live':'markets'}" data-back>${icon('arrow')}${state.marketOrigin==='live'?'Retour au Live':'Retour aux marchés'}</a>
    <header class="market-overview"><div class="market-heading">${image(m)}<div class="market-heading-copy"><p class="market-event-title">${esc(categoryName(m.category || (eventMatches?event.category:'')))}</p><h1>${esc(related.length>1&&eventTitle?eventTitle:m.question)}</h1><div class="badges"><span class="badge${!m.closed&&!m.resolved?' open':''}">${esc(stateLabel(m))}</span><span class="badge">Données fictives</span>${stale?'<span class="badge warning">Relevé ancien</span>':''}</div></div>${bookmark(m)}</div></header>
    <nav class="market-detail-tabs" aria-label="Sections de la fiche">${[['market-chart','Graphique'],['market-issues','Issues'],['market-book','Carnet'],['market-rules','Règles'],['dot-panel','Dotlolz']].map(([target,label])=>`<button type="button" data-detail-section="${target}" aria-controls="${target}"${target==='market-chart'?' aria-current="location"':''}>${esc(label)}</button>`).join('')}</nav>
    <div class="market-detail-grid">
    <section class="panel market-chart-panel" id="market-chart" tabindex="-1" aria-label="Issue et historique"><div class="panel-body">
    <div class="market-chart-heading"><div class="market-chart-caption"><h2 class="panel-title">Historique du prix</h2>
    <div class="market-selected"><span data-market-selected-label>${selected?esc(outcomeLabel(selected.name)):'Issue non disponible'}</span><strong data-market-reference-price>${selected?pct(selected.price):'Indisponible'}</strong><small>au relevé</small></div></div>
    ${related.some(child=>String(child.id)!==String(m.id)&&!child.closed&&!child.resolved&&selectableOutcomes(child).some(o=>outcomeTone(o.name)==='yes'))?'<button type="button" class="button small" data-compare-markets>Comparer les échéances</button>':''}</div>
    <p class="market-compare-status" role="status" hidden></p>
    <div class="chart-wrap" id="chart" data-chart-outcome-index="${state.outcomeIndex??''}" aria-live="polite"><div class="empty chart-empty"><p>Chargement de l'historique de cette issue.</p></div></div><div class="market-chart-footer"><p><strong>${amount(m.volume)} vol.</strong><span>${icon('clock')}${dateTime(m.endDate,true)}</span></p><div class="chart-periods" aria-label="Période du graphique">${[['1d','1 jour'],['1w','1 sem.'],['1m','1 mois'],['max','Tout']].map(([value,label])=>`<button type="button" data-period="${value}" class="${state.period===value?'active':''}" aria-pressed="${state.period===value}">${label}</button>`).join('')}</div></div><p class="subtitle">Relevé collecté ${dateTime(m.fetchedAt)} (Paris). Prix indicatifs. Le carnet est horodaté séparément.</p></div></section>
    <section class="panel market-issue-panel" id="market-issues" tabindex="-1" aria-label="Issues et ticket"><div class="panel-body">
    <h2 class="panel-title">${esc(related.length>1?(m.groupItemTitle || m.question):'Issues du marché')}</h2>
    <p class="subtitle market-issue-caption">Prix de référence</p>
    <div class="market-outcomes" role="group" aria-label="Issue commune au graphique et au carnet">${outcomes.slice(0,32).map((outcome,index)=>`<button type="button" class="market-outcome tone-${outcomeTone(outcome.name)}${index===state.outcomeIndex?' active':''}" data-market-outcome="${index}" aria-pressed="${index===state.outcomeIndex}"${selectable.has(index)?'':' disabled'}><span>${esc(outcomeLabel(outcome.name))}</span><strong>${cents(outcome.price)}</strong>${selectable.has(index)?'':'<small>Identifiant indisponible</small>'}</button>`).join('')}</div>
    ${m.active!==false&&!m.archived&&!m.closed&&!m.resolved&&selectable.size?`<details class="market-ticket-simulation"><summary>Simuler un ordre</summary><div data-order-simulation><p class="subtitle">Chargement du simulateur…</p></div></details>`:''}
    </div><div class="market-context"><div class="market-context-item"><span>Liquidité au relevé</span><strong>${amount(m.liquidity)}</strong></div></div></section>
    <div class="market-detail-main">
    ${related.length>1?`<section class="market-event-markets"><h2>Marchés de l’événement</h2>
    <nav class="market-related" aria-label="Questions de cet événement">
    ${activeMarkets.map(child=>relatedMarketRow(child,m)).join('')}
    ${settledMarkets.length?`<details class="market-finished"${m.closed||m.resolved?' open':''}><summary>Marchés terminés (${settledMarkets.length})</summary>${settledMarkets.map(child=>relatedMarketRow(child,m)).join('')}</details>`:''}
    </nav></section>`:''}
    <div id="market-book" tabindex="-1" data-market-depth aria-label="Carnet public de cette issue"><p class="subtitle">Chargement du carnet public.</p></div>
    <section class="panel" id="market-rules" tabindex="-1" aria-label="Règles du marché"><div class="panel-body"><h2 class="panel-title">Règles originales${official?`<a href="${esc(official)}" target="_blank" rel="noopener noreferrer" aria-label="Ouvrir la page officielle sur Polymarket">${icon('external')}</a>`:''}</h2><div class="rules">${esc(m.description || m.rules || 'Les règles originales ne sont pas disponibles dans les données reçues.')}</div><div class="rule-meta"><span>Source de résolution : ${sourceUrl?`<a href="${esc(sourceUrl)}" target="_blank" rel="noopener noreferrer">${esc(m.resolutionSource)} ${icon('external')}</a>`:esc(m.resolutionSource || 'Non fournie')}</span><span>Échéance : ${dateTime(m.endDate)} (Europe/Paris)${m.endDate?` · Original : ${esc(m.endDate)}`:''}</span></div><details class="disclosure"><summary>Clarifications et identifiants du marché</summary><p>${esc(Array.isArray(m.clarifications)?(m.clarifications.length?m.clarifications.map(c=>typeof c==='string'?c:c.text || c.description || '').join('\n\n'):m.clarificationStatus || 'Clarifications non vérifiées : aucune donnée reçue de l’API.'):m.clarifications || m.clarificationStatus || 'Clarifications non vérifiées.')}</p><p>Marché : ${esc(m.id)}${eventMatches?`\nÉvénement : ${esc(event.id)}`:''}${m.conditionId?`\nCondition : ${esc(m.conditionId)}`:''}\nVersion : ${esc(m.version || 'non fournie')}\nCollecté le ${dateTime(m.fetchedAt)} (Europe/Paris)</p></details></div></section>
    </div><aside class="dot-panel" id="dot-panel" tabindex="-1" aria-label="Analyse Dotlolz de ce marché"><div class="dot-header"><div class="dot-logo">${icon('spark')}</div><div><h2>Dotlolz · exemple</h2><p>Analyse de ce marché</p></div><span class="private-badge">${icon('lock')}Privé</span></div><p class="market-dot-scope">${esc(m.question)}<br><small>L'analyse porte sur la question et ses règles ; changer d'issue ne crée pas de nouvelle analyse.</small></p><div class="dot-body" id="dot-body">${dotBody()}</div></aside></div></section>`;
}

async function startMarketDepth(market, token, loadModule=()=>import('./market-depth.mjs')) {
  const target=document.querySelector('[data-market-depth]');
  if(!target || token!==state.navToken)return;
  try {
    const {mountMarketDepth}=await loadModule();
    if(token!==state.navToken || state.route!=='market' || !target.isConnected)return;
    state.marketCleanup?.();
    state.marketCleanup=mountMarketDepth(target,{market,initialOutcomeIndex:state.outcomeIndex,
      simulationRoot:document.querySelector('[data-order-simulation]'),
      onOutcomeChange:selection=>acceptOutcomeSelection(selection,market.id)});
  } catch {
    if(token===state.navToken && target.isConnected)target.textContent='Le carnet public est indisponible. Les prix du relevé ci-dessus ne sont pas des cotations actuelles. Rouvrez cette fiche pour réessayer.';
    if(token===state.navToken){
      const simulation=document.querySelector('[data-order-simulation]');
      if(simulation)simulation.textContent='Simulateur indisponible. Rouvrez cette fiche pour réessayer.';
    }
  }
}
async function loadMarket(id, selectedAnalysis, requestedAsset) {
  state.marketCleanup?.();state.marketCleanup=null;
  const token=state.navToken;
  const main=document.querySelector('#main'); main.classList.add('detail-page');
  main.innerHTML='<div class="skeleton detail-skeleton" aria-label="Chargement du marché"></div>';
  try {
    let data, offline=false;
    try {data=await api(`/markets/${encodeURIComponent(id)}`,{signal:state.controller.signal});}
    catch(error) { const cache=publicCache('market'); if(!error.status&&String(cache?.market?.id)===String(id)){data={...cache,analyses:[]};offline=true;} else throw error; }
    if(token!==state.navToken)return;
    state.market=data.market;state.event=data.event;state.analyses=(data.analyses || []).filter(a=>a.kind!=='discovery'&&String(a.marketId)===String(data.market.id));state.analysis=state.analyses.find(a=>a.id===selectedAnalysis) || state.analyses[0] || null;
    const available=selectableOutcomes(data.market);
    const selected=requestedAsset===null?available[0]:available.find(outcome=>outcome.assetId===requestedAsset);
    state.outcomeIndex=selected?.index ?? null;state.chartRevision++;chartView=null;state.eventComparison=null;
    if(!offline)publicCache('market',{market:data.market,event:data.event});
    main.innerHTML=(offline?'<div class="notice warning spaced">Fiche conservée hors connexion. Les prix et règles peuvent avoir changé. Les rapports privés ne sont pas mis en cache.</div>':'')+detailHtml(data);
    document.title=`${data.market.question} - Polylolz`;
    void startMarketDepth(data.market,token);
    void loadChart();
    if(selectedAnalysis || state.analysis?.id)await selectAnalysis(selectedAnalysis || state.analysis.id);
    resetPoll();
  } catch(error) {if(token===state.navToken&&error.name!=='AbortError')main.innerHTML=renderError(error.message);}
}
function verifiedChartPoints(data,id,outcomeIndex,assetId) {
  try {
    if(String(data.marketId)!==String(id)||data.outcomeIndex!==outcomeIndex||canonicalAssetId(data.tokenId)!==assetId)return null;
  }catch{return null;}
  return chartPoints(data.points).map(p=>({...p,t:p.t>=1e12?p.t/1000:p.t})).filter(p=>p.t>0&&p.t<8.64e12)
    .sort((a,b)=>a.t-b.t);
}
function renderMarketChart() {
  const element=document.querySelector('#chart');
  const control=document.querySelector('[data-compare-markets]'),notice=document.querySelector('.market-compare-status');
  const {eventComparison}=state;
  const comparison=eventComparison?.period===state.period?eventComparison:null;
  if(control){
    control.disabled=!chartView||Boolean(eventComparison&&(!comparison||comparison.pending||!comparison.series.length));
    control.textContent=comparison?.pending?'Lecture des historiques…':comparison?.visible&&comparison.series.length?'Masquer la comparaison':'Comparer les échéances';
    control.setAttribute('aria-pressed',String(Boolean(comparison?.visible&&comparison.series.length)));
  }
  if(notice){
    notice.textContent=comparison?.message||(eventComparison&&!comparison?'Comparaison disponible sur la période déjà chargée.':'');
    notice.hidden=!notice.textContent;
  }
  if(!element||!chartView)return;
  const {points,label,issue,message}=chartView;
  const series=[{points,label},...(comparison?.visible?comparison.series:[])];
  const minT=Math.min(...series.map(s=>s.points[0].t)),maxT=Math.max(...series.map(s=>s.points.at(-1).t));
  const width=600,height=175;
  const pointXY=p=>`${((p.t-minT)/(maxT-minT)*width).toFixed(2)},${(height-p.p*height).toFixed(2)}`;
  const xTicks=[minT,minT+(maxT-minT)/3,minT+(maxT-minT)*2/3,maxT];
  const axisTime=t=>dateTime(new Date(t*1000).toISOString(),true);
  const ticks=[1,.75,.5,.25,0];
  const legend=series.length>1?`<ul class="market-chart-legend" aria-label="Séries historiques">${series.map((s,i)=>`<li class="market-series-${i}"><i aria-hidden="true"></i><span>${esc(s.label)}</span><strong>${pct(s.points.at(-1).p)}</strong></li>`).join('')}</ul>`:'';
  element.innerHTML=`${legend}<div class="market-price-chart"><svg viewBox="0 0 ${width} ${height}" preserveAspectRatio="none" role="img" aria-label="Historique réel du prix de ${esc(issue)}, du ${esc(axisTime(minT))} au ${esc(axisTime(maxT))}. Dernier point ${pct(points.at(-1).p)}.">${ticks.map(p=>`<line class="chart-grid" x1="0" x2="${width}" y1="${height*(1-p)}" y2="${height*(1-p)}"/>`).join('')}${series.map((s,i)=>`<polyline class="market-series-${i}" points="${s.points.map(pointXY).join(' ')}" fill="none" stroke-width="${i===0?2.3:1.7}" stroke-linecap="round" stroke-linejoin="round"/>`).join('')}</svg><div class="chart-scale" aria-hidden="true">${ticks.map(p=>`<span>${pct(p)}</span>`).join('')}</div><div class="chart-dates" aria-hidden="true">${xTicks.map(t=>`<span>${esc(axisTime(t))}</span>`).join('')}</div></div>${message?`<p class="subtitle chart-message">${esc(message)}</p>`:''}`;
}

async function compareEventHistory(){
  if(!chartView||!navigator.onLine||document.hidden||state.route!=='market')return;
  const {eventComparison}=state;
  if(eventComparison){
    if(eventComparison.period===state.period&&!eventComparison.pending&&eventComparison.series.length){
      eventComparison.visible=!eventComparison.visible;renderMarketChart();
    }
    return;
  }
  const candidates=[];
  for(const child of siblingsOf(state.market,state.event)){
    const id=String(child.id);
    if(id===String(state.market.id)||!/^\d{1,40}$/.test(id)||candidates.some(candidate=>candidate.id===id)||child.closed||child.resolved)continue;
    const yes=selectableOutcomes(child).find(outcome=>outcomeTone(outcome.name)==='yes');
    if(yes)candidates.push({id,...yes,label:(child.groupItemTitle || child.question)+' · Oui'});
    if(candidates.length===3)break;
  }
  if(!candidates.length)return;
  const token=state.navToken,period=state.period;
  const comparison={period,visible:true,pending:true,series:[],controller:new AbortController(),message:''};
  state.eventComparison=comparison;renderMarketChart();
  const signal=AbortSignal.any([comparison.controller.signal,state.controller.signal,AbortSignal.timeout(12000)]);
  const current=()=>token===state.navToken&&period===state.period&&!document.hidden&&navigator.onLine&&!signal.aborted;
  for(const candidate of candidates){
    if(!current())break;
    try{
      const data=await api(`/markets/${candidate.id}/history?period=${period}&outcome=${candidate.index}`,{signal,maxResponseBytes:96*1024});
      if(!current())break;
      const points=verifiedChartPoints(data,candidate.id,candidate.index,candidate.assetId);
      if(points?.length>1&&points[0].t<points.at(-1).t)comparison.series.push({label:candidate.label,points,partial:data.partial===true});
    }catch(error){
      if(!current()||!error.status||error.status===429||error.status>=500)break;
    }
  }
  comparison.pending=false;
  if(comparison.series.length<candidates.length||comparison.series.some(series=>series.partial))comparison.message=comparison.series.length?'Comparaison partielle. Certains historiques sont absents ou incomplets.':'Les historiques comparatifs sont indisponibles pour cette lecture.';
  if(token===state.navToken&&state.eventComparison===comparison)renderMarketChart();
}

async function loadChart() {
  const element=document.querySelector('#chart'); if(!element||!state.market)return;
  const id=state.market.id,period=state.period,token=state.navToken,outcomeIndex=state.outcomeIndex,selected=currentOutcome(),revision=++state.chartRevision;
  if(state.eventComparison?.period!==period)state.eventComparison?.controller.abort();
  chartView=null;
  renderMarketChart();
  element.dataset.chartOutcomeIndex=selected?String(outcomeIndex):'';
  const current=()=>token===state.navToken&&period===state.period&&outcomeIndex===state.outcomeIndex&&revision===state.chartRevision&&element.isConnected;
  if(!selected){element.innerHTML='<div class="empty chart-empty"><p>Historique indisponible : aucun identifiant de prix vérifié pour cette issue.</p></div>';return;}
  element.innerHTML='<div class="empty chart-empty"><span class="spinner"></span><p>Chargement de l’historique réel…</p></div>';
  try {
    const data=await api(`/markets/${encodeURIComponent(id)}/history?period=${period}&outcome=${outcomeIndex}`,{signal:state.controller.signal});
    if(!current())return;
    const points=verifiedChartPoints(data,id,outcomeIndex,selected.assetId);
    if(!points){element.innerHTML='<div class="empty chart-empty"><p>Historique indisponible : l’identité de l’issue reçue ne correspond pas à la sélection.</p></div>';return;}
    if(points.length<2) {element.innerHTML=`<div class="empty chart-empty"><p>${esc(data.message || 'Aucune série historique disponible pour cette période.')}</p></div>`;return;}
    if(points[0].t===points.at(-1).t){element.innerHTML='<div class="notice">Historique insuffisant pour tracer une évolution.</div>';return;}
    const issue=outcomeLabel(selected.name);
    chartView={points,issue,label:state.market.groupItemTitle?state.market.groupItemTitle+' · '+issue:issue,
      message:data.message||(data.partial?'Historique partiel : les points affichés ne couvrent pas toute la période.':null)};
    renderMarketChart();
  }catch(error){if(current()&&error.name!=='AbortError')element.innerHTML=`<div class="empty chart-empty"><p>Historique indisponible. ${esc(error.message)}</p></div>`;}
}
function analysisMatchesPage(analysis,id) {
  if(!analysis||String(analysis.id)!==String(id))return false;
  return state.route==='market'?analysis.kind!=='discovery'&&String(analysis.marketId)===String(state.market?.id):state.route==='discovery'&&analysis.kind==='discovery';
}
let analysisSelectionRevision=0;
async function selectAnalysis(id) {
  stopPolling();
  const token=state.navToken,revision=++analysisSelectionRevision;
  const current=()=>token===state.navToken&&revision===analysisSelectionRevision;
  const found=state.analyses.find(a=>a.id===id&&analysisMatchesPage(a,id));
  if(found?.report || found&&pending(found.status)){state.analysis=found;if(state.route==='discovery')history.replaceState(null,'',analysisHref(found));renderDot();resetPoll();return;}
  try {
    const data=await api(`/analyses/${encodeURIComponent(id)}`,{signal:state.controller.signal});
    if(!current())return;
    if(!analysisMatchesPage(data.analysis,id)){toast('Cette analyse ne correspond pas au marché ou à la sélection affichée.');return;}
    state.analysis=mergeAnalysis(found || (state.analysis?.id===id?state.analysis:null),data.analysis);
    state.analyses=state.analyses.map(a=>a.id===id?mergeAnalysis(a,state.analysis):a);
    if(!state.analyses.some(a=>a.id===id))state.analyses.unshift(state.analysis);
    if(state.route==='discovery')history.replaceState(null,'',analysisHref(state.analysis));
    renderDot();resetPoll();
  }catch(error){if(current()&&error.name!=='AbortError')toast(error.message);}
}
function resetPoll() {stopPolling();state.pollCount=0;state.pollStarted=Date.now();schedulePoll();}
function schedulePoll() {
  stopPolling();
  if(!['market','discovery'].includes(state.route)||!pending(state.analysis?.status)||document.hidden||!navigator.onLine)return;
  if(state.pollCount>=POLL_MAX_READS||Date.now()-state.pollStarted>=POLL_WINDOW_MS){toast('Le suivi automatique est en pause après 20 minutes ou 60 vérifications. Rouvrez cette analyse pour retrouver son état.');return;}
  if(!canPollAnalysis({status:state.analysis?.status,hidden:document.hidden,online:navigator.onLine,attempts:state.pollCount,elapsed:Date.now()-state.pollStarted}))return;
  const delay=POLL_INTERVAL_MS;
  state.poll=setTimeout(async()=>{
    if(!['market','discovery'].includes(state.route)||!canPollAnalysis({status:state.analysis?.status,hidden:document.hidden,online:navigator.onLine,attempts:state.pollCount,elapsed:Date.now()-state.pollStarted}))return;
    const id=state.analysis?.id,token=state.navToken;
    pollController=new AbortController();
    state.pollCount++;
    try {const data=await api(`/analyses/${encodeURIComponent(id)}`,{signal:AbortSignal.any([state.controller.signal,pollController.signal])});if(token!==state.navToken||state.analysis?.id!==id)return;if(!analysisMatchesPage(data.analysis,id)){toast('Le suivi reçu ne correspond pas à cette analyse.');return;}state.analysis=mergeAnalysis(state.analysis,data.analysis);state.analyses=state.analyses.map(a=>a.id===id?mergeAnalysis(a,state.analysis):a);renderDot();schedulePoll();}
    catch(error){if(error.name==='AbortError')return;if(error.status===401||error.status===403||error.status===404){toast(error.message);return;}if(state.pollCount<POLL_MAX_READS)state.poll=setTimeout(schedulePoll,POLL_INTERVAL_MS);}
  },delay);
}
async function submitAnalysis(question='', parentId, resumeId) {
  if(state.submitting||!state.market)return;
  const current=state.analyses.find(a=>pending(a.status));
  if(current&&!resumeId){state.analysis=current;renderDot();resetPoll();document.querySelector('#dot-panel')?.scrollIntoView({behavior:'smooth',block:'start'});return;}
  const marketId=String(state.market.id),token=state.navToken;
  const key=JSON.stringify([marketId,question,parentId || '']);
  const requestId=resumeId||state.requests.get(key)||crypto.randomUUID();state.requests.set(key,requestId);
  state.submitting=true;renderDot();
  try {
    const data=await api('/analyses',{method:'POST',body:{marketId,requestId,...(question?{question}:{}),...(parentId?{parentId}:{})}});
    state.requests.delete(key);
    if(token!==state.navToken){toast('Demande enregistrée. Retrouvez-la dans Analyses.');return;}
    state.analysis=data.analysis;state.analyses=[data.analysis,...state.analyses.filter(a=>a.id!==data.analysis.id)];renderDot();resetPoll();toast('Analyse de démonstration enregistrée localement.');
  }catch(error){toast(error.message);}
  finally{state.submitting=false;renderDot();}
}
async function toggleFavorite(id,button) {
  const selected=state.favorites.has(id);button.disabled=true;
  try {await api(`/favorites/${encodeURIComponent(id)}`,{method:'PUT',body:{favorite:!selected}});if(selected)state.favorites.delete(id);else state.favorites.add(id);document.querySelectorAll('[data-favorite]').forEach(el=>{if(el.dataset.favorite===id){el.classList.toggle('on',!selected);el.setAttribute('aria-pressed',String(!selected));el.setAttribute('aria-label',`${selected?'Ajouter aux favoris':'Retirer des favoris'} : ${el.getAttribute('aria-label').split(' : ').slice(1).join(' : ')}`);}});if(state.route==='favorites')await loadFavorites();}
  catch(error){toast(error.message);}finally{button.disabled=false;}
}
async function loadFavorites() {
  const token=state.navToken,main=document.querySelector('#main');
  main.innerHTML='<div class="toolbar"><div><div class="heading-line"><h1>Vos favoris</h1></div><p class="subtitle">Vos favoris de la session de démonstration.</p></div></div>'+loading();
  try {const data=await api('/favorites',{signal:state.controller.signal});if(token!==state.navToken)return;state.favoriteMarkets=data.markets || [];state.favorites=new Set(state.favoriteMarkets.map(m=>String(m.id)));main.innerHTML=`<div class="toolbar"><div><div class="heading-line"><h1>Vos favoris</h1><span class="count">${state.favoriteMarkets.length}</span></div><p class="subtitle">Vos favoris de la session de démonstration.</p></div></div>`+(state.favoriteMarkets.length?`<div class="grid">${state.favoriteMarkets.map(m=>card({id:m.eventId||m.id,title:m.question,image:m.image,markets:[m],volume:m.volume,endDate:m.endDate})).join('')}</div>`:renderEmpty('Votre sélection commence ici','Touchez le signet d’un marché pour le retrouver dans vos favoris.','bookmark'));}catch(error){if(token===state.navToken&&error.name!=='AbortError')main.innerHTML=renderError(error.message);}
}
let historyItems=[],historyCursor=null;
async function loadHistory(append=false) {
  const token=state.navToken,main=document.querySelector('#main');
  const head=`<div class="toolbar"><div><div class="heading-line"><h1>Vos analyses</h1></div><p class="subtitle">Rapports, questions et actualisations. Chaque version est conservée.</p></div><label><span class="sr-only">Catégorie des analyses</span><select id="history-category" class="select">${categories.map(([value,label])=>`<option value="${value}"${state.filters.category===value?' selected':''}>${esc(label)}</option>`).join('')}</select></label></div>${state.filters.q?`<div class="coverage">Recherche : ${esc(state.filters.q)} <button class="button small" data-clear-search>Effacer</button></div>`:''}`;
  if(!append)main.innerHTML=head+loading();
  const params=new URLSearchParams({q:state.filters.q,category:state.filters.category});if(append&&historyCursor)params.set('cursor',historyCursor);
  try {const data=await api(`/analyses?${params}`,{signal:state.controller.signal});if(token!==state.navToken)return;const unique=new Map((append?historyItems:[]).map(a=>[a.id,a]));for(const a of data.analyses || [])unique.set(a.id,a);historyItems=[...unique.values()];historyCursor=data.nextCursor;main.innerHTML=head+(historyItems.length?`<div class="analysis-list">${historyItems.map(a=>`<article class="analysis-item">${image(a)}<div class="item-body"><h2><a href="${analysisHref(a)}">${esc(a.title || a.question || 'Analyse de marché')}</a></h2><p>${esc(a.summary || (pending(a.status)?'Demande enregistrée, en attente du rapport de Dotlolz.':a.error?.message || a.error || (reportText(a.report)?reportText(a.report).slice(0,180):'Ouvrir le rapport et sa conversation.')))}</p><div class="item-meta"><span>${dateTime(a.createdAt)}</span><span>${a.kind==='discovery'?'Recherche comparative':esc(categoryName(a.category))}</span>${a.parentId?'<span>Question complémentaire</span>':''}</div></div><span class="badge${pending(a.status)?' warning':''}">${esc(analysisLabel(a.status))}</span></article>`).join('')}</div>${historyCursor?'<button class="button load-more" data-more-history>Afficher plus d’analyses</button>':''}`:renderEmpty('Vos analyses apparaîtront ici','Ouvrez un marché et lancez votre première analyse avec Dotlolz.','analysis'));}catch(error){if(token===state.navToken&&error.name!=='AbortError'){if(append)toast(error.message);else main.innerHTML=head+renderError(error.message);}}
}
async function loadSettings(){
 const main=document.querySelector('#main');
 main.innerHTML='<section class="settings"><h1>Paramètres de la démonstration</h1><p class="subtitle">Instance autonome. Les données sont fictives. Les favoris et les notes restent dans ce navigateur pour cette session.</p><div class="panel"><div class="panel-body"><h2>Confidentialité</h2><p>Aucun compte, portefeuille, agent externe ou connexion réseau. Aucun ordre réel.</p><h2>Code source</h2><p>Le moteur et les vrais composants de l’interface sont fournis pour explorer le projet et reproduire les scénarios.</p></div></div></section>';
}
async function navigate() {
  const previousRoute=state.route;
  state.intelligenceCleanup?.();state.intelligenceCleanup=null;
  state.accountCleanup?.();state.accountCleanup=null;
  state.marketCleanup?.();state.marketCleanup=null;
  stopPolling();stopLiveRefresh();state.controller?.abort();inFlight.clear();state.controller=new AbortController();state.navToken++;
  const [path,query='']=(location.hash.slice(1)||'/markets').split('?');
  const parts=path.split('/').filter(Boolean),route=parts[0]||'markets';
  state.route=['markets','market','live','discovery','favorites','analyses','settings',...(state.session?.features?.intelligence===true?['intelligence']:[])].includes(route)?route:'markets';
  const routeQuery=new URLSearchParams(query);
  state.marketOrigin=state.route==='market' && routeQuery.get('from')==='live'?'live':'markets';
  document.querySelector('#app').classList.toggle('market-screen',state.route==='market');
  document.title=state.route==='live'?'Live — Polylolz':'Polylolz — Marchés et analyses';
  const main=document.querySelector('#main');main.classList.remove('detail-page');
  document.querySelectorAll('[data-nav]').forEach(el=>{const active=el.dataset.nav===state.route||state.route==='market'&&el.dataset.nav===state.marketOrigin;el.classList.toggle('active',active);if(active)el.setAttribute('aria-current','page');else el.removeAttribute('aria-current');});
  const search=document.querySelector('#search-input');search.placeholder=state.route==='analyses'?'Rechercher dans vos analyses…':'Rechercher un marché, un sujet…';search.value=state.filters.q;
  if(state.route!=='markets')window.scrollTo(0,0);
  renderCategories();
  if(state.route==='intelligence'){
    document.title='Intelligence — Polylolz';
    const token=state.navToken;main.innerHTML='<p role="status">Ouverture des dossiers…</p>';
    try {const {mountIntelligence}=await import('./intelligence.mjs');if(token===state.navToken)state.intelligenceCleanup=mountIntelligence(main,{api,v2:state.session?.features?.intelligenceV2===true,v3:state.session?.features?.intelligenceV3===true,weather:state.session?.features?.weatherLab===true});}
    catch(error){if(token===state.navToken)main.innerHTML=renderError(error.message);}
    return;
  }
  if(state.route==='market'&&parts[1])return loadMarket(decodeURIComponent(parts[1]),routeQuery.get('analysis'),routeQuery.get('issue'));
  if(state.route==='live'){const data=await api('/catalog');state.events=data.events;state.nextCursor=null;renderCatalog('Rejeu du catalogue fictif', data);return;}
  if(state.route==='discovery')return loadDiscovery(new URLSearchParams(query).get('analysis'));
  if(state.route==='favorites')return loadFavorites();
  if(state.route==='analyses')return loadHistory();
  if(state.route==='settings')return loadSettings();
  return loadCatalog(false,previousRoute==='market');
}
function applyFilter() {persistFilters();state.scroll=0;state.catalogCache=null;state.controller?.abort();inFlight.clear();state.controller=new AbortController();state.navToken++;renderCategories();if(state.route==='analyses')void loadHistory();else if(state.route==='markets')void loadCatalog();else location.hash='/markets';}
document.addEventListener('click',event=>{
  const button=event.target.closest('button,a');if(!button)return;
  if(button.hasAttribute('data-detail-section')){
    const target=document.getElementById(button.dataset.detailSection);
    if(!target)return;
    button.closest('nav').querySelectorAll('[aria-current]').forEach(link=>link.removeAttribute('aria-current'));
    button.setAttribute('aria-current','location');
    target.scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth',block:'start'});
    target.focus({preventScroll:true});
  }
  else if(button.hasAttribute('data-market-outcome')){if(!button.disabled)selectMarketOutcome(Number(button.dataset.marketOutcome));}
  else if(button.hasAttribute('data-compare-markets'))void compareEventHistory();
  else if(button.hasAttribute('data-market')){
    if(state.route==='markets'){state.scroll=window.scrollY;if(state.catalogCache)state.catalogCache.scroll=state.scroll;}
    const query=new URLSearchParams();
    if(state.route==='live'||state.route==='market'&&state.marketOrigin==='live')query.set('from','live');
    if(button.dataset.eventAsset)query.set('issue',button.dataset.eventAsset);
    location.hash=marketLink(button.dataset.market)+(query.size?'?'+query:'');
  }
  else if(button.hasAttribute('data-favorite'))void toggleFavorite(button.dataset.favorite,button);
  else if(button.hasAttribute('data-category')){state.filters.category=button.dataset.category;applyFilter();}
  else if(button.hasAttribute('data-closed')){state.filters.closed=button.dataset.closed==='true';applyFilter();}
  else if(button.hasAttribute('data-live-refresh'))void resumeLive();
  else if(button.hasAttribute('data-live-more'))void loadLive({append:true});
  else if(button.hasAttribute('data-more'))void loadCatalog(true);
  else if(button.hasAttribute('data-more-history'))void loadHistory(true);
  else if(button.hasAttribute('data-retry'))void navigate();
  else if(button.hasAttribute('data-reload'))location.reload();
  else if(button.hasAttribute('data-resume-analysis'))void (state.route==='discovery'?submitDiscovery(state.analysis?.question || '',null,state.analysis):submitAnalysis(state.analysis?.question || '',state.analysis?.parentId,state.analysis?.id));
  else if(button.hasAttribute('data-analyze'))void (state.route==='discovery'?submitDiscovery():submitAnalysis());
  else if(button.hasAttribute('data-update'))void (state.route==='discovery'?submitDiscovery('Réexaminer cette sélection avec les informations nouvelles, conserver son périmètre et expliquer les changements.',state.analysis):submitAnalysis('Actualiser avec les nouvelles informations. Expliquer les changements significatifs de faits ou de raisonnement.',state.analysis?.id));
  else if(button.hasAttribute('data-question')){const textarea=document.querySelector('#followup-question');if(textarea){textarea.value=button.dataset.question;textarea.focus();}}
  else if(button.hasAttribute('data-show-dot'))document.querySelector('#dot-panel')?.scrollIntoView({behavior:'smooth',block:'start'});
  else if(button.hasAttribute('data-period')){state.period=button.dataset.period;document.querySelectorAll('[data-period]').forEach(el=>{el.classList.toggle('active',el===button);el.setAttribute('aria-pressed',String(el===button));});void loadChart();}
  else if(button.hasAttribute('data-analysis'))void selectAnalysis(button.dataset.analysis);
  else if(button.hasAttribute('data-clear-search')){state.filters.q='';document.querySelector('#search-input').value='';applyFilter();}
});
document.addEventListener('submit',event=>{
  if(event.target.id==='search-form'){event.preventDefault();state.filters.q=document.querySelector('#search-input').value.trim();applyFilter();}
  else if(event.target.id==='question-form'){event.preventDefault();const question=document.querySelector('#followup-question').value.trim();if(question)void (state.route==='discovery'?submitDiscovery(question,state.analysis):submitAnalysis(question,state.analysis?.id));}
  else if(event.target.id==='discovery-form'){event.preventDefault();const data=new FormData(event.target);state.discovery={horizon:data.get('horizon'),criteria:data.get('criteria').trim()||discoveryCriteria};void submitDiscovery();}
});
document.addEventListener('change',event=>{if(event.target.id==='sort'){state.filters.sort=event.target.value;applyFilter();}else if(event.target.id==='history-category'){state.filters.category=event.target.value;applyFilter();}});
document.addEventListener('keydown',event=>{if(event.key==='/'&&!event.ctrlKey&&!event.metaKey&&!['INPUT','TEXTAREA','SELECT'].includes(document.activeElement.tagName)){event.preventDefault();document.querySelector('#search-input')?.focus();}});
document.addEventListener('visibilitychange',()=>{if(document.hidden){state.eventComparison?.controller.abort();stopPolling();stopLiveRefresh('hidden');}else schedulePoll();if(state.route==='live')renderLive();});
window.addEventListener('offline',()=>{state.eventComparison?.controller.abort();stopPolling();stopLiveRefresh('offline');connectionStatus();renderDot();renderLive();});
window.addEventListener('online',()=>{connectionStatus();renderDot();schedulePoll();renderLive();});
window.addEventListener('hashchange',()=>{state.eventComparison?.controller.abort();state.navToken++;state.intelligenceCleanup?.();state.intelligenceCleanup=null;state.marketCleanup?.();state.marketCleanup=null;stopLiveRefresh();clearTimeout(navigationTimer);navigationTimer=setTimeout(()=>void navigate(),0);});
window.addEventListener('pagehide',()=>{state.eventComparison?.controller.abort();state.navToken++;stopPolling();stopLiveRefresh();state.intelligenceCleanup?.();state.intelligenceCleanup=null;state.accountCleanup?.();state.accountCleanup=null;state.marketCleanup?.();state.marketCleanup=null;});

async function boot() {
  try {state.session=await api('/session');}
  catch(error){if(!navigator.onLine && publicCache('catalog'))state.session={user:{name:'Personnel'},mode:'offline'};else{document.querySelector('#app').innerHTML=`<main class="page">${renderError(error.status===401||error.status===403?'Le catalogue de démonstration est indisponible.':error.message,false)}<p class="center"><button class="button" data-reload>Réessayer</button></p></main>`;return;}}
  if(state.session.mode!=='offline') {
    const results=await Promise.allSettled([api('/settings'),api('/favorites')]);
    if(results[0].status==='fulfilled')state.settings=results[0].value;
    if(results[1].status==='fulfilled'){state.favoriteMarkets=results[1].value.markets || [];state.favorites=new Set(state.favoriteMarkets.map(m=>String(m.id)));}
  }
  renderShell();document.body.classList.toggle('compact',Boolean(state.settings?.compact));await navigate();
}
void boot();
