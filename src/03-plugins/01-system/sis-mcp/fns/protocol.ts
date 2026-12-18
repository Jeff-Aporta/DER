/**
 * El PROTOCOLO MCP sobre HTTP: JSON-RPC 2.0 (MCP 2026-07-28) con el transporte sin estado (cada POST es una peticion
 * y su respuesta; no hay sesiones ni streams abiertos). Este modulo es el corazon logico del plugin:
 *
 * - CONSTRUYE el catalogo de herramientas a partir de las rutas que el servidor publica (el CRUD de cada entidad y
 *   sus procedimientos): lo que el API ya hace por HTTP, el modelo lo hace por MCP, con la MISMA seguridad.
 * - EJECUTA la herramienta que el modelo pide (con la sesion del request) y devuelve el resultado del estandar.
 * - HABLA el JSON-RPC: valida la peticion (version, cabeceras), despacha el metodo y responde con el codigo de error
 *   que corresponde.
 *
 * No depende del SDK de MCP: es JSON-RPC sobre el Web API, asi que funciona en Deno, en Workers y por CDN.
 *
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/mcp.md
 */
import type { IrregularPath, McpToolPlugin, McpPluginDef, McpResourcePlugin, SessionInfo } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import { JSON_SCHEMA_DRAFT, ZMcpPluginDef, schemaObject } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import { columnZod } from "@Jeff-Aporta/DER/src/01-objects/zod.ts";
import { registry } from "@Jeff-Aporta/DER/src/01-objects/registry.ts";
import type { Pojo } from "@Jeff-Aporta/DER/src/01-objects/pojo.ts";
import type { ServerController } from "@Jeff-Aporta/DER/src/02-controllers/server/controller.ts";
import type { Router } from "@Jeff-Aporta/DER/src/02-controllers/server/router.ts";
import { scopeOf, resolvesPaths } from "@Jeff-Aporta/DER/src/02-controllers/fns/alias.ts";
import { nameActionLegacy, routePath } from "@Jeff-Aporta/DER/src/02-controllers/plugin.ts";
import { controllerRouteSpecs, controllerSecurity, routeId, routeSecurity } from "@Jeff-Aporta/DER/src/02-controllers/server/routes.ts";
import type { ExtraRouteInput, ServerPath } from "@Jeff-Aporta/DER/src/02-controllers/server/schemas.ts";
import type { McpAnnotations, McpCatalog, McpConfig, McpCtx, McpEjecutor, McpSchema, McpFailure, McpToolInterna, McpMode, McpRequest, McpPrompt, McpResource, McpRespuesta, McpSecurity, McpServer } from "../schemas.ts";
import { MCP_ACTION_DELETE, MCP_ACTION_QUERY, MCP_ACTION_CREATE, MCP_ACTION_EDITAR, MCP_ACTION_LIST, MCP_ACTION_SEE, ACCIONES, MCP_HEADER_METHOD, MCP_HEADER_NAME, MCP_HEADER_VERSION, MCP_KEY_JSONRPC, MCP_KEY_META, MCP_KEY_NAME, MCP_KEY_URI, CODE_AUTHOR, CODE_PARAMS, CODE_REQUEST, MCP_META_VERSION, MCP_MIME_JSON, MCP_MODES_SCHEMA, MCP_MODE_PLUGINS, MCP_NAME_SERVER, MCP_PREFIX_ACTION, MCP_PREFIX_URI, MCP_SERVICE_TOOLS, MCP_VERSION_JSONRPC, VERSION_MCP, MCP_VERSION_SERVER } from "../schemas.ts";
import { z } from "zod";

/** Un fallo del protocolo MCP (con su codigo HTTP y su codigo JSON-RPC). */
export function failureMcp(status: number, code: number, message: string, data?: unknown): McpFailure { return { status, codigo: code, mensaje: message, ...(data !== undefined ? { datos: data } : {}) }; }
/** @deprecated Renombrado a `failureMcp` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const falloMcp = failureMcp;


/** ¿Es un fallo del protocolo MCP? (para distinguirlo de un error de la app). */
export function esFailureMcp(x: unknown): x is McpFailure { return typeof x === "object" && x !== null && typeof (x as McpFailure).codigo === "number"; }
/** @deprecated Renombrado a `esFailureMcp` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const esFalloMcp = esFailureMcp;


/** La respuesta JSON-RPC de resultado. */
export function okResponse(id: string | number | null, result: unknown): McpRespuesta { return { [MCP_KEY_JSONRPC]: MCP_VERSION_JSONRPC, id, result }; }

/** La respuesta JSON-RPC de error. */
export function errorResponse(id: string | number | null, code: number, message: string, data?: unknown): McpRespuesta { return { [MCP_KEY_JSONRPC]: MCP_VERSION_JSONRPC, id, error: { code: code, message: message, ...(data !== undefined ? { data: data } : {}) } }; }

