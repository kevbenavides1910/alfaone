import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createIntake, classifyIntake, createCase, changeCase, dailySummary } from './case-service';

function store() {
  const intake: any[] = [], cases: any[] = [], events: any[] = [], links: any[] = [];
  const counters = new Map<number, number>();
  const db: any = {
    $transaction: async (fn: any) => fn(db),
    complaintIntake: {
      findFirst: async ({where}: any) => intake.find(x => x.mailbox === where.mailbox && (where.internetMessageId ? x.internetMessageId === where.internetMessageId : x.graphMessageId === where.graphMessageId)) ?? null,
      findUnique: async ({where}: any) => intake.find(x => x.id === where.id) ?? null,
      create: async ({data}: any) => { const x = {id: `i${intake.length+1}`, classification:'PENDING_REVIEW', ...data}; intake.push(x); return x; },
      update: async ({where,data}: any) => Object.assign(intake.find(x=>x.id===where.id), data),
      findMany: async () => intake,
      count: async ({where}: any) => intake.filter(x => x.classification === where.classification).length,
    },
    complaintCase: {
      findUnique: async ({where}: any) => cases.find(x => x.id === where.id) ?? null,
      create: async ({data}: any) => { const x = {id:`c${cases.length+1}`, ...data}; cases.push(x); return x; },
      update: async ({where,data}: any) => Object.assign(cases.find(x=>x.id===where.id), data),
      findMany: async () => cases,
    },
    complaintSequence: { upsert: async ({where}: any) => { const n=(counters.get(where.year)??0)+1; counters.set(where.year,n); return {sequence:n}; } },
    complaintCaseIntake: {create: async ({data}: any) => { links.push(data); return data; }, findFirst: async ({where}: any) => links.find(x=>x.intakeId===where.intakeId) ?? null, findUnique: async ({where}: any) => links.find(x=>x.intakeId===where.intakeId_caseId.intakeId && x.caseId===where.intakeId_caseId.caseId) ?? null},
    complaintEvent: {create: async ({data}: any) => {events.push(data); return data;}},
    complaintMessage: {create: async ({data}: any) => data},
    complaintSyncCursor: {findMany: async () => []},
  };
  return {db,intake,cases,events,links};
}
const manual = {source:'MANUAL', receivedAt:'2026-12-07T12:00:00Z', description:'Aviso inicial'};

test('manual intake remains pending without automatically creating a case', async () => {
  const s=store(); const row=await createIntake(s.db,manual,'u1');
  assert.equal(row.classification,'PENDING_REVIEW'); assert.equal(s.cases.length,0);
});
test('same email is idempotent by mailbox and internet id', async () => {
  const s=store(); const input={source:'EMAIL',mailbox:'oficial',internetMessageId:'<a>',receivedAt:manual.receivedAt, description:'test'};
  const a=await createIntake(s.db,input,'u1'); const b=await createIntake(s.db,input,'u1');
  assert.equal(a.id,b.id); assert.equal(s.intake.length,1);
});
test('classification needs reason for duplicate and appends event', async () => {
  const s=store(); const i=await createIntake(s.db,manual,'u1');
  await assert.rejects(classifyIntake(s.db,i.id,{classification:'DUPLICATE'},'u1'));
  await classifyIntake(s.db,i.id,{classification:'DUPLICATE',reason:'mismo aviso'},'u1');
  assert.equal(s.events.at(-1).field,'classification'); assert.equal(s.events.at(-1).actorId,'u1');
});
test('two distinct accepted notices receive different QR and creation events', async () => {
  const s=store(); const a=await createIntake(s.db,manual,'u1'), b=await createIntake(s.db,manual,'u1');
  const c=await createCase(s.db,{intakeId:a.id,type:'QUEJA',clientName:'Cliente'},'u1');
  const d=await createCase(s.db,{intakeId:b.id,type:'RECLAMO',clientName:'Cliente'},'u1');
  assert.notEqual(c.code,d.code); assert.match(c.code,/^QR-01-2026$/);
  assert.equal(s.events.filter(x=>x.field==='status').length,2);
  assert.equal(s.links.length,2);
});
test('an intake cannot issue a second QR', async () => {
  const s=store(), i=await createIntake(s.db,manual,'u1');
  await createCase(s.db,{intakeId:i.id,type:'QUEJA',clientName:'Cliente'},'u1');
  await assert.rejects(createCase(s.db,{intakeId:i.id,type:'QUEJA',clientName:'Cliente'},'u1'), {code:'CONFLICT'});
  assert.equal(s.cases.length,1);
});

test('RESPONDIDA requires proof of external reply', async () => {
  const s=store(), i=await createIntake(s.db,manual,'u1');
  const c=await createCase(s.db,{intakeId:i.id,type:'QUEJA',clientName:'Cliente'},'u1');
  await changeCase(s.db,c.id,{status:'ASIGNADA'},'u1');
  await changeCase(s.db,c.id,{status:'EN_INVESTIGACION'},'u1');
  await assert.rejects(changeCase(s.db,c.id,{status:'RESPONDIDA'},'u1'),{code:'BAD_REQUEST'});
});

test('cannot close without justification and external reply; reopen logs change', async () => {
  const s=store(); const i=await createIntake(s.db,manual,'u1'); const c=await createCase(s.db,{intakeId:i.id,type:'QUEJA',clientName:'Cliente'},'u1');
  await assert.rejects(changeCase(s.db,c.id,{status:'CERRADA'},'u1'));
  await changeCase(s.db,c.id,{status:'ASIGNADA',ownerId:'u2'},'u1');
  await changeCase(s.db,c.id,{status:'EN_INVESTIGACION'},'u1');
  await changeCase(s.db,c.id,{status:'RESPONDIDA',externalReplyAt:'2026-12-07T13:00:00Z'},'u1');
  await changeCase(s.db,c.id,{status:'EN_VERIFICACION'},'u1');
  await changeCase(s.db,c.id,{status:'CERRADA',reason:'Verificado'},'u1');
  assert.ok(c.closedAt); await changeCase(s.db,c.id,{status:'EN_INVESTIGACION',reason:'Reapertura'},'u1');
  assert.equal(c.closedAt,null); assert.equal(s.events.at(-1).previousValue,'CERRADA');
});
test('daily summary uses Costa Rica calendar and counts pending without SLA', async () => {
  const s=store(); await createIntake(s.db,{...manual,receivedAt:'2026-12-08T05:59:00Z'},'u1');
  await createIntake(s.db,{...manual,receivedAt:'2026-12-08T06:01:00Z'},'u1');
  const result=await dailySummary(s.db,'2026-12-08',new Date('2026-12-08T12:00:00Z'));
  assert.equal(result.received,1); assert.equal(result.pendingReview,2); assert.equal('overdue' in result,false);
});
