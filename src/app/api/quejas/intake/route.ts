import { NextRequest } from 'next/server';
import { withPermission } from '@/lib/permissions/middleware';
import { prisma } from '@/modules/core/db/prisma';
import { ok, created, badRequest } from '@/lib/api/response';
import { complaintResponse } from '@/modules/quejas/services/api-error';
import { createIntake, listIntake } from '@/modules/quejas/services/case-service';

export const GET = withPermission(async (req:NextRequest) => {
  try { return ok(await listIntake(prisma,new URL(req.url).searchParams.get('classification') ?? undefined)); }
  catch(e) { return complaintResponse(e); }
}, 'quejas.bandeja', 'view');

export const POST = withPermission(async (req:NextRequest, {session}) => {
  if (!session.user?.id) return badRequest('Sesión sin usuario');
  try {
    const body=await req.json();
    if (body.source !== 'MANUAL') return badRequest('El correo se ingresa solo mediante sincronización autorizada');
    return created(await createIntake(prisma,body,session.user.id));
  }
  catch(e) { return complaintResponse(e); }
}, 'quejas.bandeja', 'edit');
