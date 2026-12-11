/**
 * Plugin de errores: el JSON TRANSVERSAL. El SISTEMA GENÉRICO DE ERRORES de cualquier app, atendido por personas o agentes:
 *
 *   errores (ierror, titulo, descripcion, transcripcion, tipo, categoria, severidad, estado, ruta, url, html, contexto, huella, repeticiones, asignado_a, asignado_tipo, fasignado, resuelto_por, fhresuelto, avance, + auditoría)
 *
 * De dónde viene: `sistema` (el middleware global capturó un 5xx o una excepción de cualquier ruta), `cliente` (la UI/UX
 * o el comportamiento de la app en el navegador), `manual` (una persona lo reportó) o `test`.
 * Su ciclo de vida: `abierto` → `asignado` (a un humano o a un agente) → `resuelto`.
 *
 * Quien reporta: `reportarError` → `adjuntarError` por archivo → `errorListo`, y lo sigue con `seguimientoError`.
 * Quien atiende: `colaErrores` → `tomarError` (solo uno gana) o `asignarError` → `avanceError`… → `resolverError`.
 *
 * ```ts
 * const errores = createClient(erroresPlugin, { baseUrl: "/api", headers: auth.headers });
 * const { ierror, token } = await errores["reportarError"]({ descripcion: "No guarda", ruta: "/crm", codigo, adjuntos: 1 });
 * await errores.adjuntarError(ierror, token, captura);
 * await errores.errorListo(ierror, token);
 * ```
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular: https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/errores.md
 */
import { administrable, b36, exposed, nonNullable, pk, pks, security } from "@Jeff-Aporta/DER/src/00-common/banderas.ts";
import type { ClientPlugin, PluginDef } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import { COLUMNAS_AUDITORIA } from "@Jeff-Aporta/DER/src/03-plugins/00-common/auditoria.ts";
import { conToken } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-errores/fns/contexto.ts";
import type { AdjuntoResultado, AsignarErrorInput, AvanceInput, DetalleError, ErrorReporte, FiltrosCola, LlaveDelDia, ReporteCreado, ReportarInput, ResumenErrores, SeguimientoError, TomarInput, TomarLoteInput } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-errores/schemas.ts";
import { ZAsignarInput, ZAvanceInput, ZReportarInput, ZTomarInput, ZTomarLoteInput, ESTADO_ABIERTO, TIPO_MANUAL } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-errores/schemas.ts";

export * from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-errores/schemas.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-errores/fns/contexto.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-errores/fns/consulta.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-errores/fns/estado.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-errores/fns/middleware.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-errores/fns/registro.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-errores/fns/tabla.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-errores/fns/triggers.ts";