/** Un nombre de herramienta MCP solo con letras, digitos, guiones y guiones bajos. */
function nameMcp(text: string): string { return text.replace(/[^A-Za-z0-9_-]+/g, "_").replace(/^_+|_+$/g, ""); }

/** Los nombres de parametro de una ruta (`producto/{iprod}` -> `iprod`). */
function parametersOf(route: string): string[] { return [...route.matchAll(/\{\*?(\w+)\}/g)].map((m) => m[1] ?? ""); }

/** El JSON Schema de un objeto Zod (con los requeridos que se declaran aparte). */
function jsonOf(props: Record<string, z.ZodType>, requeridos: string[]): McpSchema {
  try {
    const schema = z.toJSONSchema(z.object(props), { unrepresentable: "any" }) as McpSchema;
    return { ...schema, $schema: JSON_SCHEMA_DRAFT, required: requeridos };
  } catch {
    const properties: Record<string, McpSchema> = {};
    for (const [name, molde] of Object.entries(props)) {
      try {
        properties[name] = z.toJSONSchema(molde, { unrepresentable: "any" }) as McpSchema;
      } catch {
        properties[name] = {};
      }
    }
    return schemaObject(properties, requeridos);
  }
}

/** El JSON Schema de la entrada de una herramienta de entidad (lo que el modelo puede mandar). */
function schemaEntity(ctrl: ServerController<Pojo>, mode: McpMode): McpSchema {
  if (mode === "listar") {
    return schemaObject();
  }
  if (mode === "consultar") {
    return schemaObject({
      where: { type: "object", description: "Filtros por campo (los de la consulta del API)." },
      orderBy: { type: "array", items: { type: "string" }, description: "Orden por campo; antepon «-» para descendente." },
      page: { type: "integer", minimum: 1, description: "Pagina (desde 1)." },
      pageSize: { type: "integer", minimum: 1, description: "Cuantos registros por pagina." },
    });
  }
  const props: Record<string, z.ZodType> = {};
  const requeridos: string[] = [];
  const pks = new Set(ctrl.entity.meta.pks);
  for (const [name, col] of Object.entries(ctrl.entity.meta.columns)) {
    if (ctrl.isHidden(name)) continue;
    if (mode === "clave" && !pks.has(name)) continue;
    if (mode === "editar" && pks.has(name)) continue;
    const base = columnZod(name, col);
    const required = mode === "crear" && col.nullable === false && col.default === undefined && !col.virtual;
    props[name] = required ? base : base.nullable().optional();
    if (required) requeridos.push(name);
  }
  if (mode === "editar") {
    for (const pk of ctrl.entity.meta.pks) {
      const col = ctrl.entity.meta.columns[pk];
      if (!col) continue;
      props[pk] = columnZod(pk, col);
      requeridos.push(pk);
    }
  }
  return jsonOf(props, requeridos);
}

/** Separa los argumentos del modelo en los de la ruta y los del cuerpo. */
function separa(args: Record<string, unknown>, parameters: string[]): { params: Record<string, string>; body: Record<string, unknown> } {
  const params: Record<string, string> = {};
  const body: Record<string, unknown> = {};
  for (const [name, value] of Object.entries(args)) {
    if (parameters.includes(name)) params[name] = String(value ?? "");
    else body[name] = value;
  }
  return { params, body };
}

/** La consulta que pide la herramienta de consulta (filtros, orden y pagina). */
function queryOf(args: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  const donde = args["where"];
  if (donde && typeof donde === "object") out["where"] = donde;
  const order = args["orderBy"];
  if (order !== undefined) out["orderBy"] = order;
  const page = args["page"];
  if (page !== undefined) out["page"] = Number(page);
  const size = args["pageSize"];
  if (size !== undefined) out["pageSize"] = Number(size);
  return out;
}

