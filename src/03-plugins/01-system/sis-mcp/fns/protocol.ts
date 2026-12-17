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
import type { IrregularPath, McpHerramientaPlugin, McpPluginDef, McpRecursoPlugin, SessionInfo } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import { JSON_SCHEMA_DRAFT, ZMcpPluginDef, esquemaObjeto } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import { columnZod } from "@Jeff-Aporta/DER/src/01-objects/zod.ts";
import { registry } from "@Jeff-Aporta/DER/src/01-objects/registry.ts";
import type { Pojo } from "@Jeff-Aporta/DER/src/01-objects/pojo.ts";
import type { ServerController } from "@Jeff-Aporta/DER/src/02-controllers/server/controller.ts";
import type { Router } from "@Jeff-Aporta/DER/src/02-controllers/server/router.ts";
import { ambitoDe, resuelvePaths } from "@Jeff-Aporta/DER/src/02-controllers/fns/alias.ts";
import { nombreAccionLegacy, routePath } from "@Jeff-Aporta/DER/src/02-controllers/plugin.ts";
import { controllerRouteSpecs, controllerSecurity, routeId, routeSecurity } from "@Jeff-Aporta/DER/src/02-controllers/server/routes.ts";
import type { ExtraRouteInput, ServerPath } from "@Jeff-Aporta/DER/src/02-controllers/server/schemas.ts";
import type { McpAnnotations, McpCatalogo, McpConfig, McpCtx, McpEjecutor, McpEsquema, McpFallo, McpHerramientaInterna, McpModo, McpRequest, McpPrompt, McpRecurso, McpRespuesta, McpSeguridad, McpServidor } from "../schemas.ts";
import { MCP_ACCION_BORRAR, MCP_ACCION_CONSULTAR, MCP_ACCION_CREAR, MCP_ACCION_EDITAR, MCP_ACCION_LISTAR, MCP_ACCION_VER, ACCIONES, MCP_CABECERA_METODO, MCP_CABECERA_NOMBRE, MCP_CABECERA_VERSION, MCP_CLAVE_JSONRPC, MCP_CLAVE_META, MCP_CLAVE_NOMBRE, MCP_CLAVE_URI, CODIGO_AUTOR, CODIGO_PARAMS, CODIGO_REQUEST, MCP_META_VERSION, MCP_MIME_JSON, MCP_MODOS_ESQUEMA, MCP_MODO_PLUGINS, MCP_NOMBRE_SERVIDOR, MCP_PREFIJO_ACCION, MCP_PREFIJO_URI, MCP_SERVICIO_HERRAMIENTAS, MCP_VERSION_JSONRPC, VERSION_MCP, MCP_VERSION_SERVIDOR } from "../schemas.ts";
import { z } from "zod";

/** Un fallo del protocolo MCP (con su codigo HTTP y su codigo JSON-RPC). */
export function falloMcp(status: number, codigo: number, mensaje: string, datos?: unknown): McpFallo { return { status, codigo, mensaje, ...(datos !== undefined ? { datos } : {}) }; }

/** ¿Es un fallo del protocolo MCP? (para distinguirlo de un error de la app). */
export function esFalloMcp(x: unknown): x is McpFallo { return typeof x === "object" && x !== null && typeof (x as McpFallo).codigo === "number"; }

/** La respuesta JSON-RPC de resultado. */
export function okResponse(id: string | number | null, result: unknown): McpRespuesta { return { [MCP_CLAVE_JSONRPC]: MCP_VERSION_JSONRPC, id, result }; }

/** La respuesta JSON-RPC de error. */
export function errorResponse(id: string | number | null, codigo: number, mensaje: string, datos?: unknown): McpRespuesta { return { [MCP_CLAVE_JSONRPC]: MCP_VERSION_JSONRPC, id, error: { code: codigo, message: mensaje, ...(datos !== undefined ? { data: datos } : {}) } }; }

/** Un nombre de herramienta MCP solo con letras, digitos, guiones y guiones bajos. */
function nombreMcp(texto: string): string { return texto.replace(/[^A-Za-z0-9_-]+/g, "_").replace(/^_+|_+$/g, ""); }

/** Los nombres de parametro de una ruta (`producto/{iprod}` -> `iprod`). */
function parametrosDe(ruta: string): string[] { return [...ruta.matchAll(/\{\*?(\w+)\}/g)].map((m) => m[1] ?? ""); }

