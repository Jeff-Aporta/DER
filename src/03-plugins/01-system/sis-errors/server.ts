/**
 * Plugin de errores (server). Es el CABLEADO: las rutas, los hooks, el middleware global y el MCP. La lógica vive en `fns/`.
 *
 * Lo externo llega por enlaces del consumidor. `services.enlaces` (quién es confiable, IP real, qué hacer al recibir un
 * reporte), `archivos` y `penalizaciones` (los otros plugins) y `llm` (controller de proveedor: decide qué pasa con cada
 * adjunto), más `ipDe` (IP real según el host). Cada uno se busca en `services` y luego en el singleton `servicios`.
 *
 * El MIDDLEWARE GLOBAL (`onFallo`): toda ruta que devuelva 5xx o lance una excepción deja su error en la tabla, con la
 * causa, el stack, la ruta, el método y la sesión; la `huella` deduplica y `repeticiones` cuenta.
 *
 * ```ts
 * const errores = createServer(errorsServer, { db, cfg: { secret: "env:JWT_SECRET", codigo: "env:ERRORES_CODIGO", app: "crm" }, services: { archivos, penalizaciones: multas, enlaces } });
 * ```
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/errores.md
 */
import { Obj } from "@Jeff-Aporta/DER/src/00-common/base.ts";
import type { FailureMiddleware } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import type { ServerPlugin, ServerPluginDef } from "@Jeff-Aporta/DER/src/02-controllers/server/schemas.ts";
import { errorsPlugin } from "./client.ts";
import { hookDeleteError, hookDeleteErrors, instalaErrors, operateFailure } from "./fns/server.ts";
import { routeOpenError, routeAssignError, routeProgressError, routeAttachError, routeQueueErrors, routeDetailError, routeErrorReady, routeLlaveReports, routeReportError, routeResolveError, routeSeguimientoError, routeRequestSolution, routeSoltarError, routeTakeError, routeWatchdogErrors } from "./fns/routes.ts";
import { RENAMES_ERRORS } from "./schemas.ts";
import { COL_STATE, COL_FHCRE, MCP_ERRORS, ZErrorsConfig } from "./schemas.ts";

export * from "./client.ts";
export * from "./fns/on-error.ts";
export * from "./fns/purge.ts";

/** JSON del server de errores: `errorsPlugin` + handlers + MCP. */
export const errorsServer: ServerPluginDef = Obj.insert(errorsPlugin, {
  renombres: RENAMES_ERRORS,
  mcp: MCP_ERRORS,
  cfg: ZErrorsConfig,
  /** Lo que el plugin publica por MCP (sis-mcp lo lee como `def.mcp`): la cola de errores y sus rutas. */
  entities: {
    errores: {
      hooks: {
        /** Un error borrado (resuelto) se lleva sus archivos. */
        afterDelete: hookDeleteError,
        /** Igual en el borrado en plural (`DELETE errores`), la forma normal de cerrar lo resuelto. */
        afterDeleteList: hookDeleteErrors,
      },
      indexes: [{ columns: [COL_STATE, COL_FHCRE], name: "ix_sis_errores_estado" }],
      paths: {
        reportarError: { handler: routeReportError },
        attachError: { handler: routeAttachError },
        errorListo: { handler: routeErrorReady },
        seguimientoError: { handler: routeSeguimientoError },
        colaErrores: { handler: routeQueueErrors },
        vigilanteErrores: { handler: routeWatchdogErrors },
        detalleError: { handler: routeDetailError },
        llaveReportes: { handler: routeLlaveReports },
        solicitarSolucion: { handler: routeRequestSolution },
        asignarError: { handler: routeAssignError },
        tomarError: { handler: routeTakeError },
        avanceError: { handler: routeProgressError },
        soltarError: { handler: routeSoltarError },
        resolverError: { handler: routeResolveError },
        openError: { handler: routeOpenError },
      },
    },
  },
  setup(this: ServerPlugin) { instalaErrors.call(this); },
  /** El MIDDLEWARE GLOBAL: toda ruta que falle (5xx o excepción) deja su error en la tabla. */
  async onFallo(this: ServerPlugin, failure: FailureMiddleware): Promise<void> {
    await operateFailure.call(this, failure);
  },
}) as ServerPluginDef;

/* Alias de compatibilidad (migración de idioma, 11-dic-2026): el nombre viejo sigue funcionando para
   los consumidores que aún lo usan. Se retira en la Ola 6 del plan de idioma. */
/** @deprecated Renombrado a `errorsServer` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const erroresServer = errorsServer;
