import { esc } from './ui-helpers.mjs';

const names={taipei:'Taipei',tokyo:'Tokyo','new-york':'New York',paris:'Paris',london:'Londres','hong-kong':'Hong Kong'};
const stages={catalogue:'Contrats recensés',verified:'Règles vérifiées',probable:'Probabilités exploitables',synchronized:'Carnets validés et frais',priced:'Prix vendeurs frais',positive:'Avantages nets estimés',liquid:'Liquidité suffisante',decisions:'Entrées fictives enregistrées'};
const reasons={rules_unverified:'Règles contractuelles non vérifiées',missing_orderbook:'Carnet absent ou identité non vérifiable',current_market_identity_unavailable:'État ouvert, côtés ou identifiants du marché non vérifiables',stale_or_pre_signal_orderbook:'Carnet ancien ou antérieur au relevé',no_asks:'Aucune offre de vente',probability_unavailable:'Probabilité indisponible',insufficient_out_of_sample_calibration:'Calibration insuffisante hors échantillon',incomplete_day:'Couverture météo partielle',fee_not_verified:'Frais non vérifiés',market_open_status_stale:'État du marché périmé',minimum_order_size_not_verified:'Minimum du carnet non vérifié',insufficient_edge_after_uncertainty:'Marge insuffisante après frais et incertitude',insufficient_executable_depth:'Profondeur insuffisante au prix admissible',prospective_portfolio_inactive:'Portefeuille indépendant en attente d’autorisation',stale_observation:'Relevé météo périmé',probability_missing:'Données probabilistes manquantes',observation_only:'Taux de conversion ou portefeuille indisponible',conflicting_correction:'Rapports météo contradictoires',unknown:'Motif indisponible'};
const calibration={forecast_holdout_scored:'Prévisions évaluées hors échantillon',station_holdout_above_reference:'Analogues évalués hors échantillon',conditional_on_contract_corrections:'Borne conditionnelle aux corrections du relevé',insufficient_calibration:'Calibration insuffisante',unavailable:'Calibration non établie'};
const finite=Number.isFinite;
const format=(v,digits=3)=>finite(v)?v.toLocaleString('fr-FR',{maximumFractionDigits:digits}):'—';
const percent=v=>finite(v)?`${format(v*100,1)} %`:'—';
const usd=v=>finite(v)?`${format(v)} $`:'—';
const time=v=>v&&Number.isFinite(Date.parse(v))?new Intl.DateTimeFormat('fr-FR',{dateStyle:'short',timeStyle:'medium',timeZone:'Europe/Paris'}).format(new Date(v)):'—';
const reason=code=>reasons[code]??code??reasons.unknown;
const bookLabels={missing_orderbook:'Carnet indisponible',invalid_orderbook:'Carnet reçu mais invalide',stale_orderbook:'Carnet périmé',pre_signal_orderbook:'Carnet antérieur au signal',no_asks:'Carnet récent sans offre de vente',fresh_ask:'Offre de vente récente'};
Object.assign(reasons,bookLabels);

function row(m,s){
  const interval=s.interval?.length===2?`${percent(s.interval[0])} à ${percent(s.interval[1])}`:s.lower==null?'—':`Borne ${percent(s.lower)}`;
  const historic=['stale_orderbook','pre_signal_orderbook'].includes(s.bookStatus)||s.reason==='stale_or_pre_signal_orderbook';
  return `<tr role="row"><th scope="row" role="rowheader">${esc(m.bracket??m.question??m.id)} · ${esc(s.side)}<details><summary>Identifiants</summary>
    <small>Marché ${esc(m.id)} · Token ${esc(s.tokenId??'indisponible')}</small></details></th>
    <td role="cell" data-label="Probabilité">${esc(percent(s.probability))}<small>${esc(interval)} · ${esc(calibration[s.calibrated]??calibration.unavailable)}</small></td>
    <td role="cell" data-label="Vendeur / acheteur">${esc(usd(s.ask))} / ${esc(usd(s.bid))}<small>${historic?'Cotation historique · ':''}${esc(bookLabels[s.bookStatus]??'') || 'Carnet'} · ${esc(time(s.quotedAt))} · reçu ${esc(time(s.receivedAt))}</small></td>
    <td role="cell" data-label="Spread et profondeur">${esc(usd(s.spread))}<small>${esc(format(s.askDepth,1))} / ${esc(format(s.bidDepth,1))} parts sur les niveaux conservés</small></td>
    <td role="cell" data-label="Frais par part">${esc(usd(s.feePerShare))}<small>Barème ${esc(percent(s.feeRate))}</small><small>Pas ${esc(s.tickSize??'—')} · Minimum ${esc(s.minimumOrderSize??'—')}${s.minimumOrderSize!=null?(s.minimumOrderUnit==='shares'?' parts':' (unité à vérifier)'):''}</small></td>
    <td role="cell" data-label="Coût / gain attendu">${esc(usd(s.estimatedCostUsd))} / ${esc(usd(s.settlementProfitUsd))}<small>Marge prudente ${esc(percent(s.netEdge))} · revente ${esc(usd(s.exitProfitUsd))}${s.exitProfitUsd==null?' · aucun carnet ultérieur vérifié':''}</small></td>
    <td role="cell" data-label="Motif">${esc(reason(s.reason))}</td></tr>`;
}

