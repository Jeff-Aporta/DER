/**
 * invariantes.ts — los CASOS BASE de inconsistencia del plugin de errores (el catálogo de invariantes de DER).
 *
 * Cada función mira UN caso sobre las filas que le dan y devuelve las VIOLACIONES: el detector NO repara,
 * solo observa y reporta. Las filas las trae el inspector (`agents/scripts/auditoria/invariantes.ts`), que las lee de la
 * base de datos de la app; aquí no hay SQL ni escritura (nunca se toca la cola de errores ni su bitácora).
 *
 * - `error-abierto-sin-dueno`: `estado='asignado'` ⇒ `asignado_a`/`fasignado` no nulos; `estado='resuelto'` ⇒
 *   `fhresuelto` y `resuelto_por` no nulos. Un error sin dueño no lo atiende nadie; un error resuelto sin
 *   respuesta no se sabe qué se hizo.
 *
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/errores.md
 */
import type { ViolacionInvariante } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import type { FilaErrorInvariante } from "../schemas.ts";
import { ESTADO_ASIGNADO, ESTADO_RESUELTO } from "../schemas.ts";

/** El caso: todo error asignado tiene dueño y todo error resuelto tiene respuesta. */
const CASO_DUENO = "error-abierto-sin-dueno";

/**
 * `error-abierto-sin-dueno`: `estado='asignado'` ⇒ `asignado_a`/`fasignado` no nulos; `resuelto` ⇒ `fhresuelto` + `resuelto_por`.
 *
 * @param errores Las filas de la cola de errores (`sis_errores`).
 * @returns Las violaciones encontradas (vacío si la cola está sana).
 */
export function errorAbiertoSinDueno(errores: FilaErrorInvariante[]): ViolacionInvariante[] {
  const salida: ViolacionInvariante[] = [];
  for (const error of errores) {
    if (error.estado === ESTADO_ASIGNADO) {
      if (!error.asignado_a) {
        salida.push({ caso: CASO_DUENO, objeto: error.ierror, detalle: "error asignado sin dueño (asignado_a nulo)" });
      }
      if (!error.fasignado) {
        salida.push({ caso: CASO_DUENO, objeto: error.ierror, detalle: "error asignado sin fecha de asignación (fasignado nulo)" });
      }
      continue;
    }
    if (error.estado === ESTADO_RESUELTO) {
      if (!error.fhresuelto) {
        salida.push({ caso: CASO_DUENO, objeto: error.ierror, detalle: "error resuelto sin fecha de resolución (fhresuelto nulo)" });
      }
      if (!error.resuelto_por) {
        salida.push({ caso: CASO_DUENO, objeto: error.ierror, detalle: "error resuelto sin quién lo resolvió (resuelto_por nulo)" });
      }
    }
  }
  return salida;
}
