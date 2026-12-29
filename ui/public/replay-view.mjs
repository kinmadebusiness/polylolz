// Exact same fictitious scenario as the repository CLI example. No network.
import {createTrial,assessBuy,applyDecision,trialReport} from './paper-engine.mjs';
import {esc} from './ui-helpers.mjs';
const now='2026-11-16T12:00:05.000Z';
const makeTrial=()=>createTrial({startedAt:'2026-11-16T12:00:00.000Z',usdPerEur:1.1,fxObservedAt:'2026-11-16T11:00:00.000Z',fxSource:'https://example.org/demo-fx'});
const frozenBook=Object.freeze({asset_id:'1001',receivedAt:'2026-11-16T12:00:04.000Z',timestampIso:'2026-11-16T12:00:03.000Z',min_order_size:'1',asks:[{price:'0.20',size:'1000'}],bids:[{price:'0.18',size:'1000'}]});
export function replayScenario(value){
 const payout=Number(value);
 if(![.5,.1].includes(payout))throw new Error('Choisissez l’une des hypothèses fictives.');
 const trial=makeTrial(),signal={id:'alert-1',marketId:'1',tokenId:'1001',detectedAt:'2026-11-16T12:00:02.000Z',catalystPublishedAt:'2026-11-16T12:00:01.000Z',catalystUrl:'https://example.org/official-catalyst',ruleUrl:'https://example.org/demo-rule',ruleExcerpt:'If match cancelled before play, resolves 50-50',verification:'human_reviewed',scenarioPayout:payout};
 const assessment=assessBuy({trial,signal,book:structuredClone(frozenBook),feeRate:.02,feeSource:'https://example.org/fee',now});
 return {assessment,report:trialReport(applyDecision(trial,signal,assessment)),payout};
}
export function replayResult(payout){const r=replayScenario(payout);return '<p><strong>'+esc(r.report.paperFills?'Simulation positive sur le carnet fictif':'Simulation refusée')+'</strong> · '+esc(r.report.paperFills)+' estimation(s) fictive(s). '+esc(r.assessment.reason||'Profondeur suffisante dans cet exemple.')+'</p>';}
export function demoReplayMarkup(){return '<section class="panel"><div class="panel-body"><h2>Contester une hypothèse : le même instantané</h2><p>Match fictif annulé. Prix synthétique 0,20 ; règle, frais, horloge et carnet restent identiques. Seule l’hypothèse de règlement change. Calcul réel du moteur papier open source, sans ordre.</p><div class="save-row"><button type="button" class="button primary" data-demo-replay="0.5">Hypothèse A : 0,50</button><button type="button" class="button" data-demo-replay="0.1">Hypothèse B : 0,10</button></div><div role="status" data-demo-replay-result>'+replayResult(.5)+'</div></div></section>';}
