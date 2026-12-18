/**
 * Plugin de CONTRATOS (server): la ruta pública `GET contratos` que sirve el contrato homogéneo del API.
 *
 * - QUÉ SIRVE: las entidades MONTADAS en el servidor (las de los plugins y las del consumidor) con su JSON Schema, sus
 *   pks, su `iapp` y sus rutas (las que su controller publica de verdad), y las rutas irregulares.
 * - QUÉ NO SIRVE: nada de lo que el servidor no publica. Una entidad con `exposed: false` no sale; una columna `hidden`
 *   no sale del esquema; una ruta que no está registrada no sale.
 * - LA VERSIÓN: el sha256 del contenido (entidades + rutas). Cambia si cambia un esquema; no cambia por la fecha (por eso
 *   `generado` va aparte). El front cachea por versión: si la versión no cambia, no hay nada nuevo que aprender.
 * - EL FILTRO: `?plugins=catalogo,pagos` acota el contrato a esos plugins (las entidades y las rutas de los demás no salen).
 *
 * ```ts
 * const contratos = createServer(contratosServer, { db });
 * const router = createRouter(ctrls, { basePath: "/api", plugins: [catalogo, pagos, contratos] });
 * ```
 *
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular: https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/plugins.md · https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/contratos.md
 */
import { z } from "zod";
import { HttpError, Obj } from "@Jeff-Aporta/DER/src/00-common/base.ts";
import type { IrregularPath } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import { columnZod } from "@Jeff-Aporta/DER/src/01-objects/zod.ts";
import { routePath } from "@Jeff-Aporta/DER/src/02-controllers/plugin.ts";
import type { ServerController } from "@Jeff-Aporta/DER/src/02-controllers/server/controller.ts";
import type { Router } from "@Jeff-Aporta/DER/src/02-controllers/server/router.ts";
import { controllerRouteSpecs, controllerSecurity } from "@Jeff-Aporta/DER/src/02-controllers/server/routes.ts";
import type { ActionRouteSpec, ExtraRouteInput, ServerPlugin, ServerPluginDef } from "@Jeff-Aporta/DER/src/02-controllers/server/schemas.ts";
import { schemaObject } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import { contractsPlugin } from "@Jeff-Aporta/DER/src/02-controllers/contracts/index.ts";
import type { ContractEntity, ContractRouteExtra, Contracts, JsonSchema } from "@Jeff-Aporta/DER/src/02-controllers/contracts/schemas.ts";

export * from "@Jeff-Aporta/DER/src/02-controllers/contracts/index.ts";

/** El JSON Schema de un Zod (o `{}` si el tipo no se puede representar en JSON Schema). */
function jsonOfZod(molde: z.ZodType): JsonSchema {
  try {
    return z.toJSONSchema(molde, { unrepresentable: "any" }) as unknown as JsonSchema;
  } catch {
    return {};
  }
}

/** El JSON Schema de la entidad: sus columnas (sin las ocultas) tal como las devuelve el servidor. */
function schemaOf(ctrl: ServerController<any>): JsonSchema {
  const props: Record<string, z.ZodType> = {};
  for (const [nombre, col] of Object.entries(ctrl.entity.meta.columns)) {
    if (ctrl.isHidden(nombre)) continue;
    props[nombre] = columnZod(nombre, col).nullable().optional();
  }
  try {
    return z.toJSONSchema(z.object(props), { unrepresentable: "any" }) as unknown as JsonSchema;
  } catch {
    const properties: Record<string, JsonSchema> = {};
    for (const [nombre, molde] of Object.entries(props)) properties[nombre] = jsonOfZod(molde);
    return schemaObject(properties);
  }
}

/** La entidad del contrato: sus rutas (las que publica su controller), su esquema y si son públicas. */
function entityOf(ctrl: ServerController<any>, specs: ActionRouteSpec[]): ContractEntity {
  const entity = ctrl.entity;
  const route = (name: string): string => {
    const spec = specs.find((s) => s.name === name && !s.sse) ?? specs.find((s) => s.name === name);
    return spec?.path ?? "";
  };
  return {
    nombre: entity.name,
    singular: entity.singularPath.join("/"),
    plural: entity.pluralPath.join("/"),
    pk: [...entity.meta.pks],
    iapp: entity.meta.isColumn("iapp"),
    publica: { list: !controllerSecurity(ctrl, "list").protected, get: !controllerSecurity(ctrl, "get").protected },
    esquema: schemaOf(ctrl),
    rutas: { list: route("list"), get: route("get"), post: route("post"), put: route("put"), delete: route("delete") },
  };
}

