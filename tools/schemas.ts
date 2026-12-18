/**
 * Los tipos de las herramientas de la raíz (las que viven en `tools/`): cada type en su línea y
 * con `type` (nunca `interface`).
 */

import type { ScopeAlias, IrregularPath, PluginDef, PluginEntity } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";

/** Una entidad de plugin con lo que la hoja y el diagrama necesitan. */
export type EntityPlugin = { nombre: string; tabla: string; singular: string; plural: string; columnas: { nombre: string; tipo: string }[]; crud: boolean; }

/** Una fuente de diagrama (el contrato `EditableLote` del kit). */
export type SourceEr = { slug: string; module: string; tag: string; script: string; attrs: Record<string, string>; importMap?: Record<string, string>; payload: unknown; }

/** Lo que el motor de comodines tiene que saber para volcar las URLs. */
export type Motor = { scopeOf(def: PluginDef): ScopeAlias; resolvesEntity(e: PluginEntity, ambito: ScopeAlias, origen?: string): PluginEntity; resolvesPaths<T extends IrregularPath>(paths: Record<string, T> | undefined, ambito: ScopeAlias, origen?: string): Record<string, T> | undefined; }

/** Las rutas de un plugin (por origen): las irregulares, las de raíz, las de las entidades y sus endpoints. */
export type RoutesPlugin = Record<string, string>;

/** La foto de un plugin: su espacio de nombres, sus entidades y sus rutas resueltas. */
export type FotoPlugin = { singular: string; plural: string; entidades: Record<string, { name?: string; singular?: string; plural?: string }>; rutas: RoutesPlugin };

/** La foto de todos los plugins del repo (por nombre de plugin). */
export type Foto = Record<string, FotoPlugin>;

/** Los argumentos de la línea de comandos: `--sqlite=`, `--pg=`, `--mapa=` y `--simular`. */
export type Args = { sqlite?: string; pg?: string; mapa?: string; simular: boolean };
