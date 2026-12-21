import { createTrial } from './src/paper-engine.mjs';
import { Notebook } from './src/notebook.mjs';
// All figures are fabricated. No network access.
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

export const example = {
  trial: trial(),
  signal: signal(1),
  book: book(1),
  feeRate: 0.02,
  feeSource,
  now,
};
if (import.meta.main) {
  const db = new Notebook();
  try {
    db.capture('match', example);
    db.note('match', 'What changes if the assumed payout drops?');
    console.table(
      [0.5, 0.1].map((payout) => {
        const { assessment, report } = db.inspect('match', payout);
        return {
          payout,
          status: assessment.status,
          reason: assessment.reason,
          simulatedFills: report.paperFills,
        };
      }),
    );
  } finally {
    db.close();
  }
}
