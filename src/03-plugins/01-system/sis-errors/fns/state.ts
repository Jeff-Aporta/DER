/**
 * fns/state.ts (plugin `errores`) — el CICLO DE VIDA de un error: `abierto` → `asignado` (a un humano o a un agente) →
 * `resuelto` (y se puede reabrir).
 *
 * Cada cambio deja su línea en la bitácora (`avance`) y los campos que lo sostienen.
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/errores.md
 */
import type { CambioEstado, ErrorReporte, EstadoError, LineaAvance, TipoAsignado } from "../schemas.ts";
import { ESTADO_ABIERTO, ESTADO_ASIGNADO, ESTADO_RESUELTO, MAX_BITACORA, TRANSICIONES } from "../schemas.ts";

/** ¿Se puede pasar de un estado a otro? */
export function puedeTransitar(desde: EstadoError, hacia: EstadoError): boolean { return (TRANSICIONES[desde] ?? []).includes(hacia); }

/** La bitácora con una línea más (las más viejas se caen). */
export function conLinea(fila: ErrorReporte, linea: LineaAvance): LineaAvance[] {
  const previa = Array.isArray(fila.avance) ? fila.avance : [];
  return [...previa, linea].slice(-MAX_BITACORA);
}

/** Asigna el error a un humano o a un agente: pasa a `asignado`. */
export function assignmentChange(fila: ErrorReporte, asignado_a: string, tipo: TipoAsignado, texto?: string, quien?: string): CambioEstado {
  const linea: LineaAvance = { fh: new Date().toISOString(), agente: quien ?? asignado_a, texto: `Asignado a ${asignado_a} (${tipo})${texto ? `: ${texto}` : ""}` };
  return {
    estado: ESTADO_ASIGNADO,
    cambios: { estado: ESTADO_ASIGNADO, asignado_a, asignado_tipo: tipo, fasignado: new Date(), fhresuelto: null, resuelto_por: null, avance: conLinea(fila, linea) },
    linea,
  };
}

/** Resuelve el error: pasa a `resuelto`. */
export function resolutionChange(fila: ErrorReporte, texto: string, quien: string): CambioEstado {
  const linea: LineaAvance = { fh: new Date().toISOString(), agente: quien, texto: `Resuelto: ${texto}` };
  return {
    estado: ESTADO_RESUELTO,
    cambios: { estado: ESTADO_RESUELTO, fhresuelto: new Date(), resuelto_por: quien, asignado_a: null, asignado_tipo: null, fasignado: null, avance: conLinea(fila, linea) },
    linea,
  };
}

/** Vuelve a `abierto` (se suelta lo asignado o se reabre lo resuelto). */
export function cambioApertura(fila: ErrorReporte, texto: string, quien: string): CambioEstado {
  const linea: LineaAvance = { fh: new Date().toISOString(), agente: quien, texto: `Abierto: ${texto}` };
  return {
    estado: ESTADO_ABIERTO,
    cambios: { estado: ESTADO_ABIERTO, asignado_a: null, asignado_tipo: null, fasignado: null, fhresuelto: null, resuelto_por: null, avance: conLinea(fila, linea) },
    linea,
  };
}

/** Un avance (una nota en la bitácora) sin cambiar de estado. */
export function cambioAvance(fila: ErrorReporte, texto: string, quien: string): CambioEstado {
  const linea: LineaAvance = { fh: new Date().toISOString(), agente: quien, texto };
  return { estado: fila.estado, cambios: { avance: conLinea(fila, linea) }, linea };
}

/* Alias de compatibilidad (migración de idioma, 11-dic-2026): el nombre viejo sigue funcionando para
   los consumidores que aún lo usan. Se retira en la Ola 6 del plan de idioma. */
/** @deprecated Renombrado a `assignmentChange` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const cambioAsignacion = assignmentChange;
/** @deprecated Renombrado a `resolutionChange` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const cambioResolucion = resolutionChange;
