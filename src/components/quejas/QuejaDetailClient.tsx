"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSession } from "@/lib/auth/client-session";
import { hasPermission } from "@/lib/permissions/check";
import { ageInCostaRicaDays, costaRicaLocalToIso, nextStatuses, isOpenCase } from "./model";
import { patchBody, quejasApi, type CaseDetail } from "./api";

const inputClass = "w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm";
const formatDate = (value: string) => Number.isNaN(Date.parse(value)) ? "Fecha no disponible" : new Intl.DateTimeFormat("es-CR", {
  timeZone: "America/Costa_Rica", dateStyle: "medium", timeStyle: "short",
}).format(new Date(value));

export function QuejaDetailClient() {
  const { id } = useParams<{ id: string }>();
  const { data: session } = useSession();
  const canEdit = hasPermission(session ?? null, "quejas.casos", "edit");
  const qc = useQueryClient();
  const [status, setStatus] = useState("");
  const [reason, setReason] = useState("");
  const [externalReplyAt, setExternalReplyAt] = useState("");
  const [notice, setNotice] = useState("");
  const detail = useQuery({ queryKey: ["quejas", "casos", id], queryFn: () => quejasApi<CaseDetail>(`casos/${encodeURIComponent(id)}`), enabled: Boolean(id) });
  const update = useMutation({
    mutationFn: (body: { status: string; reason: string; externalReplyAt?: string }) => quejasApi<CaseDetail>(`casos/${encodeURIComponent(id)}`, patchBody(body)),
    onSuccess: async () => { setNotice("Transición guardada."); setStatus(""); setReason(""); setExternalReplyAt(""); await qc.invalidateQueries({ queryKey: ["quejas"] }); },
    onError: (error: Error) => setNotice(error.message),
  });
  const item = detail.data;
  const submit = (event: FormEvent) => {
    event.preventDefault(); setNotice("");
    if (!item || !status || status === item.status) return setNotice("Seleccione un estado distinto.");
    if (!reason.trim()) return setNotice("Indique una nota para la transición.");
    if (["CERRADA", "DESESTIMADA"].includes(status) && !item.lastExternalReplyAt && !externalReplyAt) return setNotice("Para cerrar se requiere comunicación externa comprobada.");
    let replyIso: string | undefined;
    try { replyIso = externalReplyAt ? costaRicaLocalToIso(externalReplyAt) : undefined; }
    catch { return setNotice("Fecha de respuesta externa inválida."); }
    update.mutate({ status, reason: reason.trim(), ...(replyIso ? { externalReplyAt: replyIso } : {}) });
  };
  const timeline = [...(item?.events ?? [])].sort((a, b) => Date.parse(a.occurredAt) - Date.parse(b.occurredAt));

  return <main className="mx-auto max-w-4xl space-y-6 p-4 md:p-8">
    <Link href="/quejas" className="text-sm text-blue-800 underline">← Volver a Quejas y Reclamos</Link>
    {detail.isPending && <p>Cargando caso…</p>}
    {detail.isError && <p role="alert">No se pudo cargar el caso. Compruebe su acceso o intente de nuevo.</p>}
    {notice && <p role="status" className="rounded-md border p-3">{notice}</p>}
    {item && <>
      <header><h1 className="text-3xl font-semibold">{item.code ?? "Caso sin código"}</h1><p className="text-slate-600">{item.type} · {item.clientName ?? "Cliente no indicado"}</p></header>
      <section className="grid gap-3 rounded-lg border bg-white p-5 sm:grid-cols-2" aria-label="Datos del caso">
        <p><strong>Estado:</strong> {item.status}</p><p><strong>Recibido:</strong> {formatDate(item.receivedAt)}</p>
        <p><strong>Registrado:</strong> {item.registeredAt ? formatDate(item.registeredAt) : "Sin dato"}</p>
        <p><strong>Antigüedad desde recibidoAt:</strong> {ageInCostaRicaDays(item.receivedAt)} días {isOpenCase(item.status) ? "(pendiente)" : "(histórico)"}</p>
        <p><strong>Respuesta externa:</strong> {item.lastExternalReplyAt ? formatDate(item.lastExternalReplyAt) : "Sin respuesta registrada"}</p>
        <p><strong>Cierre:</strong> {item.closedAt ? formatDate(item.closedAt) : "Abierto"}</p>
        <p className="sm:col-span-2"><strong>Descripción:</strong> {item.description}</p>
      </section>
      {canEdit && <form onSubmit={submit} className="space-y-3 rounded-lg border bg-white p-5"><h2 className="text-lg font-semibold">Transición de estado</h2>
        <p className="text-sm text-slate-600">La transición queda registrada con actor, fecha y nota. Una respuesta interna no constituye respuesta al cliente.</p>
        <label className="block text-sm">Nuevo estado<select className={inputClass} value={status} required onChange={e => setStatus(e.target.value)}><option value="">Seleccione…</option>{nextStatuses(item.status).map(s => <option key={s} value={s}>{s.replaceAll("_", " ")}</option>)}</select></label>
        <label className="block text-sm">Nota / motivo<textarea className={inputClass} required value={reason} onChange={e => setReason(e.target.value)} /></label>
        <label className="block text-sm">Fecha de comunicación externa comprobada (opcional; hora CR)<input className={inputClass} type="datetime-local" value={externalReplyAt} onChange={e => setExternalReplyAt(e.target.value)} /></label>
        <button className="rounded-md bg-slate-900 px-4 py-2 text-sm text-white disabled:opacity-50" disabled={update.isPending}>Guardar transición</button>
      </form>}
      <section className="space-y-3"><h2 className="text-xl font-semibold">Cronología</h2>
        {timeline.length === 0 && <p>No hay eventos disponibles en el detalle recibido.</p>}
        <ol className="border-l-2 border-slate-200 pl-5">{timeline.map(event => <li key={event.id} className="relative mb-4 rounded-md border bg-white p-4">
          <time className="text-sm text-slate-500" dateTime={event.occurredAt}>{formatDate(event.occurredAt)}</time>
          <p className="font-medium">{event.field}: {event.previousValue ?? "—"} → {event.newValue ?? "—"}</p>
          <p className="text-sm">Actor: {event.actorId ?? "No indicado"}{event.note ? ` · Nota: ${event.note}` : ""}</p>
        </li>)}</ol>
      </section>
      {Boolean(item.intakes?.length) && <section><h2 className="text-xl font-semibold">Avisos vinculados</h2><ul>{item.intakes?.map(link => <li key={link.intake.id} className="mt-2 rounded-md border p-3">Recibido: {formatDate(link.intake.receivedAt)} · {link.intake.description}</li>)}</ul></section>}
    </>}
  </main>;
}
