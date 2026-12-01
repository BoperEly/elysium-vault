import { DatabaseSync } from 'node:sqlite';

export type LocalJobState = 'reserved' | 'submitted' | 'mined' | 'confirmed' | 'failed' | 'reorged' | 'review';
export type Witness = {
  hash: string; nonce: string; sender: string; intent: string;
  receipt?: { block: number; blockHash: string; success: boolean };
};
export type Job = {
  id: string; scope: string; sender: string; nonce: string; intent: string; state: LocalJobState;
  hash: string | null; block: number | null; blockHash: string | null;
};
export interface Observation {
  head: number;
  pendingNonce: string;
  canonicalBlockHash: string | null;
  transaction?: Witness;
}
export const settlementDepth = 3;

// The journal records disposable local jobs. The Worker does not import it or open a signer.
export class LocalJournal {
  private readonly db: DatabaseSync;

  constructor(path: string) {
    this.db = new DatabaseSync(path);
    this.db.exec(`
      PRAGMA busy_timeout=5000;
      CREATE TABLE IF NOT EXISTS execution_jobs (
        id TEXT PRIMARY KEY, scope TEXT NOT NULL, sender TEXT NOT NULL, nonce TEXT NOT NULL, intent TEXT NOT NULL,
        state TEXT NOT NULL, hash TEXT, block INTEGER, blockHash TEXT,
        UNIQUE(scope,sender,nonce)
      );
    `);
  }

  close() { this.db.close(); }

  get(id: string): Job | undefined {
    return this.db.prepare('SELECT * FROM execution_jobs WHERE id=?').get(id) as Job | undefined;
  }

  reserve(scope: string, id: string, sender: string, pendingNonce: bigint, intent: string) {
    if (!scope || !id || !sender || !intent || pendingNonce < 0n) throw Error('Invalid reservation');
    sender = sender.toLowerCase();
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const existing = this.get(id);
      if (existing) {
        if (existing.scope !== scope || existing.intent !== intent || existing.sender !== sender) throw Error('Job ID collision');
        this.db.exec('COMMIT');
        return { job: existing, newReservation: false };
      }
      const unresolved = this.db.prepare(`SELECT 1 FROM execution_jobs WHERE scope=? AND sender=?
        AND state IN ('reserved','submitted','mined','reorged','review')`).get(scope, sender);
      if (unresolved) throw Error('Signer has an unresolved local job');
      this.db.prepare(`INSERT INTO execution_jobs VALUES (?,?,?,?,?,'reserved',NULL,NULL,NULL)`)
        .run(id, scope, sender, String(pendingNonce), intent);
      const job = this.get(id)!;
      this.db.exec('COMMIT');
      return { job, newReservation: true };
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }

  submitted(id: string, hash: string) {
    if (!/^0x[0-9a-f]{64}$/i.test(hash)) throw Error('Invalid transaction hash');
    const updated = this.db.prepare("UPDATE execution_jobs SET state='submitted',hash=? WHERE id=? AND state='reserved'").run(hash, id);
    if (Number(updated.changes) !== 1) throw Error('Changed reservation');
  }

  reconcile(id: string, observation: Observation): Job {
    const job = this.get(id);
    if (!job) throw Error('Unknown job');
    if (!Number.isSafeInteger(observation.head) || observation.head < 0 || BigInt(observation.pendingNonce) < 0n) {
      throw Error('Invalid chain observation');
    }
    const witness = observation.transaction;
    let next = job;
    const priorOrphaned = job.blockHash && job.blockHash !== observation.canonicalBlockHash;
    if (priorOrphaned) next = { ...job, state: 'reorged', block: null, blockHash: null };

    if (witness) {
      if (!/^0x[0-9a-f]{64}$/i.test(witness.hash) || witness.sender.toLowerCase() !== job.sender ||
        witness.nonce !== job.nonce) throw Error('Unrelated transaction witness');
      if (witness.intent !== job.intent) next = { ...next, hash: witness.hash, state: 'review', block: null, blockHash: null };
      else if (witness.receipt && witness.receipt.blockHash === observation.canonicalBlockHash
        && witness.receipt.block >= 0 && witness.receipt.block <= observation.head) {
        const receipt = witness.receipt;
        const deep = observation.head - receipt.block + 1 >= settlementDepth;
        next = { ...next, hash: witness.hash, block:receipt.block, blockHash:receipt.blockHash,
          state: deep ? (receipt.success ? 'confirmed' : 'failed') : 'mined' };
      } else if (!priorOrphaned && next.block === null && !witness.receipt) {
        next = { ...next, hash: witness.hash, state: 'submitted' };
      }
    } else if (!priorOrphaned && next.block === null && BigInt(observation.pendingNonce) > BigInt(job.nonce)) {
      next = { ...next, state: 'review' };
    }
    if (next === job) return job;
    const result = this.db.prepare(`UPDATE execution_jobs SET state=?,hash=?,block=?,blockHash=? WHERE id=?
      AND state=? AND hash IS ? AND block IS ? AND blockHash IS ?`).run(next.state,next.hash,next.block,next.blockHash,
      id,job.state,job.hash,job.block,job.blockHash);
    if (Number(result.changes) !== 1) throw Error('Concurrent reconciliation');
    return this.get(id)!;
  }
}
