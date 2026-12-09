/**
 * fns/servidor.ts (plugin `errores`) — la LÓGICA del SERVER del plugin: lo que instala y lo que opera.
 *
 * Aquí vive el `setup` (la tabla, los tokens, la llave del día, el límite de los reportes anónimos, el contador de
 * repeticiones, la cola de los triggers, la purga de lo resuelto y las tareas programadas) y el middleware global
 * (`onFallo`). El `server.ts` sólo lo CABLEA.
 *
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/errores.md
 */
import { sql } from "kysely";
import { HttpError } from "@Jeff-Aporta/DER/src/00-common/base.ts";
import type { FalloMiddleware } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import type { ServerController } from "@Jeff-Aporta/DER/src/02-controllers/server/controller.ts";
import type { ExtraRouteInput, ServerPlugin } from "@Jeff-Aporta/DER/src/02-controllers/server/schemas.ts";
import { selloCambio } from "@Jeff-Aporta/DER/src/03-plugins/00-common/auditoria.ts";
import { firmarHmac, verificarHmac } from "@Jeff-Aporta/DER/src/03-plugins/00-common/crypto.ts";
import { ipReal, servicioDe } from "@Jeff-Aporta/DER/src/03-plugins/00-common/servicios.ts";
import { ctrl } from "@Jeff-Aporta/DER/src/03-plugins/00-common/tablas.ts";
import { clavesDe, llavesDe, llaveDelDiaDe, llaveValida, puertaAnonima } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-errores/fns/anonimos.ts";
import { bitacora } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-errores/fns/contexto.ts";
import { falloDeRuta } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-errores/fns/middleware.ts";
import { purgarResueltos } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-errores/fns/purga.ts";
import { registraFallo } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-errores/fns/registro.ts";
import { controladorErrores } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-errores/fns/tabla.ts";
import { disparaUmbral, dispararTriggers } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-errores/fns/triggers.ts";
import type { ColaOperaciones, CtxTrigger, ErrorReporte, ErroresConfig, EstadoAbuso, EventoTrigger, FalloRegistrable, LineaAvance } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-errores/schemas.ts";
import { AMBITO_ERRORES, CABECERA_HUELLA, CABECERA_TOKEN_REPORTE, COL_ASIGNADO_A, COL_ERROR, COL_ESTADO, COL_FASIGNADO, COL_FHMOD, COL_REPETICIONES, ESTADO_ABIERTO, ESTADO_ASIGNADO, ESTADO_RESUELTO, HTTP_MUCHAS_SOLICITUDES, HTTP_NO_AUTORIZADO, HTTP_NO_DISPONIBLE, HTTP_SIN_PERMISO, MAX_BITACORA, MAX_FILAS_COLA, MIN_CODIGO, MS_SEGUNDO, SEGUNDOS_POR_MINUTO, TAREA_MEDIANOCHE, TAREA_PURGA, TIPO_SISTEMA } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-errores/schemas.ts";
import type { Veredicto } from "@Jeff-Aporta/DER/src/03-plugins/05-operacion-y-pagos/ops-penalizaciones/schemas.ts";

/** Los plugins montados (para los hooks de la entidad): el de cada controller. */
const plugins = new WeakMap<object, ServerPlugin>();

/** La configuración ya validada del plugin. */
function cfgDe(p: ServerPlugin): ErroresConfig { return p.cfg as ErroresConfig; }

/** Token de un reporte: `<exp>.<firma>`. */
async function firmaTokenDe(cfg: ErroresConfig, ierror: number): Promise<string> {
  const exp = Math.floor(Date.now() / MS_SEGUNDO) + cfg.tokenSeg;
  const firma = await firmarHmac(cfg.secret, `reporte:${ierror}:${exp}`);
  return `${exp}.${firma}`;
}

/** Exige el token del reporte en `x-reporte-token`. */
async function exigeTokenEn(cfg: ErroresConfig, i: ExtraRouteInput): Promise<void> {
  const [exp, sig] = (i.request.headers.get(CABECERA_TOKEN_REPORTE) ?? "").split(".");
  const vigente = Number(exp) >= Math.floor(Date.now() / MS_SEGUNDO);
  if (!exp || !sig || !vigente || !(await verificarHmac(cfg.secret, `reporte:${Number(i.params[COL_ERROR])}:${exp}`, sig))) throw new HttpError(HTTP_NO_AUTORIZADO, "Token del reporte inválido o vencido");
}

