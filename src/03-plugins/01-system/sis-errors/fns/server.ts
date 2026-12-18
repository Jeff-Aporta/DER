/**
 * fns/server.ts (plugin `errores`) — la LÓGICA del SERVER del plugin: lo que instala y lo que opera.
 *
 * Aquí vive el `setup` (la tabla, los tokens, la llave del día, el límite de los reportes anónimos, el contador de
 * repeticiones, los triggers del consumidor, la purga de lo resuelto y las tareas programadas) y el middleware global
 * (`onFallo`). El `server.ts` sólo lo CABLEA.
 *
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/errores.md
 */
import { sql } from "kysely";
import { HttpError } from "@Jeff-Aporta/DER/src/00-common/base.ts";
import type { FailureMiddleware } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import type { ServerController } from "@Jeff-Aporta/DER/src/02-controllers/server/controller.ts";
import type { ExtraRouteInput, ServerPlugin } from "@Jeff-Aporta/DER/src/02-controllers/server/schemas.ts";
import { stampChange } from "@Jeff-Aporta/DER/src/03-plugins/00-common/index.ts";
import { firmarHmac, verifyHmac } from "@Jeff-Aporta/DER/src/03-plugins/00-common/index.ts";
import { ipReal, serviceOf } from "@Jeff-Aporta/DER/src/03-plugins/00-common/index.ts";
import { ctrl } from "@Jeff-Aporta/DER/src/03-plugins/00-common/index.ts";
import { keysOf, llavesDe, llaveOfDayOf, llaveValida, gateAnonymous } from "./anonymous.ts";
import { bitacora } from "./context.ts";
import { failureOfRoute } from "./middleware.ts";
import { purgeResolved } from "./purge.ts";
import { registerFailure } from "./log.ts";
import { errorsController } from "./table.ts";
import { triggerTriggers } from "./triggers.ts";
import type { CtxTrigger, ErrorReport, ErrorsConfig, StateAbuse, EventTrigger, FailureRegisterable, LineProgress } from "../schemas.ts";
import { HEADER_HUELLA, HEADER_TOKEN_REPORT, COL_ERROR, COL_STATE, COL_FHMOD, COL_REPETITIONS, STATE_RESOLVED, HTTP_MANY_SOLICITUDES, HTTP_NO_AUTHORIZED, HTTP_NO_AVAILABLE, HTTP_WITHOUT_PERMISSION, MAX_BITACORA, MIN_CODE, MS_SEGUNDO, SECONDS_POR_MINUTE, TASK_PURGE, TIPO_SYSTEM } from "../schemas.ts";
import type { Verdict } from "@Jeff-Aporta/DER/src/03-plugins/05-operations-and-payments/ops-penalizaciones/index.ts";

/** Los plugins montados (para los hooks de la entidad): el de cada controller. */
const plugins = new WeakMap<object, ServerPlugin>();

/** La configuración ya validada del plugin. */
function cfgOf(p: ServerPlugin): ErrorsConfig { return p.cfg as ErrorsConfig; }

/** Token de un reporte: `<exp>.<firma>`. */
async function firmaTokenOf(cfg: ErrorsConfig, ierror: string): Promise<string> {
  const exp = Math.floor(Date.now() / MS_SEGUNDO) + cfg.tokenSeg;
  const firma = await firmarHmac(cfg.secret, `reporte:${ierror}:${exp}`);
  return `${exp}.${firma}`;
}

/** Exige el token del reporte en `x-reporte-token`. */
async function requiresTokenEn(cfg: ErrorsConfig, i: ExtraRouteInput): Promise<void> {
  const [exp, sig] = (i.request.headers.get(HEADER_TOKEN_REPORT) ?? "").split(".");
  const current = Number(exp) >= Math.floor(Date.now() / MS_SEGUNDO);
  if (!exp || !sig || !current || !(await verifyHmac(cfg.secret, `reporte:${i.params[COL_ERROR] ?? ""}:${exp}`, sig))) throw new HttpError(HTTP_NO_AUTHORIZED, "Token del reporte inválido o vencido");
}

