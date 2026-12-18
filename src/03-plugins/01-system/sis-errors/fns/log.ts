/**
 * fns/log.ts (plugin `errores`) — el AUTORREPORTE: el fallo de una ruta entra solo en la tabla.
 *
 * - `tipo: "sistema"`, con el contexto máximo (ruta, método, causa, stack, controller, entrada saneada, sesión, versión y
 *   nodo) y deduplicado por `huella` (las repeticiones se cuentan en `repeticiones`, no crean filas nuevas).
 * - Nunca lanza: registrar el fallo no puede causar otro.
 * - Si dos fallos con la misma huella llegan a la vez, el segundo espera al primero y se cuenta como repetición.
 *
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/errores.md
 */
import { stampSignup } from "@Jeff-Aporta/DER/src/03-plugins/00-common/index.ts";
import type { DataReport, ErrorReport, ReportOptions, LogOptions, ResultReport } from "../schemas.ts";
import { STATE_OPEN, HTTP_SERVER, MAX_MESSAGE, MAX_ROUTE, MAX_TITLE, SEVERITY_SIGNUP, SEVERITY_MEDIA, TIPO_SYSTEM } from "../schemas.ts";
import { contextFailure, huellaOfError } from "./context.ts";
import { requiresRow, rowByFingerprint } from "./table.ts";

/** Crea la fila (y dispara los ganchos del `creado`). */
async function creaRow(opts: ReportOptions): Promise<ErrorReport> {
  const { tabla: table, disparaTriggers, datos: data, sello: stamp } = opts;
  const row = await table.post({ ...stamp, ...data, estado: STATE_OPEN, avance: [] });
  await disparaTriggers("creado", { error: row, app: row.apporigin ?? undefined });
  return row;
}

/**
 * Deja un error en la tabla. Si lleva `huella` y ya hay una fila abierta con esa huella, NO se crea otra: se cuenta la
 * repetición (`repeticiones`) y se devuelve la fila que ya había.
 */
export async function registerReport(opts: ReportOptions): Promise<ResultReport> {
  const { tabla: table, enVuelo, cuentaRepeticion: accountRepeticion, datos: data } = opts;
  if (!data.huella) return { fila: await creaRow(opts), repetido: false };
  const esperando = enVuelo.get(data.huella);
  if (esperando) {
    const previa = await esperando;
    if (previa) {
      await accountRepeticion(previa.ierror);
      const fresca = await requiresRow(table, previa.ierror).catch(() => previa);
      return { fila: fresca, repetido: true };
    }
  }
  const task = (async (): Promise<{ fila: ErrorReport; repetido: boolean }> => {
    const previa = await rowByFingerprint(table, data.huella ?? "");
    if (previa) {
      await accountRepeticion(previa.ierror);
      return { fila: previa, repetido: true };
    }
    return { fila: await creaRow(opts), repetido: false };
  })();
  enVuelo.set(data.huella, task.then((r) => r.fila));
  try {
    const r = await task;
    return r;
  } finally {
    enVuelo.delete(data.huella);
  }
}
/** @deprecated Renombrado a `registerReport` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const registraReporte = registerReport;


/**
 * Registra directo en la tabla un fallo del server (un endpoint que revienta): `tipo: "sistema"`, con el contexto máximo
 * (app, ruta, método, causa, controller, entrada saneada, stack, versión/SHA, nodo y usuario) y deduplicado por huella
 * (las repeticiones se cuentan en `repeticiones`, no crean filas nuevas). Nunca lanza: registrar el fallo no puede causar otro.
 */
export async function registerFailure(opts: LogOptions): Promise<ErrorReport | null> {
  const { fallo: failure } = opts;
  try {
    const context = contextFailure(failure);
    const huella = await huellaOfError(String(failure.controller ?? ""), `${failure.metodo}|${failure.ruta}|${failure.mensaje}`, failure.stack ?? undefined);
    const data: DataReport = {
      titulo: `${failure.metodo} ${failure.ruta} → ${failure.status}`.slice(0, MAX_TITLE),
      descripcion: failure.mensaje.slice(0, MAX_MESSAGE),
      tipo: TIPO_SYSTEM,
      categoria: null,
      severidad: failure.status >= HTTP_SERVER ? SEVERITY_SIGNUP : SEVERITY_MEDIA,
      ruta: failure.ruta.slice(0, MAX_ROUTE),
      url: null,
      html: null,
      contexto: context,
      huella,
      repeticiones: 1,
    };
    const stamp = stampSignup({ session: null }, { apporigin: failure.apporigin ?? "server", pagina: failure.ruta, ip: null });
    const r = await registerReport({ ...opts, datos: data, sello: stamp });
    return r.fila;
  } catch (err) {
    console.error("[errores] registrarFallo", err instanceof Error ? err.message : String(err));
    return null;
  }
}
/** @deprecated Renombrado a `registerFailure` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const registraFallo = registerFailure;

