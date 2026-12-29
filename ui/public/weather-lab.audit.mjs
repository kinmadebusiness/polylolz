import { esc } from './ui-helpers.mjs';

const LOCATIONS = {
  taipei: ['Taipei', 'Asia/Taipei'], tokyo: ['Tokyo', 'Asia/Tokyo'],
  'new-york': ['New York', 'America/New_York'], paris: ['Paris', 'Europe/Paris'],
  london: ['Londres', 'Europe/London'], 'hong-kong': ['Hong Kong', 'Asia/Hong_Kong'],
};
const finite = v => typeof v === 'number' && Number.isFinite(v);
const rows = v => Array.isArray(v) ? v : [];
const fmt = (v, digits=1) => finite(v) ? new Intl.NumberFormat('fr-FR', {maximumFractionDigits:digits}).format(v) : '—';
const temp = t => finite(t) ? fmt(t)+' °C' : '—';
const pct = x => finite(x) ? fmt(x*100)+' %' : '—';
const cents = x => finite(x) ? fmt(x*100,2)+' ¢' : '—';
const localTime = (t, zone) => Number.isFinite(new Date(t).getTime()) ? new Intl.DateTimeFormat('fr-FR', {timeZone:zone,hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date(t)) : '—';
const eventTime = (ms,zone,day) => {
  if(!finite(ms))return '—';
  return new Intl.DateTimeFormat('sv-SE',{timeZone:zone}).format(new Date(ms))===day?localTime(ms,zone):new Intl.DateTimeFormat('fr-FR',{timeZone:zone,month:'short',day:'numeric',hour:'2-digit',minute:'2-digit'}).format(new Date(ms));
};
const stamp = x => typeof x==='string' && Number.isFinite(Date.parse(x)) ? Date.parse(x)/1000 : null;
const minute = x => finite(x) ? String(Math.floor(x/60)).padStart(2,'0')+' h '+String(Math.floor(x%60)).padStart(2,'0') : '—';
const interval = v => Array.isArray(v)&&v.length===2&&v.every(finite) ? minute(v[0])+' – '+minute(v[1]) : 'Échantillon insuffisant';
const metric = (k,v) => '<div><dt>'+esc(k)+'</dt><dd>'+esc(v)+'</dd></div>';
const option = (value,label,selected) => '<option value="'+esc(String(value))+'"'+(String(value)===String(selected)?' selected':'')+'>'+esc(label)+'</option>';
const missing = text => '<p class="wa-empty">'+esc(text)+'</p>';
const key = (city,day,market='') => [city,day||'',market||''].join(':');
const pairs = points => rows(points).filter(p=>Array.isArray(p)&&finite(p[0])&&finite(p[1])).sort((a,b)=>a[0]-b[0]);
const sourceLink = (url,label) => {
  try {
    const target=new URL(url);
    if (target.protocol==='https:' && !target.username && !target.password) return '<a href="'+esc(target.href)+'" target="_blank" rel="noreferrer noopener">'+esc(label)+' ↗</a>';
  } catch { /* Missing source URL. */ }
  return '';
};

export function auditState() {
  return { open:false, city:'paris', overview:null, current:null, period:90, step:0, clock:'measurement', reveal:false };
}
export function validAuditCity(city) { return Object.hasOwn(LOCATIONS, city); }

// The cache belongs to a mounted owner view. Replaying and scrubbing a day never read the network.
export function auditReader(state, perform, emit) {
  const views=new Map();
  function remember(cacheKey,value) {
    if(views.size>=4&&!views.has(cacheKey)) views.delete(views.keys().next().value);
    views.set(cacheKey,value);
  }
  function present(value,isCity) {
    if(isCity) state.overview=value;
    state.current=value.day;state.city=value.city;state.open=true;state.step=0;state.reveal=false;
    state.clock='measurement';
  }
  async function read(city,day='',market='') {
    if(!validAuditCity(city) || day&&!/^\d{4}-\d{2}-\d{2}$/.test(day) || market&&!/^[a-zA-Z0-9:_-]{1,180}$/.test(market)) return;
    const cacheKey=key(city,day,market);
    const cached=views.get(cacheKey);
    if(cached){present(cached,!day);emit();return;}
    await perform(async call=>{
      const query=new URLSearchParams({city});
      if(day)query.set('date',day);
      if(market)query.set('market',market);
      const result=await call('/intelligence/weather/history-audit?'+query);
      remember(cacheKey,result);present(result,!day);
    });
  }
  return {read,clear:()=>views.clear()};
}

export function auditTimeline(day, clock='measurement') {
  if(!day)return [];
  const events=[];
  if(clock==='measurement') {
    for(const [at,value] of pairs(day.weather?.official?.observations?.length?day.weather.official.observations:day.weather?.observations))events.push({at,value,kind:'observation'});
    for(const side of ['yes','no'])for(const [at,value] of pairs(day.market?.[side])) {
      if(value>=0&&value<=1)events.push({at,value,kind:side});
    }
    for(const p of rows(day.market?.trades)) {
      if(Array.isArray(p)&&finite(p[0])&&['YES','NO'].includes(p[1])&&finite(p[2])&&finite(p[3]))events.push({at:p[0],kind:'trade',side:p[1],value:p[2],shares:p[3]});
    }
  } else {
    if(clock==='awc'){
      const data=day.weather?.official||{},receipts=rows(data.receiptAtMillis);
      for(const [i,p] of rows(data.observations).entries()){
        if(Array.isArray(p)&&finite(receipts[i])&&finite(p[0])&&finite(p[1])&&receipts[i]/1000>=p[0])events.push({at:receipts[i]/1000,value:p[1],kind:'observation',measured:p[0]});
      }
      return events.sort((a,b)=>a.at-b.at);
    }
    if(clock==='archive'){
      const stamps=rows(day.weather?.archiveAtSeconds);
      for(const [i,p] of rows(day.weather?.observations).entries()){
        const at=stamps[i];
        if(Array.isArray(p)&&finite(at)&&finite(p[0])&&finite(p[1])&&at>=p[0])events.push({at,value:p[1],kind:'observation',measured:p[0]});
      }
      return events.sort((a,b)=>a.at-b.at);
    }
    // Archive sources may lack contemporaneous reception times. Do not substitute measurement time.
    for(const item of rows(day.weather?.receipts)){
      const at=stamp(item.receivedAt),measured=stamp(item.observedAt);
      if(at!==null&&measured!==null&&at>=measured&&finite(item.temperatureC))events.push({at,value:item.temperatureC,kind:'observation',measured});
    }
  }
  return events.sort((a,b)=>a.at-b.at);
}
function describe(e,runningMax,zone) {
  if(e.kind==='observation')return temp(e.value)+' · maximum cumulé '+temp(runningMax)+(e.measured?' · mesurée à '+localTime(e.measured*1000,zone):'');
  if(e.kind==='trade')return 'Transaction '+e.side+' à '+cents(e.value)+' · '+fmt(e.shares)+' parts';
  return 'Prix historique '+e.kind.toUpperCase()+' · '+cents(e.value);
}
const color = ['#8ac7f7','#f4bf67','#57d5a0','#c39aff','#fc9995'];
export function chart(series,unit,zone,label,domain=null,day=null,annotations=null) {
  const all=series.flatMap(s=>s.points);
  if(!all.length)return missing('Aucun point horodaté à cet instant.');
  const xs=all.map(p=>p[0]),ys=all.map(p=>p[1]),x0=domain?.[0]??Math.min(...xs),x1=domain?.[1]??Math.max(...xs),y0=Math.min(...ys),y1=Math.max(...ys);
  const x=v=>44+((v-x0)/(x1-x0||1))*498;
  const y=v=>y1===y0?64:105-(v-y0)/(y1-y0)*85;
  const text=(xx,yy,value,anchor='start')=>'<text x="'+xx+'" y="'+yy+'" text-anchor="'+anchor+'">'+esc(value)+'</text>';
  const band=annotations?.window?.every(Number.isFinite)?annotations.window.map(x):null;
  const windowBand=band?'<rect x="'+band[0].toFixed(1)+'" y="16" width="'+Math.max(0,band[1]-band[0]).toFixed(1)+'" height="91" fill="currentColor" opacity=".09"><title>Fenêtre de surveillance locale</title></rect>':'';
  const receipt=Number.isFinite(annotations?.receivedAt)?x(annotations.receivedAt):null;
  const mark=receipt!==null?'<path d="M'+receipt.toFixed(1)+' 16v91" stroke="currentColor" stroke-dasharray="2 3"><title>Dernière réception de station</title></path>':'';
  const layers=series.map((s,index)=>{
    const pts=s.points;
    if(!pts.length)return '';
    const path=pts.map((p,i)=>(i>0&&p[0]-pts[i-1][0]<=10800?'L':'M')+x(p[0]).toFixed(1)+' '+y(p[1]).toFixed(1)).join(' ');
    const dots=pts.filter((p,i)=>i===pts.length-1||i===0||p[0]-pts[i-1][0]>10800).map(p=>'<circle cx="'+x(p[0]).toFixed(1)+'" cy="'+y(p[1]).toFixed(1)+'" r="2.5" fill="'+color[index]+'"/>').join('');
    return '<path d="'+path+'" fill="none" stroke="'+color[index]+'" stroke-width="2" '+(s.dashed?'stroke-dasharray="5 3"':'')+'/>'+dots;
  }).join('');
  return '<figure class="wa-figure"><figcaption>'+esc(label)+'</figcaption><svg role="img" aria-label="'+esc(label)+'" viewBox="0 0 570 138">'+windowBand+'<path d="M44 16 V108 H542" fill="none" stroke="currentColor" opacity=".4"/>'+text(0,25,fmt(y1)+unit)+text(0,106,fmt(y0)+unit)+text(44,129,day?eventTime(x0*1000,zone,day):localTime(x0*1000,zone))+text(542,129,day?eventTime(x1*1000,zone,day):localTime(x1*1000,zone),'end')+layers+mark+'</svg><div class="wa-legend">'+series.map((s,i)=>'<span><i class="wa-color-'+i+'"></i>'+esc(s.name)+'</span>').join('')+(band?'<span>Zone ombrée · veille</span>':'')+(mark?'<span>Trait vertical · dernière réception</span>':'')+'</div></figure>';
}
function valuesUpTo(events,step) {
  let maximum=-Infinity;const readings=[],maxima=[],yes=[],no=[],log=[];
  for(const e of events) {
    if(e.at>step)break;
    if(e.kind==='observation'){maximum=Math.max(maximum,e.value);readings.push([e.at,e.value]);maxima.push([e.at,maximum]);}
    if(e.kind==='yes')yes.push([e.at,e.value*100]);
    if(e.kind==='no')no.push([e.at,e.value*100]);
    log.push({event:e,maximum});
  }
  return {readings,maxima,yes,no,log};
}
function peakComparison(value,zone,day) {
  if(!value || !finite(value.referenceAt))return missing('Comparaison de transactions autour du pic indisponible pour cette tranche.');
  const clock={AWC_PROVIDER_RECEIPT:'Réception par AWC',HKO_ARCHIVE_SNAPSHOT:'Copie par l’archive publique HKO'}[value.clock];
  if(!clock)return '';
  const pair=v=>Array.isArray(v)&&finite(v[0])&&finite(v[1])?cents(v[1])+' · '+eventTime(v[0]*1000,zone,day)+' ('+fmt((v[0]-value.referenceAt)/60)+' min)':'Aucune transaction univoque dans la fenêtre';
  return '<h4>Transactions YES autour du premier pic final</h4><dl class="weather-values">'+metric(clock,eventTime(value.referenceAt*1000,zone,day))+metric('Dernière transaction avant le repère',pair(value.pre))+metric('Première transaction après le repère',pair(value.post))+metric('Première variation observée d’au moins '+cents(value.moveThreshold),pair(value.firstMove))+'</dl><p class="weather-muted">Comparaison rétrospective sur ± '+esc(fmt(value.windowSeconds/60))+' minutes. '+(value.ruleMatched===true?'Le rattachement de la règle à la station a été vérifié. ':'La concordance avec la règle historique du marché reste inconnue. ')+'Le prix est daté du bloc Polygon. La causalité, le délai réellement exploitable et la profondeur restent inconnus.</p>';
}
function historicalBooks(day,zone) {
  const summary=day.event?.archiveBookSummary;
  if(!summary?.snapshots)return '';
  const snapshots=rows(day.market?.bookSnapshots).filter(s=>finite(s.eventMs)&&finite(s.receiptMs)&&finite(s.referenceMs));
  const title='<h4>Carnets archivés autour du relevé</h4>';
  const intro='<p class="weather-muted">'+esc(fmt(summary.snapshots))+' instantanés sur la journée · '+esc(fmt(summary.postSignalExchange))+' daté après le signal par l’échange. '+esc(fmt(summary.receivedAfterButDatedBefore))+' arrivés après le signal portaient une heure d’échange antérieure.</p>';
  if(!snapshots.length)return title+intro+missing('Sélectionnez une tranche portant la mention « carnet » pour lire ses instantanés.');
  const clock=new Intl.DateTimeFormat('fr-FR',{timeZone:zone,hour:'2-digit',minute:'2-digit',second:'2-digit',fractionalSecondDigits:3,hourCycle:'h23'});
  const levels=xs=>rows(xs).map(p=>cents(p[0])+' × '+fmt(p[1],2)).join(' · ')||'Aucun niveau';
  const body=snapshots.map(s=>{
    const before=s.eventMs<=s.referenceMs;
    return '<tr><td>'+esc(clock.format(s.eventMs))+'</td><td>'+esc(clock.format(s.receiptMs))+'</td><td>'+esc(s.side==='YES'||s.side==='NO'?s.side:'Inconnu')+'</td><td>'+esc(levels(s.bids))+'</td><td>'+esc(levels(s.asks))+'</td><td>'+esc(before?'Refus · carnet antérieur au signal':'Exécutabilité à vérifier')+'</td></tr>';
  }).join('');
  return title+intro+'<p>Reçu AWC à '+esc(clock.format(snapshots[0].referenceMs))+' · '+esc(zone)+'</p><div class="wa-scroll"><table><caption>Trois meilleurs niveaux disponibles par côté, prix × parts</caption><thead><tr><th>Échange</th><th>Archive</th><th>Jeton YES/NO</th><th>Achats</th><th>Ventes</th><th>Simulation</th></tr></thead><tbody>'+body+'</tbody></table></div>'+sourceLink(snapshots[0].sourceUrl,'Archive des carnets');
}
function replay(state,zone) {
  const day=state.current;if(!day?.date)return missing('Aucune journée archivée pour cette ville.');
  const events=auditTimeline(day,state.clock),times=[...new Set(events.map(e=>e.at))],step=Math.min(state.step,Math.max(0,times.length-1)),at=times[step];
  const data=valuesUpTo(events,at),selected=day.market,weather=day.weather;
  const domain=[times[0],at];
  const controls='<div class="wa-filter"><label>Horloge<select data-wa-field="clock">'+option('measurement','Mesures et prix de l’archive',state.clock)+(rows(weather?.official?.receiptAtMillis).some(finite)?option('awc','Réception par Aviation Weather Center',state.clock):'')+(rows(weather?.archiveAtSeconds).length?option('archive','Disponibilité dans l’archive publique',state.clock):'')+option('received','Réceptions attestées par Polylolz',state.clock)+'</select></label>'+(day.markets.length?'<label>Tranche du marché<select data-wa-field="market">'+day.markets.map(m=>option(m.id,(m.label||m.id)+(m.bookCount?' · carnet ×'+m.bookCount:''),selected?.id)).join('')+'</select></label>':'')+'</div>';
  const timeLabel=times.length?eventTime(at*1000,zone,day.date):'—';
  const controlsTime=times.length?'<div class="wa-play"><button type="button" class="button secondary" data-wa-step="-1" aria-label="Instant précédent" '+(step===0?'disabled':'')+'>←</button><label>Instant du rejeu · '+esc(timeLabel)+'<input type="range" min="0" max="'+(times.length-1)+'" value="'+step+'" data-wa-field="step" aria-label="Instant du rejeu" /></label><button type="button" class="button secondary" data-wa-step="1" aria-label="Instant suivant" '+(step===times.length-1?'disabled':'')+'>→</button></div>':'';
  const log=data.log.slice(-8).reverse().map(({event,maximum})=>'<li><time>'+esc(eventTime(event.at*1000,zone,day.date))+'</time><span>'+esc(describe(event,maximum,zone))+'</span></li>').join('');
  const forecasts=state.clock==='measurement'?rows(weather?.forecasts).filter(f=>stamp(f.runAt)!==null&&stamp(f.runAt)<=at):[];
  const forecastChart=forecasts.length?chart(forecasts.slice(0,3).map(f=>({name:f.model,points:pairs(f.curve)})),'°',zone,'Températures prévues · cycles archivés'):'';
  const observedThresholds=state.clock==='measurement'?['YES','NO'].flatMap(side=>['0.5','0.8','0.95'].flatMap(level=>{
    const time=selected?.thresholds?.[side]?.[level];
    return finite(time)&&time<=at?[side+' ≥ '+pct(Number(level))+' · '+eventTime(time*1000,zone,day.date)]:[];
  })):[];
  const thresholdNote=observedThresholds.length?'<p class="weather-muted">Premières transactions observées à chaque seuil dans la fenêtre couverte · '+esc(observedThresholds.join(' / '))+'. Le premier franchissement exact reste inconnu.</p>':'';
  const profiles=forecasts.length?'<details><summary>Prévisions archivées des '+forecasts.length+' modèles</summary><p class="weather-muted">L’heure affichée correspond à l’initialisation du modèle. Les heures de publication et de réception par Polylolz sont inconnues.</p>'+forecasts.map(f=>chart([{name:f.model,points:pairs(f.curve)}],'°',zone,f.model+' · '+f.runAt)).join('')+sourceLink(state.overview?.forecastSource?.url,'Source des cycles de prévision')+'</details>':'';
  const source=sourceLink(day.event?.sourceUrl,'Archive du catalogue des marchés')+sourceLink(selected?.ruleSource,'Règles et source du marché')+sourceLink(selected?.priceSource,'Archive des transactions');
  const resolved=selected?.resolvedAt;
  const seriesDay=weather?.official?.observations?.length?weather.official:weather;
  const flags=[['Corrections signalées',rows(weather?.correctedObservationTimes)],['Mesures en conflit',rows(weather?.conflictingObservationTimes)]].filter(([,times])=>times.length);
  const corrections=state.reveal&&flags.length?'<h4>Corrections et conflits de l’archive</h4><p class="weather-muted">Heures de mesure concernées. L’heure d’émission de la correction reste inconnue.</p><dl class="weather-values">'+flags.map(([label,times])=>metric(label,times.filter(finite).map(t=>eventTime(t*1000,zone,day.date)).join(', '))).join('')+'</dl>':'';
  const result=state.reveal?'<dl class="weather-values">'+metric('Maximum de la série',temp(seriesDay?.maxC))+metric('Première atteinte',stamp(seriesDay?.firstPeakAt)!==null?localTime(Date.parse(seriesDay.firstPeakAt),zone):'—')+metric('Dernière égalité',stamp(seriesDay?.lastPeakAt)!==null?localTime(Date.parse(seriesDay.lastPeakAt),zone):'—')+metric('Dernier dépassement observé',stamp(seriesDay?.lastNewHighAt)!==null?localTime(Date.parse(seriesDay.lastNewHighAt),zone):'—')+metric('Stabilisation probable selon le critère historique',stamp(weather?.probableStableAt)!==null?localTime(Date.parse(weather.probableStableAt),zone):'Indéterminée')+metric('Stabilisation constatée après la journée',stamp(weather?.retrospectivelyStableAt)!==null?localTime(Date.parse(weather.retrospectivelyStableAt),zone):'Indéterminée')+metric('Issue publiée',selected?.winningSide||'Inconnue')+metric('Résolution',stamp(resolved)!==null?new Intl.DateTimeFormat('fr-FR',{dateStyle:'short',timeStyle:'short',timeZone:zone}).format(new Date(resolved)):'Date inconnue')+'</dl>':'';
  return '<section class="wa-block"><div class="weather-section-title"><h3>Rejouer le '+esc(day.date)+'</h3><span>'+esc(zone)+'</span></div>'+controls+ '<p class="weather-muted">'+(state.clock==='measurement'?'Lecture rétrospective selon l’heure des mesures et des prix. Le moment où Polylolz pouvait les connaître dépend des reçus contemporains.':state.clock==='awc'?'Lecture selon l’heure d’enregistrement du message METAR par Aviation Weather Center. La réception ultérieure par Polylolz reste inconnue.':state.clock==='archive'?'Lecture selon la première copie horodatée par l’archive publique. La réception par Polylolz reste inconnue.':'Seules les données accompagnées d’une réception contemporaine apparaissent à cette horloge.')+'</p>'+(day.event?.ruleBasis?'<p class="weather-muted">Règle historique · '+esc(day.event.ruleBasis)+'</p>':'')+controlsTime+
    (!events.length?missing(state.clock==='received'?'Aucune réception contemporaine disponible pour ce jour.':'Aucune mesure ou cotation horodatée disponible.') :
      '<div class="wa-charts">'+chart([{name:'Mesure',points:data.readings},{name:'Maximum cumulé',points:data.maxima,dashed:true}],'°',zone,'Température de la station',domain,day.date)+
      ((data.yes.length||data.no.length)?chart([{name:'YES',points:data.yes},{name:'NO',points:data.no}],'¢',zone,'Prix de la tranche',domain,day.date) : (forecastChart||missing('Aucun prix de la tranche horodaté jusqu’à cet instant.')))+'</div><ol class="wa-log">'+log+'</ol>')+thresholdNote+profiles+
    '<p class="weather-muted">'+(forecasts.length?'Les courbes de modèles proviennent de cycles archivés, avec une heure de publication inconnue. ':'')+''+(rows(weather?.official?.observations).length?'Les mesures de cette journée proviennent de tous les rapports AWC disponibles. Le profil historique de 90 jours utilise la série de routine. ':'')+'Les courbes de prix utilisent les transactions observées. Elles ne donnent pas le premier instant d’ajustement du marché. Les historiques de prix ne contiennent ni la profondeur achetable ni le spread.</p><p class="weather-proof-links">'+source+'</p><button class="button secondary" type="button" data-wa-reveal aria-expanded="'+state.reveal+'">'+(state.reveal?'Masquer':'Afficher')+' le résultat rétrospectif</button>'+result+corrections+(state.reveal?peakComparison(selected?.peakComparison,zone,day.date)+historicalBooks(day,zone):'')+'</section>';
}

export function daysInWindow(overview,period) {
  const days=rows(overview?.days);
  if(!days.length)return [];
  const end=Math.max(...days.map(d=>Date.parse(d.date+'T00:00:00Z')));
  return days.filter(day=>Date.parse(day.date+'T00:00:00Z')>=end-(period-1)*86400000);
}
function peakPattern(state,zone) {
  const overview=state.overview,stats=overview?.stats||{},all=daysInWindow(overview,state.period),eligible=all.filter(d=>d.quality==='eligible'&&stamp(d.firstPeakAt)!==null);
  const histogram=Array(24).fill(0);
  for(const d of eligible){const hour=Number(localTime(Date.parse(d.firstPeakAt),zone).slice(0,2));if(hour>=0&&hour<24)histogram[hour]++;}
  const max=Math.max(...histogram),peakBars=histogram.map((n,i)=>{const height=max?Math.round(n/max*76):0;return '<rect x="'+(i*12+1)+'" y="'+(78-height)+'" width="10" height="'+height+'"><title>'+i+' h · '+n+' jours</title></rect>';}).join('');
  const rebounds=rows(stats.reboundByHour).filter(row=>row.trials>0);
  const statsList=metric('Médiane du premier pic',minute(stats.medianPeakMinute))+metric('Fenêtre de surveillance proposée',interval(stats.watchMinutes))+metric('50 % des pics',interval(stats.peakIntervals?.p50))+metric('80 % des pics',interval(stats.peakIntervals?.p80))+metric('90 % des pics',interval(stats.peakIntervals?.p90));
  return '<section class="wa-block"><h3>À quelle heure se forme le pic ?</h3><p class="weather-muted">'+eligible.length+' journées admissibles sur '+all.length+' journées référencées pendant la période sélectionnée.</p>'+
    (eligible.length?'<svg viewBox="0 0 288 80" preserveAspectRatio="none" class="wa-hist" role="img" aria-label="Répartition par heure locale des premiers pics">'+peakBars+'</svg><div class="wa-axis"><span>00 h</span><span>06 h</span><span>12 h</span><span>18 h</span><span>23 h</span></div><details><summary>Effectifs heure par heure</summary><p>'+histogram.map((n,i)=>i+' h · '+n).join(' / ')+'</p></details>':missing('Aucun jour suffisamment couvert pour cette distribution.'))+
    '<h4>Profil de la station sur la cohorte de référence</h4><dl class="weather-values">'+statsList+'</dl><p class="weather-muted">Ces statistiques décrivent les journées historiques retenues. La fenêtre est exprimée dans le fuseau de la station.</p>'+
    (rebounds.length?'<details><summary>Rebonds après la première baisse par heure</summary><div class="wa-scroll"><table><thead><tr><th>Heure locale</th><th>Rebonds / baisses</th><th>Fréquence</th></tr></thead><tbody>'+rebounds.map(r=>'<tr><td>'+esc(r.hour)+' h</td><td>'+esc(r.rebounds)+' / '+esc(r.trials)+'</td><td>'+esc(pct(r.rebounds/r.trials))+'</td></tr>').join('')+'</tbody></table></div></details>':missing('Fréquence de rebond par heure indéterminée pour cette cohorte.'))+stationCadence(overview)+historicalStrategies(stats,overview?.strategyPrices)+'</section>';
}
function stationCadence(overview) {
  const coverage=overview?.officialCoverage,stats=overview?.stats||{},months=Object.entries(stats.byMonth||{});
  const pub=coverage?.sourceReceiptLagsSeconds,gov=overview?.coverage?.archiveDelaySeconds;
  const comparison=coverage?'<dl class="weather-values">'+metric('Cadence médiane des rapports AWC',fmt(coverage.cadenceMinutes)+' min')+metric('Mesure → réception AWC · médiane',fmt(pub?.p50)+' s')+metric('Mesure → réception AWC · 90e centile',fmt(pub?.p90)+' s')+metric('Rapports AWC horodatés',fmt(pub?.n,0))+metric('Jours où le maximum diffère de la série de routine',fmt(coverage.fullAndHourlyMaxDifferent)+' / '+fmt(coverage.matchedEligibleDays))+metric('Médiane du premier pic sur la série AWC',minute(coverage.medianPeakMinute))+'</dl>':gov?.count?'<dl class="weather-values">'+metric('Mesure → archivage HKO · médiane',fmt(gov.p50)+' s')+metric('Mesure → archivage HKO · 90e centile',fmt(gov.p90)+' s')+metric('Mesures et copies datées',fmt(gov.count))+'</dl>':'';
  const seasonal=months.length?'<div class="wa-scroll"><table><thead><tr><th>Mois</th><th>Jours</th><th>Médiane du pic</th><th>Intervalle des 80 % centraux</th></tr></thead><tbody>'+months.map(([month,m])=>'<tr><th>'+esc(month)+'</th><td>'+esc(fmt(m.n))+'</td><td>'+esc(minute(m.medianPeakMinute))+'</td><td>'+esc(interval(m.peakIntervals?.p80))+'</td></tr>').join('')+'</tbody></table></div>':'';
  return comparison||seasonal?'<details><summary>Cadence des observations et évolution par mois</summary>'+comparison+seasonal+'</details>':'';
}
function historicalStrategies(stats,study) {
  const labels={'fixed-noon':'À midi local','train-median':'À l’heure médiane apprise','new-high-after-08':'Au premier nouveau maximum après 08 h','first-drop-1C':'À la première baisse de 1 °C','impossible-lower':'Seuil météo déjà dépassé (contrôle logique)','empirical-only':'Distribution historique','empirical-plus-observation':'Distribution avec mesure'};
  const comparisons=rows(stats.holdout);
  if(!comparisons.length)return '';
  const marketRows=comparisons.map(row=>{
    const prices=study?.strategies?.[row.id];
    if(!prices)return '';
    return '<tr><th>'+esc(labels[row.id]||row.id)+'</th><td>'+esc(fmt(prices.targets,0))+'</td><td>'+esc(fmt(prices.pairs,0))+'</td><td>'+esc(fmt(prices.absMove5Within30m,0))+'</td><td>'+esc(fmt(prices.medianSignedPoints,3))+'</td><td>'+esc(fmt(prices.withRule,0))+'</td></tr>';
  }).join('');
  const marketTable=marketRows?'<h4>Transactions autour du signal</h4><p class="weather-muted">Validation du '+esc(study.from)+' au '+esc(study.to)+'. Une paire associe le dernier prix avant le signal au premier après celui-ci, dans les 30 minutes de part et d’autre. La variation concerne YES, ou NO pour le seuil dépassé. La profondeur exécutable est inconnue.</p><div class="wa-scroll"><table><thead><tr><th>Hypothèse</th><th>Tranches identifiées</th><th>Paires de prix</th><th>Mouvement ≥ 5 points en 30 min</th><th>Variation médiane (points)</th><th>Paires avec règle vérifiée</th></tr></thead><tbody>'+marketRows+'</tbody></table></div>':'';
  return '<details><summary>Précision des hypothèses sur les jours de validation</summary><p class="weather-muted">'+esc(fmt(stats.trainingDays,0))+' jours d’apprentissage, '+esc(fmt(stats.holdoutDays,0))+' jours de validation chronologique. Le seuil déjà dépassé est un contrôle logique. Un score de 100 % sur cette ligne ne mesure ni la précision d’une prévision ni une exécution sur carnet.</p><div class="wa-scroll"><table><thead><tr><th>Hypothèse</th><th>Justes / évaluées</th><th>Jours admissibles</th><th>Intervalle à 95 %</th><th>Erreur absolue (°C)</th><th>Brier multiclasse</th></tr></thead><tbody>'+comparisons.map(r=>'<tr><th>'+esc(labels[r.id]||r.id)+'</th><td>'+esc(fmt(r.hits)+' / '+fmt(r.days))+'</td><td>'+esc(fmt(r.eligibleHoldout))+'</td><td>'+esc(Array.isArray(r.ci95)?r.ci95.map(pct).join(' – '):'—')+'</td><td>'+esc(fmt(r.maeC,2))+'</td><td>'+esc(fmt(r.multiclassBrier,3))+'</td></tr>').join('')+'</tbody></table></div>'+marketTable+'</details>';
}
const stratNames={'peak-decline-v1':'Pic et baisse · origine','observation-reaction':'Réaction au relevé','forecast-distribution':'Probabilités seules','observation-and-forecast':'Relevé et probabilités'};
const reasonLabels={new_maximum:'Nouveau maximum',stable:'Stable',decline:'Baisse',unchanged:'Stable',rise:'Hausse',initial:'Premier relevé',conditional_on_contract_corrections:'Sous réserve de correction de la station',holdout_scored:'Évaluée sur des jours distincts',uncalibrated_empirical:'Fréquence historique non calibrée',insufficient_history:'Historique insuffisant',missing_orderbook:'Carnet absent',stale_or_pre_signal_orderbook:'Carnet périmé ou antérieur au signal',forecast_calibration_unavailable_or_unskilled:'Prévision insuffisamment calibrée',no_structural_candidate:'Aucune tranche devenue certaine',peak_not_past:'Pic encore incertain',incomplete_day:'Couverture partielle',rules_unverified:'Règles non vérifiées',refused:'Refus',no_asks:'Aucune offre de vente',insufficient_executable_depth:'Profondeur insuffisante',paper_fill_estimate:'Entrée fictive sur carnet',market_moved_before_executable_book:'Mouvement antérieur au carnet exploitable'};
const reasonLabel = value => reasonLabels[value] || value;
function edgeSection(state) {
  const verification=state.overview?.edge,record=verification?.city;
  if(!record) return '<section class="wa-block"><h3>Stratégies et latences</h3>'+missing('Aucun signal du rejeu isolé documenté pour cette ville.')+'</section>';
  const zone=LOCATIONS[state.city][1],times=record.latencies||{},latency=v=>finite(v)?fmt(v/1000,3)+' s':'Inconnue';
  const milestones=[['Mesure',record.observedAt],['Publication fournisseur',record.publishedAt],['Première réception',record.firstReceivedAt],['Détection',record.detectedAt],['Signal',record.signalAt],['Décision',record.decisionAt]];
  const bands=rows(record.bands),strategies=rows(record.strategies);
  const coverage=verification.coverage||{},lat=coverage.measuredLatencies||{},timeline=rows(verification.timeline);
  const recorded='<dl class="weather-values">'+metric('Relevés rejoués',fmt(timeline.length))+metric('Mesure → première réception · médiane',latency(lat.measurementToFirstReceiptMs?.p50))+metric('Mesure → première réception · 90e centile',latency(lat.measurementToFirstReceiptMs?.p90))+metric('Réception fournisseur → Polylolz · médiane',latency(lat.providerReceiptToFirstReceiptMs?.p50))+metric('Occasions perdues attestées',rows(record.opportunities).length?fmt(record.opportunities.length):coverage.continuousBookCoverage===true?'0':'Indéterminées, carnets discontinus')+'</dl>';
  const history=timeline.length?'<details><summary>Chronologie des '+timeline.length+' relevés rejoués</summary><div class="wa-scroll"><table><thead><tr><th>Mesure locale</th><th>Réception locale</th><th>Température</th><th>Maximum cumulé</th><th>Variation</th></tr></thead><tbody>'+timeline.map(t=>'<tr><td>'+esc(localTime(Date.parse(t.observedAt),zone))+'</td><td>'+esc(localTime(Date.parse(t.firstReceivedAt),zone))+'</td><td>'+esc(temp(t.temperatureC))+'</td><td>'+esc(temp(t.observedMaxC))+'</td><td>'+esc(reasonLabel(t.change)||'—')+'</td></tr>').join('')+'</tbody></table></div></details>':'';
  const strategyRows=rows(verification.portfolios).map(row=>'<tr><th>'+esc(stratNames[row.id]||row.id)+'</th><td>'+esc(fmt(row.eventsEvaluated,0))+'</td><td>'+esc(fmt(row.positions,0))+'</td><td>'+esc(fmt(row.exposureEur))+'</td><td>'+esc(row.performanceStatus==='unmeasured'?'Non mesurée':row.performanceStatus==='insufficient_resolved_positions'?'Échantillon résolu insuffisant':'À vérifier')+'</td></tr>').join('');
  return '<section class="wa-block"><div class="weather-section-title"><h3>Réaction au relevé</h3><span class="weather-badge">Rejeu isolé</span></div><p class="weather-muted">'+esc(record.day||'')+' · '+esc(record.station||'')+' · heure locale. Les résultats de ce rejeu sont distincts du portefeuille du 18 au 24 novembre. Les heures de calcul et de décision sont celles du rejeu.</p>'+recorded+history+'<dl class="weather-values">'+milestones.map(([name,t])=>metric(name,stamp(t)!==null?localTime(Date.parse(t),zone):'Inconnue')).join('')+metric('Mesure → réception',latency(times.measurementToFirstReceiptMs))+metric('Signal → carnet',latency(times.signalToBookMs))+metric('Signal → décision',latency(times.signalToDecisionMs))+'</dl>'+
    (bands.length?'<div class="wa-scroll"><table><caption>Tranches évaluées sur le carnet du rejeu</caption><thead><tr><th>Tranche</th><th>P(YES / NO)</th><th>Ask YES / NO</th><th>Profondeur en parts YES / NO</th><th>Frais</th><th>Marge YES / NO</th><th>Confiance ou motif</th></tr></thead><tbody>'+bands.map(b=>'<tr><th>'+esc(b.bracket||b.marketId)+'</th><td>'+esc(pct(b.yesProbability)+' / '+pct(b.noProbability))+'</td><td>'+esc(cents(b.yesAsk)+' / '+cents(b.noAsk))+'</td><td>'+esc(fmt(b.yesDepthShares)+' / '+fmt(b.noDepthShares))+'</td><td>'+esc(pct(b.feeRate))+'</td><td>'+esc(cents(b.yesEdge)+' / '+cents(b.noEdge))+'</td><td>'+esc([b.confidence,b.reason].filter(Boolean).map(reasonLabel).join(' · ')||'Inconnue')+'</td></tr>').join('')+'</tbody></table></div>':missing('Aucune tranche horodatée pour ce relevé.'))+
    (strategies.length?'<ol class="wa-log">'+strategies.map(s=>'<li><strong>'+esc(stratNames[s.id]||s.id)+'</strong><span>'+esc([s.status,s.reason].filter(Boolean).map(reasonLabel).join(' · '))+'</span></li>').join('')+'</ol>':'')+
    '<h4>Comparaison des portefeuilles fictifs</h4>'+(strategyRows?'<div class="wa-scroll"><table><thead><tr><th>Stratégie</th><th>Événements</th><th>Positions</th><th>Exposition (€)</th><th>Performance</th></tr></thead><tbody>'+strategyRows+'</tbody></table></div>':missing('Aucun portefeuille de comparaison mesuré.'))+'</section>';
}
function stationStudy(study,zone) {
  const record=study?.city;
  if(!record)return '';
  const estimates=rows(record.bands).filter(b=>finite(b.yesProbability)&&b.confidence==='uncalibrated_empirical');
  const top=estimates.length?Math.max(...estimates.map(b=>b.yesProbability)):null;
  const favorites=top>0?estimates.filter(b=>b.yesProbability===top):[];
  const details=rows(record.bands).map(b=>'<tr><th>'+esc(b.bracket||b.marketId)+'</th><td>'+esc(pct(b.yesProbability))+'</td><td>'+esc(pct(b.noProbability))+'</td><td>'+esc(Array.isArray(b.empiricalWilson95)?b.empiricalWilson95.map(pct).join(' – '):'—')+'</td><td>'+esc(reasonLabel(b.confidence)||'Inconnue')+'</td><td>'+esc(reasonLabel(b.reason)||'Inconnu')+'</td></tr>').join('');
  const cadence=record.cadence||{},review=record.nextReview,watch=review?.mode==='intensive'?'intensive':'ordinaire';
  const plan=stamp(review?.at)!==null?'<p class="weather-muted">À l’heure de la capture, le prochain contrôle proposé était prévu à '+esc(eventTime(Date.parse(review.at),zone,record.day))+' locale en surveillance '+watch+'. Cette proposition n’active aucun ordonnanceur.</p>':'';
  return '<section class="wa-block"><div class="weather-section-title"><h3>Ce que le relevé du '+esc(record.day)+' change</h3><span class="weather-badge">Capture isolée · '+esc(localTime(Date.parse(study.asOf),zone))+' locale</span></div><dl class="weather-values">'+metric('Station et mesure',record.station+' · '+temp(record.temperatureC))+metric('Mesure → première réception',localTime(Date.parse(record.observedAt),zone)+' → '+localTime(Date.parse(record.firstReceivedAt),zone))+metric('Maximum cumulé',temp(record.observedMaxC))+metric('Changement',reasonLabel(record.change)||'—')+metric('Fenêtre de surveillance proposée',interval(record.watchMinutes))+metric('Minutes habituelles des rapports UTC',rows(cadence.nominalMinutesUTC).map(n=>':'+String(n).padStart(2,'0')).join(', ')||'Inconnues')+metric('Délai médian d’ingestion fournisseur',finite(cadence.providerReceiptLagMs?.p50)?fmt(cadence.providerReceiptLagMs.p50/1000)+' s':'Inconnu')+metric('Journées comparables',fmt(record.empiricalDays,0))+metric('Tranche(s) en tête de la fréquence empirique',favorites.length?favorites.map(b=>b.bracket).join(' / ')+' · '+pct(top):'Non établie')+'</dl>'+
    '<p class="weather-muted">Les fréquences empiriques sont non calibrées. Les seuils déjà dépassés dépendent des règles du contrat et des corrections de la station. '+(study.bookSnapshots===0?'La capture ne dispose d’aucun carnet simultané pour chiffrer une entrée.':'Les conditions de prix dépendent de la présence d’un carnet daté.')+'</p>'+plan+
    (details?'<details><summary>Examiner les '+rows(record.bands).length+' tranches de la capture</summary><div class="wa-scroll"><table><thead><tr><th>Tranche</th><th>YES</th><th>NO</th><th>Intervalle empirique YES à 95 %</th><th>Base de l’estimation</th><th>Motif</th></tr></thead><tbody>'+details+'</tbody></table></div></details>':'')+'</section>';
}
function presentDay(row,zone) {
  if(!row)return '';
  const fmtDay=t=>new Intl.DateTimeFormat('sv-SE',{timeZone:zone}).format(new Date(t));
  const readings=rows(row.weather?.readings).filter(r=>stamp(r.at)!==null&&finite(r.temperatureC)&&fmtDay(r.at)===row.marketDay).sort((a,b)=>Date.parse(a.at)-Date.parse(b.at));
  const latest=readings.at(-1);
  const modelSeries=rows(row.forecast?.models).slice(0,4).map(model=>({name:model.name,points:rows(model.points).filter(p=>stamp(p.at)!==null&&finite(p.tempC)&&fmtDay(p.at)===row.marketDay).map(p=>[stamp(p.at),p.tempC]).sort((x,y)=>x[0]-y[0])})).filter(s=>s.points.length);
  const peaks=modelSeries.map(s=>{
    const max=Math.max(...s.points.map(p=>p[1]));return s.points.find(p=>p[1]===max)[0];
  });
  const times=peaks.length?localTime(Math.min(...peaks)*1000,zone)+' – '+localTime(Math.max(...peaks)*1000,zone):'Inconnu';
  const forecastRange=modelSeries.map(s=>Math.max(...s.points.map(p=>p[1])));
  const status=row.lastDecision||{},tranche=status.bracket||row.candidate?.market?.bracket;
  return '<section class="wa-block"><h3>Analyse du '+esc(row.marketDay||'jour suivi')+'</h3><dl class="weather-values">'+metric('Dernière mesure',temp(latest?.temperatureC))+metric('Heure de mesure',latest?localTime(Date.parse(latest.at),zone):'—')+metric('Maximum enregistré',temp(row.weather?.maxC))+metric('Pic prévu dans les heures couvertes',times)+metric('Maximums des modèles',forecastRange.length?temp(Math.min(...forecastRange))+' – '+temp(Math.max(...forecastRange)):'Indisponibles')+metric('Tranche du dernier signal',tranche||'Aucune enregistrée')+metric('Décision',reasonLabel(status.reason||status.status)||'Aucune enregistrée')+'</dl>'+
    (modelSeries.length?'<details><summary>Profils horaires des modèles reçus</summary>'+modelSeries.map(s=>chart([s],'°',zone,s.name||'Prévision')).join('')+'</details>':'')+
    '<p class="weather-muted">La dispersion des maximums décrit les modèles disponibles sur les heures couvertes. La calibration par tranche figure dans le relevé de stratégie lorsqu’elle a été évaluée.</p></section>';
}
export function weatherAuditMarkup(state,summary,busy=false) {
  const a=state||auditState(),entries=Object.entries(LOCATIONS),active=a.open&&a.overview;
  const chooser=entries.map(([city,[name,zone]])=>{
    const row=rows(summary?.cities).find(r=>r.key===city);
    const obs=rows(row?.weather?.readings).filter(o=>stamp(o.at)!==null&&finite(o.temperatureC)).sort((x,y)=>Date.parse(y.at)-Date.parse(x.at))[0];
    const value=obs?temp(obs.temperatureC):'—';
    const observed=obs?new Intl.DateTimeFormat('fr-FR',{timeZone:zone,month:'short',day:'numeric',hour:'2-digit',minute:'2-digit'}).format(new Date(obs.at)):'Relevé absent';
    return '<button class="wa-city" type="button" data-wa-city="'+city+'" aria-pressed="'+Boolean(active&&a.city===city)+'" '+(busy?'disabled':'')+'><span>'+esc(name)+'</span><strong>'+esc(value)+'</strong><small>'+esc(observed)+'</small></button>';
  }).join('');
  const title='<div class="weather-section-title"><h2>Historique des pics et réactions de marché</h2>'+(active?'<button type="button" class="button secondary" data-wa-close>Fermer l’analyse</button>':'')+'</div>';
  if(!active)return '<section class="weather-panel wa-audit">'+title+'<p class="weather-muted">Dernière température mesurée par station. Sélectionnez une ville pour examiner ses archives et rejouer une journée.</p><div class="wa-cities">'+chooser+'</div></section>';
  const o=a.overview,zone=LOCATIONS[a.city][1],dates=daysInWindow(o,a.period);
  const source=typeof o.source==='string'?sourceLink(o.source,'Archive de la station'):sourceLink(o.source?.url,'Archive de la station');
  return '<section class="weather-panel wa-audit">'+title+'<div class="wa-cities">'+chooser+'</div><div class="wa-focus"><div><h3>'+esc(LOCATIONS[a.city][0])+'</h3><span>'+esc(o.station||'Station à confirmer')+' · '+esc(zone)+'</span></div><div class="wa-filter"><label>Période<select data-wa-field="period">'+[30,60,90].map(n=>option(n,n+' derniers jours de l’archive',a.period)).join('')+'</select></label><label>Journée locale<select data-wa-field="day" '+(!dates.length?'disabled':'')+'>'+ (dates.length?dates.map(d=>option(d.date,d.date+(d.hasPrices?' · prix archivés':''),a.current?.date)).join(''):'<option>Aucune date</option>')+'</select></label></div></div>'+
    '<div class="wa-coverage">'+esc(fmt(o.coverage?.daysEligible,0))+' journées admissibles / '+esc(fmt(o.coverage?.daysRequested,0))+' recherchées · '+esc(fmt(o.marketCoverage?.daysWithContracts,0))+' journées avec contrat, dont '+esc(fmt(o.marketCoverage?.daysWithVerifiedRules,0))+' avec règle vérifiée · '+esc(fmt(o.marketCoverage?.daysWithPrices,0))+' avec historique de prix. '+source+'</div>'+
    '<p class="weather-muted">'+(o.source?.contractStatus==='archive_proxy_not_settlement'?'Les METAR archivés proviennent de la station étudiée. Ils servent de mesure approchée lorsque la source de règlement du contrat est distincte.':o.source?.contractStatus==='provisional_station_samples'?'Observations provisoires du Hong Kong Observatory. La valeur officielle et la règle de chaque marché sont vérifiées séparément.':'Vérification contractuelle à établir pour chaque journée.')+'</p>'+
    (o.jointDate?'<p class="weather-muted">Journée proposée à l’ouverture · '+esc(o.jointDate)+', '+(o.intraday?'la plus récente avec un prix horodaté entre deux relevés de la journée.':'la plus récente avec mesures et historiques du marché. Les prix peuvent précéder la journée.')+' Les autres journées restent consultables.</p>':'')+
    (o.marketCoverage?.reason?'<p class="weather-muted">'+esc(o.marketCoverage.reason)+'</p>':'')+
    stationStudy(o.stationStudy,zone)+presentDay(rows(summary?.cities).find(r=>r.key===a.city),zone)+replay(a,zone)+peakPattern(a,zone)+edgeSection(a)+'</section>';
}