/** De qué plugin es cada controller (los del consumidor no tienen plugin). */
function dueniosOf(router: Router): Map<ServerController<any>, string> {
  const out = new Map<ServerController<any>, string>();
  for (const plugin of router.plugins) for (const ctrl of plugin.list) out.set(ctrl, plugin.name);
  return out;
}

/** La salida de una ruta irregular (la del POJO o la del POJO en lista; si no se sabe, no se inventa). */
function salidaOf(def: { path: IrregularPath; ctrl: ServerController<any> | null } | undefined): JsonSchema | undefined {
  if (!def?.ctrl) return undefined;
  if (def.path.returns === "pojo") return schemaOf(def.ctrl);
  if (def.path.returns === "list") return { type: "array", items: schemaOf(def.ctrl) };
  return undefined;
}

/** Las rutas irregulares que el servidor publica (las de los plugins), con su entrada y su salida. */
function extrasOf(router: Router, permitidos: Set<string> | null): ContractRouteExtra[] {
  const defs = new Map<string, { plugin: string; path: IrregularPath; ctrl: ServerController<any> | null }>();
  for (const plugin of router.plugins) {
    for (const def of Object.values(plugin.def.irregularPaths ?? {})) {
      defs.set(`${def.method} ${routePath(def)}`, { plugin: plugin.name, path: def, ctrl: null });
    }
    for (const ctrl of plugin.list) {
      for (const def of Object.values(ctrl.entity.def.paths ?? {})) {
        defs.set(`${def.method} ${routePath(def, ctrl.entity)}`, { plugin: plugin.name, path: def, ctrl });
      }
    }
  }
  const out: ContractRouteExtra[] = [];
  for (const route of router.routes) {
    if (route.kind !== "extra" || route.sse) continue;
    const def = defs.get(`${route.method} ${route.path}`);
    if (permitidos && (!def || !permitidos.has(def.plugin))) continue;
    const extra: ContractRouteExtra = { metodo: route.method, path: route.path, publica: !route.security.protected };
    if (def?.path.zod) extra.entrada = jsonOfZod(def.path.zod);
    const salida = salidaOf(def);
    if (salida) extra.salida = salida;
    out.push(extra);
  }
  return out;
}

/** El hash sha256 del contenido del contrato (estable: sólo depende de las entidades y de las rutas). */
export async function hashOf(content: unknown): Promise<string> {
  const bytes = new TextEncoder().encode(JSON.stringify(content));
  const hash = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
/** @deprecated Renombrado a `hashOf` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const hashDe = hashOf;


/**
 * El contrato del servidor: las entidades montadas (con su esquema y sus rutas) y las rutas irregulares.
 * `filtro` (el `?plugins=`) acota el contrato a los plugins indicados.
 */
export async function contractOfRouter(router: Router, filter?: string | null): Promise<Contracts> {
  const permitidos = filter ? new Set(filter.split(",").map((p) => p.trim()).filter(Boolean)) : null;
  const duenios = dueniosOf(router);
  const entities: ContractEntity[] = [];
  const views = new Set<string>();
  for (const ctrl of router.controllers) {
    const plugin = duenios.get(ctrl);
    if (permitidos && (!plugin || !permitidos.has(plugin))) continue;
    const specs = controllerRouteSpecs(ctrl);
    if (!specs.length) continue;
    if (views.has(ctrl.entity.name)) continue;
    views.add(ctrl.entity.name);
    entities.push(entityOf(ctrl, specs));
  }
  entities.sort((a, b) => (a.nombre < b.nombre ? -1 : a.nombre > b.nombre ? 1 : 0));
  const routesExtra = extrasOf(router, permitidos);
  const content = { entidades: entities, rutasExtra: routesExtra };
  const version = await hashOf(content);
  return { version, generado: new Date().toISOString(), ...content };
}
/** @deprecated Renombrado a `contractOfRouter` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const contratoDelRouter = contractOfRouter;


/** JSON del server de contratos: la ruta pública `GET contratos` que sirve el contrato del API. */
export const contractsServer: ServerPluginDef = Obj.insert(contractsPlugin, {
  irregularPaths: {
    contratos: {
      async handler(this: ServerPlugin, i: ExtraRouteInput): Promise<Contracts> {
        const router = this.router;
        if (!router) throw new HttpError(500, "El plugin de contratos necesita un router");
        return await contractOfRouter(router, i.query.get("plugins"));
      },
    },
  },
}) as ServerPluginDef
/** @deprecated Renombrado a `contractsServer` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const contratosServer = contractsServer;
;