/** Sin sesión confiable: la llave del día y el límite de abuso. Lanza o responde 429 si no pasa. */
async function requiresAnonymousEn(p: ServerPlugin, cfg: ErrorsConfig, llave: string | undefined, req: Request | undefined, ahora = Date.now()): Promise<Response | null> {
  if (!llaveValida(llave, await llavesDe(cfg.secret, ahora))) throw new HttpError(HTTP_WITHOUT_PERMISSION, "Llave pública del día inválida o vencida: pídela en errores/llave");
  const states = p.state["abusoAnonimo"] as Map<string, StateAbuse>;
  const huella = req?.headers.get(HEADER_HUELLA) ?? null;
  const rejection = gateAnonymous(states, keysOf(ipReal(p, req), huella), cfg, ahora);
  if (!rejection) return null;
  return Response.json({ error: rejection.motivo }, { status: HTTP_MANY_SOLICITUDES, headers: { "retry-after": String(Math.ceil(rejection.segundos)) } });
}

/** Sin sesión confiable: penalizaciones y código. Lanza o responde 429 si no pasa. */
async function requiresCodeEn(p: ServerPlugin, cfg: ErrorsConfig, code: string | undefined, req: Request | undefined): Promise<Response | null> {
  if (!cfg.codigo) throw new HttpError(HTTP_NO_AUTHORIZED, "Reportar requiere iniciar sesión");
  const multas = serviceOf<ServerPlugin>(p, "penalizaciones");
  if (!multas) throw new HttpError(HTTP_NO_AVAILABLE, "Penalizaciones no disponibles");
  const intento = { ambito: p.name, ip: ipReal(p, req) };
  const v = await multas["verificar"](intento) as Verdict;
  if (v.penalizado) {
    const seg = Math.ceil(v.restanteMs / MS_SEGUNDO);
    const minutes = Math.ceil(seg / SECONDS_POR_MINUTE);
    return Response.json({ error: `Demasiados intentos: espera ${minutes} min`, vector: v.vector }, { status: HTTP_MANY_SOLICITUDES, headers: { "retry-after": String(seg) } });
  }
  // se comparan firmas: el largo del código tampoco se filtra
  const dado = await firmarHmac(cfg.secret, code ?? "");
  if (!(await verifyHmac(cfg.secret, cfg.codigo, dado))) {
    await multas["fallo"](intento);
    throw new HttpError(HTTP_WITHOUT_PERMISSION, "Código de reporte incorrecto");
  }
  await multas["acierto"](intento);
  return null;
}

/** Cuenta una repetición del mismo fallo (atómico: `repeticiones + 1`) y lo deja en la bitácora. */
async function accountRepeticionEn(p: ServerPlugin, ierror: string): Promise<boolean> {
  const ahora = Date.now();
  const crud = ctrl(p, "errores");
  const table = errorsController(crud);
  const col = (f: string) => crud.col(null, f);
  const date = (field: string, ms: number) => crud.toDb(field, new Date(ms));
  const r = await sql`update ${sql.table(crud.table)} set ${col(COL_REPETITIONS)} = ${col(COL_REPETITIONS)} + 1, ${col(COL_FHMOD)} = ${date(COL_FHMOD, ahora)} where ${col(COL_ERROR)} = ${ierror} and ${col(COL_STATE)} <> ${STATE_RESOLVED}`.execute(crud.db.kysely);
  if (!Number(r.numAffectedRows ?? 0)) return false;
  try {
    const row = await table.get({ ierror });
    if (!row) return true;
    const line: LineProgress = { fh: new Date().toISOString(), agente: TIPO_SYSTEM, texto: `Repetición ${(row.repeticiones ?? 0) + 1}` };
    await table.put({ ierror, avance: [...bitacora(row.avance), line].slice(-MAX_BITACORA), ...stampChange() });
  } catch { /* el contador ya está: la bitácora es un extra */ }
  return true;
}

/** Los plugins montados: el de cada controller (lo usan los hooks de la entidad). */
function registerControllers(p: ServerPlugin): void { for (const c of p.list) plugins.set(c, p); }

/** Un error borrado (resuelto) se lleva sus archivos. */
export async function hookDeleteError(this: ServerController<any>, row: ErrorReport): Promise<void> {
  const p = plugins.get(this);
  if (!p) return;
  await p["olvidaArchivos"]([row.ierror]);
}
/** @deprecated Renombrado a `hookDeleteError` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const hookBorraError = hookDeleteError;


/** Igual en el borrado en plural (`DELETE errores`), la forma normal de cerrar lo resuelto. */
export async function hookDeleteErrors(this: ServerController<any>, rows: ErrorReport[]): Promise<void> {
  const p = plugins.get(this);
  if (!p) return;
  await p["olvidaArchivos"](rows.map((f) => f.ierror));
}
/** @deprecated Renombrado a `hookDeleteErrors` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const hookBorraErrores = hookDeleteErrors;


/**
 * Instala el plugin en el server: la tabla de errores, el token de los reportes, la llave del día, el límite de los
 * reportes anónimos, el contador de repeticiones, la cola de los triggers, la purga y las tareas programadas.
 */
