/**
 * `createClient(json, config)`: arma el lado cliente de un plugin JSON. Por cada entidad del JSON un `ClientController`
 * (`plugin.controllers.<clave>`), `plugin.call("path", body?, params?)` para cualquier path irregular (del plugin o de una
 * entidad; prefijo singular/plural/ninguno, Zod del body en el cliente), el token de sesión (`token`, `setToken`, `headers()`)
 * y la `action` de cada path (y sus `variant`) como métodos con `this` = el plugin. Nunca se exponen clases: los pojos salen de
 * `plugin.controllers.x.pojo(content?)`.
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular: https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/controllers.md
 */
import { ValidationError } from "@Jeff-Aporta/DER/src/00-common/base.ts";
import type { CfgVariante, ClientPlugin, ClientPluginConfig, PluginDef } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import type { Entity } from "@Jeff-Aporta/DER/src/01-objects/entity.ts";
import { Pojo } from "@Jeff-Aporta/DER/src/01-objects/pojo.ts";
import { zodMessage } from "@Jeff-Aporta/DER/src/01-objects/zod.ts";
import { ClientController, clientRequest, errorMessage } from "@Jeff-Aporta/DER/src/02-controllers/client/controller.ts";
import { ambitoDe, resuelvePaths } from "@Jeff-Aporta/DER/src/02-controllers/fns/alias.ts";
import { findPath, nombreAccionLegacy, pluginEntity, registraPlugin, routePath, rutasConClave } from "@Jeff-Aporta/DER/src/02-controllers/plugin.ts";
import { checkCollisions } from "@Jeff-Aporta/DER/src/02-controllers/fns/collisions.ts";

/** El contexto de una VARIANTE: su `call` usa el zod y el `returns` de la variante (lo que no declare, lo de la ruta). */
function contextoDeVariante(plugin: ClientPlugin, cfg: CfgVariante | undefined): ClientPlugin {
  if (!cfg) return plugin;
  const ctx = Object.create(plugin) as ClientPlugin;
  ctx.call = ((name: string, body?: unknown, keys?: Record<string, string> | Pojo) => plugin.call(name, body, keys, cfg)) as ClientPlugin["call"];
  return ctx;
}

/** Arma el lado cliente de un plugin JSON: controllers por entidad, `call()` de paths, token y las acciones como métodos. */
export function createClient(defDef: PluginDef, config: ClientPluginConfig): ClientPlugin {
  const def = defDef;
  // el GENERADOR de paths falla si el singular y el plural chocan (el autor lo resuelve en el JSON con el comodín "/s")
  checkCollisions(def);
  let token: string | null = config.token ?? null;
  const entities = new Map<string, Entity<any>>();
  const headers = async (): Promise<HeadersInit> => {
    const base = new Headers(typeof config.headers === "function" ? await config.headers() : config.headers);
    if (token) base.set("authorization", `Bearer ${token}`);
    return base;
  };
  const plugin = {
    name: def.name,
    def,
    config,
    cfg: config.cfg ?? {},
    controllers: {} as Record<string, ClientController<any>>,
    state: {} as Record<string, unknown>,
    get token(): string | null { return token; },
    setToken(t: string | null): void {
      token = t;
      config.onToken?.(t);
    },
    headers,
    request(method: string, path: string, body?: unknown, ctx?: Parameters<typeof clientRequest>[4]): Promise<Response> {
      return clientRequest({ baseUrl: config.baseUrl, headers, ...(config.fetch === undefined ? {} : { fetch: config.fetch }), ...(config.onFail === undefined ? {} : { onFail: config.onFail }) }, method, path, body, ctx);
    },
    async call<R = unknown>(name: string, body?: unknown, keys: Record<string, string> | Pojo = {}, cfg?: CfgVariante): Promise<R> {
      const found = findPath(def, name, entities);
      if (!found) throw new Error(`El plugin "${def.name}" no define el path "${name}"`);
      const { path: r, entity } = found;
      // con `pks`, las llaves vienen como `{ pk: valor }` o como un pojo de la entidad
      const params: Record<string, string> = keys instanceof Pojo ? Object.fromEntries((entity?.meta.pks ?? []).map((k, i) => [k, String(keys.pkValues()[i] ?? "")])) : keys;
      const zod = cfg?.zod ?? r.zod;
      if (zod) {
        const parsed = zod.safeParse(body);
        if (!parsed.success) throw new ValidationError(zodMessage(parsed.error));
        body = parsed.data;
      }
      const returns = cfg?.returns ?? r.returns;
      const path = routePath(r, entity).replace(/\{(\w+)\}/g, (_m, k: string) => encodeURIComponent(params[k] ?? ""));
      const query = r.method === "GET" && body !== undefined ? `?${new URLSearchParams(body as Record<string, string>)}` : "";
      const res = await plugin.request(r.method, path + query, r.method === "GET" ? undefined : body);
      if (res.status === 404) throw new ValidationError(await errorMessage(res));
      if (res.status === 204 || returns === "void") return undefined as R;
      const data = await res.json();
      if (returns === "pojo") return (entity && data != null ? entity.toPojo(data) : data) as R;
      if (returns === "list") return (entity ? entity.toPojos(data) : data) as R;
      return data as R;
    },
  } as unknown as ClientPlugin;
  for (const [key, e] of Object.entries(def.entities ?? {})) {
    const entity = pluginEntity(def, key, e);
    entities.set(key, entity);
    plugin.controllers[key] = new ClientController(entity, { baseUrl: config.baseUrl, headers, ...(config.fetch ? { fetch: config.fetch } : {}), ...(config.onFail ? { onFail: config.onFail } : {}) });
  }
  // Las rutas se resuelven AL CARGAR: un token que no existe, un alias repetido o un ciclo fallan aquí (no en la primera llamada).
  const ambito = ambitoDe(def);
  resuelvePaths(def.rootPaths, ambito, "rootPaths");
  resuelvePaths(def.irregularPaths, ambito, "irregularPaths");
  registraPlugin(def, entities);
  // La ACCIÓN principal de cada ruta queda como método con el nombre de la clave de la ruta (o el que declare su `nombre`);
  // sus VARIANTES, con el nombre de la variante.
  for (const [clave, p] of rutasConClave(def)) {
    if (p.action === undefined) continue;
    plugin[p.action.nombre ?? clave] = p.action.fn.bind(plugin);
    // Doble lectura (migración de idioma): el método viejo sigue existiendo durante el periodo de gracia.
    const viejo = nombreAccionLegacy(p.action.nombre ?? clave);
    if (viejo !== undefined) plugin[viejo] = plugin[p.action.nombre ?? clave];
    for (const [nombre, fn] of Object.entries(p.variant ?? {})) {
      plugin[nombre] = fn.bind(contextoDeVariante(plugin, p.cfgVariants?.[nombre]));
    }
  }
  return plugin;
}
