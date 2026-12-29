// Public display data only. No wallet, order submission or private stream access.
const SCALE=1000000n, PRODUCT_SCALE=SCALE*SCALE, MAX_ASSET=(1n<<256n)-1n;
export const MARKET_BOOK_LIMITS=Object.freeze({maxLevels:1000,maxChanges:2000,staleMs:15000,futureSkewMs:5000});
const condition=value=>{if(typeof value!=='string'||!/^0x(?:[a-f0-9]{62}|[a-f0-9]{64})$/i.test(value))throw Error('invalid_condition');return value.toLowerCase();};
export function canonicalAssetId(value){
  if(typeof value!=='string'||!/^(?:0|[1-9]\d{0,77}|0x[a-f0-9]{64})$/i.test(value))throw Error('invalid_asset');
  const parsed=BigInt(value);if(parsed>MAX_ASSET)throw Error('invalid_asset');return parsed.toString();
}
function units(value){
  if(typeof value!=='string'||!/^(?:0|[1-9]\d{0,9})(?:\.\d{1,6})?$/.test(value))throw Error('invalid_decimal');
  const [whole,fraction='']=value.split('.');return BigInt(whole)*SCALE+BigInt(fraction.padEnd(6,'0'));
}
function decimal(value,scale=SCALE,digits=6){const fraction=value%scale;return `${value/scale}${fraction?'.'+fraction.toString().padStart(digits,'0').replace(/0+$/,''):''}`;}
function price(value){const result=units(value);if(result>SCALE)throw Error('invalid_price');return result;}
function timestamp(value){
  if(!(typeof value==='string'&&/^\d{10,16}$/.test(value)||typeof value==='number'&&Number.isSafeInteger(value)))throw Error('invalid_timestamp');
  const result=Number(value);if(!Number.isSafeInteger(result)||result<0)throw Error('invalid_timestamp');return result;
}
const freeze=value=>{if(value&&typeof value==='object'){for(const item of Object.values(value))freeze(item);Object.freeze(value);}return value;};
const object=value=>value&&typeof value==='object'&&!Array.isArray(value);
const amountSum=levels=>levels.reduce((total,level)=>total+units(level.size),0n);
const result=(accepted,reason,extra={})=>({accepted,ignored:!accepted,invalidated:false,bookChanged:false,terminal:false,reason,...extra});
function levels(values,maximum){
  if(!Array.isArray(values)||values.length>maximum)throw Error('level_limit');
  const output=new Map();
  for(const level of values){
    if(!object(level))throw Error('invalid_level');
    const p=price(level.price),s=units(level.size),key=p.toString();
    if(s===0n||output.has(key))throw Error('invalid_level');
    output.set(key,s);
  }
  return output;
}
function sorted(map,descending){return [...map].map(([p,size])=>({price:BigInt(p),size})).sort((a,b)=>a.price===b.price?0:(a.price<b.price?-1:1)*(descending?-1:1)).map(level=>({price:decimal(level.price),size:decimal(level.size)}));}
const head=(map,descending)=>{let best=null;for(const key of map.keys()){const p=BigInt(key);if(best===null||(descending?p>best:p<best))best=p;}return best;};
const crossed=(bids,asks)=>{const bid=head(bids,true),ask=head(asks,false);return bid!==null&&ask!==null&&bid>ask;};
const optionalPrice=value=>value===null||value===undefined||value===''?null:price(value);
const sameNullable=(a,b)=>a===b;

/**
 * Applies absolute public price levels for one selected outcome. Timestamps can
 * detect some stale/out-of-order data; this API has no verified sequence/checksum
 * continuity. A transport gap must call reset before accepting another delta.
 */