/** El JSON Schema de un objeto Zod (con los requeridos que se declaran aparte). */
function jsonDe(props: Record<string, z.ZodType>, requeridos: string[]): McpEsquema {
  try {
    const esquema = z.toJSONSchema(z.object(props), { unrepresentable: "any" }) as McpEsquema;
    return { ...esquema, $schema: JSON_SCHEMA_DRAFT, required: requeridos };
  } catch {
    const properties: Record<string, McpEsquema> = {};
    for (const [nombre, molde] of Object.entries(props)) {
      try {
        properties[nombre] = z.toJSONSchema(molde, { unrepresentable: "any" }) as McpEsquema;
      } catch {
        properties[nombre] = {};
      }
    }
    return esquemaObjeto(properties, requeridos);
  }
}

/** El JSON Schema de la entrada de una herramienta de entidad (lo que el modelo puede mandar). */
function esquemaEntidad(ctrl: ServerController<Pojo>, modo: McpModo): McpEsquema {
  if (modo === "listar") {
    return esquemaObjeto();
  }
  if (modo === "consultar") {
    return esquemaObjeto({
      where: { type: "object", description: "Filtros por campo (los de la consulta del API)." },
      orderBy: { type: "array", items: { type: "string" }, description: "Orden por campo; antepon «-» para descendente." },
      page: { type: "integer", minimum: 1, description: "Pagina (desde 1)." },
      pageSize: { type: "integer", minimum: 1, description: "Cuantos registros por pagina." },
    });
  }
  const props: Record<string, z.ZodType> = {};
  const requeridos: string[] = [];
  const pks = new Set(ctrl.entity.meta.pks);
  for (const [nombre, col] of Object.entries(ctrl.entity.meta.columns)) {
    if (ctrl.isHidden(nombre)) continue;
    if (modo === "clave" && !pks.has(nombre)) continue;
    if (modo === "editar" && pks.has(nombre)) continue;
    const base = columnZod(nombre, col);
    const requerido = modo === "crear" && col.nullable === false && col.default === undefined && !col.virtual;
    props[nombre] = requerido ? base : base.nullable().optional();
    if (requerido) requeridos.push(nombre);
  }
  if (modo === "editar") {
    for (const pk of ctrl.entity.meta.pks) {
      const col = ctrl.entity.meta.columns[pk];
      if (!col) continue;
      props[pk] = columnZod(pk, col);
      requeridos.push(pk);
    }
  }
  return jsonDe(props, requeridos);
}

/** Separa los argumentos del modelo en los de la ruta y los del cuerpo. */
function separa(args: Record<string, unknown>, parametros: string[]): { params: Record<string, string>; body: Record<string, unknown> } {
  const params: Record<string, string> = {};
  const body: Record<string, unknown> = {};
  for (const [nombre, valor] of Object.entries(args)) {
    if (parametros.includes(nombre)) params[nombre] = String(valor ?? "");
    else body[nombre] = valor;
  }
  return { params, body };
}

/** La consulta que pide la herramienta de consulta (filtros, orden y pagina). */
function consultaDe(args: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  const donde = args["where"];
  if (donde && typeof donde === "object") out["where"] = donde;
  const orden = args["orderBy"];
  if (orden !== undefined) out["orderBy"] = orden;
  const pagina = args["page"];
  if (pagina !== undefined) out["page"] = Number(pagina);
  const tamano = args["pageSize"];
  if (tamano !== undefined) out["pageSize"] = Number(tamano);
  return out;
}

