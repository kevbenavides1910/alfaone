import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { listCases, dailySummary } from './case-service';

test('daily summary warns when no mailbox has a successful sync; never reports email coverage as zero', async () => {
  const db: any = {
    complaintIntake: { findMany: async () => [] },
    complaintCase: { findMany: async () => [] },
    complaintSyncCursor: { findMany: async () => [] },
  };
  const result = await dailySummary(db, '2026-12-08', new Date('2026-12-08T12:00:00Z'));
  assert.match(result.syncError ?? '', /sincronizaci[oó]n|buz[oó]n/i);
  assert.equal(result.received, 0);
});

test('daily summary surfaces mailbox sync errors', async () => {
  const db: any = {
    complaintIntake: { findMany: async () => [] },
    complaintCase: { findMany: async () => [] },
    complaintSyncCursor: { findMany: async () => [{ mailbox: 'oficial', lastError: 'Graph 503', lastSuccessAt: null }] },
  };
  const result = await dailySummary(db, '2026-12-08', new Date('2026-12-08T12:00:00Z'));
  assert.match(result.syncError ?? '', /Graph 503/);
});

const root = resolve(__dirname, '../../../..');
const source = (p: string) => readFileSync(resolve(root, p), 'utf8');

test('legacy SUPERVISOR does not inherit confidential Quejas keys without Calidad approval', () => {
  const seed = source('prisma/seed-roles.ts');
  const supervisor = seed.split('code: "SUPERVISOR"')[1]?.split('code: "COMPRAS"')[0];
  assert.ok(supervisor);
  assert.doesNotMatch(supervisor, /"quejas\./);
  assert.match(seed, /"quejas\.bandeja"/);
  assert.match(seed, /"quejas\.casos"/);
});

test('non-admin case list is scoped even when user id is missing', async () => {
  const calls: unknown[] = [];
  const db: any = { complaintCase: { findMany: async (args: unknown) => { calls.push(args); return []; } } };
  await assert.rejects(listCases(db, undefined, undefined, false), /identidad/i);
  assert.deepEqual(calls, []);
});

test('admin may list unassigned cases while ordinary user only lists assigned cases', async () => {
  const rows = [{ id: 'mine', ownerId: 'user-1' }, { id: 'unassigned', ownerId: null }];
  const db: any = { complaintCase: { findMany: async ({ where }: any) => rows.filter(row => !('ownerId' in where) || row.ownerId === where.ownerId) } };
  assert.deepEqual((await listCases(db, 'user-1', undefined, false)).map((x: any) => x.id), ['mine']);
  assert.deepEqual((await listCases(db, undefined, undefined, true)).map((x: any) => x.id), ['mine', 'unassigned']);
});

test('API contract uses required session identity on ordinary case list', () => {
  const route = source('src/app/api/quejas/casos/route.ts');
  assert.match(route, /session\.user\?\.id|session\.user\.id/);
  assert.match(route, /listCases\(prisma,[\s\S]*?,[\s\S]*?,\s*all\)/);
});
