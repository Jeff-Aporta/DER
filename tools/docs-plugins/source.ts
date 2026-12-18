/**
 * La FUENTE de la hoja de un plugin: todo lo que la plantilla necesita saber, inferido de su definición (nunca
 * escrito a mano): sus entidades, sus rutas (CRUD, endpoints, paths de entidad, irregulares y de raíz), su
 * seguridad, sus rutas SSE, su configuración y el `RichSource` de los diagramas.
 */
import type { Entity } from "@Jeff-Aporta/DER/src/01-objects/entity.ts";
import type { PluginDef, PluginEntity } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import type { RichRoute, RichSource } from "@Jeff-Aporta/DER/src/01-objects/diagram-rich.ts";
import { entityRoutes } from "@Jeff-Aporta/DER/src/01-objects/diagram-rich.ts";
import { scopeOf, resolvesPaths } from "@Jeff-Aporta/DER/src/02-controllers/fns/alias.ts";
import { pluginEntity, routePath } from "@Jeff-Aporta/DER/src/02-controllers/plugin.ts";
import { registry } from "@Jeff-Aporta/DER/src/01-objects/registry.ts";

/** El nivel de seguridad de una ruta, tal como lo lee quien consume el API. */
export type Security = "pública" | "sesión" | "sesión y permiso" | "según la acción";

/** Una ruta documentada: la de los diagramas más su seguridad y de dónde sale. */
export type RouteDoc = RichRoute & { seguridad: Security; origen: "crud" | "entidad" | "plugin" | "raíz"; clave: string };

/** Un plugin cargado: su definición (la del servidor si la hay), sus entidades por clave y sus rutas. */
export type Loaded = { carpeta: string; titulo: string; dominio: string; def: PluginDef; claves: string[]; entidades: Entity<any>[]; rutas: RouteDoc[]; tieneServidor: boolean };

/** Una clave de configuración (`cfg`) del plugin. */
export type KeyCfg = { clave: string; tipo: string; porDefecto: string };

/** El `PluginDef` que exporta el módulo: el del servidor (`<alias>Server`) si existe; si no, el JSON transversal. */
export function defOfModule(mod: Record<string, unknown>, name: string): { def: PluginDef; servidor: boolean } {
  const tiene = (v: unknown): v is PluginDef & { entities?: unknown; irregularPaths?: unknown; rootPaths?: unknown } => !!v && typeof v === "object" && typeof (v as { name?: unknown }).name === "string";
  const util = (v: PluginDef & { entities?: unknown; irregularPaths?: unknown; rootPaths?: unknown }): boolean => v.entities !== undefined || v.irregularPaths !== undefined || v.rootPaths !== undefined;
  for (const [key, valor] of Object.entries(mod)) {
    if (key.endsWith("Server") && tiene(valor) && util(valor)) return { def: valor, servidor: true };
  }
  for (const valor of Object.values(mod)) {
    if (tiene(valor) && util(valor)) return { def: valor, servidor: false };
  }
  // Un plugin que no es JSON (el WebSocket: sólo un contrato) se documenta igual, con su definición vacía.
  return { def: { name: name, entities: {}, irregularPaths: {} }, servidor: false };
}

/** El nivel de seguridad de una ruta irregular (su forma mínima: nada/false = pública, "protected" = sesión, true = sesión y permiso). */
export function securityOfRoute(s: unknown): Security {
  if (s === undefined || s === false || s === "public") return "pública";
  if (s === "protected") return "sesión";
  if (s === true) return "sesión y permiso";
  if (s && typeof s === "object") {
    const o = s as { protected?: boolean; permissions?: boolean };
    if (o.permissions) return "sesión y permiso";
    if (o.protected) return "sesión";
    return "pública";
  }
  return "pública";
}

/** El nivel de seguridad de las rutas CRUD de una entidad (`security: true` = todas sesión y permiso; un objeto decide por acción). */
export function securityOfEntity(s: unknown): Security {
  if (s === undefined || s === false) return "pública";
  if (s === true) return "sesión y permiso";
  return "según la acción";
}

/** ¿Es una ruta de las que responde por SSE? (su `sse` en el servidor es una función). */
const esSse = (p: unknown): boolean => !!p && typeof (p as { sse?: unknown }).sse === "function";

/** Las acciones CRUD que publica una entidad (`expose` o todas). */
const ACTIONS_CRUD = ["get", "post", "put", "delete", "list", "query"];

