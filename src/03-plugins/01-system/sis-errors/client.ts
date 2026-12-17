/**
 * Plugin de errores: el JSON TRANSVERSAL. El SISTEMA GENÉRICO DE ERRORES de cualquier app, atendido por personas o agentes:
 *
 *   errores (ierror, titulo, descripcion, transcripcion, tipo, categoria, severidad, estado, ruta, url, html, contexto, huella, repeticiones, asignado_a, asignado_tipo, fasignado, resuelto_por, fhresuelto, avance, + auditoría)
 *
 * De dónde viene: `sistema` (el middleware global capturó un 5xx o una excepción de cualquier ruta), `cliente` (la UI/UX
 * o el comportamiento de la app en el navegador), `manual` (una persona lo reportó) o `test`.
 * Su ciclo de vida: `abierto` → `asignado` (a un humano o a un agente) → `resuelto`.
 *
 * Quien reporta: `reportarError` → `attachError` por archivo → `errorListo`, y lo sigue con `seguimientoError`.
 * Quien atiende: `colaErrores` → `tomarError` (solo uno gana) o `asignarError` → `avanceError`… → `resolverError`.
 *
 * ```ts
 * const errores = createClient(errorsPlugin, { baseUrl: "/api", headers: auth.headers });
 * const { ierror, token } = await errores["reportarError"]({ descripcion: "No guarda", ruta: "/crm", codigo, adjuntos: 1 });
 * await errores.attachError(ierror, token, captura);
 * await errores.errorListo(ierror, token);
 * ```
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular: https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/errores.md
 */
import { administrable, b36, exposed, nonNullable, pk, pks, security } from "@Jeff-Aporta/DER/src/00-common/flags.ts";
import type { ClientPlugin, PluginDef } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import { COLUMNAS_AUDITORIA } from "@Jeff-Aporta/DER/src/03-plugins/00-common/client.ts";
import { conToken } from "./fns/context.ts";
import type { AdjuntoResultado, AsignarErrorInput, AvanceInput, DetalleError, ErrorReporte, FiltrosCola, LlaveDelDia, ReporteCreado, ReportarInput, ResumenErrores, SeguimientoError, TomarInput } from "./schemas.ts";
import { ZAsignarInput, ZAvanceInput, ZReportarInput, ZTomarInput, ESTADO_ABIERTO, TIPO_MANUAL } from "./schemas.ts";

export * from "./schemas.ts";
export * from "./fns/context.ts";
export * from "./fns/query.ts";
export * from "./fns/state.ts";
export * from "./fns/middleware.ts";
export * from "./fns/triggers.ts";

