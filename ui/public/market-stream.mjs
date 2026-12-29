// Local synthetic order book, compatible with the original market-depth renderer.
import {createMarketBook} from './market-book.mjs';
import {markets} from './demo-api.mjs';
export function createMarketStream({conditionId,assetId,onChange=()=>{},now=Date.now}={}) {
 let selection={conditionId,assetId},book=createMarketBook({...selection,now}),status='idle',destroyed=false,count=0;
 const price=n=>String(Number(n.toFixed(3)));
 function state(){return {status,connected:false,reading:false,source:'rest',reason:status==='paused'?'Rejeu local en pause':'Carnet de démonstration (inventé)',book:book.snapshot({at:now()}),stats:{connections:0,maxConnections:5,reads:count,maxReads:5,bytes:0,maxBytes:0,frames:0,maxFrames:0,elapsedMs:0,remainingMs:0}};}
 function notify(){if(!destroyed)queueMicrotask(()=>{if(!destroyed)onChange(state());});return state();}
 function replay(){if(destroyed)return state();const t=now(),center=markets.flatMap(m=>m.outcomes).find(o=>o.tokenId===selection.assetId)?.price??.5;
   book=createMarketBook({...selection,now});
   book.apply({event_type:'book',market:selection.conditionId,asset_id:selection.assetId,timestamp:String(t),hash:'synthetic-local-book',bids:[{price:price(center-.02),size:'12'},{price:price(center-.04),size:'20'}],asks:[{price:price(center+.02),size:'15'},{price:price(center+.04),size:'25'}]},{receivedAt:t,source:'rest'});
   status='snapshot'; count++; return notify();
 }
 return Object.freeze({state,start:replay,resume:replay,readSnapshot:replay,pause(){status='paused';return notify();},select(next){selection={...selection,...next};book=createMarketBook({...selection,now});return replay();},destroy(){destroyed=true;status='paused';}});
}