/** Las herramientas del CRUD de una entidad (una por accion que el API publica). */
function toolsEntity(ctrl: ServerController<Pojo>): McpToolInterna[] {
  const entity = ctrl.entity;
  const plural = nameMcp(entity.pluralPath.join("/"));
  const specs = controllerRouteSpecs(ctrl);
  const out: McpToolInterna[] = [];
  const anota = (read: boolean, title: string): McpAnnotations => ({
    title: title,
    readOnlyHint: read,
    destructiveHint: !read,
    idempotentHint: read,
    openWorldHint: false,
  });
  for (const spec of specs) {
    const action = ACCIONES[spec.name];
    if (!action) continue;
    const sec = controllerSecurity(ctrl, spec.name);
    const ruta = routeId(spec.method, spec.path);
    const description = descriptionOf(entity.pluralPath.join("/"), action);
    const mode = MCP_MODES_SCHEMA[action] ?? "clave";
    const execute: McpEjecutor = async (args: Record<string, unknown>, ctx: McpCtx): Promise<unknown> => {
      if (action === MCP_ACTION_LIST) return await ctrl.list(ctx as never);
      if (action === MCP_ACTION_CREATE) return await ctrl.post(args as never, ctx as never);
      const pks = entity.meta.pks.map((k) => String(args[k] ?? ""));
      if (action === MCP_ACTION_SEE) return await ctrl.get(entity.pojoFromPks(pks) as never, ctx as never);
      if (action === MCP_ACTION_DELETE) return await ctrl.delete(entity.pojoFromPks(pks) as never, ctx as never);
      return await ctrl.put(entity.pojoFromPks(pks, args) as never, ctx as never);
    };
    out.push({
      herramienta: {
        name: `${plural}_${action}`,
        title: `${action} ${entity.pluralPath.join("/")}`,
        description: description,
        inputSchema: schemaEntity(ctrl, mode),
        annotations: anota(action === MCP_ACTION_LIST || action === MCP_ACTION_SEE, `${action} ${entity.pluralPath.join("/")}`),
      },
      accion: sec.action ?? ruta,
      entidad: entity.name,
      metodo: spec.method,
      ruta,
      requiereSesion: sec.protected,
      pidePermisos: sec.permissions,
      ejecutar: execute,
    });
  }
  const specQuery = specs.find((s) => ACCIONES[s.name] === MCP_ACTION_LIST);
  if (specQuery) {
    const sec = controllerSecurity(ctrl, "query");
    const ruta = routeId("GET", `${entity.pluralPath.join("/")}?q=`);
    out.push({
      herramienta: {
        name: `${plural}_${MCP_ACTION_QUERY}`,
        title: `${MCP_ACTION_QUERY} ${entity.pluralPath.join("/")}`,
        description: `Consulta ${entity.pluralPath.join("/")} con filtros, orden y paginacion.`,
        inputSchema: schemaEntity(ctrl, MCP_ACTION_QUERY),
        annotations: { title: `${MCP_ACTION_QUERY} ${entity.pluralPath.join("/")}`, readOnlyHint: true, idempotentHint: true, openWorldHint: false },
      },
      accion: sec.action ?? ruta,
      entidad: entity.name,
      metodo: "GET",
      ruta,
      requiereSesion: sec.protected,
      pidePermisos: sec.permissions,
      ejecutar: async (args, ctx) => await ctrl.query(queryOf(args) as never, ctx as never),
    });
  }
  return out;
}

/** La descripcion en espanol de una herramienta del CRUD. */
function descriptionOf(plural: string, action: string): string {
  if (action === MCP_ACTION_LIST) return `Lista los registros de «${plural}» (los campos de listado).`;
  if (action === MCP_ACTION_QUERY) return `Consulta «${plural}» con filtros, orden y paginacion.`;
  if (action === MCP_ACTION_SEE) return `Lee un registro de «${plural}» por su clave primaria.`;
  if (action === MCP_ACTION_CREATE) return `Crea un registro de «${plural}».`;
  if (action === MCP_ACTION_EDITAR) return `Cambia un registro de «${plural}» por su clave primaria.`;
  return `Borra un registro de «${plural}» por su clave primaria.`;
}

/** Las herramientas de los procedimientos de una entidad (los `paths` de su JSON). */
function toolsPathEntity(ctrl: ServerController<Pojo>): McpToolInterna[] {
  const entity = ctrl.entity;
  const plural = nameMcp(entity.pluralPath.join("/"));
  const out: McpToolInterna[] = [];
  const paths: Record<string, IrregularPath> = entity.def.paths ?? {};
  for (const [name, p] of Object.entries(paths)) {
    const impl = ctrl.config.paths?.[name];
    if (!impl?.handler) continue;
    const route = routePath(p, entity);
    const sec = routeSecurity(p.security);
    const parameters = parametersOf(route);
    const id = p.id ?? routeId(p.method, route);
    const execute: McpEjecutor = async (args: Record<string, unknown>, ctx: McpCtx): Promise<unknown> => {
      const { params, body } = separa(args, parameters);
      const query = new URLSearchParams();
      for (const [k, v] of Object.entries(body)) if (typeof v === "string" || typeof v === "number") query.set(k, String(v));
      const input: ExtraRouteInput = {
        request: ctx.request as Request,
        params,
        query,
        body,
        ...(p.pks ? { pks: entity.meta.pks.map((k) => params[k] ?? "") } : {}),
      };
      return await impl.handler!.call(ctrl, input, ctx as never);
    };
    const item: McpToolInterna = {
      herramienta: {
        name: nameMcp(`${plural}_${name}`),
        title: name,
        description: `Procedimiento «${name}» de «${entity.pluralPath.join("/")}» (${p.method} ${route}).`,
        inputSchema: schemaOfPath(p.zod, parameters),
        annotations: { title: name, readOnlyHint: p.method === "GET", openWorldHint: false },
      },
      accion: sec.action ?? id,
      entidad: entity.name,
      metodo: p.method,
      ruta: id,
      requiereSesion: sec.protected,
      pidePermisos: sec.permissions,
      ejecutar: execute,
    };
    out.push(item);
    // Doble lectura (migración de idioma): la herramienta VIEJA se sigue publicando durante el periodo de gracia.
    const old = nameActionLegacy(name);
    if (old !== undefined) {
      out.push({
        ...item,
        herramienta: {
          ...item.herramienta,
          name: nameMcp(`${plural}_${old}`),
          description: `Alias obsoleto de «${item.herramienta.name}» (se retira en la Ola 6 del plan de idioma).`,
        },
      });
    }
  }
  return out;
}

