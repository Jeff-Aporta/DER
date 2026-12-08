/**
 * Plugin de errores: el JSON TRANSVERSAL. Reportes de error de cualquier app, atendidos por agentes:
 *
 *   errores (ierror, titulo, descripcion, transcripcion, tipo, severidad, estado, ruta, url, html, contexto, huella, repeticiones, atendido_por, ftoma, avance, + auditoría)
 *
 * Quien reporta: `reportarError` → `adjuntarError` por archivo → `errorListo`, y lo sigue con `seguimientoError`.
 * Quien atiende: `colaErrores` → `tomarError` (solo uno gana) → `avanceError`… → `DELETE errores` con los atendidos (o `soltarError`).
 *
 * El `tipo` dice de dónde viene el error: `sistema` (lo capturó un controller), `reportado` (una persona) o `test`.
 * Los de `sistema` se deduplican por `huella` (hash de controller + mensaje + primera línea propia del stack) y se cuentan
 * en `repeticiones`.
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
import { administrable, autoincrement, exposed, nonNullable, pk, pks, security } from "@Jeff-Aporta/DER/src/00-common/banderas.ts";
import type { ClientPlugin, PluginDef } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import { COLUMNAS_AUDITORIA } from "@Jeff-Aporta/DER/src/03-plugins/00-common/auditoria.ts";
import { conToken } from "@Jeff-Aporta/DER/src/03-plugins/05-operacion-y-pagos/ops-errores/lu/contexto.ts";
import { type AdjuntoResultado, type AvanceInput, type DetalleError, type ErrorReporte, type LlaveDelDia, type ReporteCreado, type ReportarInput, type SeguimientoError, type TomarInput, type TomarLoteInput, ZAvanceInput, ZReportarInput, ZTomarInput, ZTomarLoteInput } from "@Jeff-Aporta/DER/src/03-plugins/05-operacion-y-pagos/ops-errores/schemas.ts";

export * from "@Jeff-Aporta/DER/src/03-plugins/05-operacion-y-pagos/ops-errores/schemas.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/05-operacion-y-pagos/ops-errores/lu/contexto.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/05-operacion-y-pagos/ops-errores/lu/triggers.ts";

/** JSON transversal de errores: la entidad (CRUD para administrar; `DELETE errores` borra los atendidos) y sus paths. */
export const erroresPlugin: PluginDef = {
  name: "errores",
  singular: "error",
  plural: "errores",
  entities: {
    errores: {
      name: "@name.error",
      singular: "@singular",
      plural: "@plural",
      table: "ops_errores",
      exposed,
      administrable,
      security,
      schema: {
        columns: {
          ierror: { type: "int", pk, autoincrement },
          titulo: { type: "string", length: 200, nonNullable },
          descripcion: { type: "text" },
          transcripcion: { type: "text" },
          tipo: { type: "string", length: 12, nonNullable, default: "reportado" },
          severidad: { type: "string", length: 10 },
          estado: { type: "string", length: 12, nonNullable, default: "pendiente" },
          ruta: { type: "string", length: 1000 },
          url: { type: "string", length: 2000 },
          html: { type: "text" },
          contexto: { type: "json" },
          huella: { type: "string", length: 64 },
          repeticiones: { type: "int", nonNullable, default: 0 },
          atendido_por: { type: "string", length: 120 },
          ftoma: { type: "datetime" },
          avance: { type: "json" },
          atendido: { type: "bool", default: false },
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
          ops: {
            /** `POST errores/reportar`: con sesión confiable pasa directo; sin ella exige `codigo` y aplica penalizaciones. */
            reportarError(this: ClientPlugin, input: ReportarInput): Promise<ReporteCreado> {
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
          ops: {
            /** `POST error/{id}/adjuntos`: un archivo (captura, nota de voz…); lo que pase con él lo decide el proveedor de LLM del consumidor. */
            async adjuntarError(this: ClientPlugin, ierror: number, token: string, archivo: Blob, nombre?: string): Promise<AdjuntoResultado> {
              const n = nombre ?? (archivo as Blob & { name?: string }).name ?? "adjunto";
              const headers = { "content-type": "application/octet-stream", "x-archivo-mime": archivo.type || "application/octet-stream", "x-archivo-nombre": encodeURIComponent(n) };
              return await conToken(this, `error/${ierror}/adjuntos`, token, { method: "POST", headers, body: archivo }) as AdjuntoResultado;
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
          ops: {
            /** `POST error/{id}/listo`: ya subió todo; el reporte entra a la cola. */
            async errorListo(this: ClientPlugin, ierror: number, token: string): Promise<ReporteCreado> {
              return await conToken(this, `error/${ierror}/listo`, token, { method: "POST" }) as ReporteCreado;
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
          ops: {
            /** `GET error/{id}/seguimiento`: estado y bitácora para quien reportó. */
            async seguimientoError(this: ClientPlugin, ierror: number, token: string): Promise<SeguimientoError> {
              return await conToken(this, `error/${ierror}/seguimiento`, token) as SeguimientoError;
            },
          },
        },
        colaErrores: {
          method: "GET",
          path: "cola",
          prefix: "plural",
          security,
          returns: "json",
          ops: {
            /** `GET errores/cola`: lo que se puede tomar ahora, los más viejos primero (sin el HTML). */
            colaErrores(this: ClientPlugin): Promise<ErrorReporte[]> {
              return this.call<ErrorReporte[]>("colaErrores");
            },
            /** `GET errores/cola?todos=1`: TODO lo que sigue abierto (no sólo lo tomable): lo usa la pila de medianoche. */
            colaErroresTodos(this: ClientPlugin): Promise<ErrorReporte[]> {
              return this.call<ErrorReporte[]>("colaErrores", { todos: "1" });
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
          ops: {
            /** `GET error/{id}/detalle`: la fila completa (HTML incluido) y sus archivos con URL. */
            detalleError(this: ClientPlugin, ierror: number): Promise<DetalleError> {
              return this.call<DetalleError>("detalleError", undefined, { ierror: String(ierror) });
            },
          },
        },
        llaveReportes: {
          method: "GET",
          path: "llave",
          prefix: "plural",
          security: false,
          returns: "json",
          ops: {
            /** `GET errores/llave`: la llave pública del día que exigen los reportes anónimos (rota a medianoche UTC). */
            llaveReportes(this: ClientPlugin): Promise<LlaveDelDia> {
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
          ops: {
            /** `POST error/{id}/solicitar`: pide que se solucione (solo el rol auditor); lanza el agente del consumidor. Nunca se resuelve solo. */
            solicitarSolucion(this: ClientPlugin, ierror: number): Promise<ErrorReporte> {
              return this.call<ErrorReporte>("solicitarSolucion", {}, { ierror: String(ierror) });
            },
          },
        },
        atendidoError: {
          method: "POST",
          path: "atendido",
          prefix: "singular",
          pks,
          security,
          zod: ZAvanceInput,
          returns: "json",
          ops: {
            /** `POST error/{id}/atendido`: lo marca atendido (columna `atendido`); la purga programada lo borra a medianoche. */
            atendidoError(this: ClientPlugin, ierror: number, input: AvanceInput): Promise<ErrorReporte> {
              return this.call<ErrorReporte>("atendidoError", input, { ierror: String(ierror) });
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
          ops: {
            /** `POST error/{id}/tomar`: lo marca `en_proceso` de forma atómica; si otro agente lo tiene responde 409. */
            tomarError(this: ClientPlugin, ierror: number, input: TomarInput): Promise<ErrorReporte> {
              return this.call<ErrorReporte>("tomarError", input, { ierror: String(ierror) });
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
          ops: {
            /** `POST errores/tomar-lote`: toma ATÓMICA un lote de errores pendientes de los tipos indicados (de cada error sólo uno gana). */
            tomarLoteErrores(this: ClientPlugin, input: TomarLoteInput): Promise<ErrorReporte[]> {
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
          ops: {
            /** `POST error/{id}/avance`: agrega a la bitácora y renueva la toma (latido del agente). */
            avanceError(this: ClientPlugin, ierror: number, input: AvanceInput): Promise<ErrorReporte> {
              return this.call<ErrorReporte>("avanceError", input, { ierror: String(ierror) });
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
          ops: {
            /** `POST error/{id}/soltar`: no se pudo resolver; vuelve a `pendiente` con la nota en la bitácora. */
            soltarError(this: ClientPlugin, ierror: number, input: AvanceInput): Promise<ErrorReporte> {
              return this.call<ErrorReporte>("soltarError", input, { ierror: String(ierror) });
            },
          },
        },
      },
    },
  },
};
