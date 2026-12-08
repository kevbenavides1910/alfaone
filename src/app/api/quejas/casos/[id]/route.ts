import { NextRequest } from 'next/server';
import { withPermission } from '@/lib/permissions/middleware';
import { hasPermission } from '@/lib/permissions/check';
import { prisma } from '@/modules/core/db/prisma';
import { ok, notFound, forbidden, badRequest } from '@/lib/api/response';
import { complaintResponse } from '@/modules/quejas/services/api-error';
import { getCase, changeCase } from '@/modules/quejas/services/case-service';

type Ctx={params:Promise<{id:string}>};
export const GET = withPermission(async (_req:NextRequest,{session,params}) => {
  try {
    const row=await getCase(prisma,params.id);
    if (!row) return notFound('Caso no encontrado');
    if (!hasPermission(session,'quejas.admin','admin') && row.ownerId !== session.user?.id) return forbidden();
    return ok(row);
  } catch(e) { return complaintResponse(e); }
},'quejas.casos','view') as (req:NextRequest,ctx:Ctx)=>Promise<Response>;

export const PATCH = withPermission(async (req:NextRequest,{session,params}) => {
  if (!session.user?.id) return badRequest('Sesión sin usuario');
  try {
    const row=await prisma.complaintCase.findUnique({where:{id:params.id}});
    if (!row) return notFound('Caso no encontrado');
    if (!hasPermission(session,'quejas.admin','admin') && row.ownerId !== session.user.id) return forbidden();
    const body=await req.json();
    if ('ownerId' in body && !hasPermission(session,'quejas.admin','admin')) return forbidden();
    return ok(await changeCase(prisma,params.id,body,session.user.id));
  } catch(e) { return complaintResponse(e); }
},'quejas.casos','edit') as (req:NextRequest,ctx:Ctx)=>Promise<Response>;
