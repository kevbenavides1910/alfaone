import { NextRequest } from 'next/server';
import { withPermission } from '@/lib/permissions/middleware';
import { prisma } from '@/modules/core/db/prisma';
import { ok } from '@/lib/api/response';
import { complaintResponse } from '@/modules/quejas/services/api-error';
import { dailySummary } from '@/modules/quejas/services/case-service';

export const GET=withPermission(async (req:NextRequest) => {
  try {
    const today=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Costa_Rica',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
    return ok(await dailySummary(prisma,new URL(req.url).searchParams.get('day') ?? today));
  } catch(e) {return complaintResponse(e);}
},'quejas.reportes','view');
