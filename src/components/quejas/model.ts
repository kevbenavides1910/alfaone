export const CASE_STATUSES = [
  "RECIBIDA", "ASIGNADA", "EN_INVESTIGACION", "RESPUESTA_PENDIENTE",
  "RESPONDIDA", "EN_VERIFICACION", "CERRADA", "DESESTIMADA",
] as const;
export type CaseStatus = (typeof CASE_STATUSES)[number];
const TRANSITIONS: Record<CaseStatus, CaseStatus[]> = {
  RECIBIDA: ["ASIGNADA", "EN_INVESTIGACION", "DESESTIMADA"],
  ASIGNADA: ["EN_INVESTIGACION", "RESPUESTA_PENDIENTE", "DESESTIMADA"],
  EN_INVESTIGACION: ["RESPUESTA_PENDIENTE", "RESPONDIDA", "DESESTIMADA"],
  RESPUESTA_PENDIENTE: ["RESPONDIDA", "EN_INVESTIGACION"],
  RESPONDIDA: ["EN_VERIFICACION", "EN_INVESTIGACION"],
  EN_VERIFICACION: ["CERRADA", "EN_INVESTIGACION"],
  CERRADA: ["EN_INVESTIGACION"],
  DESESTIMADA: ["EN_INVESTIGACION"],
};
export function nextStatuses(status: CaseStatus): CaseStatus[] { return TRANSITIONS[status] ?? []; }
export type IntakeClassification = "PENDING_REVIEW" | "ACCEPTED" | "NOT_COMPLAINT" | "DUPLICATE";

const costaRicaDate = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Costa_Rica", year: "numeric", month: "2-digit", day: "2-digit",
});
function civilEpoch(value: Date): number {
  const parts = Object.fromEntries(costaRicaDate.formatToParts(value).map(({ type, value }) => [type, value]));
  return Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day));
}
/** Antigüedad en días calendario de Costa Rica, sin aplicar un SLA. */
export function ageInCostaRicaDays(receivedAt: string, now: Date = new Date()): number {
  const received = new Date(receivedAt);
  if (Number.isNaN(received.getTime())) return 0;
  return Math.max(0, Math.round((civilEpoch(now) - civilEpoch(received)) / 86_400_000));
}
export function costaRicaLocalToIso(value: string): string {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) throw new Error("Fecha inválida");
  // Costa Rica usa UTC−06:00; nunca tomar la zona del equipo del usuario.
  const date = new Date(`${value}:00-06:00`);
  if (Number.isNaN(date.getTime())) throw new Error("Fecha inválida");
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Costa_Rica", year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(date).map(({ type, value }) => [type, value]));
  const normalized = `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`;
  if (normalized !== value) throw new Error("Fecha inválida");
  return date.toISOString();
}
export function isOpenCase(status: CaseStatus): boolean {
  return status !== "CERRADA" && status !== "DESESTIMADA";
}

export type Intake = {
  id: string; source: string; mailbox?: string | null; subject?: string | null;
  sender?: string | null; description?: string | null; receivedAt: string;
  classification: IntakeClassification; classificationReason?: string | null;
  caseId?: string | null;
};
export type CaseEvent = {
  id: string; createdAt?: string; occurredAt?: string; actorName?: string | null;
  actorId?: string | null; type?: string; field?: string;
  fromStatus?: string | null; toStatus?: string | null;
  previousValue?: string | null; newValue?: string | null;
  note?: string | null; evidencePath?: string | null;
};
export type CaseMessage = {
  id: string; sender: string; recipients: string; subject?: string | null;
  direction: string; receivedAt: string; bodyPreview?: string | null;
  mimePath?: string | null; mimeHash?: string | null;
};
export type ComplaintCase = {
  id: string; code?: string | null; type: string; status: CaseStatus;
  clientName?: string | null; description: string; receivedAt: string;
  registeredAt?: string | null; ownerName?: string | null; ownerId?: string | null;
  lastExternalReplyAt?: string | null; closedAt?: string | null; result?: string | null;
  events?: CaseEvent[]; intakes?: Intake[]; messages?: CaseMessage[];
};
/** Semáforo informativo de antigüedad (días CR): verde ≤15, ámbar 16–30, rojo >30. */
export function ageTrafficLight(days: number): "green" | "amber" | "red" {
  if (days <= 15) return "green";
  if (days <= 30) return "amber";
  return "red";
}
export function fileNameFromPath(path: string | null | undefined): string | null {
  if (!path?.trim()) return null;
  const normalized = path.replace(/\\/g, "/");
  const name = normalized.split("/").filter(Boolean).pop();
  return name || null;
}
export const STATUS_LABEL: Record<CaseStatus, string> = {
  RECIBIDA: "Recibida", ASIGNADA: "Asignada", EN_INVESTIGACION: "En investigación",
  RESPUESTA_PENDIENTE: "Respuesta pendiente", RESPONDIDA: "Respondida",
  EN_VERIFICACION: "En verificación", CERRADA: "Cerrada", DESESTIMADA: "Desestimada",
};
export function statusBadgeClass(status: string): string {
  switch (status) {
    case "RECIBIDA": return "border-slate-300 bg-slate-100 text-slate-800";
    case "ASIGNADA": return "border-blue-300 bg-blue-100 text-blue-900";
    case "EN_INVESTIGACION": return "border-sky-300 bg-sky-100 text-sky-900";
    case "RESPUESTA_PENDIENTE": return "border-amber-300 bg-amber-100 text-amber-950";
    case "RESPONDIDA": return "border-emerald-300 bg-emerald-100 text-emerald-900";
    case "EN_VERIFICACION": return "border-teal-300 bg-teal-100 text-teal-900";
    case "CERRADA": return "border-green-400 bg-green-100 text-green-950";
    case "DESESTIMADA": return "border-stone-400 bg-stone-200 text-stone-700";
    default: return "border-slate-300 bg-slate-100 text-slate-800";
  }
}
export function directionLabel(direction: string): string {
  const key = direction.trim().toUpperCase();
  if (["IN", "INBOUND", "ENTRANTE", "INCOMING"].includes(key)) return "ENTRANTE";
  if (["INTERNAL", "INTERNO", "INT"].includes(key)) return "INTERNO";
  if (["OUT", "OUTBOUND", "SALIENTE", "OUTGOING"].includes(key)) return "SALIENTE";
  return direction || "Sin dirección";
}
export type DailySummary = {
  date?: string; receivedToday?: number; registeredToday?: number;
  repliedToday?: number; closedToday?: number; pending?: number;
  syncError?: string | null; sync?: { lastError?: string | null; status?: string };
};
