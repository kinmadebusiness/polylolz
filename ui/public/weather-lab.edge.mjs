import {esc} from './ui-helpers.mjs';
import {chart} from './weather-lab.audit.mjs';

const stations=[
  ['taipei','Taipei','RCSS','Asia/Taipei'],['tokyo','Tokyo','RJTT','Asia/Tokyo'],['new-york','New York','KLGA','America/New_York'],
  ['paris','Paris','LFPB','Europe/Paris'],['london','Londres','EGLC','Europe/London'],['hong-kong','Hong Kong','HKO','Asia/Hong_Kong']
];
const strategies={B:'Réaction',C:'Probabilités',D:'Combinaison'};
const forecastNames={ecmwf_ifs025:'ECMWF',gfs_seamless:'GFS',icon_global:'ICON',met_norway_locationforecast:'MET Norway'};
const cases={prospective:'Journal prospectif',current:'Analyse du jour',capture:'Capture des stations',priceReplay:'Rejeu des carnets'};
const numeric=(v,n=1)=>Number.isFinite(v)?v.toLocaleString('fr-FR',{maximumFractionDigits:n}):'—';
const percent=v=>Number.isFinite(v)?numeric(v*100)+' %':'—';
const cents=v=>Number.isFinite(v)?numeric(v*100,2)+' ¢':'—';
const temp=v=>Number.isFinite(v)?numeric(v)+' °C':'—';
const usd=v=>Number.isFinite(v)?numeric(v,3)+' $':'—';
const clock=(v,zone,long=false)=>{
  if(typeof v!=='string'||!Number.isFinite(Date.parse(v)))return 'Inconnue';
  return new Intl.DateTimeFormat('fr-FR',long?{timeZone:zone,dateStyle:'short',timeStyle:'short'}:
    {timeZone:zone,hour:'2-digit',minute:'2-digit',second:'2-digit',fractionalSecondDigits:3,hourCycle:'h23'}).format(new Date(v));
};
const windowTime=n=>Number.isFinite(n)?String(Math.floor(n/60)).padStart(2,'0')+' h '+String(Math.round(n)%60).padStart(2,'0'):'—';
const pair=v=>Array.isArray(v)&&v.length===2?v.map(windowTime).join(' – '):'Inconnue';
const rowsOf=rs=>Array.isArray(rs)?rs:[];
const metric=(k,v)=>'<div><dt>'+esc(k)+'</dt><dd>'+esc(v)+'</dd></div>';
const reasonLabels={
  missed_collection_slot:'Créneau de collecte manqué',late_report_excluded_from_decisions:'Relevé reçu trop tard pour une décision',
  report_before_confirmed_activation:'Relevé reçu avant l’activation confirmée',
  no_new_structural_change:'Aucune nouvelle tranche rendue certaine',insufficient_out_of_sample_calibration:'Calibration hors apprentissage insuffisante',
  insufficient_edge_after_uncertainty:'Marge après incertitude insuffisante',invalid_or_unsynchronized_orderbook:'État du carnet invalide ou non synchronisé',
  market_open_status_stale:'Ouverture du marché trop ancienne',probability_unavailable:'Probabilité indisponible',bankroll_or_exposure_cap:'Plafond d’exposition atteint',
  missing_orderbook:'Carnet absent',stale_or_pre_signal_orderbook:'Carnet antérieur au signal ou périmé',book_not_synchronized:'Synchronisation du carnet incomplète',
  forecast_calibration_unavailable_or_unskilled:'Validation des probabilités insuffisante',peak_not_past:'Maximum encore incertain',missing_current_reports:'Aucun relevé récent disponible dans le cache du collecteur',
  distinct_resolver:'La résolution exige la maximale quotidienne HKO',stale_observation:'Dernier relevé trop ancien',daily_read_limit:'Budget quotidien de consultation du terminal atteint',
  insufficient_history:'Historique insuffisant',incomplete_day:'Couverture du jour partielle',rules_unverified:'Règle contractuelle non vérifiée',no_asks:'Aucun vendeur',
  no_structural_candidate:'Aucune tranche rendue impossible',insufficient_executable_depth:'Profondeur insuffisante',fee_not_verified:'Frais non vérifiés',
  no_operational_portfolio:'Lecture sans portefeuille prospectif',observation_only:'Consultation', paper_fill_estimate:'Entrée fictive estimée',refused:'Abstention',
  unknown_fee_or_minimum:'Frais ou minimum inconnus',minimum_order_size_not_verified:'Minimum d’ordre inconnu',tick_size_unverified:'Pas de cotation inconnu',
  method_unvalidated:'Méthode insuffisamment validée',tls_certificate_expired:'Certificat TLS expiré',market_moved_before_executable_book:'Cours ajusté avant le premier carnet exploitable',
  no_positive_robust_edge:'Espérance prudente insuffisante',insufficient_calibration:'Calibration insuffisante',new_maximum:'Nouveau maximum',decline:'Baisse',stable:'Stable',first_observation:'Première observation',
  incomplete_received_day_history:'Historique reçu incomplet',outside_local_day:'Autre journée locale',dependency_unavailable:'Source indisponible',
  outside_signal_window:'Hors fenêtre de signal',no_signal:'Aucun signal',models_allow_higher_peak:'Une nouvelle hausse reste prévue',
  unverified_contract:'Règles non vérifiées',insufficient_future_forecasts:'Prévisions futures insuffisantes',market_access_unverified:'Accès au marché non vérifié',
  not_requested:'Aucun appel',not_attempted:'Aucun appel',received:'Données reçues',rejected:'Refus',dependency_failed:'Échec de la source',
  book_identity_unconfirmed:'Condition ou identité du carnet non confirmée',indicative_price_only:'Prix observé · indication par part',stale_indicative_price:'Dernier prix observé périmé',
  awaiting_new_observation:'En attente d’un nouveau relevé',awaiting_new_forecast:'En attente d’une nouvelle prévision',
  not_triggered:'Évaluation hors déclencheur',no_exit_before_deadline:'Aucun bid réalisable dans le délai',
  no_later_verified_exit_book:'Aucun carnet ultérieur vérifié',flip_check_budget:'Nombre maximal d’examens atteint',
  paper_exit_estimate:'Revente fictive calculée',waiting_for_exit:'Suivi en cours',insufficient_exit_depth:'Profondeur insuffisante à la revente',
  exit_net_profit_non_positive:'Résultat après frais non positif',unavailable:'Journal illisible',
  unknown_or_replay:'Protocole incompatible ou rejeu',response_limit:'Volume du journal supérieur au plafond de réponse'
};
const label=v=>v?(reasonLabels[v]||String(v).replaceAll('_',' ')):'—';
function newest(rs) {
  return rowsOf(rs).filter(r=>Number.isFinite(Date.parse(r.at))).reduce((a,b)=>!a||Date.parse(b.at)>Date.parse(a.at)?b:a,null);
}
function evidenceLink(value,title){
  try{const u=new URL(value);if(u.protocol==='https:'&&!u.username&&!u.password&&['aviationweather.gov','polymarket.com','gamma-api.polymarket.com'].includes(u.hostname))return '<a href="'+esc(u.href)+'" target="_blank" rel="noreferrer noopener">'+esc(title)+' ↗</a>';}catch{}
  return '';
}
function options(d){
  const latest=rowsOf(d.prospective?.latest)[0];
  return {prospective:latest?{view:latest,asOf:latest.decisionAt}:null,current:d.current?.view?d.current:null,capture:d.edition?.capture,priceReplay:d.edition?.priceReplay};
}
export function initialEdgeView(d){
  const cases=options(d);
  return Object.keys(cases).find(k=>cases[k])||null;
}
export function validEdgeCity(city){return stations.some(([key])=>key===city);}
function dashboard(state,busy){
  return stations.map(([id,name,station,zone])=>{
    const row=rowsOf(state.summary?.cities).find(c=>c.key===id);
    const r=newest(row?.weather?.readings);
    const ref=rowsOf(state.summary?.edgeOverview?.cities).find(c=>c.key===id);
    const aux=rowsOf(row?.auxiliary?.stations).find(s=>s.name==='Hong Kong Observatory');
    const at=r?.at??(aux?row?.auxiliary?.observedAt:null),v=r?.temperatureC??aux?.temperatureC??ref?.temperatureC;
    const latest=at||ref?.observedAt, max=at?row?.weather?.maxC:ref?.maximumC;
    const age=latest&&Number.isFinite(Date.parse(latest))?new Intl.DateTimeFormat('fr-FR',{timeZone:zone,day:'numeric',month:'short',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date(latest)):null;
    const method=at&&row?.lastDecision?.reason?'A · '+label(row.lastDecision.reason):!at&&ref?.leading?
      (ref.leading.calibrated?'Estimée · ':'Exploratoire · ')+ref.leading.label+' · '+percent(ref.leading.probability):null;
    const scope=at?(r?'Station':'HKO provisoire'):'Archive';
    const active=state.edge?.city===id;
    return '<button type="button" class="we-station" data-edge-city="'+id+'" aria-pressed="'+active+'"'+(busy?' disabled':'')+'>'+
      '<span>'+esc(name)+'</span><small>'+esc(station)+'</small><strong>'+esc(temp(v))+'</strong><small>'+esc(age?scope+' · '+age:'Relevé absent')+'</small>'+
      (Number.isFinite(max)?'<small class="we-fact">Maximum '+esc(temp(max))+'</small>':'')+
      (method?'<small class="we-fact">'+esc(method)+'</small>':'')+
      (ref?'<small>'+esc(!at&&ref.captureWindow?'Veille · '+pair(ref.captureWindow):'Pic médian · '+windowTime(ref.medianMinute))+'</small>':'')+'</button>';
  }).join('');
}
function calibration(view) {
  const c=view.empiricalCalibration;
  if(!c)return '<p class="weather-muted">Calibration sur période distincte indisponible pour ce relevé.</p>';
  const rows=['C','D'].map(id=>{const m=view.selectedCalibration?.[id]??c.models?.[id],method=m?.method==='fixed_vintage_forecast'?'prévisions datées':'jours analogues';return '<tr><th>'+strategies[id]+' · '+method+'</th><td>'+esc(numeric(m?.brier,3))+'</td><td>'+esc(numeric(m?.referenceBrier,3))+'</td><td>'+esc(numeric(m?.persistenceBrier,3))+'</td><td>'+esc(numeric(m?.holdout??c.holdout))+'</td><td>'+esc(m?.beatsReference===true?'Meilleur sur ce bloc':m?.beatsReference===false?'Référence aussi bonne ou meilleure':'Non mesuré')+'</td></tr>';}).join('');
  const reliability=rowsOf(c.models?.D?.exceedReliability).filter(bin=>bin.days>0).map(bin=>
    '<tr><th scope="row">'+esc(percent(bin.from)+' – '+percent(bin.to))+'</th><td>'+esc(numeric(bin.days))+'</td><td>'+esc(percent(bin.predicted))+'</td><td>'+esc(percent(bin.observed))+'</td></tr>').join('');
  return '<details class="we-cal"><summary>Calibration · '+esc(numeric(c.train,0))+' jours d’apprentissage, '+esc(numeric(c.holdout,0))+' d’évaluation</summary><p class="weather-muted">Début du bloc d’évaluation '+esc(c.splitDate||'inconnu')+' · dernier jour '+esc(c.through||'inconnu')+'. Un score de Brier inférieur indique une meilleure précision.</p>'+
    '<div class="wa-scroll"><table><thead><tr><th>Méthode utilisée</th><th>Brier</th><th>Référence climatique</th><th>Persistance</th><th>Jours évalués</th><th>Comparaison</th></tr></thead><tbody>'+rows+'</tbody></table></div>'+
    (reliability?'<div class="wa-scroll"><table><caption>Fiabilité du dépassement du maximum · jours analogues de validation</caption><thead><tr><th>Classe prévue</th><th>Jours</th><th>Probabilité moyenne</th><th>Fréquence observée</th></tr></thead><tbody>'+reliability+'</tbody></table></div>':'')+'</details>';
}
function forecastCoverage(d){
  if(!d.forecastCoverage)return '';
  const rows=[8,12,16].map(hour=>{
    const h=rowsOf(d.forecastCoverage.hours).find(row=>row.hour===hour);
    return '<tr><th scope="row">'+hour+' h</th><td>'+esc(numeric(h?.captured??0))+'</td><td>'+esc(numeric(h?.resolved??0))+'</td></tr>';
  }).join('');
  return '<details class="we-cal"><summary>Prévisions archivées et journées résolues</summary>'+
    '<p class="weather-muted">Le moteur exige au moins 30 journées de prévisions datées pour l’apprentissage et 15 journées distinctes pour la validation. Il contrôle aussi la minute locale et l’heure de réception. Les journées ci-dessous mesurent la couverture du journal.</p>'+
    '<div class="wa-scroll"><table><thead><tr><th>Heure locale</th><th>Prévisions conservées</th><th>Journées résolues associées</th></tr></thead><tbody>'+rows+'</tbody></table></div></details>';
}
function dayOneStudy(d){
  const s=d.dayOneStudy;
  if(s?.kind!=='historical_prior_day_skill'||s.city!==d.city)return '';
  const scores=s.brier??{};
  const rows=[['Ensemble J−1',scores.ensemble],['Climatologie',scores.climate],
    ['ECMWF',scores.ecmwf],['GFS',scores.gfs],['ICON',scores.icon],
    ['Ensemble et relevés · réception historique inconnue',scores.ensembleWithObservationProxy]].map(([name,brier])=>
    '<tr><th scope="row">'+esc(name)+'</th><td>'+esc(numeric(brier,3))+'</td></tr>').join('');
  return '<details class="we-cal"><summary>Étude hors échantillon des prévisions J−1 · Paris</summary>'+
    '<p class="weather-muted">'+esc(numeric(s.train?.count)+' jours d’apprentissage · '+numeric(s.holdout?.count)+' jours de validation du '+s.holdout?.from+' au '+s.holdout?.through)+
    '. Cette méthode utilise des prévisions à 24 h archivées. Elle reste à valider sur des réceptions futures avant son utilisation pour les entrées fictives.</p>'+
    '<table><thead><tr><th>Méthode</th><th>Brier</th></tr></thead><tbody>'+rows+'</tbody></table><p>'+evidenceLink(s.source,'Archive Open‑Meteo · CC BY 4.0')+'</p></details>';
}
function bandsTable(view,side){
  const bands=rowsOf(view.bands),key=side==='NO'?'no':'yes';
  if(!bands.length)return '<p class="weather-muted">Aucune tranche assortie de règles vérifiables dans cette lecture.</p>';
  const rows=bands.map(b=>{
    const econ=b[key+'Economics']||{},p=b[key+'Probability'],reason=econ.reason||b[key+'Reason']||b.reason;
    const bid=b[key+'Bid']??econ.bid,ask=b[key+'Ask']??econ.ask;
    const spread=econ.spread??(Number.isFinite(bid)&&Number.isFinite(ask)?ask-bid:null);
    const pC=Number.isFinite(b.probabilityC)?(side==='YES'?b.probabilityC:1-b.probabilityC):null;
    const mark=b[key+'Indication'];
    const why=mark?label(mark.reason)+(Number.isFinite(mark.ageMs)?' · '+numeric(mark.ageMs/1000,3)+' s':''):[...new Set([b[key+'Reason'],reason].filter(Boolean))].map(label).join(' · ');
    const fees=Number.isFinite(mark?.feePerShare)?cents(mark.feePerShare)+' / part':usd(econ.feeUsd);
    const c=b[key+'CEconomics'];
    const forecastReason=c?'<small>'+esc('C · '+(c.reason?label(c.reason):'Tranche admissible')+
      (Number.isFinite(c.conservativeEdgePerShare)?' · '+cents(c.conservativeEdgePerShare)+' par part':''))+'</small>':'';
    const dReason=c?'D · '+(why||'Tranche admissible'):why||'—';
    return '<tr><th scope="row">'+esc(b.bracket||b.marketId)+'</th><td>'+esc(percent(pC))+' / '+esc(percent(p))+'</td><td>'+esc(cents(bid))+' / '+esc(cents(ask))+'</td><td>'+esc(cents(spread))+'</td><td>'+esc(cents(mark?mark.margin:b[key+'Edge']))+'</td><td>'+esc(numeric(b[key+'DepthShares']??econ.depthShares))+'</td><td>'+esc(fees)+'</td><td>'+esc(usd(econ.totalCostUsd))+'</td><td>'+esc(usd(econ.conservativeProfitUsd))+'</td><td>'+esc(dReason)+forecastReason+'</td></tr>';
  }).join('');
  const toggle=['YES','NO'].map(v=>'<button type="button" data-edge-side="'+v+'" aria-pressed="'+(v===side)+'">'+v+'</button>').join('');
  return '<section class="we-section"><div class="we-heading"><h4>Tranches du contrat</h4><div class="we-toggle" aria-label="Côté du contrat">'+toggle+'</div></div><div class="wa-scroll" tabindex="0" aria-label="Tableau des tranches, défilement horizontal"><table class="we-bands"><caption>'+bands.length+' tranches · côté '+side+'</caption><thead><tr><th>Tranche</th><th>Probabilité C / D</th><th>Bid / ask</th><th>Spread</th><th>Marge nette / part</th><th>Profondeur (parts)</th><th>Frais estimés</th><th>Coût total</th><th>Gain prudent</th><th>Motif</th></tr></thead><tbody>'+rows+'</tbody></table></div></section>';
}
function dashboardCase(v,kind,zone){
  const watch=v.watch||{},bands=rowsOf(v.bands),prob=bands.filter(b=>Number.isFinite(b.yesProbability)).sort((a,b)=>b.yesProbability-a.yesProbability);
  const top=prob[0],tops=top?prob.filter(b=>b.yesProbability===top.yesProbability):[];
  const most=top&&top.yesProbability>0?tops.map(b=>b.bracket).join(' / ')+' · '+percent(top.yesProbability):'Distribution insuffisante';
  return '<dl class="we-metrics">'+metric('Maximum observé',temp(v.observedMaxC))+metric('Fenêtre de surveillance locale',pair(watch.minutes))+
    metric('Tranche la plus probable',most)+metric('Mesure locale',clock(v.observedAt,zone))+'</dl>';
}
function priceReaction(v,zone){
  const movements=rowsOf(v.bands).flatMap(b=>['YES','NO'].map(side=>({bracket:b.bracket,side,change:b[side.toLowerCase()+'Movement']})))
    .filter(x=>['change_already_exchange_dated_before_signal','changed_after_signal'].includes(x.change?.status)&&Number.isFinite(x.change.exchangeMinusSignalMs));
  if(!movements.length)return '';
  return '<section class="we-section"><h4>Réaction du prix observée</h4><ul class="wa-log">'+movements.map(({bracket,side,change})=>
    '<li><strong>'+esc(bracket+' · '+side)+'</strong><span>'+esc('Le prix a changé '+numeric(Math.abs(change.exchangeMinusSignalMs)/1000,3)+' s '+(change.exchangeMinusSignalMs<0?'avant':'après')+
    ' le signal, selon l’échange. Carnet reçu à '+clock(change.receivedAt,zone)+'.')+'</span></li>').join('')+'</ul></section>';
}
function distribution(v) {
  const d=v.maximumDistribution,values=rowsOf(d?.D);
  if(!values.length)return '';
  return '<figure class="wa-figure we-distribution"><figcaption>Distribution du maximum final · méthode combinée</figcaption>'+
    '<div>'+values.map(b=>'<div><span>'+esc(numeric(b.maximum)+' °'+(d.unit||'C'))+'</span><meter min="0" max="1" value="'+esc(Number.isFinite(b.probability)?b.probability:0)+'" aria-label="'+esc(numeric(b.maximum)+' degrés, '+percent(b.probability))+'"></meter><span>'+esc(percent(b.probability))+'</span></div>').join('')+
    '</div><p class="weather-muted">Nouveau dépassement '+esc(percent(v.exceedProbability))+'. Écart des maxima prévus entre modèles '+esc(temp(v.modelSpreadC))+'.</p></figure>';
}
function stationWindow(day,minutes,zone){
  if(!/^\d{4}-\d{2}-\d{2}$/.test(day)||!Array.isArray(minutes)||minutes.length!==2)return null;
  const parts=new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
  const midnight=Date.parse(day+'T00:00:00Z');
  const epoch=minute=>{
    if(!Number.isInteger(minute)||minute<0||minute>=1440)return NaN;
    const desired=midnight+minute*60000;let t=desired;
    for(let i=0;i<3;i++){
      const p=Object.fromEntries(parts.formatToParts(t).map(p=>[p.type,p.value]));
      const offset=desired-Date.UTC(Number(p.year),Number(p.month)-1,Number(p.day),Number(p.hour),Number(p.minute));
      if(offset===0)return t/1000;
      t+=offset;
    }
    return NaN;
  };
  const w=minutes.map(epoch);
  return w.every(Number.isFinite)&&w[1]>=w[0]?w:null;
}
function charts(data,zone,v,side){
  const curves=data.curves||{},rs=rowsOf(curves.readings),fs=rowsOf(curves.forecasts).filter(f=>rowsOf(f.points).length);
  const reading=rs.length?[{name:'Station',points:rs},{name:'Maximum cumulé',points:rs.map((p,i)=>[p[0],Math.max(...rs.slice(0,i+1).map(n=>n[1]))]),dashed:true}]:[];
  const models=fs.slice(0,3).map(f=>({name:f.name,points:f.points}));
  const series=[...reading,...models],window=stationWindow(v.day,v.watch?.minutes,zone),receivedAt=Date.parse(v.firstReceivedAt)/1000;
  const times=[...series.flatMap(s=>s.points.map(p=>p[0])),...(window||[]),receivedAt].filter(Number.isFinite);
  const domain=times.length?[Math.min(...times),Math.max(...times)]:null;
  const k=side==='NO'?'no':'yes',quoted=rowsOf(v.bands).filter(b=>Number.isFinite(b[k+'Ask'])&&Number.isFinite(Date.parse(b[k+'BookAt'])));
  return '<div class="wa-charts">'+(series.length?chart(series,'°',zone,models.length?'Observations, maximum et prévisions':'Observation et maximum',domain,null,{window,receivedAt}):'')+
    (quoted.length?chart(quoted.slice(0,3).map(b=>({name:b.bracket,points:[[b[k+'PriorReceivedAt'],b[k+'PriorAsk']],[b[k+'BookReceivedAt'],b[k+'Ask']]].filter(([t,p])=>Number.isFinite(Date.parse(t))&&Number.isFinite(p)).map(([t,p])=>[Date.parse(t)/1000,p*100])})),'¢',zone,'Asks reçus · '+side):'')+distribution(v)+'</div>';
}
function chronology(v,kind,zone,side){
  const k=side==='NO'?'no':'yes';
  const book=rowsOf(v.bands).filter(b=>Number.isFinite(Date.parse(b[k+'BookReceivedAt']))).sort((a,b)=>Date.parse(b[k+'BookReceivedAt'])-Date.parse(a[k+'BookReceivedAt']))[0];
  const observation=[['Mesure officielle',v.observedAt],['Réception par l’organisme',v.providerReceivedAt],['Première publication connue',v.publishedAt],['Première réception Polylolz',v.firstReceivedAt]];
  if(kind==='prospective'&&v.trigger?.kind==='forecast')observation.push(['Émission de la prévision',v.trigger.issuedAt],['Réception de la prévision',v.trigger.receivedAt]);
  const steps=kind==='prospective'?[['Détection',v.detectedAt],['Probabilités calculées',v.clocks?.probabilitiesAt||v.signalAt],['Décision fictive',v.decisionAt],['Écriture du journal',v.clocks?.decisionRecordedAt]]:[];
  if(book){observation.push(['Carnet · demande journalisée',book[k+'BookRequestedAt']],['Carnet · horloge de l’échange',book[k+'BookAt']],['Carnet · réception Polylolz',book[k+'BookReceivedAt']]);}
  const seconds=(a,b)=>{const elapsed=Date.parse(b)-Date.parse(a);return Number.isFinite(elapsed)&&elapsed>=0?numeric(elapsed/1000,3)+' s':'Inconnu';};
  const received=v.trigger?.receivedAt??v.clocks?.firstReceivedAt??v.firstReceivedAt;
  const age=kind==='prospective'?metric('Événement reçu → décision',seconds(received,v.decisionAt))+
    (book?metric('Âge du carnet le plus récemment reçu à la décision',seconds(book[k+'BookAt'],v.decisionAt)):''):'';
  const lat=v.latencies||{};
  return '<section class="we-section"><h4>Horloges de la station et du marché</h4><dl class="we-clocks">'+[...observation,...steps].map(([l,t])=>metric(l,clock(t,zone))).join('')+age+'</dl>'+
    '<p class="weather-muted">Mesure → réception Polylolz '+esc(Number.isFinite(lat.measurementToFirstReceiptMs)?numeric(lat.measurementToFirstReceiptMs/1000,3)+' s':'inconnue')+' · organisme → Polylolz '+esc(Number.isFinite(lat.providerReceiptToFirstReceiptMs)?numeric(lat.providerReceiptToFirstReceiptMs/1000,3)+' s':'inconnue')+'.</p></section>';
}
function journalTimeline(d,zone){
  const entries=rowsOf(d.prospective?.timeline);
  if(!entries.length)return '';
  if(d.prospective.eventPolicy)return '<details><summary>Dernières décisions du journal ('+entries.length+')</summary><ol class="we-journal-events">'+entries.map(e=>{
    const forecast=e.trigger?.model?.split(', ').map(model=>forecastNames[model]||model).join(', ');
    return '<li><time>'+esc(clock(e.decisionAt,zone,true))+'</time><details><summary>'+esc(e.trigger?.kind==='forecast'?'Nouvelle prévision · '+forecast:'Nouveau relevé · '+temp(e.temperatureC))+
    '</summary><ul class="we-journal-methods">'+rowsOf(e.strategies).filter(s=>s.status!=='not_triggered').map(s=>{
      const v=s.economics,marge=cents(v?.conservativeEdgePerShare);
      return '<li><strong>'+esc(s.id+' · '+label(s.reason||s.status))+'</strong>'+
        (s.marketId?'<span>'+esc('Marché '+s.marketId+' · '+s.side)+'</span>':'')+
        (v?'<span>'+esc('Prix vendeur '+cents(v.ask)+' · Probabilité '+percent(v.probability)+' · Marge par part après frais '+marge+
          ' · Montant fictif '+(Number.isFinite(v.totalCostUsd)?numeric(v.totalCostUsd,2)+' $':'—'))+'</span>':'')+'</li>';
    }).join('')+'</ul></details></li>';
  }).join('')+'</ol></details>';
  return '<details><summary>Dernières décisions du journal ('+entries.length+')</summary><ol class="wa-log">'+entries.map(e=>'<li><time>'+esc(clock(e.decisionAt,zone,true))+'</time><span>'+esc(temp(e.temperatureC))+' · '+esc(label(e.change))+' · '+esc(rowsOf(e.strategies).map(s=>s.id+' · '+label(s.reason||s.status)).join(' / '))+'</span></li>').join('')+'</ol></details>';
}
function journalPositions(d,zone){
  const data=d.prospective?.positions;
  if(!data)return '';
  const dollars=v=>Number.isFinite(v)?numeric(v,2)+' $':'—';
  const items=rowsOf(data.items);
  if(!items.length)return '<p class="weather-muted">Aucune entrée fictive enregistrée pour cette station.</p>';
  return '<section class="we-section"><h4>Suivi des positions fictives</h4><p class="weather-muted">'+esc(items.length+' / '+data.total+' positions · Plus récentes en premier')+'</p>'+
    items.map(p=>'<details><summary>'+esc(p.strategy+' · Marché '+p.marketId+' · '+(p.status==='settled'?'Règlement vérifié':'Position ouverte')+' · '+clock(p.at,zone,true))+
      '</summary><dl class="we-clocks">'+metric('Quantité fictive',numeric(p.shares,2))+metric('Prix d’entrée moyen',cents(p.avgAsk))+
      metric('Montant fictif, frais inclus',dollars(p.totalPaidUsd))+metric('Frais d’entrée',dollars(p.feeUsd))+
      metric('Carnet · échange',clock(p.exchangeTimestamp,zone))+metric('Carnet · réception',clock(p.sourceReceivedAt,zone))+
      metric('Résultat au règlement',dollars(p.realizedPnlUsd))+'</dl>'+
      (p.proofUrl?'<p>'+evidenceLink(p.proofUrl,'Preuve du règlement')+'</p>':'')+
      (p.flip?'<p>'+esc('Revente estimée · '+(p.flip.reason?label(p.flip.reason):dollars(p.flip.realizedPnlUsd))+' · '+p.flip.attempts+' examen(s)')+'</p>'+
        '<ul>'+rowsOf(p.flip.history).map(f=>'<li>'+esc(clock(f.at,zone)+' · '+label(f.reason||f.status))+'</li>').join('')+'</ul>':'')+'</details>').join('')+'</section>';
}
function portfolioTable(ps,title){
  return '<div class="wa-scroll" tabindex="0" aria-label="Tableau des portefeuilles"><table class="we-portfolio-table"><caption>'+esc(title)+'</caption><thead><tr><th>Stratégie</th><th>Évaluations</th><th>Positions</th><th>Exposition</th><th>Solde</th><th>Réalisé</th></tr></thead><tbody>'+ps.map(p=>'<tr><th>'+esc(p.id+' · '+(strategies[p.id]||p.id))+'</th><td>'+esc(numeric(p.eventsEvaluated))+'</td><td>'+esc(numeric(p.positions))+'</td><td>'+esc(numeric(p.exposureEur))+' €</td><td>'+esc(numeric(p.cashEur))+' €</td><td>'+esc(Number.isFinite(p.realizedEur)?numeric(p.realizedEur)+' €':'—')+'</td></tr>').join('')+'</tbody></table></div>';
}
function portfolio(d){
  const ps=rowsOf(d.prospective?.portfolios);
  if(!ps.length&&d.hostedPilot)return '';
  if(!ps.length)return '<p class="weather-muted">Aucun journal prospectif B/C/D disponible sur cet hôte. Capital prévu par stratégie 800 €, position 40 € maximum, exposition 160 € maximum.</p>';
  return portfolioTable(ps,'Portefeuilles prospectifs indépendants · démarrage '+clock(d.prospective.startedAt,'UTC',true)+' UTC');
}
function shadowStatus(d,zone){
  const current=d.prospective?.shadow;
  if(!current)return '';
  const newest=current.latest;
  const states={active:'Actif',degraded:'Dégradé',waiting:'En observation',stopped:'Arrêté'};
  const reasons={awaiting_new_weather_event:'En attente d’un nouveau relevé ou d’une nouvelle prévision',factory_trial_unavailable:'Source Weather A indisponible',
    missing_orderbook:'Aucun carnet compatible reçu',stale_or_pre_signal_orderbook:'Carnets périmés ou antérieurs au signal',
    input_coverage_partial:'Collecte d’entrée partielle',shadow_storage_limit:'Limite de stockage atteinte',decision_recorded:'Décision enregistrée'};
  const reason=newest?.priceStatus?reasons[newest.priceStatus]:reasons[current.reason];
  return '<section class="we-section" aria-label="Weather Edge B C D"><h4>Weather Edge · B / C / D · '+esc(states[current.status]??'État inconnu')+'</h4>'+
    '<p class="weather-muted">Données reçues par Weather A · Portefeuilles fictifs.</p>'+
    '<dl class="we-clocks">'+metric('Dernier cycle',clock(current.at,zone,true))+metric('Dernière collecte station',clock(current.sourceAt,zone,true))+
    metric('Dernier METAR traité',clock(current.observationAt,zone,true))+metric('Dernière prévision traitée',clock(current.forecastAt,zone,true))+
    metric('Dernier carnet reçu',clock(newest?.bookAt,zone,true))+
    metric('Côtés évalués',numeric(newest?.sides))+metric('Carnets frais sur carnets vérifiés',numeric(newest?.freshBooks)+' / '+numeric(newest?.availableBooks))+
    metric('Créneaux manqués',numeric(current.missedSlots))+'</dl>'+
    (reason?'<p class="weather-notice">'+esc(reason)+'.</p>':'')+
    '<ul class="wa-log">'+rowsOf(d.prospective.portfolios).map(p=>'<li><strong>'+esc(p.id+' · '+(strategies[p.id]||p.id))+'</strong><span>'+
      esc(numeric(p.eventsEvaluated)+' évaluations · '+numeric(p.abstentions)+' abstentions · '+
        (p.latest?clock(p.latest.cycleAt,zone,true)+' · '+label(p.latest.reason||p.latest.status):'En attente de son prochain signal'))+
      '</span></li>').join('')+'</ul></section>';
}
function pilotDecisionReceipt(event,zone){
  if(!event)return '';
  const v=event.detail||{},c=v.clocks||{},book=v.book||{};
  const stamp=ts=>clock(ts,zone);
  const price=value=>typeof value==='string'&&/^\d+(?:\.\d+)?$/.test(value)?Number(value):value;
  const quotes=rowsOf(book.quotes).filter(q=>q?.token).slice(0,4).map(q=>{
    const age=Date.parse(c.decisionAt)-Date.parse(q.exchangeAt);
    const rate=Number.isFinite(price(q.feeRate))&&q.feeSource?percent(price(q.feeRate)):'Non vérifié';
    return '<tr><th scope="row">'+esc(q.token)+'</th><td>'+esc(cents(price(q.bid))+' / '+cents(price(q.ask)))+'</td><td>'+esc(numeric(q.depthShares))+'</td><td>'+esc(rate)+'</td><td>'+esc(stamp(q.exchangeAt))+'</td><td>'+esc(Number.isFinite(age)&&age>=0?numeric(age/1000,3)+' s':'Inconnu')+'</td></tr>';
  }).join('');
  const probabilities=['C','D'].flatMap(id=>rowsOf(v.distribution?.[id]).filter(b=>Number.isFinite(b?.maximum)&&Number.isFinite(b?.probability))
    .map(b=>'<tr><th scope="row">'+esc(id+' · '+strategies[id])+'</th><td>'+esc(numeric(b.maximum)+' °'+(v.distribution.unit||'C'))+'</td><td>'+esc(percent(b.probability))+'</td></tr>')).join('');
  const methods=rowsOf(v.methods).filter(s=>strategies[s?.id]).slice(0,3).map(s=>'<li><strong>'+esc(s.id+' · '+strategies[s.id])+'</strong><span>'+esc([label(s.status),s.reason&&label(s.reason),s.marketId,s.side].filter(Boolean).join(' · '))+'</span></li>').join('');
  return '<details open><summary>Dernier signal évalué</summary><dl class="we-clocks">'+
    metric('Relevé',temp(v.measure)+' · '+stamp(v.observedAt||c.observedAt))+metric('Maximum atteint',temp(v.maximumC))+
    metric('Réception par l’organisme',stamp(c.providerReceivedAt))+metric('Première disponibilité publique',stamp(c.publishedAt))+
    metric('Première réception Polylolz',stamp(c.firstReceivedAt))+metric('Réception par le pilote',stamp(v.consumerReceivedAt))+
    metric('Détection du relevé',stamp(c.detectedAt))+metric('Probabilités recalculées',stamp(c.probabilitiesAt))+
    metric('Réception du carnet REST',stamp(book.receivedAt))+metric('Décision fictive',stamp(c.decisionAt))+
    metric('Enregistrement dans Polylolz',stamp(event.recordedAt))+'</dl>'+
    '<p>Paires REST identifiées à cette lecture · '+esc(numeric(book.pairs))+'. Paires conformes aux horloges après le signal · '+esc(numeric(book.postSignalPairs))+'.</p>'+
    (quotes?'<div class="wa-scroll"><table><caption>Cotations archivées lors de la décision · quatre jetons au maximum</caption><thead><tr><th>Jeton</th><th>Bid / ask</th><th>Parts à la vente</th><th>Taux de frais documenté</th><th>Heure de l’échange</th><th>Âge à la décision</th></tr></thead><tbody>'+quotes+'</tbody></table></div><p class="weather-muted">L’heure de vérification des frais est inconnue dans ce reçu.</p>':'')+
    (probabilities?'<details><summary>Probabilités recalculées au signal</summary><div class="wa-scroll"><table><caption>Distribution du maximum final</caption><thead><tr><th>Méthode</th><th>Maximum</th><th>Probabilité estimée</th></tr></thead><tbody>'+probabilities+'</tbody></table></div><p>Probabilité de dépasser le maximum observé · '+esc(percent(v.exceedProbability))+'.</p></details>':'')+
    (methods?'<ul class="wa-log">'+methods+'</ul>':'')+'</details>';
}
function cloudCoverage(receipt,startedAt,zone,readAt){
  const {collectedSlots,missingSlots,scheduledAt}=receipt.detail;
  const start=Date.parse(startedAt),scheduled=Date.parse(scheduledAt),step=600000;
  const last=(scheduled-start)/step,closing=receipt.kind==='completed';
  const valid=slots=>Array.isArray(slots)&&slots.length<=12&&slots.every(s=>Number.isInteger(s)&&s>=0&&s<12);
  if(!valid(collectedSlots)||!valid(missingSlots)||!Number.isInteger(last)||(closing?last!==12:last<0||last>=12)||
     (!closing&&!collectedSlots.includes(last)))return '<p class="weather-notice">Couverture des créneaux indisponible.</p>';
  const known=[...collectedSlots,...missingSlots],limit=closing?12:last+1;
  if(known.length!==limit||new Set(known).size!==limit||known.some(s=>s>=limit))return '<p class="weather-notice">Couverture des créneaux indisponible.</p>';
  const hour=new Intl.DateTimeFormat('fr-FR',{timeZone:zone,hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
  const slotTime=i=>start+i*step;
  const slots=Array.from({length:12},(_,i)=>{
    const at=slotTime(i);
    const status=collectedSlots.includes(i)?'Reçu':missingSlots.includes(i)?'Manqué':at>Date.parse(readAt)?'À venir':'Sans reçu';
    return '<li><time datetime="'+new Date(at).toISOString()+'">'+esc(hour.format(at))+'</time><span>'+status+'</span></li>';
  }).join('');
  const gaps=missingSlots.length?'Créneaux manqués · '+[...missingSlots].sort((a,b)=>a-b).map(i=>hour.format(slotTime(i))).join(', '):
    'Aucun créneau manqué dans ce reçu.';
  return '<div data-edge-cloud-coverage><p><strong>'+collectedSlots.length+' sur 12 créneaux de collecte enregistrés</strong></p><p>'+esc(gaps)+'</p>'+
    '<dl class="we-clocks">'+metric(closing?'Clôture prévue':'Créneau prévu',clock(scheduledAt,zone))+
    metric('Reçu du moteur',clock(receipt.at,zone))+metric('Enregistrement dans Polylolz',clock(receipt.recordedAt,zone))+'</dl>'+
    '<details><summary>Les 12 créneaux prévus · heure de Paris</summary><ol class="we-cloud-slots">'+slots+'</ol></details></div>';
}
function hostedPilotSection(p,zone,readAt){
  if(!p)return '';
  const events=rowsOf(p.events), names={activation:'Activation',checkpoint:'Lecture des données',decision:'Décision fictive',gap:'Interruption',completed:'Clôture'};
  const last=events[0],checkpoint=events.find(e=>e.kind==='checkpoint'),decision=events.find(e=>e.kind==='decision');
  const cloud=events.find(e=>e.kind==='completed'&&e.detail?.expectedDataSlots===12)||
    events.find(e=>e.kind==='checkpoint'&&e.detail?.expectedDataSlots===12);
  const title=cloud?'Pilote hébergé sur Neon · Paris':checkpoint?'Pilote sur PC · Paris':'Expérience prospective · Paris';
  const late=Date.parse(readAt)-Date.parse(last?.at||p.startedAt)>15*60000;
  const status=p.closedAt?'Clôturée':Date.parse(p.endsAt)<=Date.parse(readAt)?'Échéance passée · clôture à confirmer':
    last?.kind==='gap'?'Interruption signalée':late?'Lecture du pilote en retard':checkpoint||decision?'Collecte observée':'En attente de la première lecture';
  const ps=events.map(e=>rowsOf(e.detail?.portfolios).filter(s=>strategies[s?.id]).slice(0,3)).find(items=>items.length);
  const storage=checkpoint?.detail?.storage;
  const lines=events.map(e=>{
    const v=e.detail||{};
    let detail='';
    if(e.kind==='decision')detail=temp(v.measure)+' · '+rowsOf(v.methods).map(s=>s.id+' · '+label(s.reason||s.status)).join(' / ');
    if(e.kind==='checkpoint')detail=numeric(v.newSignals)+' nouveaux relevés · '+numeric(v.bookPairs)+' paires de carnets REST identifiées · carnet reçu '+clock(v.bookAt,zone);
    if(e.kind==='gap')detail=label(v.reason);
    return '<li><time>'+esc(clock(e.at,zone))+'</time><span>'+esc(names[e.kind]||'Événement')+(detail?' · '+esc(detail):'')+'</span></li>';
  }).join('');
  return '<section class="we-section" data-edge-hosted-pilot><h4>'+title+'</h4><p>'+esc(status)+
    ' · du '+esc(clock(p.startedAt,zone,true))+' au '+esc(clock(p.endsAt,zone,true))+'</p><p class="weather-muted">Observation du collecteur Weather Lab à sa cadence réelle. Les carnets REST ont leur propre heure de réception.</p>'+
    (cloud?cloudCoverage(cloud,p.startedAt,zone,readAt):'')+(ps?portfolioTable(ps,'Portefeuilles fictifs du dernier reçu'):'')+pilotDecisionReceipt(decision,zone)+
    (storage?'<p class="weather-muted">Marge du journal local au dernier contrôle · '+esc(numeric(storage.headroomBytes))+' octets.'+
      (storage.gap?' Écritures refusées · '+esc(numeric(storage.gap.attempts))+' entre '+esc(clock(storage.gap.firstAt,zone))+' et '+esc(clock(storage.gap.lastAt,zone))+'.':'')+'</p>':'')+
    '<details><summary>Dernier reçu de chaque type</summary><ol class="wa-log">'+lines+'</ol></details></section>';
}
function pilotReceipt(pilot,zone){
  if(!pilot)return '';
  const obs=pilot.latestObservation,ps=rowsOf(pilot.portfolios),decisions=rowsOf(pilot.decisions);
  const decisionList=decisions.length?'<ul class="wa-log">'+decisions.map(d=>'<li><time>'+esc(clock(d.decisionAt,zone))+'</time><span>'+esc(rowsOf(d.strategies).map(s=>s.id+' · '+label(s.reason||s.status)).join(' / '))+'</span></li>').join('')+'</ul>':'';
  return '<section class="we-section" data-edge-pilot><h4>Dernier pilote borné</h4><p>Fenêtre locale du '+esc(clock(pilot.startedAt,zone,true))+' au '+esc(clock(pilot.endedAt,zone,true))+'. '+
    esc(numeric(pilot.baselineCount))+' rapports dans le lot initial, '+esc(numeric(pilot.market?.snapshots))+' carnets synchronisés. Gamma · '+esc(label(pilot.providers?.gamma?.status))+'.</p>'+
    (obs?'<dl class="we-clocks">'+metric('Mesure',temp(obs.temperatureC)+' · '+clock(obs.observedAt,zone))+metric('Réception dans le pilote',clock(obs.fetchedAt??obs.firstReceivedAt,zone))+metric('Détection locale',clock(obs.detectedAt,zone))+'</dl>':'')+
    (ps.length?'<p>'+esc(numeric(decisions.length))+(decisions.length>1?' relevés évalués':' relevé évalué')+' pendant cette fenêtre. Situation des trois portefeuilles à la clôture du pilote.</p>'+portfolioTable(ps,'Portefeuilles fictifs · reçu figé du pilote')+decisionList:'')+'</section>';
}

function historicalMarketEvidence(e) {
  if (e?.kind !== 'historical_recorder_comparison' || e.city !== 'paris' || e.snapshots?.length !== 2 || !e.firstChange) return '';
  const utc = t => esc(clock(t, 'UTC'));
  const delta = t => {
    const seconds = (Date.parse(t) - Date.parse(e.factoryReceivedAt)) / 1000;
    return Number.isFinite(seconds) ? (seconds > 0 ? '+' : '') + numeric(seconds, 3) + ' s' : 'Inconnu';
  };
  const [before, after] = e.snapshots;
  const change = e.firstChange;
  const rows = [
    ['Dernier carnet complet avant le signal', before],
    ['Premier carnet complet après le signal', after],
    ['Premier changement du meilleur prix après le signal', change],
  ].map(([title, event]) => {
    const level = (side, key) => {
      const quote = event[side];
      const shares = quote?.[key + 'Shares'];
      return esc(cents(quote?.[key])) + (Number.isFinite(shares) ? ' × ' + esc(numeric(shares, 2)) : '');
    };
    return '<tr><th scope="row">' + title + '</th><td data-label="Échange">' + utc(event.exchangeAt) + '</td><td data-label="PendulumFlow">' + utc(event.recorderAt) +
      '</td><td data-label="Écart avec le signal">' + esc(delta(event.recorderAt)) + '</td><td data-label="YES · achat / vente">' + level('yes','bid') + ' / ' + level('yes','ask') +
      '</td><td data-label="NO · achat / vente">' + level('no','bid') + ' / ' + level('no','ask') + '</td></tr>';
  }).join('');
  const files = rowsOf(e.files).slice(0,2);
  return '<details class="we-section" data-edge-historical-evidence><summary><strong>Étude en différé · le carnet de Paris au passage du METAR</strong></summary>' +
    '<p>' + esc(e.date) + ' · Paris-Le Bourget · maximale de ' + esc(temp(e.bracketC)) + ' · marché ' + esc(e.marketId) + '. Toutes les heures de cette étude sont en UTC.</p>' +
    '<dl class="we-clocks">' + metric('Mesure à la station', temp(e.temperatureC) + ' · ' + clock(e.measuredAt,'UTC')) +
    metric('Réception par NOAA / AWC', clock(e.awcReceivedAt,'UTC')) + metric('Réception du relevé par Polylolz', clock(e.factoryReceivedAt,'UTC')) +
    '</dl><div class="wa-scroll"><table class="we-evidence-prices"><caption>Prix acheteur / vendeur en cents par part. Les deux carnets indiquent le nombre de parts à chaque meilleur prix (×).</caption>' +
    '<thead><tr><th>Observation archivée</th><th>Échange</th><th>Réception PendulumFlow</th><th>Écart avec le signal Polylolz</th><th>YES</th><th>NO</th></tr></thead><tbody>' + rows + '</tbody></table></div>' +
    '<p>Ces prix et tailles ont été vus par le collecteur de PendulumFlow. La réception des mêmes cotations par Polylolz et le prix auquel il aurait pu acheter restent inconnus. Les frais, le pas de cotation et la taille minimale à cet instant restent inconnus.</p>' +
    '<p class="weather-muted">Dépôt des fichiers de cette heure (UTC) · ' + files.map(f=>utc(f.depositedAt)).join(' et ') +
    '. L’heure de leur première mise à disposition publique et la précision relative des horloges restent inconnues.</p>' +
    '<p class="weather-muted">Étude dérivée par Polylolz pour l’essai personnel. ' +
    '<a href="https://aviationweather.gov/data/api/" target="_blank" rel="noopener noreferrer">NOAA / Aviation Weather Center</a> · ' +
    '<a href="https://archive.pendulumflow.com/credits" target="_blank" rel="noopener noreferrer">PendulumFlow V3.1</a> · ' +
    '<a href="https://creativecommons.org/licenses/by-nc/4.0/" target="_blank" rel="noopener noreferrer">CC BY-NC 4.0</a></p></details>';
}
function freshnessCohort(d,zone){
  if(d.city!=='paris')return '';
  const cohort=d.freshnessCohort;
  const name='<h4>Weather Edge · fraîcheur HTTP v2</h4>';
  if(!cohort)return '<section class="we-section">'+name+'<p>En attente d’une acquisition autorisée pour la cohorte distincte.</p></section>';
  const detail=cohort.freshness||{}, quote=detail.example;
  const names={admitted:'Cotation confirmée',no_asks:'Aucune offre vendeuse observée',provider_snapshot_unconfirmed:'Snapshot ancien non confirmé',
    missing_orderbook:'Carnet absent',http_cache_indicated:'Cache HTTP signalé',expired_http_receipt:'Réception HTTP périmée',
    request_before_signal:'Demande avant le signal',missing_http_provenance:'Reçu HTTP incomplet',
    invalid_orderbook:'Carnet invalide',invalid_book_chronology:'Horloges incohérentes'};
  const counts=Object.entries(detail.counts??{}).map(([k,v])=>metric(names[k]??label(k),numeric(v))).join('');
  const clocks=quote?'<dl class="we-clocks">'+metric('Signal',clock(quote.signalAt,zone))+metric('Demande HTTP',clock(quote.requestAt,zone))+
    metric('Réception HTTP',clock(quote.receivedAt,zone))+metric('Snapshot CLOB',clock(quote.snapshotAt,zone))+
    (quote.firstRequestAt?metric('Première demande de contrôle',clock(quote.firstRequestAt,zone))+metric('Première réception de contrôle',clock(quote.firstReceivedAt,zone)):'')+
    metric('Offre vendeuse',quote.ask?cents(Number(quote.ask.price))+' × '+numeric(Number(quote.ask.size),2):'Aucune')+
    metric('Profondeur vendeuse observée',numeric(quote.askDepth,2))+metric('Hash du carnet',quote.hash||'Indisponible')+'</dl>':'';
  const outcomes=rowsOf(cohort.strategies).map(s=>'<li>'+esc(s.id)+' · '+esc(names[s.reason]??label(s.reason||s.status))+'</li>').join('');
  return '<section class="we-section">'+name+'<p>Décision fictive · '+esc(clock(cohort.decisionAt,zone,true))+'</p><dl class="we-clocks">'+counts+
    '</dl>'+clocks+(outcomes?'<ul class="wa-log">'+outcomes+'</ul>':'')+'</section>';
}
export function edgeTerminalMarkup(state){
  const e=state.edge||{},d=e.detail,zone=d?.edition?.zone||stations.find(s=>s[0]===e.city)?.[3]||'UTC';
  const title='<div class="we-heading"><div><h2>Terminal Weather Edge</h2><p class="weather-muted">Choisissez une station pour examiner son pic, ses cotations et ses décisions. Heures locales.</p></div></div>';
  const entry=title+'<div class="we-grid">'+dashboard(state,state.busy)+'</div>';
  if(!d)return '<section class="weather-panel we-terminal" aria-label="Terminal Weather Edge">'+entry+'</section>';
  const row=stations.find(s=>s[0]===d.city),profile=d.edition?.profile||{},available=options(d),selected=available[e.view],view=selected?.view,side=e.side||'YES';
  const menu=Object.entries(available).filter(([,v])=>v).map(([k])=>'<button type="button" data-edge-view="'+k+'" aria-pressed="'+(k===e.view)+'">'+esc(cases[k])+'</button>').join('');
  const intro={current:'Recalcul à la consultation. La marge indicative par part utilise le dernier ask identifiable de moins de 15 s et les frais vérifiés. Les décisions B/C/D figurent dans leur journal.',capture:'Capture ponctuelle des rapports de station. La distribution utilise les informations archivées à cet instant.',priceReplay:'Rejeu sur les réceptions météo et les carnets archivés. Les heures de calcul sont reconstituées.',prospective:'Décisions horodatées du journal prospectif.'};
  const strat=rowsOf(view?.strategies).filter(s=>strategies[s.id]).map(s=>'<li><strong>'+esc(s.id+' · '+strategies[s.id])+'</strong><span>'+esc(label(s.status))+' · '+esc(label(s.reason))+'</span></li>').join('');
  const inputLimit=(rowsOf(d.omittedByBudget).length?'<p class="weather-notice">Certaines sources excèdent la taille autorisée pour cette lecture.</p>':'')+
    (rowsOf(d.invalidCaches).length?'<p class="weather-notice">L’intégrité des données en cache a échoué pour une source. Sa lecture est écartée.</p>':'');
  const currentState=d.current?.status!=='available'?'<p class="weather-muted">Analyse du jour · '+esc(label(d.current?.status))+'.</p>':'';
  const hist='<dl class="we-clocks">'+metric('Pic médian historique',windowTime(profile.medianMinute))+metric('Fenêtre historique de surveillance',pair(profile.minutes))+
    metric('Pics captés hors apprentissage',numeric(profile.holdoutHits)+' / '+numeric(profile.holdoutDays))+metric('Jours exploitables',numeric(profile.eligible)+' / '+numeric(profile.total))+'</dl>';
  const test=pilotReceipt(d.pilot,zone), experiment=hostedPilotSection(d.hostedPilot,zone,d.readAt);
  return '<section class="weather-panel we-terminal" aria-label="Terminal Weather Edge">'+entry+'<div class="we-detail"><div class="we-heading"><h3>'+esc(row?.[1]||d.city)+' <small>'+esc(row?.[2]||'')+'</small></h3><button class="button secondary" type="button" data-edge-close>Fermer le terminal</button></div>'+currentState+inputLimit+
    shadowStatus(d,zone)+forecastCoverage(d)+dayOneStudy(d)+freshnessCohort(d,zone)+experiment+(d.city==='paris'?historicalMarketEvidence(d.openEvidence):'')+(menu?'<div class="we-toggle we-datasets" aria-label="Jeu de données">'+menu+'</div>':'')+
    (['unavailable','unknown_or_replay','response_limit','daily_read_limit'].includes(d.journalStatus)?'<p class="weather-notice">Journal prospectif · '+esc(label(d.journalStatus))+'.</p>':'')+(view?'<p class="we-origin"><strong>'+esc(cases[e.view])+'</strong> · '+esc(clock(selected.asOf,zone,true))+' · '+esc(zone)+'</p><p class="weather-muted">'+esc(intro[e.view])+' '+[evidenceLink(selected.source,'Station'),evidenceLink(selected.marketUrl,'Règle du marché')].filter(Boolean).join(' · ')+'</p>'+
      dashboardCase(view,e.view,zone)+(view.watch?'<p class="weather-muted">Couverture de la fenêtre adaptative sur des jours ultérieurs · '+esc(numeric(view.watch.holdoutHits))+' / '+esc(numeric(view.watch.holdoutDays))+' pics. Marge horaire apprise · '+esc(numeric(view.watch.guardMinutes))+' min.</p>':'')+charts(selected,zone,view,side)+priceReaction(view,zone)+bandsTable(view,side)+calibration(view)+chronology(view,e.view,zone,side)+
      '<section class="we-section"><h4>'+esc(e.view==='prospective'?'Décisions inscrites au journal':'Comparaison des méthodes sur cette lecture')+'</h4><ul class="wa-log">'+strat+'</ul>'+portfolio(d)+journalTimeline(d,zone)+'</section>':portfolio(d))+journalPositions(d,zone)+
    test+'<section class="we-section"><h4>Historique du pic</h4><p class="weather-muted">'+esc(profile.from||'')+' — '+esc(profile.through||'')+'</p>'+hist+
    '<button type="button" class="button secondary" data-wa-city="'+esc(d.city)+'">Rejouer une journée de '+esc(row?.[1]||d.city)+'</button></section></div></section>';
}