/** El JSON Schema de la entrada de un procedimiento: sus parametros de ruta y su cuerpo. */
function schemaOfPath(molde: z.ZodType | undefined, parameters: string[]): McpSchema {
  const props: Record<string, z.ZodType> = {};
  const requeridos: string[] = [];
  for (const name of parameters) {
    props[name] = z.string();
    requeridos.push(name);
  }
  if (molde) {
    try {
      const shape = z.object(props).merge(molde as z.ZodObject);
      const schema = z.toJSONSchema(shape, { unrepresentable: "any" }) as McpSchema;
      return { ...schema, $schema: JSON_SCHEMA_DRAFT };
    } catch {
      return jsonOf(props, requeridos);
    }
  }
  return jsonOf(props, requeridos);
}

/** Las herramientas de los procedimientos irregulares de un plugin (sus `irregularPaths`). */
function toolsPathPlugin(plugin: Router["plugins"][number]): McpToolInterna[] {
  const out: McpToolInterna[] = [];
  const irregulares: Record<string, ServerPath> = resolvesPaths(plugin.def.irregularPaths, scopeOf(plugin.def), "irregularPaths") ?? {};
  for (const [name, p] of Object.entries(irregulares)) {
    const route = plugin.routes.find((r) => r.method === p.method && r.path === routePath(p));
    if (!route?.handler) continue;
    const sec = routeSecurity(p.security);
    const parameters = parametersOf(route.path);
    const id = p.id ?? routeId(p.method, route.path);
    const execute: McpEjecutor = async (args: Record<string, unknown>, ctx: McpCtx): Promise<unknown> => {
      const { params, body } = separa(args, parameters);
      const query = new URLSearchParams();
      for (const [k, v] of Object.entries(body)) if (typeof v === "string" || typeof v === "number") query.set(k, String(v));
      const input: ExtraRouteInput = { request: ctx.request as Request, params, query, body };
      return await route.handler!.call(plugin, input, ctx as never);
    };
    const item: McpToolInterna = {
      herramienta: {
        name: nameMcp(`${plugin.name}_${name}`),
        title: name,
        description: `Procedimiento «${name}» del plugin «${plugin.name}» (${p.method} ${p.path}).`,
        inputSchema: schemaOfPath(p.zod, parameters),
        annotations: { title: name, readOnlyHint: p.method === "GET", openWorldHint: false },
      },
      accion: sec.action ?? id,
      entidad: null,
      metodo: p.method,
      ruta: id,
      requiereSesion: sec.protected,
      pidePermisos: sec.permissions,
      ejecutar: execute,
    };
    out.push(item);
    // Doble lectura (migración de idioma): la herramienta VIEJA se sigue publicando durante el periodo de gracia.
    const old = nameActionLegacy(name);
    if (old !== undefined) {
      out.push({
        ...item,
        herramienta: {
          ...item.herramienta,
          name: nameMcp(`${plugin.name}_${old}`),
          description: `Alias obsoleto de «${item.herramienta.name}» (se retira en la Ola 6 del plan de idioma).`,
        },
      });
    }
  }
  return out;
}

/** Las herramientas de las rutas de RAÍZ de un plugin (las que cuelgan del origen, fuera del `basePath` del API). */
function toolsPathRoot(plugin: Router["plugins"][number]): McpToolInterna[] {
  const out: McpToolInterna[] = [];
  const ofRoot: Record<string, ServerPath> = resolvesPaths(plugin.def.rootPaths, scopeOf(plugin.def), "rootPaths") ?? {};
  for (const [name, p] of Object.entries(ofRoot)) {
    const route = plugin.rootRoutes.find((r) => r.method === p.method && r.path === routePath({ ...p, prefix: "none" }));
    if (!route?.handler) continue;
    const sec = routeSecurity(p.security);
    const parameters = parametersOf(route.path);
    const id = p.id ?? routeId(p.method, route.path);
    const execute: McpEjecutor = async (args: Record<string, unknown>, ctx: McpCtx): Promise<unknown> => {
      const { params, body } = separa(args, parameters);
      const query = new URLSearchParams();
      for (const [k, v] of Object.entries(body)) if (typeof v === "string" || typeof v === "number") query.set(k, String(v));
      const input: ExtraRouteInput = { request: ctx.request as Request, params, query, body };
      return await route.handler!.call(plugin, input, ctx as never);
    };
    out.push({
      herramienta: {
        name: nameMcp(`${plugin.name}_${name}`),
        title: name,
        description: `Ruta de raíz «${name}» del plugin «${plugin.name}» (${p.method} ${route.path}).`,
        inputSchema: schemaOfPath(p.zod, parameters),
        annotations: { title: name, readOnlyHint: p.method === "GET", openWorldHint: false },
      },
      accion: sec.action ?? id,
      entidad: null,
      metodo: p.method,
      ruta: id,
      requiereSesion: sec.protected,
      pidePermisos: sec.permissions,
      ejecutar: execute,
    });
  }
  return out;
}

