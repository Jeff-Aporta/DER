/**
 * invariantes.ts — los CASOS BASE de inconsistencia del plugin de embeddings (el catálogo de invariantes de DER).
 *
 * Cada función mira UN caso sobre las filas que le dan y devuelve las VIOLACIONES: el detector NO repara,
 * solo observa y reporta. Las filas las trae el inspector (`agents/scripts/auditoria/invariantes.ts`), que las lee de la
 * base de datos de la app; aquí no hay SQL ni escritura (nunca se purga la caché ni se llama a un modelo).
 *
 * - `embedding-una-fila-por-ref`: por (`modelo`, `dims`, `tipo`, `entidad`, `id`) hay como mucho una fila en la
 *   caché. Dos filas con la misma referencia significan que la caché guarda dos veces el mismo vector (y que
 *   la purga y los contadores cuentan de más).
 *
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/embeddings.md
 */
import type { ViolacionInvariante } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import type { FilaCacheInvariante } from "../schemas.ts";

/** El caso: una sola fila de caché por referencia. */
const CASO_UNA_FILA = "embedding-una-fila-por-ref";

/**
 * `embedding-una-fila-por-ref`: por (`modelo`, `dims`, `tipo`, `entidad`, `id`) hay como mucho una fila en la caché.
 *
 * @param filas Las filas de `dat_embeddings_cache` (la referencia de cada una).
 * @returns Las violaciones encontradas (vacío si la caché está sana).
 */
export function embeddingUnaFilaPorRef(filas: FilaCacheInvariante[]): ViolacionInvariante[] {
  const salida: ViolacionInvariante[] = [];
  const porReferencia = new Map<string, number>();
  for (const fila of filas) {
    const clave = `${fila.modelo}|${fila.dims}|${fila.tipo}|${fila.entidad}|${fila.id}`;
    const cuenta = (porReferencia.get(clave) ?? 0) + 1;
    porReferencia.set(clave, cuenta);
    if (cuenta === 2) {
      salida.push({ caso: CASO_UNA_FILA, objeto: clave, detalle: "la misma referencia tiene más de una fila en la caché de embeddings" });
    }
  }
  return salida;
}