export function opportunityMarkup(report, selection, busy){
  const title=`<div class="weather-section-title"><h2>Opportunités sur toutes les tranches</h2><button class="button secondary" type="button" data-weather-action="opportunities"${busy?' disabled':''}>${report?'Relire les données':'Analyser les tranches'}</button></div>`;
  if(!report)return `<section class="weather-panel" aria-label="Opportunités Weather Lab">${title}<p class="weather-muted">Comparer les probabilités aux carnets disponibles. Consultation sans ordre ni collecte fournisseur.</p></section>`;
  const city=report.cities.find(c=>c.city===selection)??report.cities[0];
  const counts={};
  for(const s of report.cities.flatMap(c=>c.markets.flatMap(m=>m.sides)))if(s.bookStatus)
    counts[s.bookStatus]=(counts[s.bookStatus]??0)+1;
  const coverage=Object.entries(bookLabels).filter(([key])=>Object.hasOwn(counts,key)).map(([key,label])=>`${counts[key]} · ${label}`).join(' / ');
  const funnel=report.funnel.map(f=>{const excluded=Object.entries(f.excluded).filter(([,n])=>n).map(([k,n])=>`${n} · ${reason(k)}`).join(' / ');
    return `<li><strong>${esc(stages[f.id])}</strong> ${esc(format(f.contracts,0))} contrat${f.contracts===1?'':'s'} · ${esc(format(f.sides,0))} côté${f.sides===1?'':'s'}${excluded?`<small>${esc(excluded)}</small>`:''}</li>`;}).join('');
  return `<section class="weather-panel" aria-label="Opportunités Weather Lab">${title}
    <p class="weather-muted">Données lues le ${esc(time(report.readAt))}, heure de Paris. Analyse en consultation, portefeuille prospectif inactif.</p>
    ${coverage?`<p class="weather-muted">Couverture des carnets du cache Weather Lab, avant les filtres de probabilité · ${esc(coverage)}</p>`:''}
    <details open><summary>Entonnoir des opportunités</summary><ol class="weather-opportunity-funnel">${funnel}</ol><p class="weather-muted">Un contrat franchit une étape si le même côté YES ou NO franchit les précédentes. Les exclusions sont comptées par côté.</p></details>
    ${report.omissions?.length?'<p class="weather-notice">Certaines données du cache ont été écartées pour taille ou intégrité.</p>':''}
    <div class="weather-actions" aria-label="Ville analysée">${report.cities.map(c=>`<button type="button" class="button secondary" data-weather-opportunity-city="${esc(c.city)}" aria-pressed="${c===city}">${esc(names[c.city])}</button>`).join('')}</div>
    ${city?`<h3>${esc(names[city.city])} · ${esc(city.date)}</h3><p>Maximum observé ${esc(format(city.maxC,1))}${finite(city.maxC)?' °C':''} · dernier relevé ${esc(time(city.observedAt))}</p>
    ${city.models.length?`<details><summary>Prévisions encore disponibles (${city.models.length})</summary><ul>${city.models.map(m=>`<li>${esc(m.name)} · reçu ${esc(time(m.receivedAt))}<small>${esc(m.remaining.map(p=>`${time(p.at)} · ${format(p.tempC,1)} °C`).join(' / ')||'Aucune échéance restante disponible')}</small></li>`).join('')}</ul></details>`:'<p class="weather-muted">Aucune prévision restante disponible.</p>'}
    ${city.markets.length?`<div class="weather-opportunity-scroll" tabindex="0" aria-label="Tableau des tranches et côtés"><table class="weather-opportunity-table" role="table"><thead role="rowgroup"><tr role="row"><th scope="col">Tranche</th><th scope="col">Probabilité</th><th scope="col">Vendeur / acheteur</th><th scope="col">Spread et profondeur</th><th scope="col">Frais par part</th><th scope="col">Coût / gain attendu</th><th scope="col">Motif</th></tr></thead><tbody role="rowgroup">${city.markets.flatMap(m=>m.sides.map(s=>row(m,s))).join('')}</tbody></table></div>`:`<p class="weather-notice">Observation seulement · ${esc(reason(city.status))}.</p>`}`:'<p>Aucune expérience météo initialisée.</p>'}
    </section>`;
}