export function createMarketBook({conditionId,assetId,now=Date.now,staleMs=MARKET_BOOK_LIMITS.staleMs,maxLevels=MARKET_BOOK_LIMITS.maxLevels}={}){
  conditionId=condition(conditionId);assetId=canonicalAssetId(assetId);
  if(!Number.isSafeInteger(staleMs)||staleMs<1000||staleMs>60000||!Number.isSafeInteger(maxLevels)||maxLevels<1||maxLevels>MARKET_BOOK_LIMITS.maxLevels)throw Error('invalid_limits');
  let bids=new Map(),asks=new Map(),synchronized=false,resolved=false,reason='awaiting_snapshot',source=null;
  let bookTimestamp=null,bookReceivedAt=null,topTimestamp=null,topReceivedAt=null,tradeTimestamp=null,tradeReceivedAt=null,tickTimestamp=null;
  let minimumBookTimestamp=0;
  let topBid=null,topAsk=null,lastTrade=null,tick=null;
  const freshAt=(time,received,at)=>time!==null&&received!==null&&at>=received&&at-received<=staleMs&&at-time<=staleMs&&time<=at+MARKET_BOOK_LIMITS.futureSkewMs;
  function reset(nextReason='resync'){
    minimumBookTimestamp=Math.max(minimumBookTimestamp,bookTimestamp??0,tickTimestamp??0);
    synchronized=false;reason=typeof nextReason==='string'&&/^[a-z_]{1,48}$/.test(nextReason)?nextReason:'resync';
    return snapshot();
  }
  function invalid(error){reset(error?.message&&/^[a-z_]{1,48}$/.test(error.message)?error.message:'invalid_event');return result(false,reason,{ignored:false,invalidated:true});}
  function identity(raw,needsAsset=true){
    if(condition(raw.market)!==conditionId)return false;
    return !needsAsset||canonicalAssetId(raw.asset_id)===assetId;
  }
  function eventTime(raw,receivedAt,terminal=false){
    if(!Number.isSafeInteger(receivedAt)||receivedAt<0)throw Error('invalid_received_time');
    const at=timestamp(raw.timestamp);
    if(at>receivedAt+MARKET_BOOK_LIMITS.futureSkewMs)throw Error('future_event');
    // A valid resolution is terminal even if delivery was delayed. Its age must
    // not allow a later book to revive the market. Identity/assets are still
    // checked below, and future/malformed timestamps remain invalid.
    if(!terminal&&receivedAt-at>staleMs)throw Error('stale_event');
    return at;
  }
  function setTop(bid,ask,at,received){
    if(bid!==null&&ask!==null&&bid>ask)throw Error('crossed_top');
    topBid=bid;topAsk=ask;topTimestamp=at;topReceivedAt=received;
  }
  function apply(raw,{receivedAt=now(),source:nextSource='ws'}={}){
    let eventWatermark=null;
    try{
      if(!object(raw)||!['ws','rest'].includes(nextSource))throw Error('invalid_event');
      const type=nextSource==='rest'?(raw.event_type??'book'):raw.event_type;
      if(!['book','price_change','last_trade_price','best_bid_ask','tick_size_change','market_resolved','new_market'].includes(type))return result(false,'unsupported_event');
      if(type==='new_market')return result(false,'unsupported_event');
      if(nextSource==='rest'&&type!=='book')throw Error('invalid_rest_event');
      if(type==='price_change'||type==='market_resolved'){
        if(!identity(raw,false))return result(false,'foreign_market');
      }else if(!identity(raw))return result(false,'foreign_asset');
      const at=eventTime(raw,receivedAt,type==='market_resolved');
      eventWatermark=at;
      if(resolved)return result(false,'resolved',{terminal:true});
      if(type==='book'){
        // A reconnect/REST response must not revive depth from before a known
        // invalidating update, especially a newer tick change.
        if(at<Math.max(minimumBookTimestamp,bookTimestamp??0,tickTimestamp??0))throw Error('out_of_order_book');
        const nextBids=levels(raw.bids,maxLevels),nextAsks=levels(raw.asks,maxLevels);
        if(crossed(nextBids,nextAsks))throw Error('crossed_book');
        const nextTick=raw.tick_size===undefined?tick:price(raw.tick_size);
        if(nextTick===0n)throw Error('invalid_tick');
        if(raw.tick_size!==undefined&&tick!==null&&at===tickTimestamp&&nextTick!==tick)throw Error('tick_snapshot_mismatch');
        const nextTrade=raw.last_trade_price===undefined?null:optionalPrice(raw.last_trade_price);
        bids=nextBids;asks=nextAsks;bookTimestamp=at;bookReceivedAt=receivedAt;synchronized=true;reason=null;source=nextSource;tick=nextTick;
        if(raw.tick_size!==undefined)tickTimestamp=at;
        if(topTimestamp===null||at>=topTimestamp)setTop(head(bids,true),head(asks,false),at,receivedAt);
        if(nextTrade!==null&&(tradeTimestamp===null||at>=tradeTimestamp)){lastTrade=nextTrade;tradeTimestamp=at;tradeReceivedAt=receivedAt;}
        return result(true,null,{bookChanged:true});
      }
      if(type==='price_change'){
        if(!Array.isArray(raw.price_changes)||raw.price_changes.length<1||raw.price_changes.length>MARKET_BOOK_LIMITS.maxChanges)throw Error('change_limit');
        const changes=raw.price_changes.filter(change=>{if(!object(change))throw Error('invalid_change');return canonicalAssetId(change.asset_id)===assetId;});
        if(!changes.length)return result(false,'foreign_asset');
        if(!synchronized)throw Error('snapshot_required');
        if(at<bookTimestamp)throw Error('out_of_order_book');
        const nextBids=new Map(bids),nextAsks=new Map(asks),seen=new Set();let quotedBid,quotedAsk;
        for(const change of changes){
          if(!['BUY','SELL'].includes(change.side))throw Error('invalid_side');
          const p=price(change.price),size=units(change.size),key=`${change.side}:${p}`;
          if(seen.has(key))throw Error('duplicate_change');seen.add(key);
          const side=change.side==='BUY'?nextBids:nextAsks;
          if(size===0n)side.delete(p.toString());else side.set(p.toString(),size);
          if(side.size>maxLevels)throw Error('level_limit');
          if(change.best_bid!==undefined){const value=optionalPrice(change.best_bid);if(quotedBid!==undefined&&!sameNullable(value,quotedBid))throw Error('contradictory_top');quotedBid=value;}
          if(change.best_ask!==undefined){const value=optionalPrice(change.best_ask);if(quotedAsk!==undefined&&!sameNullable(value,quotedAsk))throw Error('contradictory_top');quotedAsk=value;}
        }
        if(crossed(nextBids,nextAsks))throw Error('crossed_book');
        const derivedBid=head(nextBids,true),derivedAsk=head(nextAsks,false);
        // A quote contradicting the levels means depth cannot be trusted. Keep
        // the observed data for display, but estimates stay unavailable.
        const nextTopBid=quotedBid===undefined?derivedBid:quotedBid,nextTopAsk=quotedAsk===undefined?derivedAsk:quotedAsk;
        if(nextTopBid!==null&&nextTopAsk!==null&&nextTopBid>nextTopAsk)throw Error('crossed_top');
        bids=nextBids;asks=nextAsks;bookTimestamp=at;bookReceivedAt=receivedAt;source=nextSource;reason=null;
        if(topTimestamp===null||at>=topTimestamp)setTop(nextTopBid,nextTopAsk,at,receivedAt);
        return result(true,null,{bookChanged:true});
      }
      if(type==='best_bid_ask'){
        if(topTimestamp!==null&&at<topTimestamp)return result(false,'out_of_order_top');
        const bid=optionalPrice(raw.best_bid),ask=optionalPrice(raw.best_ask);
        if(raw.best_bid===undefined||raw.best_ask===undefined)throw Error('invalid_top');
        if(raw.spread!==undefined&&bid!==null&&ask!==null&&price(raw.spread)!==ask-bid)throw Error('invalid_spread');
        setTop(bid,ask,at,receivedAt);return result(true,null);
      }
      if(type==='last_trade_price'){
        if(tradeTimestamp!==null&&at<tradeTimestamp)return result(false,'out_of_order_trade');
        const next=price(raw.price);if(raw.size!==undefined&&units(raw.size)===0n)throw Error('invalid_trade');
        if(raw.side!==undefined&&!['BUY','SELL'].includes(raw.side))throw Error('invalid_side');
        lastTrade=next;tradeTimestamp=at;tradeReceivedAt=receivedAt;return result(true,null);
      }
      if(type==='tick_size_change'){
        if(at<Math.max(tickTimestamp??0,bookTimestamp??0))return result(false,'out_of_order_tick');
        const next=price(raw.new_tick_size);if(next===0n)throw Error('invalid_tick');
        if(raw.old_tick_size!==undefined&&price(raw.old_tick_size)===0n)throw Error('invalid_tick');
        const changed=synchronized&&(tick===null||tick!==next);
        tick=next;tickTimestamp=at;
        if(changed){reset('tick_size_changed');return result(true,'tick_size_changed',{invalidated:true});}
        return result(true,null);
      }
      if(type==='market_resolved'){
        if(!Array.isArray(raw.assets_ids)||raw.assets_ids.length<1||raw.assets_ids.length>64)throw Error('invalid_resolution');
        const ids=raw.assets_ids.map(canonicalAssetId);if(new Set(ids).size!==ids.length)throw Error('invalid_resolution');
        if(!ids.includes(assetId))return result(false,'foreign_asset');
        if(raw.winning_asset_id!==undefined&&!ids.includes(canonicalAssetId(raw.winning_asset_id)))throw Error('invalid_resolution');
        resolved=true;synchronized=false;reason='resolved';return result(true,'resolved',{terminal:true});
      }
    }catch(error){
      if(eventWatermark!==null)minimumBookTimestamp=Math.max(minimumBookTimestamp,eventWatermark);
      return invalid(error);
    }
  }
  function snapshot({at=now()}={}){
    if(!Number.isSafeInteger(at)||at<0)throw Error('invalid_snapshot_time');
    const bid=head(bids,true),ask=head(asks,false),bookBids=sorted(bids,true),bookAsks=sorted(asks,false);
    const consistent=topTimestamp===null||sameNullable(topBid,bid)&&sameNullable(topAsk,ask);
    const bookFresh=freshAt(bookTimestamp,bookReceivedAt,at),topFresh=!resolved&&freshAt(topTimestamp,topReceivedAt,at),tradeFresh=!resolved&&freshAt(tradeTimestamp,tradeReceivedAt,at);
    const fresh=synchronized&&!resolved&&consistent&&bookFresh;
    const currentReason=resolved?'resolved':!synchronized?reason:!consistent?'top_depth_mismatch':!bookFresh?'stale_book':null;
    return freeze({conditionId,assetId,bids:bookBids,asks:bookAsks,bookBestBid:bid===null?null:decimal(bid),bookBestAsk:ask===null?null:decimal(ask),
      bestBid:topBid===null?null:decimal(topBid),bestAsk:topAsk===null?null:decimal(topAsk),
      spread:topBid!==null&&topAsk!==null?decimal(topAsk-topBid):null,midpoint:topBid!==null&&topAsk!==null?decimal((topAsk+topBid)*500000n,PRODUCT_SCALE,12):null,
      lastTradePrice:lastTrade===null?null:decimal(lastTrade),tickSize:tick===null?null:decimal(tick),
      bookTimestamp,bookReceivedAt,topTimestamp,topReceivedAt,tradeTimestamp,tradeReceivedAt,synchronized,fresh,topFresh,tradeFresh,resolved,consistent,reason:currentReason,source,
      depth:{bidSize:decimal(amountSum(bookBids)),askSize:decimal(amountSum(bookAsks)),bidLevels:bids.size,askLevels:asks.size},sequenceVerified:false});
  }
  return Object.freeze({apply,reset,snapshot});
}