/** Las herramientas PROPIAS de la app (las declara el consumidor; su codigo, en `services`). */
function toolsPropias(cfg: McpConfig, services: Record<string, unknown>): McpToolInterna[] {
  const map = (services[MCP_SERVICE_TOOLS] ?? {}) as Record<string, McpEjecutor>;
  if (Object.keys(map).length) notifyObsoleto();
  const out: McpToolInterna[] = [];
  for (const h of cfg.herramientas ?? []) {
    const fn = map[h.nombre];
    const action = h.accion ?? `${MCP_PREFIX_ACTION}${h.nombre}`;
    out.push({
      herramienta: {
        name: nameMcp(h.nombre),
        ...(h.titulo === undefined ? {} : { title: h.titulo }),
        description: h.descripcion ?? `Herramienta «${h.nombre}» de la aplicacion.`,
        inputSchema: h.entrada ?? schemaObject(),
        ...(h.salida ? { outputSchema: h.salida } : {}),
        annotations: h.anotaciones ?? { ...(h.titulo === undefined ? {} : { title: h.titulo }), readOnlyHint: h.soloLectura ?? false, openWorldHint: false },
      },
      accion: action,
      entidad: null,
      metodo: "POST",
      ruta: action,
      requiereSesion: false,
      pidePermisos: false,
      ejecutar: async (args, ctx) => {
        if (!fn) throw failureMcp(400, CODE_PARAMS, `La herramienta «${h.nombre}» no tiene implementacion (falta en services["mcp.herramientas"]).`);
        return await fn(args, ctx);
      },
    });
  }
  return out;
}

/**
 * El registro MCP: el `McpPluginDef` efectivo de cada plugin montado. Por DEFECTO se registran TODOS los plugins que
 * declaran MCP (en su `server.ts`): el consumidor sólo apaga uno explícitamente (`cfg.plugins: { "<plugin>": false }`).
 * `cfg.plugins` con `true` = el de su `PluginDef`; con un `McpPluginDef` = ese (personaliza lo que publica); con
 * `false` = apagado. Lanza si el plugin no está montado o si se pide con `true` y no declara MCP (se llama al arrancar).
 */
export function mcpRegistry(router: Router, cfg: McpConfig): Map<string, McpPluginDef> {
  const out = new Map<string, McpPluginDef>();
  const orders = cfg.plugins ?? {};
  for (const name of Object.keys(orders)) {
    if (!router.plugins.some((p) => p.name === name)) throw new Error(`sis-mcp: cfg.plugins nombra «${name}», que no está montado en el router`);
  }
  for (const plugin of router.plugins) {
    const value = orders[plugin.name];
    if (value === false) continue;
    const declared = plugin.def.mcp;
    if (value === undefined && !declared) continue;
    const def = value === true || value === undefined ? declared : value;
    if (!def) throw new Error(`sis-mcp: el plugin «${plugin.name}» no declara MCP (def.mcp) y cfg.plugins lo pide con true`);
    const r = ZMcpPluginDef.safeParse(def);
    if (!r.success) throw new Error(`sis-mcp: el MCP de «${plugin.name}» no es válido: ${r.error.message}`);
    out.set(plugin.name, def);
  }
  return out;
}

/** La acción CRUD de una herramienta de entidad (`<plural>_<accion>`). */
function actionOf(name: string): string { return name.slice(name.lastIndexOf("_") + 1); }

/** ¿La herramienta de entidad entra según `acciones`? (`consultar` va con `listar`). */
function entraAction(h: McpToolInterna, actions: string[] | undefined): boolean {
  if (!actions) return true;
  const a = actionOf(h.herramienta.name);
  return actions.includes(a) || (a === MCP_ACTION_QUERY && actions.includes(MCP_ACTION_LIST));
}

/** La seguridad de una herramienta propia: la de su ruta (`ruta`), la de su `action` o, si no, sesión. */
function securityOwn(plugin: Router["plugins"][number] | null, h: McpToolPlugin): McpSecurity {
  const path = h.ruta && plugin ? plugin.def.irregularPaths?.[h.ruta] : undefined;
  if (h.ruta && !path) throw new Error(`sis-mcp: la herramienta «${h.nombre}» apunta a la ruta «${h.ruta}», que su plugin no tiene`);
  if (path) {
    const sec = routeSecurity(path.security);
    return { protected: sec.protected, permissions: sec.permissions, action: sec.action ?? null };
  }
  if (h.action) return { protected: true, permissions: true, action: h.action };
  return { protected: true, permissions: false, action: null };
}