/** JSON transversal de errores: la entidad (CRUD para administrar) y sus paths. */
export const erroresPlugin: PluginDef = {
  name: "errores",
  singular: "error",
  plural: "errores",
  entities: {
    errores: {
      name: "@name.error",
      singular: "@singular",
      plural: "@plural",
      table: "sis_errores",
      exposed,
      administrable,
      security,
      schema: {
        columns: {
          ierror: { type: "string", pk, b36, length: 40 },
          titulo: { type: "string", length: 200, nonNullable },
          descripcion: { type: "text" },
          transcripcion: { type: "text" },
          tipo: { type: "string", length: 12, nonNullable, default: TIPO_MANUAL },
          categoria: { type: "string", length: 20 },
          severidad: { type: "string", length: 10 },
          estado: { type: "string", length: 12, nonNullable, default: ESTADO_ABIERTO },
          ruta: { type: "string", length: 1000 },
          url: { type: "string", length: 2000 },
          html: { type: "text" },
          contexto: { type: "json" },
          huella: { type: "string", length: 64 },
          repeticiones: { type: "int", nonNullable, default: 0 },
          asignado_a: { type: "string", length: 120 },
          asignado_tipo: { type: "string", length: 10 },
          fasignado: { type: "datetime" },
          resuelto_por: { type: "string", length: 120 },
          fhresuelto: { type: "datetime" },
          avance: { type: "json" },
          solicitud: { type: "datetime" },
          solicitado_por: { type: "string", length: 120 },
          ...COLUMNAS_AUDITORIA,
        },
      },
      paths: {
        reportarError: {
          method: "POST",
          path: "reportar",
          prefix: "plural",
          security: false,
          zod: ZReportarInput,
          returns: "json",
          action: {
            /** `POST errores/reportar`: con sesión confiable pasa directo; sin ella exige `codigo` o la llave del día. */
            fn: function reportarError(this: ClientPlugin, input: ReportarInput): Promise<ReporteCreado> {
              return this.call<ReporteCreado>("reportarError", input);
            },
          },
        },
        adjuntarError: {
          method: "POST",
          path: "adjuntos",
          prefix: "singular",
          pks,
          security: false,
          returns: "json",
          action: {
            /** `POST error/{id}/adjuntos`: un archivo (captura, nota de voz…); lo que pase con él lo decide el proveedor de LLM del consumidor. */
            fn: async function adjuntarError(this: ClientPlugin, ierror: string, token: string, archivo: Blob, nombre?: string): Promise<AdjuntoResultado> {
              const n = nombre ?? (archivo as Blob & { name?: string }).name ?? "adjunto";
              const headers = { "content-type": "application/octet-stream", "x-archivo-mime": archivo.type || "application/octet-stream", "x-archivo-nombre": encodeURIComponent(n) };
              const r = await conToken(this, `error/${ierror}/adjuntos`, token, { method: "POST", headers, body: archivo }) as AdjuntoResultado;
              return r;
            },
          },
        },
        errorListo: {
          method: "POST",
          path: "listo",
          prefix: "singular",
          pks,
          security: false,
          returns: "json",
          action: {
            /** `POST error/{id}/listo`: ya subió todo; el reporte entra a la cola. */
            fn: async function errorListo(this: ClientPlugin, ierror: string, token: string): Promise<ReporteCreado> {
              const r = await conToken(this, `error/${ierror}/listo`, token, { method: "POST" }) as ReporteCreado;
              return r;
            },
          },
        },
        seguimientoError: {
          method: "GET",
          path: "seguimiento",
          prefix: "singular",
          pks,
          security: false,
          returns: "json",
          action: {
            /** `GET error/{id}/seguimiento`: estado y bitácora para quien reportó. */
            fn: async function seguimientoError(this: ClientPlugin, ierror: string, token: string): Promise<SeguimientoError> {
              const r = await conToken(this, `error/${ierror}/seguimiento`, token) as SeguimientoError;
              return r;
            },
          },
        },
        colaErrores: {
          method: "GET",
          path: "cola",
          prefix: "plural",
          security,
          returns: "json",
          action: {
            /** `GET errores/cola`: lo que se puede atender ahora (filtros: `estado`, `tipo`, `categoria`, `severidad`, `asignado_a`). */
            fn: function colaErrores(this: ClientPlugin, filtros?: FiltrosCola): Promise<ErrorReporte[]> {
              return this.call<ErrorReporte[]>("colaErrores", filtros);
            },
          },
          variant: {
            /** `GET errores/cola?todos=1`: TODO lo que sigue abierto (no sólo lo tomable): lo usa la pila de medianoche. */
            colaErroresTodos(this: ClientPlugin): Promise<ErrorReporte[]> {
              return this.call<ErrorReporte[]>("colaErrores", undefined, { todos: "1" });
            },
          },
        },
        vigilanteErrores: {
          method: "GET",
          path: "vigilante",
          prefix: "plural",
          security,
          returns: "json",
          action: {
            /** `GET errores/vigilante`: el resumen con los contadores y la lista de lo que hay que atender. */
            fn: function vigilanteErrores(this: ClientPlugin, filtros?: FiltrosCola): Promise<{ resumen: ResumenErrores; errores: ErrorReporte[] }> {
              return this.call<{ resumen: ResumenErrores; errores: ErrorReporte[] }>("vigilanteErrores", filtros);
            },
          },
        },
        detalleError: {
          method: "GET",
          path: "detalle",
          prefix: "singular",
          pks,
          security,
          returns: "json",
          action: {
            /** `GET error/{id}/detalle`: la fila completa (HTML incluido) y sus archivos con URL. */
            fn: function detalleError(this: ClientPlugin, ierror: string): Promise<DetalleError> {
              return this.call<DetalleError>("detalleError", undefined, { ierror });
            },
          },
        },
        llaveReportes: {
          method: "GET",
          path: "llave",
          prefix: "plural",
          security: false,
          returns: "json",
          action: {
            /** `GET errores/llave`: la llave pública del día que exigen los reportes anónimos (rota a medianoche UTC). */
            fn: function llaveReportes(this: ClientPlugin): Promise<LlaveDelDia> {
              return this.call<LlaveDelDia>("llaveReportes");
            },
          },
        },
        solicitarSolucion: {
          method: "POST",
          path: "solicitar",
          prefix: "singular",
          pks,
          security,
          returns: "json",
          action: {
            /** `POST error/{id}/solicitar`: pide que se solucione (solo el rol auditor); lanza el agente del consumidor. Nunca se resuelve solo. */
            fn: function solicitarSolucion(this: ClientPlugin, ierror: string): Promise<ErrorReporte> {
              return this.call<ErrorReporte>("solicitarSolucion", {}, { ierror });
            },
          },
        },
        asignarError: {
          method: "POST",
          path: "asignar",
          prefix: "singular",
          pks,
          security,
          zod: ZAsignarInput,
          returns: "json",
          action: {
            /** `POST error/{id}/asignar`: se lo asigna a un humano o a un agente (pasa a `asignado`). */
            fn: function asignarError(this: ClientPlugin, ierror: string, input: AsignarErrorInput): Promise<ErrorReporte> {
              return this.call<ErrorReporte>("asignarError", input, { ierror });
            },
          },
        },
        tomarError: {
          method: "POST",
          path: "tomar",
          prefix: "singular",
          pks,
          security,
          zod: ZTomarInput,
          returns: "json",
          action: {
            /** `POST error/{id}/tomar`: lo marca `asignado` a ese agente de forma atómica; si otro lo tiene responde 409. */
            fn: function tomarError(this: ClientPlugin, ierror: string, input: TomarInput): Promise<ErrorReporte> {
              return this.call<ErrorReporte>("tomarError", input, { ierror });
            },
          },
        },
        tomarLoteErrores: {
          method: "POST",
          path: "tomar-lote",
          prefix: "plural",
          security,
          zod: ZTomarLoteInput,
          returns: "json",
          action: {
            /** `POST errores/tomar-lote`: toma ATÓMICA un lote de errores abiertos de los tipos indicados (de cada error sólo uno gana). */
            fn: function tomarLoteErrores(this: ClientPlugin, input: TomarLoteInput): Promise<ErrorReporte[]> {
              return this.call<ErrorReporte[]>("tomarLoteErrores", input);
            },
          },
        },
        avanceError: {
          method: "POST",
          path: "avance",
          prefix: "singular",
          pks,
          security,
          zod: ZAvanceInput,
          returns: "json",
          action: {
            /** `POST error/{id}/avance`: agrega a la bitácora y renueva la asignación (latido del agente). */
            fn: function avanceError(this: ClientPlugin, ierror: string, input: AvanceInput): Promise<ErrorReporte> {
              return this.call<ErrorReporte>("avanceError", input, { ierror });
            },
          },
        },
        soltarError: {
          method: "POST",
          path: "soltar",
          prefix: "singular",
          pks,
          security,
          zod: ZAvanceInput,
          returns: "json",
          action: {
            /** `POST error/{id}/soltar`: no se pudo resolver; vuelve a `abierto` con la nota en la bitácora. */
            fn: function soltarError(this: ClientPlugin, ierror: string, input: AvanceInput): Promise<ErrorReporte> {
              return this.call<ErrorReporte>("soltarError", input, { ierror });
            },
          },
        },
        resolverError: {
          method: "POST",
          path: "resolver",
          prefix: "singular",
          pks,
          security,
          zod: ZAvanceInput,
          returns: "json",
          action: {
            /** `POST error/{id}/resolver`: lo resuelve (pasa a `resuelto`) y deja la nota en la bitácora. */
            fn: function resolverError(this: ClientPlugin, ierror: string, input: AvanceInput): Promise<ErrorReporte> {
              return this.call<ErrorReporte>("resolverError", input, { ierror });
            },
          },
        },
        abrirError: {
          method: "POST",
          path: "abrir",
          prefix: "singular",
          pks,
          security,
          zod: ZAvanceInput,
          returns: "json",
          action: {
            /** `POST error/{id}/abrir`: lo reabre (vuelve a `abierto`) con la nota en la bitácora. */
            fn: function abrirError(this: ClientPlugin, ierror: string, input: AvanceInput): Promise<ErrorReporte> {
              return this.call<ErrorReporte>("abrirError", input, { ierror });
            },
          },
        },
      },
    },
  },
};