/** Las herramientas del CRUD de una entidad (una por accion que el API publica). */
function herramientasEntidad(ctrl: ServerController<Pojo>): McpHerramientaInterna[] {
  const entidad = ctrl.entity;
  const plural = nombreMcp(entidad.pluralPath.join("/"));
  const specs = controllerRouteSpecs(ctrl);
  const out: McpHerramientaInterna[] = [];
  const anota = (lectura: boolean, titulo: string): McpAnnotations => ({
    title: titulo,
    readOnlyHint: lectura,
    destructiveHint: !lectura,
    idempotentHint: lectura,
    openWorldHint: false,
  });
  for (const spec of specs) {
    const accion = ACCIONES[spec.name];
    if (!accion) continue;
    const sec = controllerSecurity(ctrl, spec.name);
    const ruta = routeId(spec.method, spec.path);
    const descripcion = descriptionOf(entidad.pluralPath.join("/"), accion);
    const modo = MCP_MODOS_ESQUEMA[accion] ?? "clave";
    const ejecutar: McpEjecutor = async (args: Record<string, unknown>, ctx: McpCtx): Promise<unknown> => {
      if (accion === MCP_ACCION_LISTAR) return await ctrl.list(ctx as never);
      if (accion === MCP_ACCION_CREAR) return await ctrl.post(args as never, ctx as never);
      const pks = entidad.meta.pks.map((k) => String(args[k] ?? ""));
      if (accion === MCP_ACCION_VER) return await ctrl.get(entidad.pojoFromPks(pks) as never, ctx as never);
      if (accion === MCP_ACCION_BORRAR) return await ctrl.delete(entidad.pojoFromPks(pks) as never, ctx as never);
      return await ctrl.put(entidad.pojoFromPks(pks, args) as never, ctx as never);
    };
    out.push({
      herramienta: {
        name: `${plural}_${accion}`,
        title: `${accion} ${entidad.pluralPath.join("/")}`,
        description: descripcion,
        inputSchema: esquemaEntidad(ctrl, modo),
        annotations: anota(accion === MCP_ACCION_LISTAR || accion === MCP_ACCION_VER, `${accion} ${entidad.pluralPath.join("/")}`),
      },
      accion: sec.action ?? ruta,
      entidad: entidad.name,
      metodo: spec.method,
      ruta,
      requiereSesion: sec.protected,
      pidePermisos: sec.permissions,
      ejecutar,
    });
  }
  const specConsulta = specs.find((s) => ACCIONES[s.name] === MCP_ACCION_LISTAR);
  if (specConsulta) {
    const sec = controllerSecurity(ctrl, "query");
    const ruta = routeId("GET", `${entidad.pluralPath.join("/")}?q=`);
    out.push({
      herramienta: {
        name: `${plural}_${MCP_ACCION_CONSULTAR}`,
        title: `${MCP_ACCION_CONSULTAR} ${entidad.pluralPath.join("/")}`,
        description: `Consulta ${entidad.pluralPath.join("/")} con filtros, orden y paginacion.`,
        inputSchema: esquemaEntidad(ctrl, MCP_ACCION_CONSULTAR),
        annotations: { title: `${MCP_ACCION_CONSULTAR} ${entidad.pluralPath.join("/")}`, readOnlyHint: true, idempotentHint: true, openWorldHint: false },
      },
      accion: sec.action ?? ruta,
      entidad: entidad.name,
      metodo: "GET",
      ruta,
      requiereSesion: sec.protected,
      pidePermisos: sec.permissions,
      ejecutar: async (args, ctx) => await ctrl.query(consultaDe(args) as never, ctx as never),
    });
  }
  return out;
}

/** La descripcion en espanol de una herramienta del CRUD. */
function descriptionOf(plural: string, accion: string): string {
  if (accion === MCP_ACCION_LISTAR) return `Lista los registros de «${plural}» (los campos de listado).`;
  if (accion === MCP_ACCION_CONSULTAR) return `Consulta «${plural}» con filtros, orden y paginacion.`;
  if (accion === MCP_ACCION_VER) return `Lee un registro de «${plural}» por su clave primaria.`;
  if (accion === MCP_ACCION_CREAR) return `Crea un registro de «${plural}».`;
  if (accion === MCP_ACCION_EDITAR) return `Cambia un registro de «${plural}» por su clave primaria.`;
  return `Borra un registro de «${plural}» por su clave primaria.`;
}

/** Las herramientas de los procedimientos de una entidad (los `paths` de su JSON). */
function herramientasPathEntidad(ctrl: ServerController<Pojo>): McpHerramientaInterna[] {
  const entidad = ctrl.entity;
  const plural = nombreMcp(entidad.pluralPath.join("/"));
  const out: McpHerramientaInterna[] = [];
  const paths: Record<string, IrregularPath> = entidad.def.paths ?? {};
  for (const [nombre, p] of Object.entries(paths)) {
    const impl = ctrl.config.paths?.[nombre];
    if (!impl?.handler) continue;
    const ruta = routePath(p, entidad);
    const sec = routeSecurity(p.security);
    const parametros = parametrosDe(ruta);
    const id = p.id ?? routeId(p.method, ruta);
    const ejecutar: McpEjecutor = async (args: Record<string, unknown>, ctx: McpCtx): Promise<unknown> => {
      const { params, body } = separa(args, parametros);
      const query = new URLSearchParams();
      for (const [k, v] of Object.entries(body)) if (typeof v === "string" || typeof v === "number") query.set(k, String(v));
      const input: ExtraRouteInput = {
        request: ctx.request as Request,
        params,
        query,
        body,
        ...(p.pks ? { pks: entidad.meta.pks.map((k) => params[k] ?? "") } : {}),
      };
      return await impl.handler!.call(ctrl, input, ctx as never);
    };
    const item: McpHerramientaInterna = {
      herramienta: {
        name: nombreMcp(`${plural}_${nombre}`),
        title: nombre,
        description: `Procedimiento «${nombre}» de «${entidad.pluralPath.join("/")}» (${p.method} ${ruta}).`,
        inputSchema: esquemaDePath(p.zod, parametros),
        annotations: { title: nombre, readOnlyHint: p.method === "GET", openWorldHint: false },
      },
      accion: sec.action ?? id,
      entidad: entidad.name,
      metodo: p.method,
      ruta: id,
      requiereSesion: sec.protected,
      pidePermisos: sec.permissions,
      ejecutar,
    };
    out.push(item);
    // Doble lectura (migración de idioma): la herramienta VIEJA se sigue publicando durante el periodo de gracia.
    const viejo = nombreAccionLegacy(nombre);
    if (viejo !== undefined) {
      out.push({
        ...item,
        herramienta: {
          ...item.herramienta,
          name: nombreMcp(`${plural}_${viejo}`),
          description: `Alias obsoleto de «${item.herramienta.name}» (se retira en la Ola 6 del plan de idioma).`,
        },
      });
    }
  }
  return out;
}

