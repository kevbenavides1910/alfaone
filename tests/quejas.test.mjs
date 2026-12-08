import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const source = (path) => readFileSync(join(root, path), 'utf8');

test('antigüedad usa día civil de Costa Rica y no horas transcurridas', async () => {
  const { ageInCostaRicaDays } = await import('../src/components/quejas/model.ts');
  assert.equal(ageInCostaRicaDays('2026-12-08T05:50:00Z', new Date('2026-12-08T06:10:00Z')), 1);
  assert.equal(ageInCostaRicaDays('2026-12-08T06:10:00Z', new Date('2026-12-08T07:00:00Z')), 0);
  assert.equal(ageInCostaRicaDays('2026-12-09T06:10:00Z', new Date('2026-12-08T07:00:00Z')), 0);
});

test('los casos cerrados no se presentan como pendientes; recibidos sin respuesta sí', async () => {
  const { isOpenCase } = await import('../src/components/quejas/model.ts');
  assert.equal(isOpenCase('RECIBIDA'), true);
  assert.equal(isOpenCase('RESPONDIDA'), true);
  assert.equal(isOpenCase('CERRADA'), false);
  assert.equal(isOpenCase('DESESTIMADA'), false);
});

test('captación manual interpreta hora local del formulario como Costa Rica, no zona del navegador', async () => {
  const { costaRicaLocalToIso } = await import('../src/components/quejas/model.ts');
  assert.equal(costaRicaLocalToIso('2026-12-08T09:30'), '2026-12-08T15:30:00.000Z');
  assert.throws(() => costaRicaLocalToIso('2026-02-30T09:30'), /Fecha inválida/);
});

test('transiciones ofrecidas respetan el flujo del backend y la reapertura', async () => {
  const { nextStatuses } = await import('../src/components/quejas/model.ts');
  assert.deepEqual(nextStatuses('RECIBIDA'), ['ASIGNADA', 'EN_INVESTIGACION', 'DESESTIMADA']);
  assert.deepEqual(nextStatuses('CERRADA'), ['EN_INVESTIGACION']);
  assert.deepEqual(nextStatuses('EN_VERIFICACION'), ['CERRADA', 'EN_INVESTIGACION']);
});

test('API no confunde error de sincronización con bandeja vacía', async () => {
  const { quejasApi } = await import('../src/components/quejas/api.ts');
  const previous = globalThis.fetch;
  globalThis.fetch = async () => ({ ok: false, status: 503, json: async () => ({ error: 'Sincronización fallida' }) });
  try { await assert.rejects(quejasApi('resumen'), /Sincronización fallida/); }
  finally { globalThis.fetch = previous; }
});

test('API de quejas incluye sesión y payload explícito', async () => {
  const { quejasApi, patchBody } = await import('../src/components/quejas/api.ts');
  const previous = globalThis.fetch;
  let captured;
  globalThis.fetch = async (url, options) => {
    captured = { url, options };
    return { ok: true, json: async () => ({ data: { id: 'qr-1' } }) };
  };
  try {
    assert.deepEqual(await quejasApi('casos/qr-1', patchBody({ status: 'ASIGNADA', reason: 'Asignado' })), { id: 'qr-1' });
    assert.equal(captured.url, '/api/quejas/casos/qr-1');
    assert.equal(captured.options.credentials, 'same-origin');
    assert.equal(captured.options.method, 'PATCH');
    assert.equal(captured.options.headers['Content-Type'], 'application/json');
  } finally { globalThis.fetch = previous; }
});

test('seis entradas top-level quedan registradas y el detalle hereda permiso de casos', () => {
  const types = source('src/lib/modules/types.ts');
  const modules = source('src/lib/modules/registry.ts');
  const permissions = source('src/lib/permissions/registry.ts');
  const menu = source('src/lib/modules/home-menu.ts');
  const nav = source('src/lib/modules/navigation.ts');
  const sidebar = source('src/components/layout/Sidebar.tsx');
  const seed = source('prisma/seed-roles.ts');
  assert.match(types, /\| "quejas"/);
  assert.match(modules, /quejas: \{[\s\S]*?uiRoutePrefixes: \["\/quejas"\]/);
  for (const key of ['bandeja', 'casos', 'reportes', 'admin']) {
    assert.match(permissions, new RegExp(`      ${key}: \\{`));
    assert.match(seed, new RegExp(`"quejas\\.${key}"`));
  }
  assert.match(permissions, /casos: \{[\s\S]*?uiRoutes: \["\/quejas"\]/);
  assert.match(menu, /href: "\/quejas"/);
  assert.match(nav, /href: "\/quejas"/);
  assert.match(sidebar, /"\/quejas"/);
});

test('pantallas presentan captación, clasificación, cronología y error de sincronización', () => {
  const board = source('src/components/quejas/QuejasPageClient.tsx');
  const detail = source('src/components/quejas/QuejaDetailClient.tsx');
  for (const text of ['Bandeja', 'Registro manual', 'Clasificar', 'Recibido', 'antigüedad', 'sincronización', 'Respondidos hoy']) {
    assert.ok(board.includes(text), `Falta ${text}`);
  }
  for (const text of ['Cronología', 'nota', 'estado', 'recibidoAt']) {
    assert.ok(detail.toLowerCase().includes(text.toLowerCase()), `Falta ${text}`);
  }
  assert.match(source('src/app/(app)/quejas/page.tsx'), /getAppSession/);
  assert.match(source('src/app/(app)/quejas/[id]/page.tsx'), /getAppSession/);
});
