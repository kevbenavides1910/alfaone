import type { PrismaClient } from '@prisma/client';

// Transaction callbacks keep the write and its immutable event in one commit.
type Database = PrismaClient | any;
export class ComplaintError extends Error {
  constructor(public code: 'BAD_REQUEST' | 'NOT_FOUND' | 'CONFLICT', message: string) { super(message); }
}
const invalid = (message: string): never => { throw new ComplaintError('BAD_REQUEST', message); };
const date = (value: unknown): Date => {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T/.test(value) || !Number.isFinite(Date.parse(value))) invalid('Fecha ISO con zona horaria requerida');
  return new Date(value as string);
};
const text = (value: unknown, label: string): string => {
  if (typeof value !== 'string' || !value.trim()) invalid(`${label} obligatorio`);
  return (value as string).trim();
};
const classifications = ['PENDING_REVIEW','ACCEPTED','NOT_COMPLAINT','DUPLICATE'];
const states = ['RECIBIDA','ASIGNADA','EN_INVESTIGACION','RESPUESTA_PENDIENTE','RESPONDIDA','EN_VERIFICACION','CERRADA','DESESTIMADA'];
const next: Record<string,string[]> = {
  RECIBIDA:['ASIGNADA','EN_INVESTIGACION','DESESTIMADA'],
  ASIGNADA:['EN_INVESTIGACION','RESPUESTA_PENDIENTE','DESESTIMADA'],
  EN_INVESTIGACION:['RESPUESTA_PENDIENTE','RESPONDIDA','DESESTIMADA'],
  RESPUESTA_PENDIENTE:['RESPONDIDA','EN_INVESTIGACION'],
  RESPONDIDA:['EN_VERIFICACION','EN_INVESTIGACION'],
  EN_VERIFICACION:['CERRADA','EN_INVESTIGACION'],
  CERRADA:['EN_INVESTIGACION'], DESESTIMADA:['EN_INVESTIGACION'],
};
const yearCR = (d: Date) => Number(new Intl.DateTimeFormat('en-US',{timeZone:'America/Costa_Rica',year:'numeric'}).format(d));
const dayCR = (d: Date) => new Intl.DateTimeFormat('en-CA',{timeZone:'America/Costa_Rica',year:'numeric',month:'2-digit',day:'2-digit'}).format(d);

export async function createIntake(db: Database, input: any, actorId: string) {
  const source = text(input.source,'Origen');
  if (!['MANUAL','EMAIL'].includes(source)) invalid('Origen inválido');
  const receivedAt = date(input.receivedAt);
  const description = text(input.description,'Descripción');
  const mailbox = source === 'EMAIL' ? text(input.mailbox,'Buzón') : null;
  const internetMessageId = input.internetMessageId ? text(input.internetMessageId,'Message-ID') : null;
  const graphMessageId = input.graphMessageId ? text(input.graphMessageId,'Graph-ID') : null;
  if (source === 'EMAIL' && !internetMessageId && !graphMessageId) invalid('Identificador de correo requerido');
  try {
    return await db.$transaction(async (tx: any) => {
    if (mailbox) {
      const where = {mailbox, ...(internetMessageId ? {internetMessageId} : {graphMessageId})};
      const existing = await tx.complaintIntake.findFirst({where});
      if (existing) return existing;
    }
    const row = await tx.complaintIntake.create({data:{source,receivedAt,description,mailbox,internetMessageId,graphMessageId,conversationId:input.conversationId ?? null,mimeHash:input.mimeHash ?? null, detectedAt:new Date(),createdById:actorId}});
    await tx.complaintEvent.create({data:{intakeId:row.id,actorId,field:'classification',previousValue:null,newValue:'PENDING_REVIEW',note:'Recepción'}});
    return row;
    });
  } catch (e: any) {
    // Re-read only after the failed transaction has rolled back.
    if (e?.code === 'P2002' && mailbox) {
      const row = await db.complaintIntake.findFirst({where:{mailbox,...(internetMessageId ? {internetMessageId} : {graphMessageId})}});
      if (row) return row;
    }
    throw e;
  }
}

