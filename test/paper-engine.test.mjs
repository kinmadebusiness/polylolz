import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createTrial,
  assessBuy,
  applyDecision,
  settlePaperPosition,
  trialReport,
  INITIAL_EUR,
  MAX_POSITION_EUR,
  MAX_EXPOSURE_EUR,
  assessSell,
  applySell,
  marketFee,
} from '../src/paper-engine.mjs';

const start = '2026-11-16T12:00:00.000Z';
const trial = () =>
  createTrial({
    startedAt: start,
    usdPerEur: 1.1,
    fxObservedAt: '2026-11-16T11:00:00Z',
    fxSource: 'https://www.ecb.europa.eu/',
  });
const signal = (i) => ({
  id: `alert-${i}`,
  marketId: String(i),
  tokenId: String(1000 + i),
  detectedAt: '2026-11-16T12:00:02.000Z',
  catalystPublishedAt: '2026-11-16T12:00:01.000Z',
  catalystUrl: 'https://example.org/official-catalyst',
  ruleUrl: 'https://polymarket.com/event/test',
  ruleExcerpt: 'If match cancelled before play, resolves 50-50',
  verification: 'human_reviewed',
  scenarioPayout: 0.5,
});
const book = (i) => ({
  asset_id: String(1000 + i),
  receivedAt: '2026-11-16T12:00:04.000Z',
  timestampIso: '2026-11-16T12:00:03.000Z',
  min_order_size: '1',
  asks: [{ price: '0.20', size: '1000' }],
  bids: [{ price: '0.18', size: '1000' }],
});
const now = '2026-11-16T12:00:05.000Z';
const feeSource = 'https://docs.polymarket.com/';
const quote = (t, i, b = book(i)) =>
  assessBuy({ trial: t, signal: signal(i), book: b, feeRate: 0.02, feeSource, now });

test('800 euros, 14 days, FX recorded', () => {
  const t = trial();
  assert.equal(t.startingEur, INITIAL_EUR);
  assert.equal(t.initialUsd, 880);
  assert.equal(t.endsAt, '2026-11-30T12:00:00.000Z');
});
test('paper fill takes asks and fees, capped at 40 EUR, no promise of execution', () => {
  const q = quote(trial(), 1);
  assert.equal(q.status, 'paper_fill_estimate');
  assert.ok(
    q.totalPaidUsd <= MAX_POSITION_EUR * 1.1 && q.totalPaidUsd > MAX_POSITION_EUR * 1.1 - 0.00002,
  );
  assert.ok(q.scenarioProfitUsd > 0);
  assert.match(q.caveat, /jamais une preuve/);
  const t = applyDecision(trial(), signal(1), q);
  assert.equal(t.cashUsd, Math.round((880 - q.totalPaidUsd) * 1e8) / 1e8);
  assert.equal(t.positions.length, 1);
  assert.equal(trialReport(t).totalPnl, null); // unresolved is not a realized gain
});
test('expired, pre-signal, post-window book and absent fees cannot be called fills', () => {
  assert.equal(
    assessBuy({ trial: trial(), signal: signal(1), book: book(1), feeRate: null, feeSource, now })
      .reason,
    'fee_not_verified',
  );
  assert.equal(
    quote(trial(), 1, { ...book(1), receivedAt: '2026-11-16T12:00:00.000Z' }).reason,
    'stale_or_pre_signal_orderbook',
  );
  assert.equal(
    quote(trial(), 1, { ...book(1), receivedAt: '2026-11-16T11:50:04.000Z' }).reason,
    'stale_or_pre_signal_orderbook',
  );
  const s = signal(1);
  s.catalystPublishedAt = '2026-11-16T12:01:00Z';
  assert.equal(
    assessBuy({ trial: trial(), signal: s, book: book(1), feeRate: 0.02, feeSource, now }).reason,
    'future_information',
  );
  assert.equal(
    assessBuy({
      trial: trial(),
      signal: signal(1),
      book: book(1),
      feeRate: 0.02,
      feeSource,
      now: '2026-12-01T12:00:05Z',
    }).reason,
    'outside_14_day_window',
  );
});
test('small illiquid market is not filtered but cannot claim a fill without depth', () => {
  const b = book(1);
  b.asks = [{ price: '0.10', size: '0.03' }];
  assert.equal(quote(trial(), 1, b).reason, 'insufficient_executable_depth');
});
test('repeated signals prevented; total exposure <= 160 EUR', () => {
  let t = trial();
  for (let i = 1; i <= 4; i++) {
    const q = quote(t, i);
    assert.equal(q.status, 'paper_fill_estimate');
    t = applyDecision(t, signal(i), q);
  }
  const q5 = quote(t, 5);
  assert.equal(q5.reason, 'bankroll_or_exposure_cap');
  assert.ok(t.positions.reduce((n, p) => n + p.totalPaidUsd, 0) <= MAX_EXPOSURE_EUR * 1.1 + 1e-6);
  assert.equal(quote(t, 1).reason, 'duplicate_signal');
  assert.throws(() => applyDecision(t, signal(1), quote(t, 1)), /déjà/);
});
test('only documented realized settlement is counted as realized PnL', () => {
  let t = trial();
  t = applyDecision(t, signal(1), quote(t, 1));
  assert.throws(
    () =>
      settlePaperPosition(t, { signalId: 'alert-1', payout: 1, resolvedAt: now, proofUrl: 'fake' }),
    /documenté/,
  );
  t = settlePaperPosition(t, {
    signalId: 'alert-1',
    payout: 0.5,
    resolvedAt: '2026-11-18T12:00:00Z',
    proofUrl: 'https://polymarket.com/event/test',
  });
  const r = trialReport(t);
  assert.equal(r.settledPositions, 1);
  assert.equal(r.openPositions, 0);
  assert.equal(
    r.realizedPnlUsd,
    Math.round((t.positions[0].shares * 0.5 - t.positions[0].totalPaidUsd) * 1e8) / 1e8,
  );
  assert.equal(r.totalPnl, null); // FX final not converted or reported as EUR
});

