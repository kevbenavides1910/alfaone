"use client";

import Link from "next/link";
import { useMemo, useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSession } from "@/lib/auth/client-session";
import { hasPermission } from "@/lib/permissions/check";
import { Badge } from "@/components/ui/badge";
import {
  ageInCostaRicaDays,
  ageTrafficLight,
  CASE_STATUSES,
  costaRicaLocalToIso,
  isOpenCase,
  STATUS_LABEL,
  statusBadgeClass,
  type CaseStatus,
  type ComplaintCase,
  type Intake,
  type IntakeClassification,
} from "./model";
import { jsonBody, patchBody, quejasApi, type SummaryResponse } from "./api";

const dateTime = (value: string) =>
  Number.isNaN(Date.parse(value))
    ? "Fecha no disponible"
    : new Intl.DateTimeFormat("es-CR", {
        timeZone: "America/Costa_Rica",
        dateStyle: "medium",
        timeStyle: "short",
      }).format(new Date(value));

const dateOnly = (value: string) =>
  Number.isNaN(Date.parse(value))
    ? "—"
    : new Intl.DateTimeFormat("es-CR", {
        timeZone: "America/Costa_Rica",
        dateStyle: "medium",
      }).format(new Date(value));

const classificationLabel: Record<IntakeClassification, string> = {
  PENDING_REVIEW: "Por clasificar",
  ACCEPTED: "Validado",
  NOT_COMPLAINT: "No corresponde",
  DUPLICATE: "Duplicado",
};

const inputClass =
  "w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900";
const buttonClass =
  "rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900 disabled:opacity-50";