export async function classifyIntake(db: Database,id: string,input: any,actorId: string) {
  if (!classifications.includes(input.classification) || input.classification === 'PENDING_REVIEW') invalid('Clasificación inválida');
  const reason = input.reason ? text(input.reason,'Motivo') : null;
  if (['DUPLICATE','NOT_COMPLAINT'].includes(input.classification) && !reason) invalid('Motivo obligatorio');
  return db.$transaction(async (tx: any) => {
    const row=await tx.complaintIntake.findUnique({where:{id}});
    if (!row) throw new ComplaintError('NOT_FOUND','Aviso no encontrado');
    if (row.classification === 'ACCEPTED' && input.classification !== 'ACCEPTED') throw new ComplaintError('CONFLICT','Aviso validado no se descarta');
    if (row.classification === input.classification) return row;
    const updated=await tx.complaintIntake.update({where:{id},data:{classification:input.classification,classificationReason:reason,classifiedById:actorId,classifiedAt:new Date()}});
    await tx.complaintEvent.create({data:{intakeId:id,actorId,field:'classification',previousValue:row.classification,newValue:input.classification,note:reason}});
    return updated;
  });
}

export async function createCase(db: Database,input: any,actorId: string) {
  const intakeId=text(input.intakeId,'Aviso'); const type=text(input.type,'Tipo');
  if (!['QUEJA','RECLAMO'].includes(type)) invalid('Tipo inválido');
  const clientName=text(input.clientName,'Cliente');
  return db.$transaction(async (tx: any) => {
    const intake=await tx.complaintIntake.findUnique({where:{id:intakeId}});
    if (!intake) throw new ComplaintError('NOT_FOUND','Aviso no encontrado');
    if (!['PENDING_REVIEW','ACCEPTED'].includes(intake.classification)) throw new ComplaintError('CONFLICT','Aviso descartado');
    // A validated intake cannot create a second case; explicit association is separate.
    const existing=await tx.complaintCaseIntake.findFirst?.({where:{intakeId}});
    if (existing) throw new ComplaintError('CONFLICT','Aviso ya vinculado a un caso');
    const year=yearCR(intake.receivedAt);
    const sequence=await tx.complaintSequence.upsert({where:{year},create:{year,sequence:1},update:{sequence:{increment:1}}});
    const code=`QR-${String(sequence.sequence).padStart(2,'0')}-${year}`;
    const row=await tx.complaintCase.create({data:{code,year,sequence:sequence.sequence,type,clientName,contact:input.contact ?? null,area:input.area ?? null,description:input.description ?? intake.description,receivedAt:intake.receivedAt,status:'RECIBIDA',registeredAt:new Date(),ownerId:input.ownerId ?? null,createdById:actorId,lastMeaningfulActionAt:new Date()}});
    await tx.complaintCaseIntake.create({data:{caseId:row.id,intakeId}});
    if (intake.classification !== 'ACCEPTED') {
      await tx.complaintIntake.update({where:{id:intakeId},data:{classification:'ACCEPTED',classifiedById:actorId,classifiedAt:new Date()}});
      await tx.complaintEvent.create({data:{intakeId,caseId:row.id,actorId,field:'classification',previousValue:intake.classification,newValue:'ACCEPTED'}});
    }
    await tx.complaintEvent.create({data:{caseId:row.id,actorId,field:'status',previousValue:null,newValue:'RECIBIDA',note:'Registro de caso'}});
    return row;
  });
}

