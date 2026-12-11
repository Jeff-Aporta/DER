/**
 * fns/ejecutar.ts (plugin `disparadores`) — la EJECUCIÓN de los disparadores: leer lo nuevo, agruparlo por la ventana y
 * entregarlo a la acción.
 *
 * El flujo de cada disparador: mira la entidad de origen → se queda con lo que hay después del cursor → si hay nuevos y
 * la ventana se ha cumplido, entrega la tanda (a la tool «lanzar-agente» o a la función del consumidor) → avanza el
 * cursor → llama al gancho «alResolver» del consumidor (p. ej. borrar el registro atendido).
 *
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/disparadores.md
 */
import type { ServerPlugin } from "@Jeff-Aporta/DER/src/02-controllers/server/schemas.ts";
import { servicioDe } from "@Jeff-Aporta/DER/src/03-plugins/00-common/servicios.ts";
import type { AdaptadorLanzarAgente, Disparador, DisparadoresConfig, LoteDisparador, ResultadoDisparador } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-disparadores/schemas.ts";
import { ESTADO_EN_ESPERA, ESTADO_ENTREGADO, ESTADO_ERROR, ESTADO_SIN_NUEVOS, MAX_REGISTROS_TANDA, SERVICIO_AGENTE, TIPO_CONSUMIDOR } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-disparadores/schemas.ts";
import { lanzarAgente, peticionAgente } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-disparadores/fns/agente.ts";
import { avanzaCursor, cursorDe } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-disparadores/fns/estado.ts";
import { columnaIdDe, controllerDe, nuevosDe } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-disparadores/fns/origen.ts";
import { tocaEntregar } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-disparadores/fns/tanda.ts";

/** La configuración ya validada del plugin. */
function cfgDe(p: ServerPlugin): DisparadoresConfig {
  return p.cfg as DisparadoresConfig;
}

/** El mensaje de un fallo. */
function mensaje(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

/** Ejecuta TODOS los disparadores del `cfg` (uno que falla no impide a los demás). */
export async function ejecutaDisparadores(p: ServerPlugin, momento: Date): Promise<ResultadoDisparador[]> {
  const out: ResultadoDisparador[] = [];
  for (const d of cfgDe(p).disparadores) out.push(await ejecutaDisparador(p, d, momento));
  return out;
}

/** Ejecuta un disparador: mira la entidad de origen, agrupa lo nuevo por ventana y lo entrega. */
export async function ejecutaDisparador(p: ServerPlugin, d: Disparador, momento: Date): Promise<ResultadoDisparador> {
  const cfg = cfgDe(p);
  const c = controllerDe(d.entidad);
  if (!c) return { disparador: d.nombre, estado: ESTADO_ERROR, nuevos: 0, detalle: `no hay ninguna entidad «${d.entidad}»` };
  const ventanaMin = d.ventanaMin ?? cfg.ventanaMin;
  const limite = d.limite ?? MAX_REGISTROS_TANDA;
  const cursor = await cursorDe(p, d, c);
  const registros = await nuevosDe(c, d.filtro ?? {}, cursor, limite);
  if (!registros.length) return { disparador: d.nombre, estado: ESTADO_SIN_NUEVOS, nuevos: 0 };
  const primera = d.primeraInmediata ?? cfg.primeraInmediata;
  if (!tocaEntregar({ hayNuevos: true, ultimaEntrega: cursor.ultima_entrega, armado: cursor.fhcre, ventanaMin, ahora: momento, primeraInmediata: primera })) {
    return { disparador: d.nombre, estado: ESTADO_EN_ESPERA, nuevos: registros.length };
  }
  const lote: LoteDisparador = {
    disparador: d.nombre,
    entidad: d.entidad,
    registros,
    ventanaMin,
    ventanaDesde: cursor.ultima_entrega,
    entregada: momento.toISOString(),
  };
  try {
    await entrega(p, d, lote);
  } catch (err) {
    return { disparador: d.nombre, estado: ESTADO_ERROR, nuevos: registros.length, detalle: mensaje(err) };
  }
  await avanzaCursor(p, cursor, registros, columnaIdDe(c), momento);
  if (d.alResolver) {
    try {
      await d.alResolver(lote);
    } catch (err) {
      console.error(`[disparadores] el gancho «alResolver» de «${d.nombre}» falló: ${mensaje(err)}`);
    }
  }
  return { disparador: d.nombre, estado: ESTADO_ENTREGADO, nuevos: registros.length };
}

/** Entrega la tanda: la tool «lanzar-agente» (con el adaptador del consumidor) o la función del consumidor. */
export async function entrega(p: ServerPlugin, d: Disparador, lote: LoteDisparador): Promise<void> {
  const accion = d.accion;
  if (accion.tipo === TIPO_CONSUMIDOR) {
    await accion.ejecutar(lote);
    return;
  }
  const adaptador = servicioDe<AdaptadorLanzarAgente>(p, SERVICIO_AGENTE);
  const resultado = await lanzarAgente(adaptador, peticionAgente(accion, lote));
  if (!resultado.ok) throw new Error(resultado.detalle ?? "el agente no terminó bien");
}
