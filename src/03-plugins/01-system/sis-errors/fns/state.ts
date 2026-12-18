/**
 * fns/state.ts (plugin `errores`) — el CICLO DE VIDA de un error: `abierto` → `asignado` (a un humano o a un agente) →
 * `resuelto` (y se puede reabrir).
 *
 * Cada cambio deja su línea en la bitácora (`avance`) y los campos que lo sostienen.
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/errores.md
 */
import type { ChangeState, ErrorReport, StateError, LineProgress, TipoAssigned } from "../schemas.ts";
import { STATE_OPEN, STATE_ASSIGNED, STATE_RESOLVED, MAX_BITACORA, TRANSITIONS } from "../schemas.ts";

/** ¿Se puede pasar de un estado a otro? */
export function canTransition(desde: StateError, hacia: StateError): boolean { return (TRANSITIONS[desde] ?? []).includes(hacia); }
/** @deprecated Renombrado a `canTransition` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const puedeTransitar = canTransition;


/** La bitácora con una línea más (las más viejas se caen). */
export function conLine(row: ErrorReport, line: LineProgress): LineProgress[] {
  const previa = Array.isArray(row.avance) ? row.avance : [];
  return [...previa, line].slice(-MAX_BITACORA);
}
/** @deprecated Renombrado a `conLine` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const conLinea = conLine;


/** Asigna el error a un humano o a un agente: pasa a `asignado`. */
export function assignmentChange(row: ErrorReport, assigned_a: string, tipo: TipoAssigned, text?: string, quien?: string): ChangeState {
  const line: LineProgress = { fh: new Date().toISOString(), agente: quien ?? assigned_a, texto: `Asignado a ${assigned_a} (${tipo})${text ? `: ${text}` : ""}` };
  return {
    estado: STATE_ASSIGNED,
    cambios: { estado: STATE_ASSIGNED, asignado_a: assigned_a, asignado_tipo: tipo, fasignado: new Date(), fhresuelto: null, resuelto_por: null, avance: conLine(row, line) },
    linea: line,
  };
}

/** Resuelve el error: pasa a `resuelto`. */
export function resolutionChange(row: ErrorReport, text: string, quien: string): ChangeState {
  const line: LineProgress = { fh: new Date().toISOString(), agente: quien, texto: `Resuelto: ${text}` };
  return {
    estado: STATE_RESOLVED,
    cambios: { estado: STATE_RESOLVED, fhresuelto: new Date(), resuelto_por: quien, asignado_a: null, asignado_tipo: null, fasignado: null, avance: conLine(row, line) },
    linea: line,
  };
}

/** Vuelve a `abierto` (se suelta lo asignado o se reabre lo resuelto). */
export function changeOpening(row: ErrorReport, text: string, quien: string): ChangeState {
  const line: LineProgress = { fh: new Date().toISOString(), agente: quien, texto: `Abierto: ${text}` };
  return {
    estado: STATE_OPEN,
    cambios: { estado: STATE_OPEN, asignado_a: null, asignado_tipo: null, fasignado: null, fhresuelto: null, resuelto_por: null, avance: conLine(row, line) },
    linea: line,
  };
}
/** @deprecated Renombrado a `changeOpening` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const cambioApertura = changeOpening;


/** Un avance (una nota en la bitácora) sin cambiar de estado. */
export function changeProgress(row: ErrorReport, text: string, quien: string): ChangeState {
  const line: LineProgress = { fh: new Date().toISOString(), agente: quien, texto: text };
  return { estado: row.estado, cambios: { avance: conLine(row, line) }, linea: line };
}
/** @deprecated Renombrado a `changeProgress` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const cambioAvance = changeProgress;


/* Alias de compatibilidad (migración de idioma, 11-dic-2026): el nombre viejo sigue funcionando para
   los consumidores que aún lo usan. Se retira en la Ola 6 del plan de idioma. */
/** @deprecated Renombrado a `assignmentChange` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const changeAssignment = assignmentChange
/** @deprecated Renombrado a `changeAssignment` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const cambioAsignacion = changeAssignment;
;
/** @deprecated Renombrado a `resolutionChange` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const changeResolution = resolutionChange
/** @deprecated Renombrado a `changeResolution` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const cambioResolucion = changeResolution;
;