export async function changeCase(db: Database,id: string,input: any,actorId: string) {
  const allowed=['status','ownerId','externalReplyAt','reason','result'];
  if (Object.keys(input).some(k=>!allowed.includes(k))) invalid('Campo no editable');
  return db.$transaction(async (tx: any) => {
    const row=await tx.complaintCase.findUnique({where:{id}});
    if (!row) throw new ComplaintError('NOT_FOUND','Caso no encontrado');
    const data: any={}; const changes: {field:string;before:string|null;after:string|null}[]=[];
    if (input.status !== undefined && input.status !== row.status) {
      if (!states.includes(input.status) || !next[row.status]?.includes(input.status)) invalid('Transición inválida');
      if (input.status === 'RESPONDIDA' && !row.lastExternalReplyAt && !input.externalReplyAt) invalid('Respuesta externa comprobada requerida');
      if (['CERRADA','DESESTIMADA'].includes(input.status) && !input.reason?.trim()) invalid('Cierre/desestimación requiere motivo');
      if (['CERRADA','DESESTIMADA'].includes(input.status) && !row.lastExternalReplyAt && !input.externalReplyAt) invalid('Requiere comunicación externa comprobada');
      data.status=input.status;
      data.closedAt=['CERRADA','DESESTIMADA'].includes(input.status) ? new Date() : null;
      changes.push({field:'status',before:row.status,after:input.status});
    }
    if (input.ownerId !== undefined && input.ownerId !== row.ownerId) {
      data.ownerId=input.ownerId === null ? null : text(input.ownerId,'Responsable');
      changes.push({field:'ownerId',before:row.ownerId,after:data.ownerId});
    }
    if (input.externalReplyAt !== undefined) {
      const reply=date(input.externalReplyAt);
      if (reply < row.receivedAt || reply > new Date()) invalid('Fecha de respuesta fuera de rango');
      data.lastExternalReplyAt=reply;
      changes.push({field:'lastExternalReplyAt',before:row.lastExternalReplyAt?.toISOString() ?? null,after:reply.toISOString()});
    }
    if (input.result !== undefined && input.result !== row.result) {
      data.result=input.result === null ? null : text(input.result,'Resultado');
      changes.push({field:'result',before:row.result ?? null,after:data.result});
    }
    if (!changes.length) return row;
    data.lastMeaningfulActionAt=new Date();
    const updated=await tx.complaintCase.update({where:{id},data});
    for (const c of changes) await tx.complaintEvent.create({data:{caseId:id,actorId,field:c.field,previousValue:c.before,newValue:c.after,note:input.reason ?? null}});
    return updated;
  });
}

export async function dailySummary(db: Database, day: string, now=new Date()) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || Number.isNaN(Date.parse(day))) invalid('Fecha YYYY-MM-DD inválida');
  const [intakes,cases,cursors]=await Promise.all([db.complaintIntake.findMany({select:{receivedAt:true,classification:true}}),db.complaintCase.findMany({select:{receivedAt:true,registeredAt:true,status:true,closedAt:true,lastExternalReplyAt:true}}),db.complaintSyncCursor.findMany({select:{mailbox:true,lastSuccessAt:true,lastError:true}})]);
  const failures=cursors.filter((c:any)=>c.lastError || !c.lastSuccessAt || dayCR(c.lastSuccessAt)<day).map((c:any)=>`${c.mailbox}: ${c.lastError || 'sin sincronización confirmada para el día'}`);
  const syncError= !cursors.length ? 'Sin buzones con sincronización configurada; cobertura de correo no confirmada' : failures.length ? failures.join('; ') : null;
  const open=cases.filter((c:any)=>!['CERRADA','DESESTIMADA'].includes(c.status));
  return {day,asOf:now.toISOString(),syncError,received:intakes.filter((i:any)=>dayCR(i.receivedAt)===day).length,
    pendingReview:intakes.filter((i:any)=>i.classification==='PENDING_REVIEW').length,
    registered:cases.filter((c:any)=>dayCR(c.registeredAt)===day).length,
    open:open.length,withoutExternalReply:open.filter((c:any)=>!c.lastExternalReplyAt).length,
    oldestOpenAt:open.length ? new Date(Math.min(...open.map((c:any)=>+c.receivedAt))).toISOString():null,
    closed:cases.filter((c:any)=>c.closedAt && dayCR(c.closedAt)===day).length};
}

export async function listIntake(db: Database, classification?: string) {
  if (classification && !classifications.includes(classification)) invalid('Clasificación inválida');
  return db.complaintIntake.findMany({where:classification?{classification}:{},orderBy:{receivedAt:'desc'},take:100});
}
export async function listCases(db: Database, ownerId?: string, status?: string, isAdmin=false) {
  if (status && !states.includes(status)) invalid('Estado inválido');
  if (!isAdmin && !ownerId) invalid('Identidad del usuario requerida');
  return db.complaintCase.findMany({where:{...(ownerId?{ownerId}:{}),...(status?{status}:{})},orderBy:{receivedAt:'desc'},take:100});
}
export async function getCase(db: Database,id: string) {
  return db.complaintCase.findUnique({
    where:{id},
    include:{
      events:{orderBy:{occurredAt:'asc'}},
      intakes:{include:{intake:true}},
      messages:{
        orderBy:{receivedAt:'asc'},
        select:{
          id:true,
          sender:true,
          recipients:true,
          subject:true,
          direction:true,
          receivedAt:true,
          bodyPreview:true,
          mimePath:true,
          mimeHash:true,
        },
      },
    },
  });
}
