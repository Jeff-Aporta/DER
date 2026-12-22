/**
 * Catálogo (plugin `plugins`) — los PERMISOS entre apps: qué app puede cargar qué plugin. CERRADO POR DEFECTO: lo que
 * no está concedido, no se carga.
 *
 * Hay DOS listas y las dos mandan:
 * - la del CONSUMIDOR (`cfg.apps`: `{ "mi-app": ["wompi"] }`): la app y los plugins que puede cargar;
 * - la del MANIFIESTO (`apps`): a qué apps se concede ese plugin (si la lista está vacía, no se restringe).
 *
 * Y antes de los permisos está la IDENTIDAD: un plugin protegido exige el token de una app (401 si no lo hay).
 *
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/plugins.md
 */
import { HttpError } from "@Jeff-Aporta/DER/src/00-common/base.ts";
import type { ConfigPlugins, IdentidadApp, ManifiestoPlugin } from "../schemas.ts";

/** ¿La app puede cargar ese plugin? (según la lista del consumidor: lo que no está, no se puede). */
export function appPermitida(cfg: ConfigPlugins, app: string, nombre: string): boolean {
  const concedidos = cfg.apps?.[app];
  if (!concedidos) return false;
  return concedidos.includes(nombre);
}

/**
 * Las reglas de permiso de una carga: la identidad (si el plugin es protegido) y las dos listas de apps.
 *
 * @param {ManifiestoPlugin} manifiesto El manifiesto ya normalizado.
 * @param {IdentidadApp | null} identidad La app que lo pide (o `null` si nadie firmó).
 * @param {ConfigPlugins} cfg La configuración del plugin.
 */
export function verificaPermisos(manifiesto: ManifiestoPlugin, identidad: IdentidadApp | null, cfg: ConfigPlugins): void {
  if (!manifiesto.protegido) return;
  if (!identidad) {
    throw new HttpError(401, `El plugin «${manifiesto.nombre}» es privado: hace falta el token de la app`);
  }
  if (!appPermitida(cfg, identidad.app, manifiesto.nombre)) {
    throw new HttpError(403, `La app «${identidad.app}» no puede cargar el plugin «${manifiesto.nombre}»`);
  }
  if (manifiesto.apps.length && !manifiesto.apps.includes(identidad.app)) {
    throw new HttpError(403, `El plugin «${manifiesto.nombre}» no se concede a la app «${identidad.app}»`);
  }
}