/** Sin sesión confiable: la llave del día y el límite de abuso. Lanza o responde 429 si no pasa. */
async function exigeAnonimoEn(p: ServerPlugin, cfg: ErroresConfig, llave: string | undefined, req: Request | undefined, ahora = Date.now()): Promise<Response | null> {
  if (!llaveValida(llave, await llavesDe(cfg.secret, ahora))) throw new HttpError(HTTP_SIN_PERMISO, "Llave pública del día inválida o vencida: pídela en errores/llave");
  const estados = p.state["abusoAnonimo"] as Map<string, EstadoAbuso>;
  const huella = req?.headers.get(CABECERA_HUELLA) ?? null;
  const rechazo = puertaAnonima(estados, clavesDe(ipReal(p, req), huella), cfg, ahora);
  if (!rechazo) return null;
  return Response.json({ error: rechazo.motivo }, { status: HTTP_MUCHAS_SOLICITUDES, headers: { "retry-after": String(Math.ceil(rechazo.segundos)) } });
}

/** Sin sesión confiable: penalizaciones y código. Lanza o responde 429 si no pasa. */
async function exigeCodigoEn(p: ServerPlugin, cfg: ErroresConfig, codigo: string | undefined, req: Request | undefined): Promise<Response | null> {
  if (!cfg.codigo) throw new HttpError(HTTP_NO_AUTORIZADO, "Reportar requiere iniciar sesión");
  const multas = servicioDe<ServerPlugin>(p, "penalizaciones");
  if (!multas) throw new HttpError(HTTP_NO_DISPONIBLE, "Penalizaciones no disponibles");
  const intento = { ambito: AMBITO_ERRORES, ip: ipReal(p, req) };
  const v = await multas["verificar"](intento) as Veredicto;
  if (v.penalizado) {
    const seg = Math.ceil(v.restanteMs / MS_SEGUNDO);
    const minutos = Math.ceil(seg / SEGUNDOS_POR_MINUTO);
    return Response.json({ error: `Demasiados intentos: espera ${minutos} min`, vector: v.vector }, { status: HTTP_MUCHAS_SOLICITUDES, headers: { "retry-after": String(seg) } });
  }
  // se comparan firmas: el largo del código tampoco se filtra
  const dado = await firmarHmac(cfg.secret, codigo ?? "");
  if (!(await verificarHmac(cfg.secret, cfg.codigo, dado))) {
    await multas["fallo"](intento);
    throw new HttpError(HTTP_SIN_PERMISO, "Código de reporte incorrecto");
  }
  await multas["acierto"](intento);
  return null;
}

/** Cuenta una repetición del mismo fallo (atómico: `repeticiones + 1`) y lo deja en la bitácora. */
async function cuentaRepeticionEn(p: ServerPlugin, ierror: number): Promise<boolean> {
  const ahora = Date.now();
  const crud = ctrl(p, "errores");
  const tabla = controladorErrores(crud);
  const col = (f: string) => crud.col(null, f);
  const fecha = (campo: string, ms: number) => crud.toDb(campo, new Date(ms));
  const r = await sql`update ${sql.table(crud.table)} set ${col(COL_REPETICIONES)} = ${col(COL_REPETICIONES)} + 1, ${col(COL_FHMOD)} = ${fecha(COL_FHMOD, ahora)} where ${col(COL_ERROR)} = ${ierror} and ${col(COL_ESTADO)} <> ${ESTADO_RESUELTO}`.execute(crud.db.kysely);
  if (!Number(r.numAffectedRows ?? 0)) return false;
  try {
    const fila = await tabla.get({ ierror });
    if (!fila) return true;
    const linea: LineaAvance = { fh: new Date().toISOString(), agente: TIPO_SISTEMA, texto: `Repetición ${(fila.repeticiones ?? 0) + 1}` };
    await tabla.put({ ierror, avance: [...bitacora(fila.avance), linea].slice(-MAX_BITACORA), ...selloCambio() });
  } catch { /* el contador ya está: la bitácora es un extra */ }
  return true;
}