function AgePill({ days }: { days: number }) {
  const tone = ageTrafficLight(days);
  const classes =
    tone === "green"
      ? "border-emerald-300 bg-emerald-50 text-emerald-900"
      : tone === "amber"
        ? "border-amber-300 bg-amber-50 text-amber-950"
        : "border-red-300 bg-red-50 text-red-900";
  const label =
    tone === "green" ? "Dentro de 15 días" : tone === "amber" ? "Entre 16 y 30 días" : "Más de 30 días";
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${classes}`}
      title={label}
    >
      <span
        className={`h-2 w-2 rounded-full ${
          tone === "green" ? "bg-emerald-500" : tone === "amber" ? "bg-amber-500" : "bg-red-500"
        }`}
        aria-hidden
      />
      {days} {days === 1 ? "día" : "días"}
      <span className="sr-only">({label})</span>
    </span>
  );
}

function StatusBadge({ status }: { status: string }) {
  return (
    <Badge variant="outline" className={`border ${statusBadgeClass(status)}`}>
      {STATUS_LABEL[status as CaseStatus] ?? status.replaceAll("_", " ")}
    </Badge>
  );
}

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
  const [filterStatus, setFilterStatus] = useState("");
  const [filterType, setFilterType] = useState("");
  const [filterClient, setFilterClient] = useState("");
  const [search, setSearch] = useState("");

  const intakeQuery = useQuery({
    queryKey: ["quejas", "intake"],
    queryFn: () => quejasApi<Intake[]>("intake"),
    enabled: canReview,
  });
  const casesQuery = useQuery({
    queryKey: ["quejas", "casos"],
    queryFn: () => quejasApi<ComplaintCase[]>("casos"),
  });
  const summaryQuery = useQuery({
    queryKey: ["quejas", "resumen"],
    queryFn: () => quejasApi<SummaryResponse>("resumen"),
    enabled: canReport,
  });
  const refresh = async () => {
    await qc.invalidateQueries({ queryKey: ["quejas"] });
  };
  const mutate = useMutation({
    mutationFn: async ({
      path,
      method,
      body,
    }: {
      path: string;
      method: "POST" | "PATCH";
      body: unknown;
    }) => quejasApi<unknown>(path, method === "POST" ? jsonBody(body) : patchBody(body)),
    onSuccess: async () => {
      setNotice("Cambios guardados.");
      await refresh();
    },
    onError: (error: Error) => setNotice(error.message),
  });

  const submitManual = (event: FormEvent) => {
    event.preventDefault();
    setNotice("");
    if (!receivedAt || !manualDescription.trim())
      return setNotice("Indique fecha de recepción y descripción.");
    let iso: string;
    try {
      iso = costaRicaLocalToIso(receivedAt);
    } catch {
      return setNotice("Fecha de recepción inválida.");
    }
    mutate.mutate(
      {
        path: "intake",
        method: "POST",
        body: { source: "MANUAL", receivedAt: iso, description: manualDescription.trim() },
      },
      {
        onSuccess: () => {
          setReceivedAt("");
          setManualDescription("");
        },
      },
    );
  };
  const submitClassification = (event: FormEvent) => {
    event.preventDefault();
    setNotice("");
    if (classification === "PENDING_REVIEW") return setNotice("Seleccione una clasificación.");
    if (["DUPLICATE", "NOT_COMPLAINT"].includes(classification) && !reason.trim())
      return setNotice("Explique el motivo del descarte.");
    mutate.mutate(
      {
        path: `intake/${encodeURIComponent(reviewId)}`,
        method: "PATCH",
        body: { classification, reason: reason.trim() || undefined },
      },
      {
        onSuccess: () => {
          setReviewId("");
          setReason("");
        },
      },
    );
  };
  const submitCase = (event: FormEvent) => {
    event.preventDefault();
    setNotice("");
    if (!clientName.trim()) return setNotice("Indique el cliente antes de registrar el caso.");
    mutate.mutate(
      {
        path: "casos",
        method: "POST",
        body: {
          intakeId: caseIntakeId,
          type: caseType,
          clientName: clientName.trim(),
          ownerId: session?.user?.id,
        },
      },
      {
        onSuccess: () => {
          setCaseIntakeId("");
          setClientName("");
          setTab("casos");
        },
      },
    );
  };

  const summary = summaryQuery.data;
  const syncFailure =
    summary?.syncError ??
    summary?.sync?.lastError ??
    summary?.syncFailures?.map((x) => `${x.mailbox}: ${x.error}`).join("; ") ??
    null;
  const cases = useMemo(() => casesQuery.data ?? [], [casesQuery.data]);
  const intakes = intakeQuery.data ?? [];

  const caseStats = useMemo(() => {
    const open = cases.filter((c) => isOpenCase(c.status));
    const closed = cases.filter((c) => !isOpenCase(c.status));
    const maxAge = cases.reduce((max, c) => Math.max(max, ageInCostaRicaDays(c.receivedAt)), 0);
    return {
      total: cases.length,
      open: open.length,
      closed: closed.length,
      maxAge: cases.length ? maxAge : 0,
    };
  }, [cases]);

  const clientOptions = useMemo(() => {
    const names = new Set<string>();
    for (const c of cases) {
      if (c.clientName?.trim()) names.add(c.clientName.trim());
    }
    return [...names].sort((a, b) => a.localeCompare(b, "es"));
  }, [cases]);

  const filteredCases = useMemo(() => {
    const q = search.trim().toLowerCase();
    return cases.filter((item) => {
      if (filterStatus && item.status !== filterStatus) return false;
      if (filterType && item.type !== filterType) return false;
      if (filterClient && (item.clientName ?? "") !== filterClient) return false;
      if (!q) return true;
      const haystack = `${item.code ?? ""} ${item.description ?? ""}`.toLowerCase();
      return haystack.includes(q);
    });
  }, [cases, filterStatus, filterType, filterClient, search]);

  return (
    <main className="mx-auto max-w-6xl space-y-6 p-4 md:p-8">
      <header className="space-y-4">
        <div>
          <p className="text-sm font-medium text-slate-500">Gestión de Calidad</p>
          <h1 className="text-3xl font-semibold tracking-tight text-slate-900">Quejas y Reclamos</h1>
          <p className="mt-2 max-w-3xl text-sm text-slate-600">
            Recepción, revisión humana y seguimiento. La antigüedad es informativa; no representa un
            plazo aprobado.
          </p>
        </div>
        <div
          className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4"
          aria-label="Indicadores de casos"
        >
          {[
            ["Total de casos", caseStats.total],
            ["Abiertos", caseStats.open],
            ["Cerrados", caseStats.closed],
            ["Antigüedad máxima (días)", cases.length ? caseStats.maxAge : "—"],
          ].map(([label, value]) => (
            <div
              key={String(label)}
              className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm"
            >
              <p className="text-sm text-slate-500">{label}</p>
              <p className="mt-1 text-2xl font-semibold tabular-nums text-slate-900">{value}</p>
            </div>
          ))}
        </div>
      </header>

      {notice && (
        <p role="status" className="rounded-md border border-slate-300 bg-slate-50 p-3 text-sm">
          {notice}
        </p>
      )}

      {canReport && (
        <section aria-label="Indicadores diarios" className="space-y-3">
          <h2 className="text-xl font-semibold text-slate-900">Indicadores diarios</h2>
          {summaryQuery.isPending && <p>Cargando indicadores…</p>}
          {summaryQuery.isError && (
            <p role="alert" className="rounded-md bg-amber-50 p-3 text-amber-900">
              No se pudo consultar el resumen. La cobertura de hoy no está confirmada; no se
              interpreta como cero ingresos.
            </p>
          )}
          {syncFailure && (
            <p role="alert" className="rounded-md bg-amber-50 p-3 text-amber-900">
              Aviso: sincronización fallida — {syncFailure}. Los indicadores podrían estar
              incompletos.
            </p>
          )}
          {summary && (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {[
                ["Recibidos hoy", summary.received ?? summary.receivedToday],
                ["Registrados hoy", summary.registered ?? summary.registeredToday],
                ["Por clasificar", summary.pendingReview],
                ["Pendientes", summary.open ?? summary.pending],
                ["Sin respuesta externa", summary.withoutExternalReply],
                ["Respondidos hoy", summary.repliedToday],
                ["Cerrados hoy", summary.closed ?? summary.closedToday],
              ].map(([label, count]) => (
                <div className="rounded-lg border border-slate-200 bg-white p-4" key={String(label)}>
                  <p className="text-sm text-slate-500">{label}</p>
                  <strong className="text-2xl tabular-nums">{count ?? "Sin dato"}</strong>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      <nav aria-label="Secciones de quejas" className="flex flex-wrap gap-2 border-b border-slate-200 pb-3">
        <button
          type="button"
          className={tab === "casos" ? buttonClass : `${inputClass} w-auto`}
          onClick={() => setTab("casos")}
          aria-current={tab === "casos" ? "page" : undefined}
        >
          Casos
        </button>
        {canReview && (
          <button
            type="button"
            className={tab === "bandeja" ? buttonClass : `${inputClass} w-auto`}
            onClick={() => setTab("bandeja")}
            aria-current={tab === "bandeja" ? "page" : undefined}
          >
            Bandeja de candidatos
          </button>
        )}
      </nav>

      {tab === "casos" && (
        <section className="space-y-4" aria-labelledby="casos-heading">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <h2 id="casos-heading" className="text-xl font-semibold text-slate-900">
              Casos registrados
            </h2>
            <p className="text-sm text-slate-500">
              {filteredCases.length} de {cases.length} visibles
            </p>
          </div>

          <div
            className="grid gap-3 rounded-xl border border-slate-200 bg-slate-50/80 p-4 sm:grid-cols-2 lg:grid-cols-4"
            role="search"
            aria-label="Filtros de casos"
          >
            <label className="block text-sm font-medium text-slate-700">
              Estado
              <select
                className={`${inputClass} mt-1`}
                value={filterStatus}
                onChange={(e) => setFilterStatus(e.target.value)}
              >
                <option value="">Todos</option>
                {CASE_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {STATUS_LABEL[s]}
                  </option>
                ))}
              </select>
            </label>
            <label className="block text-sm font-medium text-slate-700">
              Tipo
              <select
                className={`${inputClass} mt-1`}
                value={filterType}
                onChange={(e) => setFilterType(e.target.value)}
              >
                <option value="">Todos</option>
                <option value="QUEJA">Queja</option>
                <option value="RECLAMO">Reclamo</option>
              </select>
            </label>
            <label className="block text-sm font-medium text-slate-700">
              Cliente
              <select
                className={`${inputClass} mt-1`}
                value={filterClient}
                onChange={(e) => setFilterClient(e.target.value)}
              >
                <option value="">Todos</option>
                {clientOptions.map((name) => (
                  <option key={name} value={name}>
                    {name}
                  </option>
                ))}
              </select>
            </label>
            <label className="block text-sm font-medium text-slate-700 sm:col-span-2 lg:col-span-1">
              Buscar
              <input
                className={`${inputClass} mt-1`}
                type="search"
                placeholder="Código o descripción…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                aria-describedby="search-hint"
              />
              <span id="search-hint" className="sr-only">
                Filtra por código QR o texto de la descripción
              </span>
            </label>
          </div>

          {casesQuery.isPending && <p>Cargando casos…</p>}
          {casesQuery.isError && (
            <p role="alert" className="rounded-md bg-red-50 p-3 text-red-900">
              No se pudieron cargar los casos. Intente nuevamente.
            </p>
          )}

          {!casesQuery.isPending && !casesQuery.isError && cases.length === 0 && (
            <div className="rounded-xl border border-dashed border-slate-300 bg-white px-6 py-12 text-center">
              <p className="text-base font-medium text-slate-900">No hay casos registrados</p>
              <p className="mt-2 text-sm text-slate-600">
                Cuando se valide un aviso en la bandeja y se cree un caso, aparecerá aquí con su
                código QR y seguimiento.
              </p>
            </div>
          )}

          {!casesQuery.isPending &&
            !casesQuery.isError &&
            cases.length > 0 &&
            filteredCases.length === 0 && (
              <div className="rounded-xl border border-dashed border-slate-300 bg-white px-6 py-10 text-center">
                <p className="text-base font-medium text-slate-900">
                  Ningún caso coincide con los filtros
                </p>
                <p className="mt-2 text-sm text-slate-600">
                  Ajuste estado, tipo, cliente o el texto de búsqueda para ver resultados.
                </p>
                <button
                  type="button"
                  className="mt-4 text-sm font-medium text-blue-800 underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2"
                  onClick={() => {
                    setFilterStatus("");
                    setFilterType("");
                    setFilterClient("");
                    setSearch("");
                  }}
                >
                  Limpiar filtros
                </button>
              </div>
            )}

          {filteredCases.length > 0 && (
            <>
              {/* Desktop / tablet table */}
              <div className="hidden overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm md:block">
                <div className="max-h-[70vh] overflow-auto">
                  <table data-table-id="quejas-casos" className="w-full min-w-[720px] text-left text-sm">
                    <thead className="sticky top-0 z-10 bg-slate-100/95 backdrop-blur">
                      <tr className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-600">
                        <th className="px-4 py-3 font-semibold">Código QR</th>
                        <th className="px-4 py-3 font-semibold">Recepción</th>
                        <th className="px-4 py-3 font-semibold">Días</th>
                        <th className="px-4 py-3 font-semibold">Cliente</th>
                        <th className="px-4 py-3 font-semibold">Tipo</th>
                        <th className="px-4 py-3 font-semibold">Estado</th>
                        <th className="px-4 py-3 font-semibold">Ficha</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredCases.map((item) => {
                        const days = ageInCostaRicaDays(item.receivedAt);
                        return (
                          <tr
                            key={item.id}
                            className="border-b border-slate-100 last:border-0 hover:bg-slate-50/80"
                          >
                            <td className="whitespace-nowrap px-4 py-3 font-semibold text-slate-900">
                              {item.code ?? "Sin código"}
                            </td>
                            <td className="whitespace-nowrap px-4 py-3 text-slate-700">
                              {dateOnly(item.receivedAt)}
                            </td>
                            <td className="px-4 py-3">
                              <AgePill days={days} />
                            </td>
                            <td className="px-4 py-3 text-slate-800">
                              {item.clientName ?? "Cliente no indicado"}
                            </td>
                            <td className="whitespace-nowrap px-4 py-3 text-slate-700">
                              {item.type === "RECLAMO" ? "Reclamo" : "Queja"}
                            </td>
                            <td className="px-4 py-3">
                              <StatusBadge status={item.status} />
                            </td>
                            <td className="px-4 py-3">
                              <Link
                                href={`/quejas/${encodeURIComponent(item.id)}`}
                                className="font-medium text-blue-800 underline underline-offset-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2"
                              >
                                Ver ficha
                              </Link>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Narrow screens: stacked cards */}
              <ul className="space-y-3 md:hidden" aria-label="Lista de casos">
                {filteredCases.map((item) => {
                  const days = ageInCostaRicaDays(item.receivedAt);
                  return (
                    <li
                      key={item.id}
                      className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <p className="text-base font-semibold text-slate-900">
                            {item.code ?? "Sin código"}
                          </p>
                          <p className="text-sm text-slate-600">
                            {item.clientName ?? "Cliente no indicado"} ·{" "}
                            {item.type === "RECLAMO" ? "Reclamo" : "Queja"}
                          </p>
                        </div>
                        <StatusBadge status={item.status} />
                      </div>
                      <div className="mt-3 flex flex-wrap items-center gap-3 text-sm text-slate-700">
                        <span>Recibido: {dateTime(item.receivedAt)}</span>
                        <AgePill days={days} />
                      </div>
                      <Link
                        href={`/quejas/${encodeURIComponent(item.id)}`}
                        className="mt-3 inline-flex text-sm font-medium text-blue-800 underline underline-offset-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2"
                      >
                        Abrir ficha del caso
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </>
          )}
        </section>
      )}

      {tab === "bandeja" && canReview && (
        <section className="space-y-5">
          <h2 className="text-xl font-semibold">Bandeja de candidatos</h2>
          {intakeQuery.isPending && <p>Cargando avisos…</p>}
          {intakeQuery.isError && (
            <p role="alert">No se pudo cargar la bandeja; no se interpreta como vacía.</p>
          )}
          {canClassify && (
            <form onSubmit={submitManual} className="space-y-3 rounded-lg border bg-white p-4">
              <h3 className="font-semibold">Registro manual</h3>
              <label className="block text-sm">
                Recibido el (hora de Costa Rica)
                <input
                  className={inputClass}
                  type="datetime-local"
                  required
                  value={receivedAt}
                  onChange={(e) => setReceivedAt(e.target.value)}
                />
              </label>
              <label className="block text-sm">
                Descripción del aviso
                <textarea
                  className={inputClass}
                  required
                  value={manualDescription}
                  onChange={(e) => setManualDescription(e.target.value)}
                />
              </label>
              <button className={buttonClass} disabled={mutate.isPending}>
                Registrar candidato
              </button>
            </form>
          )}
          {!intakeQuery.isPending && !intakeQuery.isError && intakes.length === 0 && (
            <p className="rounded-lg border border-dashed border-slate-300 bg-white p-6 text-sm text-slate-600">
              No hay avisos en la bandeja. Los correos sincronizados o los registros manuales
              aparecerán aquí para clasificación.
            </p>
          )}
          {!intakeQuery.isPending && !intakeQuery.isError && (
            <ul className="space-y-3">
              {intakes.map((item) => (
                <li key={item.id} className="rounded-lg border bg-white p-4">
                  <div className="flex flex-wrap justify-between gap-2">
                    <strong>{item.subject || item.description || "Aviso recibido"}</strong>
                    <span>
                      {classificationLabel[item.classification] ?? item.classification}
                    </span>
                  </div>
                  <p className="mt-2 text-sm">
                    Recibido: {dateTime(item.receivedAt)} · {ageInCostaRicaDays(item.receivedAt)}{" "}
                    días · Origen: {item.source}
                  </p>
                  {item.mailbox && <p className="text-xs text-slate-600">Buzón: {item.mailbox}</p>}
                  {item.classificationReason && (
                    <p className="text-sm">Motivo: {item.classificationReason}</p>
                  )}
                  {canClassify && item.classification !== "ACCEPTED" && (
                    <button
                      className="mt-2 text-sm text-blue-800 underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2"
                      type="button"
                      onClick={() => {
                        setReviewId(item.id);
                        setClassification("PENDING_REVIEW");
                        setReason("");
                      }}
                    >
                      Clasificar
                    </button>
                  )}
                  {canEditCases &&
                    ["PENDING_REVIEW", "ACCEPTED"].includes(item.classification) && (
                      <button
                        className="ml-4 mt-2 text-sm text-blue-800 underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2"
                        type="button"
                        onClick={() => setCaseIntakeId(item.id)}
                      >
                        Crear caso validado
                      </button>
                    )}
                </li>
              ))}
            </ul>
          )}
          {reviewId && canClassify && (
            <form onSubmit={submitClassification} className="space-y-3 rounded-lg border p-4">
              <h3 className="font-semibold">Clasificación humana del aviso</h3>
              <label className="block text-sm">
                Clasificar
                <select
                  className={inputClass}
                  value={classification}
                  onChange={(e) => setClassification(e.target.value as IntakeClassification)}
                >
                  <option value="PENDING_REVIEW">Seleccione…</option>
                  <option value="ACCEPTED">Validado</option>
                  <option value="NOT_COMPLAINT">No corresponde</option>
                  <option value="DUPLICATE">Duplicado</option>
                </select>
              </label>
              <label className="block text-sm">
                Motivo (obligatorio al descartar)
                <textarea
                  className={inputClass}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                />
              </label>
              <button disabled={mutate.isPending} className={buttonClass}>
                Guardar clasificación
              </button>
              <button
                type="button"
                className="ml-3 text-sm underline"
                onClick={() => setReviewId("")}
              >
                Cancelar
              </button>
            </form>
          )}
          {caseIntakeId && canEditCases && (
            <form onSubmit={submitCase} className="space-y-3 rounded-lg border p-4">
              <h3 className="font-semibold">Registrar caso a partir del aviso</h3>
              <label className="block text-sm">
                Tipo
                <select
                  className={inputClass}
                  value={caseType}
                  onChange={(e) => setCaseType(e.target.value)}
                >
                  <option value="QUEJA">Queja</option>
                  <option value="RECLAMO">Reclamo</option>
                </select>
              </label>
              <label className="block text-sm">
                Cliente
                <input
                  className={inputClass}
                  required
                  value={clientName}
                  onChange={(e) => setClientName(e.target.value)}
                />
              </label>
              <button disabled={mutate.isPending} className={buttonClass}>
                Registrar caso
              </button>
              <button
                type="button"
                className="ml-3 text-sm underline"
                onClick={() => setCaseIntakeId("")}
              >
                Cancelar
              </button>
            </form>
          )}
        </section>
      )}
    </main>
  );
}