export function instalaErrors(this: ServerPlugin): void {
  const cfg = cfgOf(this);
  if (cfg.codigo !== undefined && cfg.codigo.length < MIN_CODE) throw new Error("El código de reportes debe tener mínimo 8 caracteres");
  const crud = ctrl(this, "errores");
  const table = errorsController(crud);
  registerControllers(this);
  this.state["abusoAnonimo"] = new Map<string, StateAbuse>();
  this.state["enVuelo"] = new Map<string, Promise<ErrorReport | null>>();
  /** La tabla de errores, como la ve la lógica. */
  this["tabla"] = table;
  /** Token de un reporte: `<exp>.<firma>`. */
  this["firmaToken"] = (ierror: string): Promise<string> => firmaTokenOf(cfg, ierror);
  /** Exige el token del reporte en `x-reporte-token`. */
  this["exigeToken"] = (i: ExtraRouteInput): Promise<void> => requiresTokenEn(cfg, i);
  /** Sin sesión confiable: la llave del día y el límite de abuso. Lanza o responde 429 si no pasa. */
  this["exigeAnonimo"] = (llave: string | undefined, req: Request | undefined, ahora = Date.now()): Promise<Response | null> => requiresAnonymousEn(this, cfg, llave, req, ahora);
  /** Sin sesión confiable: penalizaciones y código. Lanza o responde 429 si no pasa. */
  this["exigeCodigo"] = (code: string | undefined, req: Request | undefined): Promise<Response | null> => requiresCodeEn(this, cfg, code, req);
  /** Cuenta una repetición del mismo fallo (atómico: `repeticiones + 1`) y lo deja en la bitácora. */
  this["cuentaRepeticion"] = (ierror: string): Promise<boolean> => accountRepeticionEn(this, ierror);
  /** Dispara los triggers del `cfg` para un evento (uno que falla nunca rompe el reporte). */
  this["dispararTriggers"] = async (event: EventTrigger, extra: Partial<CtxTrigger> = {}): Promise<number> => {
    const corridos = await triggerTriggers(cfg, event, extra);
    return corridos;
  };
  /** La llave pública del día (rota a medianoche UTC) que exigen los reportes anónimos. */
  this["llaveDelDia"] = async (): Promise<{ llave: string; dia: string; expira: string }> => {
    const llave = await llaveOfDayOf(cfg.secret, Date.now());
    return llave;
  };
  /** Registra directo en la tabla un fallo del server (un endpoint que revienta). */
  this["registrarFallo"] = async (failure: FailureRegisterable): Promise<ErrorReport | null> => {
    const row = await registerFailure({
      tabla: table,
      enVuelo: this.state["enVuelo"] as Map<string, Promise<ErrorReport | null>>,
      cuentaRepeticion: (ierror) => this["cuentaRepeticion"](ierror),
      disparaTriggers: (event, extra) => this["dispararTriggers"](event, extra),
      fallo: failure,
    });
    return row;
  };
  /** Borra los errores `resuelto` (y sus archivos); es lo que corre la tarea programada de purga. */
  this["purgaResueltos"] = async (): Promise<number> => {
    const borrados = await purgeResolved(this);
    return borrados;
  };
  /** Borra los archivos de los errores eliminados. */
  this["olvidaArchivos"] = async (ids: string[]): Promise<void> => {
    const files = serviceOf<ServerPlugin>(this, "archivos");
    if (files && ids.length) await files["olvidarDe"](this.name, ids);
  };
  /** Las tareas programadas del plugin (la purga de lo resuelto). */
  this["tareas"] = () => [
    { nombre: TASK_PURGE, cron: cfg.purgaResueltosCron, handler: () => this["purgaResueltos"]() },
  ];
}
/** @deprecated Renombrado a `instalaErrors` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const instalaErrores = instalaErrors;


/** El MIDDLEWARE GLOBAL: toda ruta que falle (5xx o excepción) deja su error en la tabla. */
export async function operateFailure(this: ServerPlugin, failure: FailureMiddleware): Promise<void> {
  const cfg = cfgOf(this);
  const registerable = failureOfRoute(cfg, failure, this);
  if (!registerable) return;
  await this["registrarFallo"](registerable);
}
/** @deprecated Renombrado a `operateFailure` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const operaFallo = operateFailure;

