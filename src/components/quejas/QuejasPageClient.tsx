"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSession } from "@/lib/auth/client-session";
import { hasPermission } from "@/lib/permissions/check";
import { ageInCostaRicaDays, costaRicaLocalToIso, isOpenCase, type ComplaintCase, type Intake, type IntakeClassification } from "./model";
import { jsonBody, patchBody, quejasApi, type SummaryResponse } from "./api";

const dateTime = (value: string) => Number.isNaN(Date.parse(value)) ? "Fecha no disponible" : new Intl.DateTimeFormat("es-CR", {
  timeZone: "America/Costa_Rica", dateStyle: "medium", timeStyle: "short",
}).format(new Date(value));
const classificationLabel: Record<IntakeClassification, string> = {
  PENDING_REVIEW: "Por clasificar", ACCEPTED: "Validado", NOT_COMPLAINT: "No corresponde", DUPLICATE: "Duplicado",
};
const statusLabel: Record<string, string> = {
  RECIBIDA: "Recibida", ASIGNADA: "Asignada", EN_INVESTIGACION: "En investigación",
  RESPUESTA_PENDIENTE: "Respuesta pendiente", RESPONDIDA: "Respondida",
  EN_VERIFICACION: "En verificación", CERRADA: "Cerrada", DESESTIMADA: "Desestimada",
};
const inputClass = "w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900";
const buttonClass = "rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-50";

