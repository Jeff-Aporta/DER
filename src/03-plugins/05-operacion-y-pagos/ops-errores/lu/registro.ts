/**
 * lu/registro.ts (plugin `errores`) — el AUTORREPORTE: el fallo del server (un endpoint que revienta) se registra solo.
 *
 * - `tipo: "sistema"`, con el contexto máximo (app, ruta, método, controller, schema, entrada saneada, stack, versión/SHA,
 *   nodo y usuario) y deduplicado por huella (las repeticiones se cuentan en `repeticiones`, no crean filas nuevas).
 * - Nunca lanza: registrar el fallo no puede causar otro.
 * - Si dos fallos con la misma huella llegan a la vez, el segundo espera al primero y se cuenta como repetición.
 *
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/errores.md
 */
import { selloAlta } from "@Jeff-Aporta/DER/src/03-plugins/00-common/auditoria.ts";
import type { ErrorReporte, OpcionesRegistro } from "@Jeff-Aporta/DER/src/03-plugins/05-operacion-y-pagos/ops-errores/schemas.ts";
import { contextoFallo, huellaDeError } from "@Jeff-Aporta/DER/src/03-plugins/05-operacion-y-pagos/ops-errores/lu/contexto.ts";
import { exigeFila, filaPorHuella } from "@Jeff-Aporta/DER/src/03-plugins/05-operacion-y-pagos/ops-errores/lu/tabla.ts";

/**
 * Registra directo en la tabla un fallo del server (un endpoint que revienta): `tipo: "sistema"`, con el contexto máximo
 * (app, ruta, método, controller, schema, entrada saneada, stack, versión/SHA, nodo y usuario) y deduplicado por huella
 * (las repeticiones se cuentan en `repeticiones`, no crean filas nuevas). Nunca lanza: registrar el fallo no puede causar otro.
 */
export async function registraFallo(opts: OpcionesRegistro): Promise<ErrorReporte | null> {
  const { tabla, enVuelo, cuentaRepeticion, disparaTriggers, disparaUmbral, fallo } = opts;
  try {
    const contexto = contextoFallo(fallo);
    const huella = await huellaDeError(String(fallo.controller ?? ""), fallo.mensaje, fallo.stack);
    // Sprint: si esta huella se está registrando, se espera al primero (y se cuenta como repetición).
    const esperando = enVuelo.get(huella);
    if (esperando) {
      const previa = await esperando;
      if (!previa) return null;
      await cuentaRepeticion(Number(previa.ierror));
      return await exigeFila(tabla, Number(previa.ierror)).catch(() => previa);
    }
    const tarea = (async (): Promise<ErrorReporte | null> => {
      const previa = await filaPorHuella(tabla, huella);
      if (previa) {
        await cuentaRepeticion(Number(previa.ierror));
        return previa;
      }
      const fila = await tabla.post({
        ...selloAlta({ session: null }, { apporigin: fallo.apporigin ?? "server", pagina: fallo.ruta, ip: null }),
        titulo: `${fallo.metodo} ${fallo.ruta} → ${fallo.status}`.slice(0, 200),
        descripcion: fallo.mensaje.slice(0, 4000),
        tipo: "sistema",
        severidad: fallo.status >= 500 ? "alta" : "media",
        estado: "pendiente",
        ruta: fallo.ruta.slice(0, 1000),
        contexto,
        huella,
        repeticiones: 1,
        avance: [],
      });
      await disparaTriggers("creado", { error: fila, app: fila.apporigin ?? undefined });
      await disparaUmbral();
      return fila;
    })();
    enVuelo.set(huella, tarea);
    try {
      return await tarea;
    } finally {
      enVuelo.delete(huella);
    }
  } catch (err) {
    console.error("[errores] registrarFallo", err instanceof Error ? err.message : String(err));
    return null;
  }
}
