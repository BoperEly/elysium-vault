import { mkdtempSync, rmdirSync, unlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { LocalJournal, type Witness } from '../executor/src/journal';

const sender = 'sender';
const initial = '0x' + '12'.repeat(32);
const replacement = '0x' + '34'.repeat(32);
const intent = 'self-transfer';
const makeWitness = (hash: string, success = true): Witness => ({ hash, nonce:'7', sender, intent,
  receipt:{block:101,blockHash:'canonical',success} });

it('preserves idempotency and exclusive signer work across database connections and restarts', () => {
  const root = mkdtempSync(join(tmpdir(),'elysium-journal-'));
  const path = join(root,'jobs.sqlite');
  const first = new LocalJournal(path);
  const second = new LocalJournal(path);
  try {
    expect(first.reserve('local','job',sender,7n,intent).newReservation).toBe(true);
    expect(second.reserve('local','job',sender,7n,intent).newReservation).toBe(false);
    expect(()=>second.reserve('local','other',sender,8n,intent)).toThrow();
    first.submitted('job',initial);
    expect(second.get('job')?.hash).toBe(initial);
  } finally { first.close(); second.close(); }
  const reopened = new LocalJournal(path);
  try { expect(reopened.get('job')?.state).toBe('submitted'); }
  finally { reopened.close(); unlinkSync(path); rmdirSync(root); }
});

it('recognizes a replacement, waits for confirmation, and stops on an orphaned receipt', () => {
  const db=new LocalJournal(':memory:');
  try {
    db.reserve('local','job',sender,7n,intent);
    db.submitted('job',initial);
    const transaction=makeWitness(replacement);
    expect(db.reconcile('job',{head:101,pendingNonce:'8',canonicalBlockHash:'canonical',transaction})).toMatchObject({state:'mined',hash:replacement});
    expect(db.reconcile('job',{head:103,pendingNonce:'8',canonicalBlockHash:'canonical',transaction}).state).toBe('confirmed');
    db.reserve('local','later',sender,8n,intent);
    expect(db.reconcile('job',{head:104,pendingNonce:'7',canonicalBlockHash:'other'}).state).toBe('reorged');
    expect(()=>db.reserve('local','another',sender,9n,intent)).toThrow();
  } finally {db.close();}
});

it('records reverted jobs and fails closed when a consumed nonce lacks a matching intent', () => {
  const db=new LocalJournal(':memory:');
  try {
    db.reserve('local','first',sender,7n,intent);
    expect(db.reconcile('first',{head:100,pendingNonce:'8',canonicalBlockHash:null}).state).toBe('review');
    const transaction=makeWitness(initial,false);
    expect(db.reconcile('first',{head:103,pendingNonce:'8',canonicalBlockHash:'canonical',transaction}).state).toBe('failed');
    db.reserve('local','new',sender,8n,intent);
    expect(()=>db.reconcile('new',{head:103,pendingNonce:'9',canonicalBlockHash:'canonical',transaction})).toThrow('Unrelated');
    expect(db.reconcile('new',{head:103,pendingNonce:'9',canonicalBlockHash:'canonical',
      transaction:{...transaction,nonce:'8',intent:'unrelated'}}).state).toBe('review');
  } finally {db.close();}
});
