/**
 * fns/registro.ts (plugin `errores`) — el AUTORREPORTE: el fallo de una ruta entra solo en la tabla.
 *
 * - `tipo: "sistema"`, con el contexto máximo (ruta, método, causa, stack, controller, entrada saneada, sesión, versión y
 *   nodo) y deduplicado por `huella` (las repeticiones se cuentan en `repeticiones`, no crean filas nuevas).
 * - Nunca lanza: registrar el fallo no puede causar otro.
 * - Si dos fallos con la misma huella llegan a la vez, el segundo espera al primero y se cuenta como repetición.
 *
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/errores.md
 */
import { selloAlta } from "@Jeff-Aporta/DER/src/03-plugins/00-common/auditoria.ts";
import type { DatosReporte, ErrorReporte, OpcionesReporte, OpcionesRegistro, ResultadoReporte } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-errores/schemas.ts";
import { ESTADO_ABIERTO, HTTP_SERVIDOR, MAX_MENSAJE, MAX_RUTA, MAX_TITULO, SEVERIDAD_ALTA, SEVERIDAD_MEDIA, TIPO_SISTEMA } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-errores/schemas.ts";
import { contextoFallo, huellaDeError } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-errores/fns/contexto.ts";
import { exigeFila, filaPorHuella } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-errores/fns/tabla.ts";

/** Crea la fila (y dispara los ganchos del `creado`). */
async function creaFila(opts: OpcionesReporte): Promise<ErrorReporte> {
  const { tabla, disparaTriggers, disparaUmbral, datos, sello } = opts;
  const fila = await tabla.post({ ...sello, ...datos, estado: ESTADO_ABIERTO, avance: [] });
  await disparaTriggers("creado", { error: fila, app: fila.apporigin ?? undefined });
  await disparaUmbral();
  return fila;
}

/**
 * Deja un error en la tabla. Si lleva `huella` y ya hay una fila abierta con esa huella, NO se crea otra: se cuenta la
 * repetición (`repeticiones`) y se devuelve la fila que ya había.
 */
export async function registraReporte(opts: OpcionesReporte): Promise<ResultadoReporte> {
  const { tabla, enVuelo, cuentaRepeticion, datos } = opts;
  if (!datos.huella) return { fila: await creaFila(opts), repetido: false };
  const esperando = enVuelo.get(datos.huella);
  if (esperando) {
    const previa = await esperando;
    if (previa) {
      await cuentaRepeticion(Number(previa.ierror));
      const fresca = await exigeFila(tabla, Number(previa.ierror)).catch(() => previa);
      return { fila: fresca, repetido: true };
    }
  }
  const tarea = (async (): Promise<{ fila: ErrorReporte; repetido: boolean }> => {
    const previa = await filaPorHuella(tabla, datos.huella ?? "");
    if (previa) {
      await cuentaRepeticion(Number(previa.ierror));
      return { fila: previa, repetido: true };
    }
    return { fila: await creaFila(opts), repetido: false };
  })();
  enVuelo.set(datos.huella, tarea.then((r) => r.fila));
  try {
    const r = await tarea;
    return r;
  } finally {
    enVuelo.delete(datos.huella);
  }
}

/**
 * Registra directo en la tabla un fallo del server (un endpoint que revienta): `tipo: "sistema"`, con el contexto máximo
 * (app, ruta, método, causa, controller, entrada saneada, stack, versión/SHA, nodo y usuario) y deduplicado por huella
 * (las repeticiones se cuentan en `repeticiones`, no crean filas nuevas). Nunca lanza: registrar el fallo no puede causar otro.
 */
export async function registraFallo(opts: OpcionesRegistro): Promise<ErrorReporte | null> {
  const { fallo } = opts;
  try {
    const contexto = contextoFallo(fallo);
    const huella = await huellaDeError(String(fallo.controller ?? ""), `${fallo.metodo}|${fallo.ruta}|${fallo.mensaje}`, fallo.stack ?? undefined);
    const datos: DatosReporte = {
      titulo: `${fallo.metodo} ${fallo.ruta} → ${fallo.status}`.slice(0, MAX_TITULO),
      descripcion: fallo.mensaje.slice(0, MAX_MENSAJE),
      tipo: TIPO_SISTEMA,
      categoria: null,
      severidad: fallo.status >= HTTP_SERVIDOR ? SEVERIDAD_ALTA : SEVERIDAD_MEDIA,
      ruta: fallo.ruta.slice(0, MAX_RUTA),
      url: null,
      html: null,
      contexto,
      huella,
      repeticiones: 1,
    };
    const sello = selloAlta({ session: null }, { apporigin: fallo.apporigin ?? "server", pagina: fallo.ruta, ip: null });
    const r = await registraReporte({ ...opts, datos, sello });
    return r.fila;
  } catch (err) {
    console.error("[errores] registrarFallo", err instanceof Error ? err.message : String(err));
    return null;
  }
}