/** Una herramienta propia (de un `mcp.ts` o de `cfg.extra`) como herramienta interna del catálogo. */
function toolOwn(plugin: Router["plugins"][number] | null, h: McpToolPlugin): McpToolInterna {
  const sec = securityOwn(plugin, h);
  const name = nameMcp(plugin ? `${plugin.name}_${h.nombre}` : h.nombre);
  const read = h.soloLectura ?? false;
  return {
    herramienta: {
      name: name,
      title: h.nombre,
      description: h.descripcion ?? `Herramienta «${h.nombre}»${plugin ? ` del plugin «${plugin.name}»` : ""}.`,
      inputSchema: { ...schemaObject(), ...(h.entrada ?? {}) },
      annotations: { title: h.nombre, readOnlyHint: read, destructiveHint: !read, openWorldHint: false },
    },
    plugin: plugin?.name ?? null,
    accion: sec.action ?? name,
    entidad: null,
    metodo: "POST",
    ruta: sec.action ?? name,
    requiereSesion: sec.protected,
    pidePermisos: sec.permissions,
    ejecutar: async (args: Record<string, unknown>, ctx: McpCtx): Promise<unknown> => {
      const value = await h.handler(args, ctx);
      return value;
    },
  };
}

/** Las herramientas de un plugin según su `McpPluginDef` (con las inferencias: lo omitido = todo lo del plugin). */
function toolsOfPlugin(plugin: Router["plugins"][number], def: McpPluginDef): McpToolInterna[] {
  const entities = def.entidades ?? true;
  const procedimientos = def.procedimientos ?? true;
  const entraProc = (name: string | undefined): boolean => procedimientos === true || procedimientos.includes(name ?? "");
  const out: McpToolInterna[] = [];
  for (const [key, ctrl] of Object.entries(plugin.controllers)) {
    if (entities !== true && !entities.includes(key)) continue;
    out.push(...toolsEntity(ctrl).filter((h) => entraAction(h, def.acciones)));
    out.push(...toolsPathEntity(ctrl).filter((h) => entraProc(h.herramienta.title)));
  }
  out.push(...toolsPathPlugin(plugin).filter((h) => entraProc(h.herramienta.title)));
  out.push(...toolsPathRoot(plugin).filter((h) => entraProc(h.herramienta.title)));
  for (const h of def.herramientas ?? []) out.push(toolOwn(plugin, h));
  return out.map((h) => ({ ...h, plugin: plugin.name })).map((h) => ({ ...h, herramienta: { ...h.herramienta, description: descriptionOwn(def, h) } }));
}

/** La descripción de una herramienta: la propia del plugin (`def.descripciones`, por nombre de procedimiento o de herramienta) o la genérica. */
function descriptionOwn(def: McpPluginDef, h: McpToolInterna): string {
  const propias = def.descripciones ?? {};
  const title = h.herramienta.title ?? "";
  return propias[title] ?? propias[h.herramienta.name] ?? h.herramienta.description ?? "";
}

/** Los recursos propios de los plugins registrados (los que declara su `server.ts`), con su plugin. */
export function resourcesOfPlugins(router: Router, cfg: McpConfig): { plugin: string; recurso: McpResourcePlugin }[] {
  const out: { plugin: string; recurso: McpResourcePlugin }[] = [];
  for (const [name, def] of mcpRegistry(router, cfg)) {
    for (const resource of def.recursos ?? []) out.push({ plugin: name, recurso: resource });
  }
  return out;
}
/** @deprecated Renombrado a `resourcesOfPlugins` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const recursosDePlugins = resourcesOfPlugins;


let noticeObsoleto = false;

/** Aviso (una vez por proceso) de que `services["mcp.herramientas"]` es obsoleto. */
function notifyObsoleto(): void {
  if (noticeObsoleto) return;
  noticeObsoleto = true;
  console.warn('sis-mcp: services["mcp.herramientas"] es OBSOLETO: declare las herramientas en el mcp.ts del plugin (handler) o en cfg.extra.');
}

/** El catálogo MCP que lista `GET /mcp/catalogo`: el modo, los plugins y cada herramienta con su seguridad. */
export function catalogMcp(router: Router, cfg: McpConfig, services: Record<string, unknown>): McpCatalog {
  const tools = catalogTools(router, cfg, services).map((h) => ({
    nombre: h.herramienta.name,
    plugin: h.plugin ?? null,
    descripcion: h.herramienta.description,
    accion: h.accion,
    requiereSesion: h.requiereSesion,
    pidePermisos: h.pidePermisos,
  }));
  const plugins = [...mcpRegistry(router, cfg).keys()];
  return { modo: MCP_MODE_PLUGINS, plugins, herramientas: tools };
}
/** @deprecated Renombrado a `catalogMcp` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const catalogoMcp = catalogMcp;


/**
 * El catalogo COMPLETO de herramientas del servidor: el CRUD de cada entidad publicada, sus procedimientos, los de
 * los plugins y las propias de la app. Si dos herramientas se llaman igual, se queda la primera.
 */