/** El JSON Schema de la entrada de un procedimiento: sus parametros de ruta y su cuerpo. */
function esquemaDePath(molde: z.ZodType | undefined, parametros: string[]): McpEsquema {
  const props: Record<string, z.ZodType> = {};
  const requeridos: string[] = [];
  for (const nombre of parametros) {
    props[nombre] = z.string();
    requeridos.push(nombre);
  }
  if (molde) {
    try {
      const forma = z.object(props).merge(molde as z.ZodObject);
      const esquema = z.toJSONSchema(forma, { unrepresentable: "any" }) as McpEsquema;
      return { ...esquema, $schema: JSON_SCHEMA_DRAFT };
    } catch {
      return jsonDe(props, requeridos);
    }
  }
  return jsonDe(props, requeridos);
}

/** Las herramientas de los procedimientos irregulares de un plugin (sus `irregularPaths`). */
function herramientasPathPlugin(plugin: Router["plugins"][number]): McpHerramientaInterna[] {
  const out: McpHerramientaInterna[] = [];
  const irregulares: Record<string, ServerPath> = resuelvePaths(plugin.def.irregularPaths, ambitoDe(plugin.def), "irregularPaths") ?? {};
  for (const [nombre, p] of Object.entries(irregulares)) {
    const ruta = plugin.routes.find((r) => r.method === p.method && r.path === routePath(p));
    if (!ruta?.handler) continue;
    const sec = routeSecurity(p.security);
    const parametros = parametrosDe(ruta.path);
    const id = p.id ?? routeId(p.method, ruta.path);
    const ejecutar: McpEjecutor = async (args: Record<string, unknown>, ctx: McpCtx): Promise<unknown> => {
      const { params, body } = separa(args, parametros);
      const query = new URLSearchParams();
      for (const [k, v] of Object.entries(body)) if (typeof v === "string" || typeof v === "number") query.set(k, String(v));
      const input: ExtraRouteInput = { request: ctx.request as Request, params, query, body };
      return await ruta.handler!.call(plugin, input, ctx as never);
    };
    const item: McpHerramientaInterna = {
      herramienta: {
        name: nombreMcp(`${plugin.name}_${nombre}`),
        title: nombre,
        description: `Procedimiento «${nombre}» del plugin «${plugin.name}» (${p.method} ${p.path}).`,
        inputSchema: esquemaDePath(p.zod, parametros),
        annotations: { title: nombre, readOnlyHint: p.method === "GET", openWorldHint: false },
      },
      accion: sec.action ?? id,
      entidad: null,
      metodo: p.method,
      ruta: id,
      requiereSesion: sec.protected,
      pidePermisos: sec.permissions,
      ejecutar,
    };
    out.push(item);
    // Doble lectura (migración de idioma): la herramienta VIEJA se sigue publicando durante el periodo de gracia.
    const viejo = nombreAccionLegacy(nombre);
    if (viejo !== undefined) {
      out.push({
        ...item,
        herramienta: {
          ...item.herramienta,
          name: nombreMcp(`${plugin.name}_${viejo}`),
          description: `Alias obsoleto de «${item.herramienta.name}» (se retira en la Ola 6 del plan de idioma).`,
        },
      });
    }
  }
  return out;
}

