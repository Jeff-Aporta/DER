/**
 * fns/operaciones.ts (plugin de embeddings) — las operaciones que el server expone: embeber con caché, buscar con
 * prioridad, alimentar por cursor, guardar el perfil de un usuario y sus similares. Valida la entrada y llama al motor.
 *
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/embeddings.md
 */
import type { ServerPlugin } from "@Jeff-Aporta/DER/src/02-controllers/server/schemas.ts";
import { validado } from "@Jeff-Aporta/DER/src/03-plugins/00-common/tablas.ts";
import { alimentarEntidad, buscarConPrioridad, cfgDe, embeberConCache } from "@Jeff-Aporta/DER/src/03-plugins/04-datos/dat-embeddings/fns/cache.ts";
import { actualizarPerfil, similaresDeUsuario } from "@Jeff-Aporta/DER/src/03-plugins/04-datos/dat-embeddings/fns/usuarios.ts";
import type { AlimentarResultado, BusquedaResultado, EmbeberResultado, PerfilResultado, SimilaresResultado } from "@Jeff-Aporta/DER/src/03-plugins/04-datos/dat-embeddings/schemas.ts";
import { ZActualizarPerfilInput, ZAlimentarInput, ZBuscarInput, ZEmbeberInput, ZSimilaresUsuariosInput } from "@Jeff-Aporta/DER/src/03-plugins/04-datos/dat-embeddings/schemas.ts";

/** Embeber con caché: hit incrementa y devuelve sin llamar al modelo. */
export function opEmbeber(p: ServerPlugin, input: unknown): Promise<EmbeberResultado> {
  const i = validado(ZEmbeberInput, input);
  return embeberConCache(p, i.items, i.modelo);
}

/** Exacta primero, luego contenida y embeddings. `filtros` por entidad acota a un inquilino. */
export function opBuscar(p: ServerPlugin, input: unknown): Promise<BusquedaResultado> {
  return buscarConPrioridad(p, validado(ZBuscarInput, input));
}

/** Una tanda por entidad desde su cursor (o de una sola): para cron. */
export async function opAlimentar(p: ServerPlugin, input?: unknown): Promise<AlimentarResultado> {
  const i = validado(ZAlimentarInput, input ?? {});
  const entidades = i.entidad ? [i.entidad] : Object.keys(cfgDe(p).alimentacion ?? {});
  const avances = [];
  for (const e of entidades) avances.push(await alimentarEntidad(p, e, i.lote, i.reiniciar));
  return { avances };
}

/** Guarda el perfil embebido del usuario (textos o vector) en `embeddings_usuarios`, con sus preferencias. */
export function opPerfil(p: ServerPlugin, input: unknown): Promise<PerfilResultado> {
  return actualizarPerfil(p, validado(ZActualizarPerfilInput, input));
}

/** Los N usuarios más parecidos por coseno al perfil pedido, con sus preferencias. */
export function opSimilares(p: ServerPlugin, input: unknown): Promise<SimilaresResultado> {
  return similaresDeUsuario(p, validado(ZSimilaresUsuariosInput, input));
}
