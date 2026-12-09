/**
 * fns/consulta.ts (plugin `errores`) — la CONSULTA de la cola: qué está abierto, qué está asignado y qué se resolvió.
 *
 * Es lo que mira el vigilante (y los agentes): una consulta con filtros y un resumen con los contadores.
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/errores.md
 */
import type { ErrorReporte, FiltrosCola, ResumenErrores } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-errores/schemas.ts";
import { CATEGORIAS_CLIENTE, ESTADO_ASIGNADO, ESTADO_RESUELTO, ESTADOS_ERROR, MAX_FILAS_COLA, SEVERIDADES_ERROR, SEVERIDAD_MEDIA, TIPOS_ERROR, TIPO_MANUAL } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-errores/schemas.ts";

/** Los filtros de la cola que salen de la query (`?estado=abierto&tipo=sistema…`). Lo que no vale, se ignora. */
export function filtrosColaDe(query: URLSearchParams): FiltrosCola {
  const estado = query.get("estado");
  const tipo = query.get("tipo");
  const categoria = query.get("categoria");
  const severidad = query.get("severidad");
  const asignado = query.get("asignado_a");
  const limite = Number(query.get("limite") ?? "");
  const filtros: FiltrosCola = {};
  if (estado && (ESTADOS_ERROR as readonly string[]).includes(estado)) filtros.estado = estado as FiltrosCola["estado"];
  if (tipo && (TIPOS_ERROR as readonly string[]).includes(tipo)) filtros.tipo = tipo as FiltrosCola["tipo"];
  if (categoria && (CATEGORIAS_CLIENTE as readonly string[]).includes(categoria)) filtros.categoria = categoria as FiltrosCola["categoria"];
  if (severidad && (SEVERIDADES_ERROR as readonly string[]).includes(severidad)) filtros.severidad = severidad as FiltrosCola["severidad"];
  if (asignado) filtros.asignado_a = asignado;
  if (Number.isFinite(limite) && limite > 0) filtros.limite = Math.min(Math.floor(limite), MAX_FILAS_COLA);
  return filtros;
}

/** La cláusula `where` de la cola con los filtros dados. */
export function whereColaDe(filtros: FiltrosCola): Record<string, unknown> {
  const where: Record<string, unknown> = {};
  if (filtros.estado) where["estado"] = filtros.estado;
  if (filtros.tipo) where["tipo"] = filtros.tipo;
  if (filtros.categoria) where["categoria"] = filtros.categoria;
  if (filtros.severidad) where["severidad"] = filtros.severidad;
  if (filtros.asignado_a) where["asignado_a"] = filtros.asignado_a;
  return where;
}

/** El resumen con los contadores (lo que mira el vigilante de un vistazo). */
export function resumenErroresDe(filas: ErrorReporte[]): ResumenErrores {
  const resumen: ResumenErrores = { total: filas.length, abiertos: 0, asignados: 0, resueltos: 0, repeticiones: 0, por_tipo: {}, por_severidad: {} };
  for (const f of filas) {
    if (f.estado === ESTADO_ASIGNADO) resumen.asignados++;
    else if (f.estado === ESTADO_RESUELTO) resumen.resueltos++;
    else resumen.abiertos++;
    resumen.repeticiones += Math.max(0, Number(f.repeticiones ?? 0));
    const tipo = f.tipo ?? TIPO_MANUAL;
    resumen.por_tipo[tipo] = (resumen.por_tipo[tipo] ?? 0) + 1;
    const severidad = f.severidad ?? SEVERIDAD_MEDIA;
    resumen.por_severidad[severidad] = (resumen.por_severidad[severidad] ?? 0) + 1;
  }
  return resumen;
}