export function QuejasPageClient() {
  const { data: session } = useSession();
  const canReview = hasPermission(session ?? null, "quejas.bandeja", "view");
  const canClassify = hasPermission(session ?? null, "quejas.bandeja", "edit");
  const canEditCases = hasPermission(session ?? null, "quejas.casos", "edit");
  const canReport = hasPermission(session ?? null, "quejas.reportes", "view");
  const qc = useQueryClient();
  const [tab, setTab] = useState<"casos" | "bandeja">("casos");
  const [notice, setNotice] = useState("");
  const [manualDescription, setManualDescription] = useState("");
  const [receivedAt, setReceivedAt] = useState("");
  const [reviewId, setReviewId] = useState("");
  const [classification, setClassification] = useState<IntakeClassification>("PENDING_REVIEW");
  const [reason, setReason] = useState("");
  const [caseIntakeId, setCaseIntakeId] = useState("");
  const [caseType, setCaseType] = useState("QUEJA");
  const [clientName, setClientName] = useState("");

  const intakeQuery = useQuery({ queryKey: ["quejas", "intake"], queryFn: () => quejasApi<Intake[]>("intake"), enabled: canReview });
  const casesQuery = useQuery({ queryKey: ["quejas", "casos"], queryFn: () => quejasApi<ComplaintCase[]>("casos") });
  const summaryQuery = useQuery({ queryKey: ["quejas", "resumen"], queryFn: () => quejasApi<SummaryResponse>("resumen"), enabled: canReport });
  const refresh = async () => { await qc.invalidateQueries({ queryKey: ["quejas"] }); };
  const mutate = useMutation({
    mutationFn: async ({ path, method, body }: { path: string; method: "POST" | "PATCH"; body: unknown }) =>
      quejasApi<unknown>(path, method === "POST" ? jsonBody(body) : patchBody(body)),
    onSuccess: async () => { setNotice("Cambios guardados."); await refresh(); },
    onError: (error: Error) => setNotice(error.message),
  });
  const submitManual = (event: FormEvent) => {
    event.preventDefault(); setNotice("");
    if (!receivedAt || !manualDescription.trim()) return setNotice("Indique fecha de recepción y descripción.");
    let iso: string;
    try { iso = costaRicaLocalToIso(receivedAt); } catch { return setNotice("Fecha de recepción inválida."); }
    mutate.mutate({ path: "intake", method: "POST", body: { source: "MANUAL", receivedAt: iso, description: manualDescription.trim() } }, {
      onSuccess: () => { setReceivedAt(""); setManualDescription(""); },
    });
  };
  const submitClassification = (event: FormEvent) => {
    event.preventDefault(); setNotice("");
    if (classification === "PENDING_REVIEW") return setNotice("Seleccione una clasificación.");
    if (["DUPLICATE", "NOT_COMPLAINT"].includes(classification) && !reason.trim()) return setNotice("Explique el motivo del descarte.");
    mutate.mutate({ path: `intake/${encodeURIComponent(reviewId)}`, method: "PATCH", body: { classification, reason: reason.trim() || undefined } }, {
      onSuccess: () => { setReviewId(""); setReason(""); },
    });
  };
  const submitCase = (event: FormEvent) => {
    event.preventDefault(); setNotice("");
    if (!clientName.trim()) return setNotice("Indique el cliente antes de registrar el caso.");
    mutate.mutate({ path: "casos", method: "POST", body: { intakeId: caseIntakeId, type: caseType, clientName: clientName.trim(), ownerId: session?.user?.id } }, {
      onSuccess: () => { setCaseIntakeId(""); setClientName(""); setTab("casos"); },
    });
  };
  const summary = summaryQuery.data;
  const syncFailure = summary?.syncError ?? summary?.sync?.lastError ?? summary?.syncFailures?.map(x => `${x.mailbox}: ${x.error}`).join("; ") ?? null;
  const cases = casesQuery.data ?? [];
  const intakes = intakeQuery.data ?? [];
  const pending = cases.filter(item => isOpenCase(item.status)).sort((a, b) => Date.parse(a.receivedAt) - Date.parse(b.receivedAt));

  return <main className="mx-auto max-w-6xl space-y-6 p-4 md:p-8">
    <header><p className="text-sm text-slate-500">Gestión de Calidad</p><h1 className="text-3xl font-semibold text-slate-900">Quejas y Reclamos</h1>
      <p className="mt-2 text-sm text-slate-600">Recepción, revisión humana y seguimiento. La antigüedad es informativa; no representa un plazo aprobado.</p></header>
    {notice && <p role="status" className="rounded-md border border-slate-300 p-3 text-sm">{notice}</p>}
    {canReport && <section aria-label="Indicadores diarios" className="space-y-3">
      <h2 className="text-xl font-semibold">Indicadores diarios</h2>
      {summaryQuery.isPending && <p>Cargando indicadores…</p>}
      {summaryQuery.isError && <p role="alert" className="rounded-md bg-amber-50 p-3 text-amber-900">No se pudo consultar el resumen. La cobertura de hoy no está confirmada; no se interpreta como cero ingresos.</p>}
      {syncFailure && <p role="alert" className="rounded-md bg-amber-50 p-3 text-amber-900">Aviso: sincronización fallida — {syncFailure}. Los indicadores podrían estar incompletos.</p>}
      {summary && <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{[
        ["Recibidos hoy", summary.received ?? summary.receivedToday],
        ["Registrados hoy", summary.registered ?? summary.registeredToday],
        ["Por clasificar", summary.pendingReview],
        ["Pendientes", summary.open ?? summary.pending],
        ["Sin respuesta externa", summary.withoutExternalReply],
        ["Respondidos hoy", summary.repliedToday],
        ["Cerrados hoy", summary.closed ?? summary.closedToday],
      ].map(([label, count]) => <div className="rounded-lg border bg-white p-4" key={String(label)}><p className="text-sm text-slate-500">{label}</p><strong className="text-2xl">{count ?? "Sin dato"}</strong></div>)}</div>}
    </section>}
    <nav aria-label="Secciones de quejas" className="flex gap-2 border-b pb-3">
      <button type="button" className={tab === "casos" ? buttonClass : `${inputClass} w-auto`} onClick={() => setTab("casos")}>Casos y pendientes</button>
      {canReview && <button type="button" className={tab === "bandeja" ? buttonClass : `${inputClass} w-auto`} onClick={() => setTab("bandeja")}>Bandeja de candidatos</button>}
    </nav>
    {tab === "casos" && <section className="space-y-4"><h2 className="text-xl font-semibold">Pendientes desde recepción ({pending.length})</h2>
      {casesQuery.isPending && <p>Cargando casos…</p>}
      {casesQuery.isError && <p role="alert">No se pudieron cargar los casos. Intente nuevamente.</p>}
      {!casesQuery.isPending && !casesQuery.isError && <>
        {pending.length === 0 && <p className="text-slate-600">No hay casos abiertos en la lista recibida.</p>}
        <ul className="space-y-2">{pending.map(item => <li key={item.id} className="rounded-lg border bg-white p-4">
          <div className="flex flex-wrap items-center justify-between gap-2"><Link href={`/quejas/${encodeURIComponent(item.id)}`} className="font-semibold text-blue-800 underline">{item.code ?? "Sin código"} · {item.clientName ?? "Cliente no indicado"}</Link><span>{statusLabel[item.status] ?? item.status}</span></div>
          <p className="mt-2 text-sm">Recibido: {dateTime(item.receivedAt)} · <strong>antigüedad: {ageInCostaRicaDays(item.receivedAt)} días</strong></p>
          <p className="text-sm text-slate-600">{item.lastExternalReplyAt ? `Última respuesta externa: ${dateTime(item.lastExternalReplyAt)}` : "Sin respuesta externa registrada"}</p>
        </li>)}</ul>
        <h3 className="text-lg font-semibold">Otros casos</h3><ul className="space-y-2">{cases.filter(item => !isOpenCase(item.status)).map(item => <li key={item.id}><Link className="text-blue-800 underline" href={`/quejas/${encodeURIComponent(item.id)}`}>{item.code ?? item.id} · {item.clientName ?? "Cliente no indicado"} — {statusLabel[item.status] ?? item.status}</Link></li>)}</ul>
      </>}
    </section>}
    {tab === "bandeja" && canReview && <section className="space-y-5"><h2 className="text-xl font-semibold">Bandeja de candidatos</h2>
      {intakeQuery.isPending && <p>Cargando avisos…</p>}
      {intakeQuery.isError && <p role="alert">No se pudo cargar la bandeja; no se interpreta como vacía.</p>}
      {canClassify && <form onSubmit={submitManual} className="space-y-3 rounded-lg border bg-white p-4"><h3 className="font-semibold">Registro manual</h3>
        <label className="block text-sm">Recibido el (hora de Costa Rica)<input className={inputClass} type="datetime-local" required value={receivedAt} onChange={e => setReceivedAt(e.target.value)} /></label>
        <label className="block text-sm">Descripción del aviso<textarea className={inputClass} required value={manualDescription} onChange={e => setManualDescription(e.target.value)} /></label>
        <button className={buttonClass} disabled={mutate.isPending}>Registrar candidato</button>
      </form>}
      {!intakeQuery.isPending && !intakeQuery.isError && <ul className="space-y-3">{intakes.map(item => <li key={item.id} className="rounded-lg border bg-white p-4">
        <div className="flex flex-wrap justify-between gap-2"><strong>{item.subject || item.description || "Aviso recibido"}</strong><span>{classificationLabel[item.classification] ?? item.classification}</span></div>
        <p className="mt-2 text-sm">Recibido: {dateTime(item.receivedAt)} · {ageInCostaRicaDays(item.receivedAt)} días · Origen: {item.source}</p>
        {item.mailbox && <p className="text-xs text-slate-600">Buzón: {item.mailbox}</p>}
        {item.classificationReason && <p className="text-sm">Motivo: {item.classificationReason}</p>}
        {canClassify && item.classification !== "ACCEPTED" && <button className="mt-2 text-sm text-blue-800 underline" type="button" onClick={() => { setReviewId(item.id); setClassification("PENDING_REVIEW"); setReason(""); }}>Clasificar</button>}
        {canEditCases && ["PENDING_REVIEW", "ACCEPTED"].includes(item.classification) && <button className="ml-4 mt-2 text-sm text-blue-800 underline" type="button" onClick={() => setCaseIntakeId(item.id)}>Crear caso validado</button>}
      </li>)}</ul>}
      {reviewId && canClassify && <form onSubmit={submitClassification} className="space-y-3 rounded-lg border p-4"><h3 className="font-semibold">Clasificación humana del aviso</h3>
        <label className="block text-sm">Clasificar<select className={inputClass} value={classification} onChange={e => setClassification(e.target.value as IntakeClassification)}><option value="PENDING_REVIEW">Seleccione…</option><option value="ACCEPTED">Validado</option><option value="NOT_COMPLAINT">No corresponde</option><option value="DUPLICATE">Duplicado</option></select></label>
        <label className="block text-sm">Motivo (obligatorio al descartar)<textarea className={inputClass} value={reason} onChange={e => setReason(e.target.value)} /></label>
        <button disabled={mutate.isPending} className={buttonClass}>Guardar clasificación</button><button type="button" className="ml-3 text-sm underline" onClick={() => setReviewId("")}>Cancelar</button>
      </form>}
      {caseIntakeId && canEditCases && <form onSubmit={submitCase} className="space-y-3 rounded-lg border p-4"><h3 className="font-semibold">Registrar caso a partir del aviso</h3>
        <label className="block text-sm">Tipo<select className={inputClass} value={caseType} onChange={e => setCaseType(e.target.value)}><option value="QUEJA">Queja</option><option value="RECLAMO">Reclamo</option></select></label>
        <label className="block text-sm">Cliente<input className={inputClass} required value={clientName} onChange={e => setClientName(e.target.value)} /></label>
        <button disabled={mutate.isPending} className={buttonClass}>Registrar caso</button><button type="button" className="ml-3 text-sm underline" onClick={() => setCaseIntakeId("")}>Cancelar</button>
      </form>}
    </section>}
  </main>;
}