/** VWAP of visible resting levels only; neither fees nor execution are promised. */
export function estimateDepth(book,{side,quantity}={}){
  const unavailable=reason=>freeze({available:false,complete:false,reason,requested:typeof quantity==='string'?quantity:null,filled:null,remaining:null,total:null,notional:null,averagePrice:null,worstPrice:null,levelsUsed:0,availableDepth:null,coverage:'unavailable',feesIncluded:false,executionGuaranteed:false});
  if(!['BUY','SELL'].includes(side))return unavailable('invalid_side');
  let requested;try{requested=units(quantity);if(requested===0n)throw Error();}catch{return unavailable('invalid_quantity');}
  if(!book?.fresh||!book.synchronized||!book.consistent||book.resolved)return unavailable(book?.reason||'stale_book');
  let ordered;
  try{ordered=sorted(levels(side==='BUY'?book.asks:book.bids,MARKET_BOOK_LIMITS.maxLevels),side==='SELL');}catch{return unavailable('invalid_depth');}
  let remaining=requested,filled=0n,weighted=0n,worstPrice=null,levelsUsed=0;
  for(const level of ordered){
    if(remaining===0n)break;
    const size=units(level.size),take=size<remaining?size:remaining;
    weighted+=take*price(level.price);filled+=take;remaining-=take;worstPrice=level.price;levelsUsed++;
  }
  const average=filled===0n?null:decimal((weighted*SCALE+filled/2n)/filled,PRODUCT_SCALE,12);
  return freeze({available:true,complete:remaining===0n,reason:remaining===0n?null:filled===0n?'no_liquidity':'insufficient_depth',requested:decimal(requested),filled:decimal(filled),remaining:decimal(remaining),
    total:decimal(weighted,PRODUCT_SCALE,12),notional:decimal(weighted,PRODUCT_SCALE,12),averagePrice:average,worstPrice,levelsUsed,availableDepth:decimal(amountSum(ordered)),coverage:remaining===0n?'complete':'partial',feesIncluded:false,executionGuaranteed:false});
}
