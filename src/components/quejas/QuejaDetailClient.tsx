"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useMemo, useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSession } from "@/lib/auth/client-session";
import { hasPermission } from "@/lib/permissions/check";
import { Badge } from "@/components/ui/badge";
import {
  ageInCostaRicaDays,
  ageTrafficLight,
  costaRicaLocalToIso,
  directionLabel,
  fileNameFromPath,
  isOpenCase,
  nextStatuses,
  STATUS_LABEL,
  statusBadgeClass,
  type CaseMessage,
  type CaseStatus,
} from "./model";
import { patchBody, quejasApi, type CaseDetail } from "./api";

const inputClass =
  "w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900";
const buttonClass =
  "rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900 disabled:opacity-50";

const formatDate = (value: string) =>
  Number.isNaN(Date.parse(value))
    ? "Fecha no disponible"
    : new Intl.DateTimeFormat("es-CR", {
        timeZone: "America/Costa_Rica",
        dateStyle: "medium",
        timeStyle: "short",
      }).format(new Date(value));

function StatusBadge({ status }: { status: string }) {
  return (
    <Badge variant="outline" className={`border ${statusBadgeClass(status)}`}>
      {STATUS_LABEL[status as CaseStatus] ?? status.replaceAll("_", " ")}
    </Badge>
  );
}

function DirectionBadge({ direction }: { direction: string }) {
  const label = directionLabel(direction);
  const classes =
    label === "ENTRANTE"
      ? "border-blue-300 bg-blue-50 text-blue-900"
      : label === "INTERNO"
        ? "border-slate-300 bg-slate-100 text-slate-800"
        : "border-violet-300 bg-violet-50 text-violet-900";
  return (
    <Badge variant="outline" className={`border ${classes}`}>
      {label}
    </Badge>
  );
}

function isExternalEvidenceMessage(
  message: CaseMessage,
  lastExternalReplyAt: string | null | undefined,
): boolean {
  if (!lastExternalReplyAt) return false;
  const replyMs = Date.parse(lastExternalReplyAt);
  const msgMs = Date.parse(message.receivedAt);
  if (!Number.isFinite(replyMs) || !Number.isFinite(msgMs)) return false;
  return replyMs === msgMs;
}