test('flip exit requires an executable bid and records only closed profit', () => {
  let t = trial();
  t = applyDecision(t, signal(1), quote(t, 1));
  const exitBook = {
    ...book(1),
    receivedAt: '2026-11-16T12:01:03Z',
    timestampIso: '2026-11-16T12:01:02Z',
    bids: [{ price: '0.48', size: '1000' }],
  };
  const exit = assessSell({
    trial: t,
    signalId: 'alert-1',
    book: exitBook,
    feeRate: 0.02,
    feeSource,
    now: '2026-11-16T12:01:04Z',
  });
  assert.equal(exit.status, 'paper_exit_estimate');
  assert.ok(exit.realizedPnlUsd > 0);
  t = applySell(t, exit);
  assert.equal(trialReport(t).exitedPositions, 1);
  assert.equal(trialReport(t).openPositions, 0);
  assert.equal(trialReport(t).realizedPnlUsd, exit.realizedPnlUsd);
});
test('illiquid market without complete exit depth remains open, no fake gain', () => {
  let t = trial();
  t = applyDecision(t, signal(1), quote(t, 1));
  const b = {
    ...book(1),
    receivedAt: '2026-11-16T12:01:03Z',
    timestampIso: '2026-11-16T12:01:02Z',
    bids: [{ price: '0.48', size: '1' }],
  };
  const x = assessSell({
    trial: t,
    signalId: 'alert-1',
    book: b,
    feeRate: 0.02,
    feeSource,
    now: '2026-11-16T12:01:04Z',
  });
  assert.equal(x.reason, 'insufficient_exit_depth');
  assert.throws(() => applySell(t, x));
});

test('maximum entry price applies to every depth level even when best ask is cheap', () => {
  const b = book(1);
  b.asks = [
    { price: '0.90', size: '1000' },
    { price: '0.20', size: '10' },
  ];
  const q = assessBuy({
    trial: trial(),
    signal: { ...signal(1), scenarioPayout: 1 },
    book: b,
    feeRate: 0.02,
    feeSource,
    now,
    maxPrice: 0.35,
  });
  assert.equal(q.status, 'paper_fill_estimate');
  assert.equal(q.shares, 10);
  assert.equal(q.grossUsd, 2);
  assert.equal(q.fills.length, 1);
  assert.ok(q.fills.every((f) => f.price <= 0.35));
  b.asks[1].size = '1';
  assert.equal(
    assessBuy({
      trial: trial(),
      signal: signal(1),
      book: b,
      feeRate: 0.02,
      feeSource,
      now,
      maxPrice: 0.35,
    }).reason,
    'insufficient_executable_depth',
  );
});

test('weather fees require fresh observed parameters and follow rate exponent five-decimal precision', () => {
  const args = {
    trial: trial(),
    signal: signal(1),
    book: { ...book(1), minimumOrderNotional: 1 },
    feeSource,
    now,
    requireVerifiedFees: true,
    feesEnabled: true,
    feeSchedule: { rate: 0.05, exponent: 2, takerOnly: true },
    feeReceivedAt: '2026-11-16T12:00:03Z',
  };
  const q = assessBuy(args);
  assert.equal(q.status, 'paper_fill_estimate');
  assert.equal(q.feeExponent, 2);
  assert.equal(q.fills[0].feeUsd, marketFee(q.fills[0].shares, 0.2, 0.05, 2));
  assert.equal(marketFee(3.33, 0.31, 0.05, 2), 0.00762);
  assert.equal(assessBuy({ ...args, feesEnabled: false, feeSchedule: undefined }).feeUsd, 0);
  for (const bad of [
    { feeSchedule: undefined },
    { feeSchedule: { rate: null, exponent: 2, takerOnly: true } },
    { feeSchedule: { rate: 0.05, exponent: 2, takerOnly: false } },
    { feeSchedule: { rate: false, exponent: 2, takerOnly: true } },
    { feeReceivedAt: '2026-11-16T13:00:00Z' },
    { feeReceivedAt: '2026-11-16T10:00:00Z' },
  ])
    assert.equal(assessBuy({ ...args, ...bad }).reason, 'fee_not_verified');
  assert.equal(
    assessBuy({ ...args, book: { ...args.book, timestampIso: '2026-11-16T12:00:04.001Z' } }).reason,
    'stale_or_pre_signal_orderbook',
  );
});

test('provider notional minimum is USD gross and ambiguous minimum units refuse weather fills', () => {
  const args = {
    trial: trial(),
    signal: signal(1),
    book: { ...book(1), asks: [{ price: '0.2', size: '6' }] },
    feeSource,
    now,
    requireVerifiedFees: true,
    feesEnabled: false,
    feeReceivedAt: '2026-11-16T12:00:03Z',
  };
  assert.equal(assessBuy(args).reason, 'minimum_order_size_not_verified');
  assert.equal(
    assessBuy({ ...args, book: { ...args.book, minimumOrderNotional: 5 } }).reason,
    'insufficient_executable_depth',
  );
  assert.equal(
    assessBuy({ ...args, book: { ...args.book, min_order_size: 5, minOrderUnit: 'shares' } })
      .status,
    'paper_fill_estimate',
  );
});
