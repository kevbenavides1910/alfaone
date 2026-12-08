import type { ComplaintCase, DailySummary, Intake } from "./model";

export type CaseDetail = Omit<ComplaintCase, "events" | "intakes"> & {
  events?: Array<{ id: string; occurredAt: string; actorId?: string | null; field: string; previousValue?: string | null; newValue?: string | null; note?: string | null }>;
  intakes?: Array<{ intake: Intake }>;
};
export type SummaryResponse = DailySummary & {
  day?: string; received?: number; pendingReview?: number; registered?: number;
  open?: number; withoutExternalReply?: number; closed?: number;
  oldestOpenAt?: string | null; syncFailures?: Array<{ mailbox: string; error: string }>;
};

/** Las rutas devuelven {data}; errores HTTP nunca se muestran como cero registros. */
export async function quejasApi<T>(path: string, options?: RequestInit): Promise<T> {
  const response = await fetch(`/api/quejas/${path}`, {
    credentials: "same-origin", ...options,
    headers: { ...(options?.body ? { "Content-Type": "application/json" } : {}), ...options?.headers },
  });
  const payload: { data?: T; error?: string | { message?: string }; message?: string } = await response.json();
  if (!response.ok) {
    throw new Error(typeof payload.error === "string" ? payload.error : payload.error?.message ?? payload.message ?? `Error HTTP ${response.status}`);
  }
  if (payload.data === undefined) throw new Error("Respuesta incompleta de la API de quejas");
  return payload.data;
}
export const jsonBody = (value: unknown): RequestInit => ({ method: "POST", body: JSON.stringify(value) });
export const patchBody = (value: unknown): RequestInit => ({ method: "PATCH", body: JSON.stringify(value) });