export function catalogTools(router: Router, cfg: McpConfig, services: Record<string, unknown>, onlyPlugin: string | null = null): McpToolInterna[] {
  const todas: McpToolInterna[] = [];
  if (onlyPlugin !== null) {
    const plugin = router.plugins.find((p) => p.name === onlyPlugin);
    const def = mcpRegistry(router, cfg).get(onlyPlugin);
    if (!plugin || !def) throw failureMcp(404, CODE_PARAMS, `El plugin «${onlyPlugin}» no publica MCP.`);
    todas.push(...toolsOfPlugin(plugin, def));
  } else {
    // Las entidades de la APP (las que no son de un plugin) se publican siempre; las de cada plugin, segun su MCP.
    const ofPlugins = new Set(router.plugins.flatMap((p) => p.list));
    for (const ctrl of router.controllers) {
      if (ofPlugins.has(ctrl)) continue;
      todas.push(...toolsEntity(ctrl));
      todas.push(...toolsPathEntity(ctrl));
    }
    for (const [name, def] of mcpRegistry(router, cfg)) {
      const plugin = router.plugins.find((p) => p.name === name);
      if (plugin) todas.push(...toolsOfPlugin(plugin, def));
    }
    todas.push(...toolsPropias(cfg, services));
  }
  if (onlyPlugin === null) for (const h of cfg.extra ?? []) todas.push(toolOwn(null, h));
  const views = new Set<string>();
  const out: McpToolInterna[] = [];
  for (const h of todas) {
    if (views.has(h.herramienta.name)) continue;
    views.add(h.herramienta.name);
    out.push(h);
  }
  return out;
}
/** @deprecated Renombrado a `catalogTools` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const catalogoHerramientas = catalogTools;


/** Los recursos MCP: las entidades publicadas (una por coleccion) y los que declara la app. */
export function catalogResources(router: Router, cfg: McpConfig): McpResource[] {
  const out: McpResource[] = [];
  for (const ctrl of router.controllers) {
    if (ctrl.entity.def.exposed === false) continue;
    const plural = ctrl.entity.pluralPath.join("/");
    out.push({
      uri: `${MCP_PREFIX_URI}${plural}`,
      name: plural,
      title: plural,
      description: `Los registros de «${plural}» (lectura).`,
      mimeType: MCP_MIME_JSON,
    });
  }
  for (const r of cfg.recursos ?? []) {
    out.push({ uri: r.uri, name: r.nombre, ...(r.titulo === undefined ? {} : { title: r.titulo }), ...(r.descripcion === undefined ? {} : { description: r.descripcion }), mimeType: r.mimeType ?? MCP_MIME_JSON });
  }
  for (const { recurso: r } of resourcesOfPlugins(router, cfg)) {
    out.push({ uri: r.uri, name: r.nombre, title: r.nombre, ...(r.descripcion === undefined ? {} : { description: r.descripcion }), mimeType: r.mimeType ?? MCP_MIME_JSON });
  }
  return out;
}
/** @deprecated Renombrado a `catalogResources` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const catalogoRecursos = catalogResources;


/** Los prompts MCP: los que declara la app en su configuracion. */
export function catalogPrompts(cfg: McpConfig): McpPrompt[] {
  const out: McpPrompt[] = [];
  for (const p of cfg.prompts ?? []) {
    out.push({
      name: p.nombre,
      ...(p.titulo === undefined ? {} : { title: p.titulo }),
      ...(p.descripcion === undefined ? {} : { description: p.descripcion }),
      arguments: (p.argumentos ?? []).map((a) => ({ name: a.nombre, ...(a.descripcion === undefined ? {} : { description: a.descripcion }), ...(a.requerido === undefined ? {} : { required: a.requerido }) })),
    });
  }
  return out;
}
/** @deprecated Renombrado a `catalogPrompts` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const catalogoPrompts = catalogPrompts;


/** Lo que el servidor MCP dice de si mismo (lo que devuelve `initialize`). */
export function mcpProtocolServer(cfg: McpConfig, versions: string[]): McpServer {
  const capabilities = { tools: { listChanged: false }, resources: { listChanged: false, subscribe: false }, prompts: { listChanged: false } };
  return {
    protocolVersion: versions[0] ?? VERSION_MCP,
    capabilities: capabilities,
    serverInfo: {
      name: cfg.nombre ?? MCP_NAME_SERVER,
      version: cfg.version ?? MCP_VERSION_SERVER,
      ...(cfg.descripcion ? { title: cfg.descripcion } : {}),
    },
    ...(cfg.instrucciones ? { instructions: cfg.instrucciones } : {}),
  };
}