/** Las herramientas de las rutas de RAÍZ de un plugin (las que cuelgan del origen, fuera del `basePath` del API). */
function herramientasPathRaiz(plugin: Router["plugins"][number]): McpHerramientaInterna[] {
  const out: McpHerramientaInterna[] = [];
  const deRaiz: Record<string, ServerPath> = resuelvePaths(plugin.def.rootPaths, ambitoDe(plugin.def), "rootPaths") ?? {};
  for (const [nombre, p] of Object.entries(deRaiz)) {
    const ruta = plugin.rootRoutes.find((r) => r.method === p.method && r.path === routePath({ ...p, prefix: "none" }));
    if (!ruta?.handler) continue;
    const sec = routeSecurity(p.security);
    const parametros = parametrosDe(ruta.path);
    const id = p.id ?? routeId(p.method, ruta.path);
    const ejecutar: McpEjecutor = async (args: Record<string, unknown>, ctx: McpCtx): Promise<unknown> => {
      const { params, body } = separa(args, parametros);
      const query = new URLSearchParams();
      for (const [k, v] of Object.entries(body)) if (typeof v === "string" || typeof v === "number") query.set(k, String(v));
      const input: ExtraRouteInput = { request: ctx.request as Request, params, query, body };
      return await ruta.handler!.call(plugin, input, ctx as never);
    };
    out.push({
      herramienta: {
        name: nombreMcp(`${plugin.name}_${nombre}`),
        title: nombre,
        description: `Ruta de raíz «${nombre}» del plugin «${plugin.name}» (${p.method} ${ruta.path}).`,
        inputSchema: esquemaDePath(p.zod, parametros),
        annotations: { title: nombre, readOnlyHint: p.method === "GET", openWorldHint: false },
      },
      accion: sec.action ?? id,
      entidad: null,
      metodo: p.method,
      ruta: id,
      requiereSesion: sec.protected,
      pidePermisos: sec.permissions,
      ejecutar,
    });
  }
  return out;
}

