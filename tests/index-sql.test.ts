import { readFileSync } from 'node:fs';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { expect, it } from 'vitest';
import { updateIndex, type Env } from '../apps/api/src/index';

const factory = '0x0000000000000000000000000000000000000001';
const owner = '0x0000000000000000000000000000000000000002';
const asset = '0x0000000000000000000000000000000000000003';
const vault = '0x0000000000000000000000000000000000000004';

it('keeps the newer finalized cursor when two workers race and rolls back orphaned rows after a reorg', async () => {
  const sql = new DatabaseSync(':memory:');
  sql.exec(readFileSync(new URL('../apps/api/migrations/0001_index.sql', import.meta.url), 'utf8'));
  type Database = NonNullable<Env['DB']>;
  type Statement = ReturnType<Database['prepare']>;
  const pending = new WeakMap<Statement, () => unknown>();
  const db: Database = {
    prepare(query) {
      const statement = sql.prepare(query);
      let params: SQLInputValue[] = [];
      const wrapped = {
        bind(...input: unknown[]) { params = input as SQLInputValue[]; return wrapped; },
        async first<T>() { return (statement.get(...params) as T) ?? null; },
        async all<T>() { return { results: statement.all(...params) as T[] }; },
        async run() { return statement.run(...params); },
      };
      pending.set(wrapped, () => statement.run(...params));
      return wrapped;
    },
    async batch(statements) {
      sql.exec('BEGIN');
      try {
        const changes = statements.map(statement => pending.get(statement)!());
        sql.exec('COMMIT');
        return changes;
      } catch (error) {
        sql.exec('ROLLBACK');
        throw error;
      }
    },
  };
  const env = { DB: db, INDEX_FACTORY: factory, INDEX_START: '10' };
  let release!: () => void;
  let reached!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  const arrived = new Promise<void>(resolve => { reached = resolve; });
  const client = (finalized: bigint, hash: string, include: string, delay = false) => ({
    getCode: async () => '0x1234',
    getBlock: async ({ blockNumber }: { blockNumber?: bigint }) => ({
      number: blockNumber ?? finalized, hash,
    }),
    getLogs: async ({ event }: { event?: unknown }) => {
      if (!event) return [];
      if (delay) { reached(); await gate; }
      return [{ args: { owner, asset, vault }, blockNumber: finalized, transactionHash: include, logIndex: 0, eventName: 'VaultCreated' }];
    },
  }) as unknown as Parameters<typeof updateIndex>[1];

  const older = updateIndex(env, client(15n, 'canon', 'older', true), 20n);
  await arrived;
  await updateIndex(env, client(20n, 'canon', 'newer'), 20n);
  release();
  await older;
  expect(sql.prepare('SELECT block,hash FROM checkpoint').get()).toEqual({ block: 20, hash: 'canon' });
  expect(sql.prepare('SELECT tx FROM indexed_events').all()).toEqual([{ tx: 'newer' }]);
  await updateIndex(env, client(21n, 'new-chain', 'replacement'), 21n);
  expect(sql.prepare('SELECT block,hash FROM checkpoint').get()).toEqual({ block: 21, hash: 'new-chain' });
  expect(sql.prepare('SELECT tx FROM indexed_events').all()).toEqual([{ tx: 'replacement' }]);
  sql.close();
});
