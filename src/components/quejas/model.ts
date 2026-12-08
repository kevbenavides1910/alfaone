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
  id: string; createdAt: string; actorName?: string | null; type?: string;
  fromStatus?: string | null; toStatus?: string | null; note?: string | null;
};
export type ComplaintCase = {
  id: string; code?: string | null; type: string; status: CaseStatus;
  clientName?: string | null; description: string; receivedAt: string;
  registeredAt?: string | null; ownerName?: string | null;
  lastExternalReplyAt?: string | null; closedAt?: string | null;
  events?: CaseEvent[]; intakes?: Intake[];
};
export type DailySummary = {
  date?: string; receivedToday?: number; registeredToday?: number;
  repliedToday?: number; closedToday?: number; pending?: number;
  syncError?: string | null; sync?: { lastError?: string | null; status?: string };
};