/** Las herramientas PROPIAS de la app (las declara el consumidor; su codigo, en `services`). */
function herramientasPropias(cfg: McpConfig, servicios: Record<string, unknown>): McpHerramientaInterna[] {
  const mapa = (servicios[MCP_SERVICIO_HERRAMIENTAS] ?? {}) as Record<string, McpEjecutor>;
  if (Object.keys(mapa).length) avisarObsoleto();
  const out: McpHerramientaInterna[] = [];
  for (const h of cfg.herramientas ?? []) {
    const fn = mapa[h.nombre];
    const accion = h.accion ?? `${MCP_PREFIJO_ACCION}${h.nombre}`;
    out.push({
      herramienta: {
        name: nombreMcp(h.nombre),
        ...(h.titulo === undefined ? {} : { title: h.titulo }),
        description: h.descripcion ?? `Herramienta «${h.nombre}» de la aplicacion.`,
        inputSchema: h.entrada ?? esquemaObjeto(),
        ...(h.salida ? { outputSchema: h.salida } : {}),
        annotations: h.anotaciones ?? { ...(h.titulo === undefined ? {} : { title: h.titulo }), readOnlyHint: h.soloLectura ?? false, openWorldHint: false },
      },
      accion,
      entidad: null,
      metodo: "POST",
      ruta: accion,
      requiereSesion: false,
      pidePermisos: false,
      ejecutar: async (args, ctx) => {
        if (!fn) throw falloMcp(400, CODIGO_PARAMS, `La herramienta «${h.nombre}» no tiene implementacion (falta en services["mcp.herramientas"]).`);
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
  const pedidos = cfg.plugins ?? {};
  for (const nombre of Object.keys(pedidos)) {
    if (!router.plugins.some((p) => p.name === nombre)) throw new Error(`sis-mcp: cfg.plugins nombra «${nombre}», que no está montado en el router`);
  }
  for (const plugin of router.plugins) {
    const valor = pedidos[plugin.name];
    if (valor === false) continue;
    const declarado = plugin.def.mcp;
    if (valor === undefined && !declarado) continue;
    const def = valor === true || valor === undefined ? declarado : valor;
    if (!def) throw new Error(`sis-mcp: el plugin «${plugin.name}» no declara MCP (def.mcp) y cfg.plugins lo pide con true`);
    const r = ZMcpPluginDef.safeParse(def);
    if (!r.success) throw new Error(`sis-mcp: el MCP de «${plugin.name}» no es válido: ${r.error.message}`);
    out.set(plugin.name, def);
  }
  return out;
}

/** La acción CRUD de una herramienta de entidad (`<plural>_<accion>`). */
function accionDe(nombre: string): string { return nombre.slice(nombre.lastIndexOf("_") + 1); }

/** ¿La herramienta de entidad entra según `acciones`? (`consultar` va con `listar`). */
function entraAccion(h: McpHerramientaInterna, acciones: string[] | undefined): boolean {
  if (!acciones) return true;
  const a = accionDe(h.herramienta.name);
  return acciones.includes(a) || (a === MCP_ACCION_CONSULTAR && acciones.includes(MCP_ACCION_LISTAR));
}

/** La seguridad de una herramienta propia: la de su ruta (`ruta`), la de su `action` o, si no, sesión. */
function seguridadPropia(plugin: Router["plugins"][number] | null, h: McpHerramientaPlugin): McpSeguridad {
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
function herramientaPropia(plugin: Router["plugins"][number] | null, h: McpHerramientaPlugin): McpHerramientaInterna {
  const sec = seguridadPropia(plugin, h);
  const nombre = nombreMcp(plugin ? `${plugin.name}_${h.nombre}` : h.nombre);
  const lectura = h.soloLectura ?? false;
  return {
    herramienta: {
      name: nombre,
      title: h.nombre,
      description: h.descripcion ?? `Herramienta «${h.nombre}»${plugin ? ` del plugin «${plugin.name}»` : ""}.`,
      inputSchema: { ...esquemaObjeto(), ...(h.entrada ?? {}) },
      annotations: { title: h.nombre, readOnlyHint: lectura, destructiveHint: !lectura, openWorldHint: false },
    },
    plugin: plugin?.name ?? null,
    accion: sec.action ?? nombre,
    entidad: null,
    metodo: "POST",
    ruta: sec.action ?? nombre,
    requiereSesion: sec.protected,
    pidePermisos: sec.permissions,
    ejecutar: async (args: Record<string, unknown>, ctx: McpCtx): Promise<unknown> => {
      const valor = await h.handler(args, ctx);
      return valor;
    },
  };
}

/** Las herramientas de un plugin según su `McpPluginDef` (con las inferencias: lo omitido = todo lo del plugin). */
function herramientasDePlugin(plugin: Router["plugins"][number], def: McpPluginDef): McpHerramientaInterna[] {
  const entidades = def.entidades ?? true;
  const procedimientos = def.procedimientos ?? true;
  const entraProc = (nombre: string | undefined): boolean => procedimientos === true || procedimientos.includes(nombre ?? "");
  const out: McpHerramientaInterna[] = [];
  for (const [clave, ctrl] of Object.entries(plugin.controllers)) {
    if (entidades !== true && !entidades.includes(clave)) continue;
    out.push(...herramientasEntidad(ctrl).filter((h) => entraAccion(h, def.acciones)));
    out.push(...herramientasPathEntidad(ctrl).filter((h) => entraProc(h.herramienta.title)));
  }
  out.push(...herramientasPathPlugin(plugin).filter((h) => entraProc(h.herramienta.title)));
  out.push(...herramientasPathRaiz(plugin).filter((h) => entraProc(h.herramienta.title)));
  for (const h of def.herramientas ?? []) out.push(herramientaPropia(plugin, h));
  return out.map((h) => ({ ...h, plugin: plugin.name })).map((h) => ({ ...h, herramienta: { ...h.herramienta, description: descripcionPropia(def, h) } }));
}

/** La descripción de una herramienta: la propia del plugin (`def.descripciones`, por nombre de procedimiento o de herramienta) o la genérica. */
function descripcionPropia(def: McpPluginDef, h: McpHerramientaInterna): string {
  const propias = def.descripciones ?? {};
  const titulo = h.herramienta.title ?? "";
  return propias[titulo] ?? propias[h.herramienta.name] ?? h.herramienta.description ?? "";
}

/** Los recursos propios de los plugins registrados (los que declara su `server.ts`), con su plugin. */
export function recursosDePlugins(router: Router, cfg: McpConfig): { plugin: string; recurso: McpRecursoPlugin }[] {
  const out: { plugin: string; recurso: McpRecursoPlugin }[] = [];
  for (const [nombre, def] of mcpRegistry(router, cfg)) {
    for (const recurso of def.recursos ?? []) out.push({ plugin: nombre, recurso });
  }
  return out;
}

let avisoObsoleto = false;

/** Aviso (una vez por proceso) de que `services["mcp.herramientas"]` es obsoleto. */
function avisarObsoleto(): void {
  if (avisoObsoleto) return;
  avisoObsoleto = true;
  console.warn('sis-mcp: services["mcp.herramientas"] es OBSOLETO: declare las herramientas en el mcp.ts del plugin (handler) o en cfg.extra.');
}

/** El catálogo MCP que lista `GET /mcp/catalogo`: el modo, los plugins y cada herramienta con su seguridad. */
export function catalogoMcp(router: Router, cfg: McpConfig, servicios: Record<string, unknown>): McpCatalogo {
  const herramientas = catalogoHerramientas(router, cfg, servicios).map((h) => ({
    nombre: h.herramienta.name,
    plugin: h.plugin ?? null,
    descripcion: h.herramienta.description,
    accion: h.accion,
    requiereSesion: h.requiereSesion,
    pidePermisos: h.pidePermisos,
  }));
  const plugins = [...mcpRegistry(router, cfg).keys()];
  return { modo: MCP_MODO_PLUGINS, plugins, herramientas };
}

/**
 * El catalogo COMPLETO de herramientas del servidor: el CRUD de cada entidad publicada, sus procedimientos, los de
 * los plugins y las propias de la app. Si dos herramientas se llaman igual, se queda la primera.
 */
export function catalogoHerramientas(router: Router, cfg: McpConfig, servicios: Record<string, unknown>, soloPlugin: string | null = null): McpHerramientaInterna[] {
  const todas: McpHerramientaInterna[] = [];
  if (soloPlugin !== null) {
    const plugin = router.plugins.find((p) => p.name === soloPlugin);
    const def = mcpRegistry(router, cfg).get(soloPlugin);
    if (!plugin || !def) throw falloMcp(404, CODIGO_PARAMS, `El plugin «${soloPlugin}» no publica MCP.`);
    todas.push(...herramientasDePlugin(plugin, def));
  } else {
    // Las entidades de la APP (las que no son de un plugin) se publican siempre; las de cada plugin, segun su MCP.
    const dePlugins = new Set(router.plugins.flatMap((p) => p.list));
    for (const ctrl of router.controllers) {
      if (dePlugins.has(ctrl)) continue;
      todas.push(...herramientasEntidad(ctrl));
      todas.push(...herramientasPathEntidad(ctrl));
    }
    for (const [nombre, def] of mcpRegistry(router, cfg)) {
      const plugin = router.plugins.find((p) => p.name === nombre);
      if (plugin) todas.push(...herramientasDePlugin(plugin, def));
    }
    todas.push(...herramientasPropias(cfg, servicios));
  }
  if (soloPlugin === null) for (const h of cfg.extra ?? []) todas.push(herramientaPropia(null, h));
  const vistas = new Set<string>();
  const out: McpHerramientaInterna[] = [];
  for (const h of todas) {
    if (vistas.has(h.herramienta.name)) continue;
    vistas.add(h.herramienta.name);
    out.push(h);
  }
  return out;
}

/** Los recursos MCP: las entidades publicadas (una por coleccion) y los que declara la app. */
export function catalogoRecursos(router: Router, cfg: McpConfig): McpRecurso[] {
  const out: McpRecurso[] = [];
  for (const ctrl of router.controllers) {
    if (ctrl.entity.def.exposed === false) continue;
    const plural = ctrl.entity.pluralPath.join("/");
    out.push({
      uri: `${MCP_PREFIJO_URI}${plural}`,
      name: plural,
      title: plural,
      description: `Los registros de «${plural}» (lectura).`,
      mimeType: MCP_MIME_JSON,
    });
  }
  for (const r of cfg.recursos ?? []) {
    out.push({ uri: r.uri, name: r.nombre, ...(r.titulo === undefined ? {} : { title: r.titulo }), ...(r.descripcion === undefined ? {} : { description: r.descripcion }), mimeType: r.mimeType ?? MCP_MIME_JSON });
  }
  for (const { recurso: r } of recursosDePlugins(router, cfg)) {
    out.push({ uri: r.uri, name: r.nombre, title: r.nombre, ...(r.descripcion === undefined ? {} : { description: r.descripcion }), mimeType: r.mimeType ?? MCP_MIME_JSON });
  }
  return out;
}

/** Los prompts MCP: los que declara la app en su configuracion. */
export function catalogoPrompts(cfg: McpConfig): McpPrompt[] {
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

/** Lo que el servidor MCP dice de si mismo (lo que devuelve `initialize`). */
export function mcpProtocolServer(cfg: McpConfig, versiones: string[]): McpServidor {
  const capacidades = { tools: { listChanged: false }, resources: { listChanged: false, subscribe: false }, prompts: { listChanged: false } };
  return {
    protocolVersion: versiones[0] ?? VERSION_MCP,
    capabilities: capacidades,
    serverInfo: {
      name: cfg.nombre ?? MCP_NOMBRE_SERVIDOR,
      version: cfg.version ?? MCP_VERSION_SERVIDOR,
      ...(cfg.descripcion ? { title: cfg.descripcion } : {}),
    },
    ...(cfg.instrucciones ? { instructions: cfg.instrucciones } : {}),
  };
}

/** Comprueba que la peticion JSON-RPC sea valida (version, cabeceras y metodo). */
export function validateRequest(req: Request, body: unknown, versiones: string[]): McpRequest {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    throw falloMcp(400, CODIGO_REQUEST, "El cuerpo debe ser un mensaje JSON-RPC 2.0.");
  }
  const peticion = body as McpRequest;
  if (peticion.jsonrpc !== MCP_VERSION_JSONRPC) throw falloMcp(400, CODIGO_REQUEST, "El campo `jsonrpc` debe ser \"2.0\".");
  if (typeof peticion.method !== "string" || !peticion.method) throw falloMcp(400, CODIGO_REQUEST, "Falta el metodo JSON-RPC.");
  const meta = (peticion.params?.[MCP_CLAVE_META] ?? {}) as Record<string, unknown>;
  const delCuerpo = meta[MCP_META_VERSION];
  const cabecera = req.headers.get(MCP_CABECERA_VERSION);
  if (cabecera && typeof delCuerpo === "string" && cabecera !== delCuerpo) {
    throw falloMcp(400, CODIGO_REQUEST, "La cabecera MCP-Protocol-Version no coincide con la del cuerpo.", { reason: "HeaderMismatch" });
  }
  const version = cabecera ?? (typeof delCuerpo === "string" ? delCuerpo : undefined);
  if (version && !versiones.includes(version)) {
    throw falloMcp(400, CODIGO_REQUEST, `Version de MCP no soportada: ${version}.`, { reason: "UnsupportedVersion", supported: versiones });
  }
  const metodo = req.headers.get(MCP_CABECERA_METODO);
  if (metodo && metodo !== peticion.method) {
    throw falloMcp(400, CODIGO_REQUEST, "La cabecera Mcp-Method no coincide con el metodo del cuerpo.", { reason: "HeaderMismatch" });
  }
  return peticion;
}

/** ¿El origen de la peticion esta permitido? (los que declara `cfg.origenes`; si no declara ninguno, todos valen). */
export function origenPermitido(origen: string | null, cfg: McpConfig): boolean {
  if (!origen || !cfg.origenes?.length) return true;
  return cfg.origenes.includes(origen);
}

/** Comprueba que la cabecera Mcp-Name (la de `tools/call`) sea la del cuerpo. */
export function validaNombre(req: Request, peticion: McpRequest): void {
  const cabecera = req.headers.get(MCP_CABECERA_NOMBRE);
  if (!cabecera) return;
  const params = (peticion.params ?? {}) as Record<string, unknown>;
  const nombre = params[MCP_CLAVE_NOMBRE] ?? params[MCP_CLAVE_URI];
  if (typeof nombre === "string" && nombre !== cabecera) {
    throw falloMcp(400, CODIGO_REQUEST, "La cabecera Mcp-Name no coincide con el nombre de la peticion.", { reason: "HeaderMismatch" });
  }
}

/** Comprueba que la peticion tiene derecho a usar la herramienta (sesion, permiso y acciones de la clave). */
export async function exigePermiso(h: McpHerramientaInterna, sesion: SessionInfo | null): Promise<void> {
  if (h.requiereSesion && !(await registry.isLogged(sesion))) {
    throw falloMcp(401, CODIGO_AUTOR, `La herramienta «${h.herramienta.name}» exige una sesion valida.`);
  }
  if (h.pidePermisos) {
    const decision = await registry.decide(sesion, h.accion ?? "", h.entidad, { method: h.metodo, route: h.ruta });
    if (!decision.allowed) throw falloMcp(403, CODIGO_AUTOR, decision.reason ?? `Sin permiso: ${h.accion}`);
  }
  const acciones = sesion?.claims?.["acciones"];
  if (Array.isArray(acciones) && h.accion && !acciones.includes("*") && !acciones.includes(h.accion)) {
    throw falloMcp(403, CODIGO_AUTOR, `La credencial no puede usar la accion «${h.accion}».`);
  }
}

/** El texto del resultado de una herramienta (el JSON del valor, si no es texto). */
export function textoResultado(valor: unknown): string {
  if (valor === undefined || valor === null) return "";
  if (typeof valor === "string") return valor;
  try {
    return JSON.stringify(valor, null, 2) ?? String(valor);
  } catch {
    return String(valor);
  }
}

/* Alias de compatibilidad (migración de idioma, 11-dic-2026): el nombre viejo sigue funcionando para
   los consumidores que aún lo usan. Se retira en la Ola 6 del plan de idioma. */
/** @deprecated Renombrado a `okResponse` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const respuestaOk = okResponse;
/** @deprecated Renombrado a `errorResponse` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const respuestaError = errorResponse;
/** @deprecated Renombrado a `mcpRegistry` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const registroMcp = mcpRegistry;
/** @deprecated Renombrado a `mcpProtocolServer` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const servidorMcp = mcpProtocolServer;
/** @deprecated Renombrado a `validateRequest` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const validaPeticion = validateRequest;