/** Las operaciones sobre la cola que necesitan los triggers (las da el server). */
function colaDe(p: ServerPlugin): ColaOperaciones {
  const crud = ctrl(p, "errores");
  const tabla = controladorErrores(crud);
  return {
    /** Los abiertos de los tipos indicados, los más viejos primero. */
    async pendientes(tipos: string[]): Promise<ErrorReporte[]> {
      const where = { estado: ESTADO_ABIERTO, ...(tipos.length ? { tipo: { in: tipos } } : {}) };
      const filas = await tabla.query({ where, orderBy: "fhcre", pageSize: MAX_FILAS_COLA });
      return filas;
    },
    /** Toma ATÓMICA de un lote: de cada error sólo uno gana (UPDATE condicional). */
    async tomar({ agente, tipos, limite }): Promise<ErrorReporte[]> {
      const ahora = Date.now();
      const where = { estado: ESTADO_ABIERTO, ...(tipos.length ? { tipo: { in: tipos } } : {}) };
      const candidatos = await tabla.query({ where, orderBy: "fhcre", pageSize: limite });
      const col = (f: string) => crud.col(null, f);
      const fecha = (campo: string, ms: number) => crud.toDb(campo, new Date(ms));
      const tomados: ErrorReporte[] = [];
      for (const c of candidatos) {
        const ierror = Number(c.ierror);
        const r = await sql`update ${sql.table(crud.table)} set ${col(COL_ESTADO)} = ${ESTADO_ASIGNADO}, ${col(COL_ASIGNADO_A)} = ${agente}, ${col(COL_FASIGNADO)} = ${fecha(COL_FASIGNADO, ahora)}, ${col(COL_FHMOD)} = ${fecha(COL_FHMOD, ahora)} where ${col(COL_ERROR)} = ${ierror} and ${col(COL_ESTADO)} = ${ESTADO_ABIERTO}`.execute(crud.db.kysely);
        if (Number(r.numAffectedRows ?? 0) > 0) tomados.push({ ...c, estado: ESTADO_ASIGNADO, asignado_a: agente, fasignado: new Date(ahora) });
      }
      return tomados;
    },
    /** Suelta el lote: vuelve a `abierto` con la nota en la bitácora. */
    async soltar({ agente, ids, nota }): Promise<void> {
      for (const ierror of ids) {
        const fila = await tabla.get({ ierror });
        if (!fila) continue;
        if (fila.estado !== ESTADO_ASIGNADO || fila.asignado_a !== agente) continue;
        const linea: LineaAvance = { fh: new Date().toISOString(), agente, texto: `Soltado: ${nota}` };
        await tabla.put({ ierror, estado: ESTADO_ABIERTO, asignado_a: null, asignado_tipo: null, fasignado: null, avance: [...bitacora(fila.avance), linea].slice(-MAX_BITACORA), ...selloCambio() });
      }
    },
  };
}

/** Los plugins montados: el de cada controller (lo usan los hooks de la entidad). */
function registraControladores(p: ServerPlugin): void { for (const c of p.list) plugins.set(c, p); }

/** Un error borrado (resuelto) se lleva sus archivos. */
export async function hookBorraError(this: ServerController<any>, fila: ErrorReporte): Promise<void> {
  const p = plugins.get(this);
  if (!p) return;
  await p["olvidaArchivos"]([Number(fila.ierror)]);
}

/** Igual en el borrado en plural (`DELETE errores`), la forma normal de cerrar lo resuelto. */
export async function hookBorraErrores(this: ServerController<any>, filas: ErrorReporte[]): Promise<void> {
  const p = plugins.get(this);
  if (!p) return;
  await p["olvidaArchivos"](filas.map((f) => Number(f.ierror)));
}

/**
 * Instala el plugin en el server: la tabla de errores, el token de los reportes, la llave del día, el límite de los
 * reportes anónimos, el contador de repeticiones, la cola de los triggers, la purga y las tareas programadas.
 */
