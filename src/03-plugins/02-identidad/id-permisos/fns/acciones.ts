/**
 * fns/acciones.ts (plugin de permisos RBAC) — las ACCIONES del catálogo: su clave (traducida por los alias del
 * consumidor), la decisión cuando la acción NO está en el catálogo y la matriz de un rol contra el catálogo. Sin base ni
 * HTTP: el server cablea, aquí se decide.
 *
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/permisos.md
 */
import type { AccionFila, CeldaMatriz } from "@Jeff-Aporta/DER/src/03-plugins/02-identidad/id-permisos/schemas.ts";
import { COMODIN } from "@Jeff-Aporta/DER/src/03-plugins/02-identidad/id-permisos/schemas.ts";

/** La clave de la accion que se comprueba: la de la ruta, traducida por los alias del consumidor. */
export function claveDeAccion(aliases: Record<string, string>, accion: string): string { return aliases[accion] ?? accion; }

/**
 * La decision cuando la accion NO esta en el catalogo: el comodin de un rol lo permite todo (tambien lo que no
 * esta en el catalogo); si no, se permite o se niega segun `denyByDefault` (la puerta solo empieza a negar cuando
 * el consumidor la configura).
 */
export function decisionFueraDeCatalogo(comodin: boolean, denyByDefault: boolean, clave: string): { allowed: boolean; reason?: string; value?: boolean } {
  if (comodin) return { allowed: true, value: true };
  if (denyByDefault) return { allowed: false, reason: "La accion no esta en el catalogo: " + clave };
  return { allowed: true, value: true };
}

/** La matriz de un rol contra el catalogo: una celda por accion (el comodin concede lo que no tiene celda). */
export function celdasDeMatriz(acciones: readonly AccionFila[], celdas: ReadonlyMap<string, boolean>): CeldaMatriz[] {
  return acciones.map((a) => ({ clave: a.clave, grupo: a.grupo, descripcion: a.descripcion, orden: a.orden, permitido: celdas.get(a.clave) ?? (celdas.get(COMODIN) === true) }));
}
