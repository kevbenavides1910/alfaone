/** Identificadores estables de dominio de negocio en la plataforma Alfa One. */
export type AppModuleId =
  | "core"
  | "presupuestos"
  | "ventas"
  | "facturacion"
  | "facturacionElectronica"
  | "cuentasPorPagar"
  | "pagos"
  | "quejas"
  | "documentosLegales"
  | "reportes"
  | "informesMensuales"
  | "inventario"
  | "disciplinario"
  | "empleados"
  | "empleadosNaf"
  | "nafOperaciones"
  | "sig"
  | "recorridos"
  | "ticketsTi"
  | "formularios"
  | "monitoreo"
  | "expedienteDigital"
  | "solicitudesRrhh"
  | "fingerSystem"
  | "planTrabajoMensual"
  | "plataforma"
  | "syntraAi";

export type AppModuleMeta = {
  id: AppModuleId;
  label: string;
  description: string;
  /** Rutas UI (App Router) que pertenecen al módulo. */
  uiRoutePrefixes: string[];
  /** Prefijos de API Route Handlers. */
  apiRoutePrefixes: string[];
  /** Carpetas de código donde vive la lógica hoy (Fase 2 → migrar a src/modules). */
  codePaths: string[];
  /** Modelos Prisma del dominio (referencia; no exhaustivo en presupuestos). */
  prismaModels: string[];
};