export function QuejaDetailClient() {
  const { id } = useParams<{ id: string }>();
  const { data: session } = useSession();
  const canEdit = hasPermission(session ?? null, "quejas.casos", "edit");
  const qc = useQueryClient();
  const [status, setStatus] = useState("");
  const [reason, setReason] = useState("");
  const [externalReplyAt, setExternalReplyAt] = useState("");
  const [notice, setNotice] = useState("");
  const detail = useQuery({
    queryKey: ["quejas", "casos", id],
    queryFn: () => quejasApi<CaseDetail>(`casos/${encodeURIComponent(id)}`),
    enabled: Boolean(id),
  });
  const update = useMutation({
    mutationFn: (body: { status: string; reason?: string; externalReplyAt?: string }) =>
      quejasApi<CaseDetail>(`casos/${encodeURIComponent(id)}`, patchBody(body)),
    onSuccess: async () => {
      setNotice("Transición guardada.");
      setStatus("");
      setReason("");
      setExternalReplyAt("");
      await qc.invalidateQueries({ queryKey: ["quejas"] });
    },
    onError: (error: Error) => setNotice(error.message),
  });
  const item = detail.data;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    setNotice("");
    if (!item || !status || status === item.status)
      return setNotice("Seleccione un estado distinto.");
    if (["CERRADA", "DESESTIMADA"].includes(status) && !reason.trim())
      return setNotice("Indique el motivo para cerrar o desestimar.");
    if (
      (status === "RESPONDIDA" || ["CERRADA", "DESESTIMADA"].includes(status)) &&
      !item.lastExternalReplyAt &&
      !externalReplyAt
    ) {
      return setNotice(
        status === "RESPONDIDA"
          ? "Para marcar como respondida se requiere comunicación externa comprobada."
          : "Para cerrar se requiere comunicación externa comprobada.",
      );
    }
    let replyIso: string | undefined;
    try {
      replyIso = externalReplyAt ? costaRicaLocalToIso(externalReplyAt) : undefined;
    } catch {
      return setNotice("Fecha de respuesta externa inválida.");
    }
    update.mutate({
      status,
      ...(reason.trim() ? { reason: reason.trim() } : {}),
      ...(replyIso ? { externalReplyAt: replyIso } : {}),
    });
  };

  const timeline = useMemo(
    () =>
      [...(item?.events ?? [])].sort(
        (a, b) => Date.parse(a.occurredAt) - Date.parse(b.occurredAt),
      ),
    [item?.events],
  );

  const messages = useMemo(
    () =>
      [...(item?.messages ?? [])].sort(
        (a, b) => Date.parse(a.receivedAt) - Date.parse(b.receivedAt),
      ),
    [item?.messages],
  );

  const ageDays = item ? ageInCostaRicaDays(item.receivedAt) : 0;
  const ageTone = ageTrafficLight(ageDays);

  return (
    <main className="mx-auto max-w-4xl space-y-6 p-4 md:p-8">
      <Link
        href="/quejas"
        className="inline-flex text-sm font-medium text-blue-800 underline underline-offset-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2"
      >
        ← Volver a Quejas y Reclamos
      </Link>

      {detail.isPending && <p>Cargando caso…</p>}
      {detail.isError && (
        <p role="alert" className="rounded-md bg-red-50 p-3 text-red-900">
          No se pudo cargar el caso. Compruebe su acceso o intente de nuevo.
        </p>
      )}
      {notice && (
        <p role="status" className="rounded-md border border-slate-300 bg-slate-50 p-3 text-sm">
          {notice}
        </p>
      )}

      {item && (
        <>
          <header className="space-y-3 rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-sm font-medium text-slate-500">Expediente</p>
                <h1 className="text-3xl font-semibold tracking-tight text-slate-900">
                  {item.code ?? "Caso sin código"}
                </h1>
                <p className="mt-1 text-slate-600">
                  {item.type === "RECLAMO" ? "Reclamo" : "Queja"} ·{" "}
                  {item.clientName ?? "Cliente no indicado"}
                </p>
              </div>
              <StatusBadge status={item.status} />
            </div>
            <dl className="grid gap-3 border-t border-slate-100 pt-4 text-sm sm:grid-cols-2">
              <div>
                <dt className="text-slate-500">Recepción</dt>
                <dd className="font-medium text-slate-900">{formatDate(item.receivedAt)}</dd>
              </div>
              <div>
                <dt className="text-slate-500">Registro</dt>
                <dd className="font-medium text-slate-900">
                  {item.registeredAt ? formatDate(item.registeredAt) : "Sin dato"}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">Última comunicación externa</dt>
                <dd className="font-medium text-slate-900">
                  {item.lastExternalReplyAt
                    ? formatDate(item.lastExternalReplyAt)
                    : "Sin respuesta registrada"}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">Cierre</dt>
                <dd className="font-medium text-slate-900">
                  {item.closedAt ? formatDate(item.closedAt) : "Abierto"}
                </dd>
              </div>
              <div className="sm:col-span-2">
                <dt className="text-slate-500">Antigüedad (días CR)</dt>
                <dd className="mt-1 flex flex-wrap items-center gap-2">
                  <span
                    className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                      ageTone === "green"
                        ? "border-emerald-300 bg-emerald-50 text-emerald-900"
                        : ageTone === "amber"
                          ? "border-amber-300 bg-amber-50 text-amber-950"
                          : "border-red-300 bg-red-50 text-red-900"
                    }`}
                  >
                    <span
                      className={`h-2 w-2 rounded-full ${
                        ageTone === "green"
                          ? "bg-emerald-500"
                          : ageTone === "amber"
                            ? "bg-amber-500"
                            : "bg-red-500"
                      }`}
                      aria-hidden
                    />
                    {ageDays} {ageDays === 1 ? "día" : "días"}
                    {isOpenCase(item.status) ? " · pendiente" : " · histórico"}
                  </span>
                </dd>
              </div>
            </dl>
          </header>

          <section
            className="space-y-3 rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
            aria-labelledby="datos-caso"
          >
            <h2 id="datos-caso" className="text-lg font-semibold text-slate-900">
              Datos del caso
            </h2>
            <p className="whitespace-pre-wrap text-sm leading-relaxed text-slate-800">
              {item.description}
            </p>
            {item.result && (
              <p className="text-sm text-slate-700">
                <span className="font-medium">Resultado:</span> {item.result}
              </p>
            )}
          </section>

          {canEdit && (
            <form
              onSubmit={submit}
              className="space-y-3 rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
              aria-labelledby="acciones-estado"
            >
              <h2 id="acciones-estado" className="text-lg font-semibold text-slate-900">
                Cambiar estado
              </h2>
              <p className="text-sm text-slate-600">
                Solo se permiten las transiciones definidas para el estado actual. El motivo es
                obligatorio al cerrar o desestimar. Una respuesta interna no constituye respuesta al
                cliente.
              </p>
              <label className="block text-sm font-medium text-slate-700">
                Nuevo estado
                <select
                  className={`${inputClass} mt-1`}
                  value={status}
                  required
                  onChange={(e) => setStatus(e.target.value)}
                >
                  <option value="">Seleccione…</option>
                  {nextStatuses(item.status).map((s) => (
                    <option key={s} value={s}>
                      {STATUS_LABEL[s]}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block text-sm font-medium text-slate-700">
                Nota / motivo
                {["CERRADA", "DESESTIMADA"].includes(status) ? " (obligatorio)" : " (opcional)"}
                <textarea
                  className={`${inputClass} mt-1`}
                  required={["CERRADA", "DESESTIMADA"].includes(status)}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                />
              </label>
              <label className="block text-sm font-medium text-slate-700">
                Fecha de comunicación externa comprobada (opcional; hora CR)
                <input
                  className={`${inputClass} mt-1`}
                  type="datetime-local"
                  value={externalReplyAt}
                  onChange={(e) => setExternalReplyAt(e.target.value)}
                />
              </label>
              <button className={buttonClass} disabled={update.isPending}>
                Guardar transición
              </button>
            </form>
          )}

          <section
            className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
            aria-labelledby="evidencia-heading"
          >
            <div>
              <h2 id="evidencia-heading" className="text-lg font-semibold text-slate-900">
                Evidencia y trazabilidad
              </h2>
              <p className="mt-1 text-sm text-slate-600">
                Correos vinculados al caso en orden cronológico. La marca destaca la comunicación
                externa que sustenta{" "}
                <span className="font-medium">última comunicación externa</span>.
              </p>
            </div>

            {messages.length === 0 ? (
              <p
                role="status"
                className="rounded-lg border border-dashed border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-950"
              >
                Sin correos vinculados a este caso. Cuando el ingreso por correo asocie mensajes,
                aparecerán aquí como evidencia.
              </p>
            ) : (
              <ol className="space-y-3">
                {messages.map((message) => {
                  const isEvidence = isExternalEvidenceMessage(
                    message,
                    item.lastExternalReplyAt,
                  );
                  const mimeName = fileNameFromPath(message.mimePath);
                  return (
                    <li
                      key={message.id}
                      className={`rounded-lg border p-4 ${
                        isEvidence
                          ? "border-emerald-400 bg-emerald-50/70 ring-1 ring-emerald-200"
                          : "border-slate-200 bg-slate-50/50"
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <DirectionBadge direction={message.direction} />
                          {isEvidence && (
                            <Badge
                              variant="outline"
                              className="border border-emerald-500 bg-emerald-100 text-emerald-950"
                            >
                              Evidencia de respuesta externa
                            </Badge>
                          )}
                        </div>
                        <time
                          className="text-xs text-slate-500"
                          dateTime={message.receivedAt}
                        >
                          {formatDate(message.receivedAt)}
                        </time>
                      </div>
                      <p className="mt-2 text-sm">
                        <span className="font-medium text-slate-700">De:</span>{" "}
                        <span className="text-slate-900">{message.sender || "—"}</span>
                      </p>
                      {message.recipients && (
                        <p className="text-sm text-slate-700">
                          <span className="font-medium">Para:</span> {message.recipients}
                        </p>
                      )}
                      <p className="mt-1 text-sm font-semibold text-slate-900">
                        {message.subject?.trim() || "Sin asunto"}
                      </p>
                      {message.bodyPreview?.trim() ? (
                        <p className="mt-2 whitespace-pre-wrap rounded-md border border-slate-200 bg-white p-3 text-sm leading-relaxed text-slate-800">
                          {message.bodyPreview}
                        </p>
                      ) : (
                        <p className="mt-2 text-sm italic text-slate-500">
                          Sin extracto de cuerpo disponible
                        </p>
                      )}
                      {mimeName && (
                        <p className="mt-2 text-xs text-slate-600">
                          Respaldo MIME:{" "}
                          <span className="font-mono text-slate-800">{mimeName}</span>
                        </p>
                      )}
                    </li>
                  );
                })}
              </ol>
            )}
          </section>

          <section className="space-y-3" aria-labelledby="bitacora-heading">
            <h2 id="bitacora-heading" className="text-xl font-semibold text-slate-900">
              Bitácora
            </h2>
            {timeline.length === 0 && (
              <p className="text-sm text-slate-600">
                No hay eventos disponibles en el detalle recibido.
              </p>
            )}
            <ol className="border-l-2 border-slate-200 pl-5">
              {timeline.map((event) => {
                const evidenceName = fileNameFromPath(event.evidencePath);
                return (
                  <li
                    key={event.id}
                    className="relative mb-4 rounded-lg border border-slate-200 bg-white p-4 shadow-sm"
                  >
                    <span
                      className="absolute -left-[1.4rem] top-5 h-2.5 w-2.5 rounded-full border-2 border-white bg-slate-400"
                      aria-hidden
                    />
                    <time className="text-sm text-slate-500" dateTime={event.occurredAt}>
                      {formatDate(event.occurredAt)}
                    </time>
                    <p className="mt-1 font-medium text-slate-900">
                      {event.field}: {event.previousValue ?? "—"} → {event.newValue ?? "—"}
                    </p>
                    <p className="text-sm text-slate-700">
                      Quién: {event.actorId ?? event.actorName ?? "No indicado"}
                      {event.note ? ` · Nota: ${event.note}` : ""}
                    </p>
                    {evidenceName && (
                      <p className="mt-1 text-xs text-slate-600">
                        Evidencia:{" "}
                        <span className="font-mono text-slate-800">{evidenceName}</span>
                      </p>
                    )}
                  </li>
                );
              })}
            </ol>
          </section>

          {Boolean(item.intakes?.length) && (
            <section aria-labelledby="avisos-heading">
              <h2 id="avisos-heading" className="text-xl font-semibold text-slate-900">
                Avisos vinculados
              </h2>
              <ul>
                {item.intakes?.map((link) => (
                  <li key={link.intake.id} className="mt-2 rounded-md border border-slate-200 p-3">
                    Recibido: {formatDate(link.intake.receivedAt)} · {link.intake.description}
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}
    </main>
  );
}
