import { NextRequest } from 'next/server';
import { withPermission } from '@/lib/permissions/middleware';
import { prisma } from '@/modules/core/db/prisma';
import { ok, badRequest } from '@/lib/api/response';
import { complaintResponse } from '@/modules/quejas/services/api-error';
import { classifyIntake } from '@/modules/quejas/services/case-service';

type Ctx={params:Promise<{id:string}>};
export const PATCH = withPermission(async (req:NextRequest,{session,params}) => {
  if (!session.user?.id) return badRequest('Sesión sin usuario');
  try { return ok(await classifyIntake(prisma,params.id,await req.json(),session.user.id)); }
  catch(e) { return complaintResponse(e); }
},'quejas.bandeja','edit') as (req:NextRequest,ctx:Ctx)=>Promise<Response>;