export function instalaErrores(this: ServerPlugin): void {
  const cfg = cfgDe(this);
  if (cfg.codigo !== undefined && cfg.codigo.length < MIN_CODIGO) throw new Error("El código de reportes debe tener mínimo 8 caracteres");
  const crud = ctrl(this, "errores");
  const tabla = controladorErrores(crud);
  registraControladores(this);
  this.state["abusoAnonimo"] = new Map<string, EstadoAbuso>();
  this.state["enVuelo"] = new Map<string, Promise<ErrorReporte | null>>();
  /** La tabla de errores, como la ve la lógica. */
  this["tabla"] = tabla;
  /** Token de un reporte: `<exp>.<firma>`. */
  this["firmaToken"] = (ierror: number): Promise<string> => firmaTokenDe(cfg, ierror);
  /** Exige el token del reporte en `x-reporte-token`. */
  this["exigeToken"] = (i: ExtraRouteInput): Promise<void> => exigeTokenEn(cfg, i);
  /** Sin sesión confiable: la llave del día y el límite de abuso. Lanza o responde 429 si no pasa. */
  this["exigeAnonimo"] = (llave: string | undefined, req: Request | undefined, ahora = Date.now()): Promise<Response | null> => exigeAnonimoEn(this, cfg, llave, req, ahora);
  /** Sin sesión confiable: penalizaciones y código. Lanza o responde 429 si no pasa. */
  this["exigeCodigo"] = (codigo: string | undefined, req: Request | undefined): Promise<Response | null> => exigeCodigoEn(this, cfg, codigo, req);
  /** Cuenta una repetición del mismo fallo (atómico: `repeticiones + 1`) y lo deja en la bitácora. */
  this["cuentaRepeticion"] = (ierror: number): Promise<boolean> => cuentaRepeticionEn(this, ierror);
  /** Las operaciones sobre la cola que necesitan los triggers (las da el server). */
  this["cola"] = (): ColaOperaciones => colaDe(this);
  /** Dispara los triggers del `cfg` para un evento (uno que falla nunca rompe el reporte). */
  this["dispararTriggers"] = async (evento: EventoTrigger, extra: Partial<CtxTrigger> = {}): Promise<number> => {
    const corridos = await dispararTriggers(cfg, this["cola"](), evento, extra);
    return corridos;
  };
  /** Dispara el evento `umbral` si los pendientes de `sistema`/`manual` llegan al umbral del `cfg`. */
  this["disparaUmbral"] = async (): Promise<void> => {
    await disparaUmbral(cfg, this["cola"]());
  };
  /** La llave pública del día (rota a medianoche UTC) que exigen los reportes anónimos. */
  this["llaveDelDia"] = async (): Promise<{ llave: string; dia: string; expira: string }> => {
    const llave = await llaveDelDiaDe(cfg.secret, Date.now());
    return llave;
  };
  /** Registra directo en la tabla un fallo del server (un endpoint que revienta). */
  this["registrarFallo"] = async (fallo: FalloRegistrable): Promise<ErrorReporte | null> => {
    const fila = await registraFallo({
      tabla,
      enVuelo: this.state["enVuelo"] as Map<string, Promise<ErrorReporte | null>>,
      cuentaRepeticion: (ierror) => this["cuentaRepeticion"](ierror),
      disparaTriggers: (evento, extra) => this["dispararTriggers"](evento, extra),
      disparaUmbral: () => this["disparaUmbral"](),
      fallo,
    });
    return fila;
  };
  /** Borra los errores `resuelto` (y sus archivos); es lo que corre la tarea programada de medianoche. */
  this["purgaResueltos"] = async (): Promise<number> => {
    const borrados = await purgarResueltos(this);
    return borrados;
  };
  /** Borra los archivos de los errores eliminados. */
  this["olvidaArchivos"] = async (ids: number[]): Promise<void> => {
    const archivos = servicioDe<ServerPlugin>(this, "archivos");
    if (archivos && ids.length) await archivos["olvidarDe"](AMBITO_ERRORES, ids);
  };
  /** Las tareas programadas del plugin (la purga de lo resuelto y la de medianoche). */
  this["tareas"] = () => [
    { nombre: TAREA_PURGA, cron: cfg.purgaResueltosCron, handler: () => this["purgaResueltos"]() },
    { nombre: TAREA_MEDIANOCHE, cron: cfg.medianocheCron, handler: () => this["dispararTriggers"]("medianoche") },
  ];
}

/** El MIDDLEWARE GLOBAL: toda ruta que falle (5xx o excepción) deja su error en la tabla. */
export async function operaFallo(this: ServerPlugin, fallo: FalloMiddleware): Promise<void> {
  const cfg = cfgDe(this);
  const registrable = falloDeRuta(cfg, fallo);
  if (!registrable) return;
  await this["registrarFallo"](registrable);
}