/** Comprueba que la peticion JSON-RPC sea valida (version, cabeceras y metodo). */
export function validateRequest(req: Request, body: unknown, versions: string[]): McpRequest {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    throw failureMcp(400, CODE_REQUEST, "El cuerpo debe ser un mensaje JSON-RPC 2.0.");
  }
  const request = body as McpRequest;
  if (request.jsonrpc !== MCP_VERSION_JSONRPC) throw failureMcp(400, CODE_REQUEST, "El campo `jsonrpc` debe ser \"2.0\".");
  if (typeof request.method !== "string" || !request.method) throw failureMcp(400, CODE_REQUEST, "Falta el metodo JSON-RPC.");
  const meta = (request.params?.[MCP_KEY_META] ?? {}) as Record<string, unknown>;
  const ofBody = meta[MCP_META_VERSION];
  const header = req.headers.get(MCP_HEADER_VERSION);
  if (header && typeof ofBody === "string" && header !== ofBody) {
    throw failureMcp(400, CODE_REQUEST, "La cabecera MCP-Protocol-Version no coincide con la del cuerpo.", { reason: "HeaderMismatch" });
  }
  const version = header ?? (typeof ofBody === "string" ? ofBody : undefined);
  if (version && !versions.includes(version)) {
    throw failureMcp(400, CODE_REQUEST, `Version de MCP no soportada: ${version}.`, { reason: "UnsupportedVersion", supported: versions });
  }
  const method = req.headers.get(MCP_HEADER_METHOD);
  if (method && method !== request.method) {
    throw failureMcp(400, CODE_REQUEST, "La cabecera Mcp-Method no coincide con el metodo del cuerpo.", { reason: "HeaderMismatch" });
  }
  return request;
}

/** ¿El origen de la peticion esta permitido? (los que declara `cfg.origenes`; si no declara ninguno, todos valen). */
export function originAllowed(origin: string | null, cfg: McpConfig): boolean {
  if (!origin || !cfg.origenes?.length) return true;
  return cfg.origenes.includes(origin);
}
/** @deprecated Renombrado a `originAllowed` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const origenPermitido = originAllowed;


/** Comprueba que la cabecera Mcp-Name (la de `tools/call`) sea la del cuerpo. */
export function validaName(req: Request, request: McpRequest): void {
  const header = req.headers.get(MCP_HEADER_NAME);
  if (!header) return;
  const params = (request.params ?? {}) as Record<string, unknown>;
  const name = params[MCP_KEY_NAME] ?? params[MCP_KEY_URI];
  if (typeof name === "string" && name !== header) {
    throw failureMcp(400, CODE_REQUEST, "La cabecera Mcp-Name no coincide con el nombre de la peticion.", { reason: "HeaderMismatch" });
  }
}
/** @deprecated Renombrado a `validaName` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const validaNombre = validaName;


/** Comprueba que la peticion tiene derecho a usar la herramienta (sesion, permiso y acciones de la clave). */
export async function requiresPermission(h: McpToolInterna, session: SessionInfo | null): Promise<void> {
  if (h.requiereSesion && !(await registry.isLogged(session))) {
    throw failureMcp(401, CODE_AUTHOR, `La herramienta «${h.herramienta.name}» exige una sesion valida.`);
  }
  if (h.pidePermisos) {
    const decision = await registry.decide(session, h.accion ?? "", h.entidad, { method: h.metodo, route: h.ruta });
    if (!decision.allowed) throw failureMcp(403, CODE_AUTHOR, decision.reason ?? `Sin permiso: ${h.accion}`);
  }
  const actions = session?.claims?.["acciones"];
  if (Array.isArray(actions) && h.accion && !actions.includes("*") && !actions.includes(h.accion)) {
    throw failureMcp(403, CODE_AUTHOR, `La credencial no puede usar la accion «${h.accion}».`);
  }
}
/** @deprecated Renombrado a `requiresPermission` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const exigePermiso = requiresPermission;


/** El texto del resultado de una herramienta (el JSON del valor, si no es texto). */
export function textResult(value: unknown): string {
  if (value === undefined || value === null) return "";
  if (typeof value === "string") return value;
  try {
    return JSON.stringify(value, null, 2) ?? String(value);
  } catch {
    return String(value);
  }
}
/** @deprecated Renombrado a `textResult` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const textoResultado = textResult;


/* Alias de compatibilidad (migración de idioma, 11-dic-2026): el nombre viejo sigue funcionando para
   los consumidores que aún lo usan. Se retira en la Ola 6 del plan de idioma. */
/** @deprecated Renombrado a `okResponse` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const respuestaOk = okResponse;
/** @deprecated Renombrado a `errorResponse` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const respuestaError = errorResponse;
/** @deprecated Renombrado a `mcpRegistry` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const recordMcp = mcpRegistry
/** @deprecated Renombrado a `recordMcp` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const registroMcp = recordMcp;
;
/** @deprecated Renombrado a `mcpProtocolServer` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const serverMcp = mcpProtocolServer
/** @deprecated Renombrado a `serverMcp` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const servidorMcp = serverMcp;
;
/** @deprecated Renombrado a `validateRequest` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const validaRequest = validateRequest
/** @deprecated Renombrado a `validaRequest` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const validaPeticion = validaRequest;
;
