import { DatabaseSync } from 'node:sqlite';
import { assessBuy, applyDecision, trialReport } from './paper-engine.mjs';

// Each follow-up reuses the same observed market, clock and fee assumptions.
export class Notebook {
  #db;
  constructor(path = ':memory:') {
    this.#db = new DatabaseSync(path);
    this.#db.exec(`PRAGMA foreign_keys=ON;
      CREATE TABLE IF NOT EXISTS snapshots(id TEXT PRIMARY KEY NOT NULL, evidence TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS notes(id INTEGER PRIMARY KEY, ref TEXT REFERENCES snapshots(id), note TEXT NOT NULL);`);
  }
  capture(id, evidence) {
    if (typeof id !== 'string' || !id.trim() || !evidence?.signal || !evidence.trial)
      throw Error('invalid_snapshot');
    this.#db.prepare('INSERT INTO snapshots VALUES (?,?)').run(id, JSON.stringify(evidence));
  }
  note(id, text) {
    if (typeof text !== 'string' || !text.trim()) throw Error('empty_note');
    this.#db.prepare('INSERT INTO notes(ref,note) VALUES (?,?)').run(id, text);
  }
  inspect(id, scenarioPayout) {
    const row = this.#db.prepare('SELECT evidence FROM snapshots WHERE id=?').get(id);
    if (!row) throw Error('unknown_snapshot');
    const evidence = JSON.parse(row.evidence);
    const signal = { ...evidence.signal };
    if (scenarioPayout !== undefined) signal.scenarioPayout = scenarioPayout;
    const assessment = assessBuy({ ...evidence, signal });
    const report = trialReport(applyDecision(evidence.trial, signal, assessment));
    const notes = this.#db
      .prepare('SELECT note FROM notes WHERE ref=? ORDER BY id')
      .all(id)
      .map((n) => n.note);
    return { signal, assessment, report, notes };
  }
  close() {
    this.#db.close();
  }
}