/** Las rutas documentadas de un plugin: CRUD de sus entidades publicadas, endpoints y paths de entidad, irregulares y de raíz. */
export function routesOf(def: PluginDef, keys: readonly string[], entities: readonly Entity<any>[]): RouteDoc[] {
  const scope = scopeOf(def);
  const out: RouteDoc[] = [];
  keys.forEach((key, i) => {
    const pe = (def.entities ?? {})[key] as PluginEntity;
    const e = entities[i]!;
    if (pe.exposed === false) return;
    const security = securityOfEntity(pe.security);
    for (const r of entityRoutes(e)) {
      if (pe.expose && ACTIONS_CRUD.includes(r.name) && !pe.expose.includes(r.name as never)) continue;
      const esEndpoint = !ACTIONS_CRUD.includes(r.name);
      out.push({ ...r, secured: security !== "pública", seguridad: security, origen: esEndpoint ? "entidad" : "crud", clave: key });
    }
    for (const [nombre, p] of Object.entries(resolvesPaths(pe.paths, scope) ?? {})) {
      const seg = securityOfRoute(p.security);
      out.push({ name: nombre, method: p.method, path: `/${routePath(p, e)}`, secured: seg !== "pública", validates: !!p.zod, sse: esSse(p), ...(p.description ? { description: p.description } : {}), seguridad: seg, origen: "entidad", clave: key });
    }
  });
  for (const [nombre, p] of Object.entries(resolvesPaths(def.irregularPaths, scope) ?? {})) {
    const seg = securityOfRoute(p.security);
    out.push({ name: nombre, method: p.method, path: `/${p.path.split("/").filter(Boolean).join("/")}`, secured: seg !== "pública", validates: !!p.zod, sse: esSse(p), ...(p.description ? { description: p.description } : {}), seguridad: seg, origen: "plugin", clave: nombre });
  }
  for (const [nombre, p] of Object.entries(resolvesPaths(def.rootPaths, scope) ?? {})) {
    const seg = securityOfRoute(p.security);
    out.push({ name: nombre, method: p.method, path: `/${p.path.split("/").filter(Boolean).join("/")}`, secured: seg !== "pública", validates: !!p.zod, sse: esSse(p), ...(p.description ? { description: p.description } : {}), seguridad: seg, origen: "raíz", clave: nombre });
  }
  return out;
}

/** El nombre de un tipo Zod (v4) en palabras de quien lee la hoja. */
function tipoZod(z: { def?: { type?: string; innerType?: unknown; entries?: Record<string, unknown> } } | undefined): string {
  const t = z?.def?.type ?? "desconocido";
  if (t === "default" || t === "optional" || t === "nullable") return tipoZod(z?.def?.innerType as never);
  if (t === "enum") return `uno de ${Object.keys(z?.def?.entries ?? {}).map((k) => `\`${k}\``).join(" · ")}`;
  const names: Record<string, string> = { array: "lista", number: "número", string: "texto", boolean: "sí/no", object: "objeto", record: "mapa", union: "unión", any: "cualquiera", unknown: "cualquiera" };
  return names[t] ?? t;
}

/** El valor por defecto de una clave de Zod (si lo declara). */
function porDefaultZod(z: { def?: { type?: string; defaultValue?: unknown } } | undefined): string {
  if (z?.def?.type !== "default") return "—";
  const v = typeof z.def.defaultValue === "function" ? (z.def.defaultValue as () => unknown)() : z.def.defaultValue;
  const json = JSON.stringify(v);
  return json === undefined ? "—" : `\`${json.replace(/\|/g, "\\|")}\``;
}

/** Las claves de la configuración (`cfg`) del servidor del plugin, leídas de su Zod; vacío si no declara `cfg` objeto. */
export function keysCfg(def: PluginDef): KeyCfg[] {
  const cfg = (def as { cfg?: { shape?: Record<string, never> } }).cfg;
  if (!cfg?.shape) return [];
  return Object.entries(cfg.shape).map(([key, z]) => ({ clave: key, tipo: tipoZod(z), porDefecto: porDefaultZod(z) }));
}

/** Carga el plugin: su módulo, su definición, sus entidades (registradas y luego liberadas) y sus rutas. */
export async function load(folder: string, title: string, domain: string, routeModule: URL, name: string): Promise<Loaded> {
  const mod = await import(routeModule.href);
  const { def, servidor: server } = defOfModule(mod as Record<string, unknown>, name);
  const keys = Object.keys(def.entities ?? {});
  const entities = keys.map((key) => pluginEntity(def, key, (def.entities ?? {})[key] as never));
  const routes = routesOf(def, keys, entities);
  registry.clear();
  return { carpeta: folder, titulo: title, dominio: domain, def, claves: keys, entidades: entities, rutas: routes, tieneServidor: server };
}

/** El nombre (de la entidad ajena) al que apunta una relación, si es por nombre. */
function targetOf(target: unknown): string | null { return typeof target === "string" ? target : null; }

/**
 * La fuente de los diagramas de un plugin: sus entidades, sus rutas y, como ajenas, las entidades de otros plugins a las
 * que apuntan sus relaciones (cada una con el plugin al que pertenece como dominio).
 */
export function sourceRica(c: Loaded, todos: readonly Loaded[]): RichSource {
  const propias = new Set(c.entidades.map((e) => e.name));
  const ajenas = new Map<string, { entidad: Entity<any>; plugin: Loaded }>();
  for (const e of c.entidades) {
    for (const rel of Object.values(e.meta.relations)) {
      const target = targetOf(rel.target);
      if (!target || propias.has(target)) continue;
      for (const other of todos) {
        const hallada = other.carpeta === c.carpeta ? undefined : other.entidades.find((x) => x.name === target);
        if (hallada) ajenas.set(target, { entidad: hallada, plugin: other });
      }
    }
  }
  return {
    name: c.titulo,
    domain: c.dominio,
    engine: "SQL",
    entities: c.entidades,
    foreign: [...ajenas.values()].map((a) => a.entidad),
    domainOf: (e) => `Plugin ${ajenas.get(e.name)?.plugin.titulo ?? "externo"}`,
    routes: c.rutas,
    ...(c.def.groups ? { groups: c.def.groups } : {}),
    ...(c.def.description ? { description: c.def.description } : {}),
  };
}
