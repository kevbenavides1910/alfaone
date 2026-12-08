import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PrismaClient } from '@prisma/client';
import { createCase, createIntake, getCase, listCases } from './case-service';

const db = new PrismaClient();
test('disposable PostgreSQL: concurrent QR allocation and visibility of unassigned case', async () => {
  try {
    // FK createdById → users; empty migrate DB has no seed users.
    await db.user.upsert({
      where: { id: 'test-user' },
      create: { id: 'test-user', name: 'Quejas Test', email: 'quejas-test@example.com' },
      update: {},
    });
    const baseline = await db.complaintCase.count();
    const now = '2026-12-08T12:00:00.000Z';
    const intake = await Promise.all(Array.from({ length: 6 }, (_, n) => createIntake(db,
      { source: 'MANUAL', receivedAt: now, description: `Concurrency ${n}` }, 'test-user')));
    const rows = await Promise.all(intake.map((item, n) => createCase(db,
      { intakeId: item.id, type: 'QUEJA', clientName: `Cliente ${n}` }, 'test-user')));
    assert.equal(new Set(rows.map(row => row.code)).size, 6);
    assert.equal(new Set(rows.map(row => row.sequence)).size, 6);
    assert.equal((await getCase(db, rows[0].id))?.events.length, 2);
    assert.deepEqual(await listCases(db, 'test-user', undefined, false), []);
    assert.equal((await listCases(db, undefined, undefined, true)).length, baseline + 6);
  } finally { await db.$disconnect(); }
});