/** JSON transversal de errores: la entidad (CRUD para administrar) y sus paths. */
export const errorsPlugin: PluginDef = {
  name: "errores",
  description: "Sistema genérico de errores de cualquier app: recoge los fallos de las rutas, los reportes del cliente y los manuales, y deja que un humano o un agente los tome, informe su avance y los resuelva (abierto, asignado, resuelto).",
  singular: "error",
  plural: "errores",
  entities: {
    errores: {
      name: "@name.error",
      singular: "@singular",
      plural: "@plural",
      table: "sis_errores",
      description: "Un error o reporte con su ciclo de vida: de dónde vino, qué pasó, quién lo atiende y su bitácora de avance; el mismo fallo repetido suma a un contador en vez de crear otra fila.",
      exposed,
      administrable,
      security,
      schema: {
        description: "Tabla `sis_errores`: una fila por error o reporte, con su estado, su asignación y su bitácora.",
        columns: {
          ierror: { type: "string", pk, b36, length: 40, description: "Identificador del error: texto en base 36 que genera el motor y es la llave primaria." },
          titulo: { type: "string", length: 200, nonNullable, description: "Título corto del error." },
          descripcion: { type: "text", description: "Texto que describe lo ocurrido, tal como lo escribió quien reportó o lo capturó el middleware." },
          transcripcion: { type: "text", description: "Texto obtenido de un adjunto de audio o imagen por el proveedor de LLM del consumidor." },
          tipo: { type: "string", length: 12, nonNullable, default: TIPO_MANUAL, description: "Origen del error: `sistema` (middleware), `cliente` (UI o comportamiento en el navegador), `manual` (una persona) o `test`." },
          categoria: { type: "string", length: 20, description: "Clasificación de un error de cliente: `ui`, `ux` o `comportamiento`." },
          severidad: { type: "string", length: 10, description: "Gravedad del error." },
          estado: { type: "string", length: 12, nonNullable, default: ESTADO_ABIERTO, description: "Etapa del ciclo de vida: `abierto`, `asignado` o `resuelto`." },
          ruta: { type: "string", length: 1000, description: "Ruta de la app (o de la API) donde ocurrió el error." },
          url: { type: "string", length: 2000, description: "URL completa donde ocurrió el error." },
          html: { type: "text", description: "HTML de la pantalla en el momento del error, recortado a un máximo configurable." },
          contexto: { type: "json", description: "JSON con el contexto técnico: causa, stack, método, sesión, controller, entrada saneada, versión y nodo." },
          huella: { type: "string", length: 64, description: "Hash de controller, método, ruta, mensaje y primera línea propia del stack; sirve para agrupar el mismo fallo." },
          repeticiones: { type: "int", nonNullable, default: 0, description: "Veces que el mismo fallo se repitió sin crear una fila nueva." },
          asignado_a: { type: "string", length: 120, description: "Persona o agente a quien está asignado el error." },
          asignado_tipo: { type: "string", length: 10, description: "Si quien atiende es un `humano` o un `agente`." },
          fasignado: { type: "datetime", description: "Fecha y hora de la asignación; si no hay avance en el tiempo configurado, la asignación vence." },
          resuelto_por: { type: "string", length: 120, description: "Quien resolvió el error." },
          fhresuelto: { type: "datetime", description: "Fecha y hora en que se resolvió el error." },
          avance: { type: "json", description: "Bitácora JSON con una línea por cada cambio y por cada avance informado." },
          solicitud: { type: "datetime", description: "Fecha y hora en que un auditor solicitó que se solucione el error." },
          solicitado_por: { type: "string", length: 120, description: "Auditor que solicitó la solución." },
          ...COLUMNAS_AUDITORIA,
        },
      },
      paths: {
        reportarError: {
          description: "Crea un reporte de error y devuelve su id y un token de corta vida; con sesión confiable pasa directo y sin ella exige el código o la llave del día.",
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
        attachError: {
          description: "Sube un archivo al reporte (captura, nota de voz); lo que se haga con él lo decide el proveedor de LLM del consumidor. Exige el token del reporte.",
          method: "POST",
          path: "adjuntos",
          prefix: "singular",
          pks,
          security: false,
          returns: "json",
          action: {
            /** `POST error/{id}/adjuntos`: un archivo (captura, nota de voz…); lo que pase con él lo decide el proveedor de LLM del consumidor. */
            fn: async function attachError(this: ClientPlugin, ierror: string, token: string, archivo: Blob, nombre?: string): Promise<AdjuntoResultado> {
              const n = nombre ?? (archivo as Blob & { name?: string }).name ?? "adjunto";
              const headers = { "content-type": "application/octet-stream", "x-archivo-mime": archivo.type || "application/octet-stream", "x-archivo-nombre": encodeURIComponent(n) };
              const r = await conToken(this, `error/${ierror}/adjuntos`, token, { method: "POST", headers, body: archivo }) as AdjuntoResultado;
              return r;
            },
          },
        },
        errorListo: {
          description: "Marca que el reporte ya subió todos sus adjuntos y lo deja en la cola; dispara el evento `listo`.",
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
          description: "Devuelve el estado y la bitácora del reporte para quien lo creó; exige el token del reporte.",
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
          description: "Lista lo que se puede atender ahora, filtrable por estado, tipo, categoría, severidad y asignado.",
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
        },
        vigilanteErrores: {
          description: "Devuelve el resumen con los contadores y la lista de lo que hay que atender.",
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
          description: "Devuelve la fila completa del error (con su HTML) y sus archivos con URL.",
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
          description: "Devuelve la llave pública del día que exigen los reportes anónimos; rota a medianoche UTC.",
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
          description: "Pide que se solucione el error (solo el rol auditor) y avisa al consumidor para que lance su agente; nunca lo resuelve solo.",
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
          description: "Asigna el error a un humano o a un agente y lo pasa a `asignado`.",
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
          description: "Un agente toma el error de forma atómica y lo deja `asignado`; si otro ya lo tiene responde 409.",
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
        avanceError: {
          description: "Agrega una línea a la bitácora y renueva la asignación (el latido del agente).",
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
          description: "El agente deja el error porque no pudo resolverlo; vuelve a `abierto` con la nota en la bitácora.",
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
          description: "Resuelve el error (pasa a `resuelto`) y deja la nota en la bitácora.",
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
        openError: {
          description: "Reabre el error (vuelve a `abierto`) con la nota en la bitácora.",
          method: "POST",
          path: "abrir",
          prefix: "singular",
          pks,
          security,
          zod: ZAvanceInput,
          returns: "json",
          action: {
            /** `POST error/{id}/abrir`: lo reabre (vuelve a `abierto`) con la nota en la bitácora. */
            fn: function openError(this: ClientPlugin, ierror: string, input: AvanceInput): Promise<ErrorReporte> {
              return this.call<ErrorReporte>("openError", input, { ierror });
            },
          },
        },
      },
    },
  },
};

/* Alias de compatibilidad (migración de idioma, 11-dic-2026): el nombre viejo sigue funcionando para
   los consumidores que aún lo usan. Se retira en la Ola 6 del plan de idioma. */
/** @deprecated Renombrado a `errorsPlugin` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const erroresPlugin = errorsPlugin;
