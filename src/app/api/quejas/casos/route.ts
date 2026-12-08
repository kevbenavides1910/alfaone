import { NextRequest } from 'next/server';
import { withPermission } from '@/lib/permissions/middleware';
import { prisma } from '@/modules/core/db/prisma';
import { hasPermission } from '@/lib/permissions/check';
import { ok, created, badRequest, forbidden } from '@/lib/api/response';
import { complaintResponse } from '@/modules/quejas/services/api-error';
import { createCase, listCases } from '@/modules/quejas/services/case-service';

export const GET = withPermission(async (req:NextRequest,{session}) => {
  try {
    const q=new URL(req.url).searchParams;
    // Ordinary users only see their own cases; admin may query all or filter owner.
    const all=hasPermission(session,'quejas.admin','admin');
    return ok(await listCases(prisma,all ? q.get('ownerId') ?? undefined : session.user?.id,q.get('status') ?? undefined,all));
  } catch(e) {return complaintResponse(e);}
},'quejas.casos','view');

export const POST = withPermission(async (req:NextRequest,{session}) => {
  if (!session.user?.id) return badRequest('Sesión sin usuario');
  if (!hasPermission(session,'quejas.bandeja','edit')) return forbidden();
  try {
    const body=await req.json();
    if (!hasPermission(session,'quejas.admin','admin')) body.ownerId=session.user.id;
    return created(await createCase(prisma,body,session.user.id));
  }
  catch(e) {return complaintResponse(e);}
},'quejas.casos','edit');
