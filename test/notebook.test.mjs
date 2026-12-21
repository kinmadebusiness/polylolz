import test from 'node:test';
import assert from 'node:assert/strict';
import { Notebook } from '../src/notebook.mjs';
import { example } from '../demo.mjs';
test('alternate scenario retains observations and notes', () => {
  const db = new Notebook();
  try {
    db.capture('trial', example);
    db.note('trial', 'Check resolution wording');
    assert.throws(() => db.capture('trial', example));
    const low = db.inspect('trial', 0.1);
    assert.equal(low.report.paperFills, 0);
    const original = db.inspect('trial');
    assert.equal(original.report.paperFills, 1);
    assert.equal(original.signal.scenarioPayout, 0.5);
    assert.deepEqual(original.notes, low.notes);
    assert.equal(original.signal.detectedAt, low.signal.detectedAt);
  } finally {
    db.close();
  }
});
