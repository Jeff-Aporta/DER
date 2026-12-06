/**
 * El PROTOCOLO MCP sobre HTTP: JSON-RPC 2.0 (MCP 2026-07-28) con el transporte sin estado (cada POST es una peticion
 * y su respuesta; no hay sesiones ni streams abiertos). Este modulo es el corazon del plugin:
 *
 * - CONSTRUYE el catalogo de herramientas a partir de las rutas que el servidor publica (el CRUD de cada entidad y
 *   sus procedimientos): lo que el API ya hace por HTTP, el modelo lo hace por MCP, con la MISMA seguridad.
 * - EJECUTA la herramienta que el modelo pide (con la sesion del request) y devuelve el resultado del estandar.
 * - HABLA el JSON-RPC: valida la peticion (version, cabeceras), despacha el metodo y responde con el codigo de error
 *   que corresponde.
 *
 * No depende del SDK de MCP: es JSON-RPC sobre el Web API, asi que funciona en Deno, en Workers y por CDN.
 *
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/mcp.md
 */
import type { IrregularPath, SessionInfo } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import { columnZod } from "@Jeff-Aporta/DER/src/01-objects/zod.ts";
import { registry } from "@Jeff-Aporta/DER/src/01-objects/registry.ts";
import type { ServerController } from "@Jeff-Aporta/DER/src/02-controllers/server/controller.ts";
import type { Router } from "@Jeff-Aporta/DER/src/02-controllers/server/router.ts";
import { routePath } from "@Jeff-Aporta/DER/src/02-controllers/plugin.ts";
import { controllerRouteSpecs, controllerSecurity, routeId, routeSecurity } from "@Jeff-Aporta/DER/src/02-controllers/server/routes.ts";
import type { ExtraRouteInput, ServerPath } from "@Jeff-Aporta/DER/src/02-controllers/server/schemas.ts";
import type { McpAnotaciones, McpConfig, McpCtx, McpEjecutor, McpEsquema, McpFallo, McpHerramientaInterna, McpPeticion, McpPrompt, McpRecurso, McpRespuesta, McpServidor } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-mcp/schemas.ts";
import { z } from "zod";

/** La version del protocolo MCP que habla este servidor por defecto. */
export const VERSION_MCP = "2026-07-28";

/** Las versiones que acepta el servidor si el consumidor no dice otra cosa (la nueva y la anterior). */
export const VERSIONES_MCP: readonly string[] = [VERSION_MCP, "2025-11-25"];

/** JSON-RPC: el cuerpo no es JSON. */
export const CODIGO_PARSE = -32700;
/** JSON-RPC: la peticion no es valida. */
export const CODIGO_REQUEST = -32600;
/** JSON-RPC: el metodo no existe. */
export const CODIGO_METODO = -32601;
/** JSON-RPC: los parametros no valen. */
export const CODIGO_PARAMS = -32602;
/** JSON-RPC: fallo interno del servidor. */
export const CODIGO_INTERNO = -32603;
/** MCP: la peticion no esta autorizada (falta la sesion o el permiso). */
export const CODIGO_AUTOR = -32001;
/** MCP: el recurso pedido no existe. */
export const CODIGO_RECURSO = -32002;

/** Un fallo del protocolo MCP (con su codigo HTTP y su codigo JSON-RPC). */
export function falloMcp(status: number, codigo: number, mensaje: string, datos?: unknown): McpFallo {
  return { status, codigo, mensaje, ...(datos !== undefined ? { datos } : {}) };
}

/** ¿Es un fallo del protocolo MCP? (para distinguirlo de un error de la app). */
export function esFalloMcp(x: unknown): x is McpFallo {
  return typeof x === "object" && x !== null && typeof (x as McpFallo).codigo === "number";
}

/** La respuesta JSON-RPC de resultado. */
export function respuestaOk(id: string | number | null, result: unknown): McpRespuesta {
  return { jsonrpc: "2.0", id, result };
}

/** La respuesta JSON-RPC de error. */
export function respuestaError(id: string | number | null, codigo: number, mensaje: string, datos?: unknown): McpRespuesta {
  return { jsonrpc: "2.0", id, error: { code: codigo, message: mensaje, ...(datos !== undefined ? { data: datos } : {}) } };
}

/** El nombre de la herramienta MCP de cada accion del CRUD (en espanol, como las rutas de DER). */
const ACCIONES: Record<string, string> = { list: "listar", get: "ver", post: "crear", put: "editar", delete: "borrar" };

/** Un nombre de herramienta MCP solo con letras, digitos, guiones y guiones bajos. */
export function nombreMcp(texto: string): string {
  return texto.replace(/[^A-Za-z0-9_-]+/g, "_").replace(/^_+|_+$/g, "");
}

/** Los nombres de parametro de una ruta (`producto/{iprod}` -> `iprod`). */
function parametrosDe(ruta: string): string[] {
  return [...ruta.matchAll(/\{\*?(\w+)\}/g)].map((m) => m[1] ?? "");
}

/** El JSON Schema de un objeto Zod (con los requeridos que se declaran aparte). */
function jsonDe(props: Record<string, z.ZodType>, requeridos: string[]): McpEsquema {
  try {
    const esquema = z.toJSONSchema(z.object(props), { unrepresentable: "any" }) as unknown as McpEsquema;
    return { ...esquema, $schema: "https://json-schema.org/draft/2020-12/schema", required: requeridos };
  } catch {
    const properties: Record<string, McpEsquema> = {};
    for (const [nombre, molde] of Object.entries(props)) {
      try {
        properties[nombre] = z.toJSONSchema(molde, { unrepresentable: "any" }) as unknown as McpEsquema;
      } catch {
        properties[nombre] = {};
      }
    }
    return { $schema: "https://json-schema.org/draft/2020-12/schema", type: "object", properties, required: requeridos };
  }
}

/** El JSON Schema de la entrada de una herramienta de entidad (lo que el modelo puede mandar). */
export function esquemaEntidad(ctrl: ServerController<any>, modo: "listar" | "consultar" | "clave" | "crear" | "editar"): McpEsquema {
  if (modo === "listar") {
    return { $schema: "https://json-schema.org/draft/2020-12/schema", type: "object", properties: {}, required: [] };
  }
  if (modo === "consultar") {
    return {
      $schema: "https://json-schema.org/draft/2020-12/schema",
      type: "object",
      properties: {
        where: { type: "object", description: "Filtros por campo (los de la consulta del API)." },
        orderBy: { type: "array", items: { type: "string" }, description: "Orden por campo; antepon «-» para descendente." },
        page: { type: "integer", minimum: 1, description: "Pagina (desde 1)." },
        pageSize: { type: "integer", minimum: 1, description: "Cuantos registros por pagina." },
      },
      required: [],
    };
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
function herramientasEntidad(ctrl: ServerController<any>): McpHerramientaInterna[] {
  const entidad = ctrl.entity;
  const plural = nombreMcp(entidad.pluralPath.join("/"));
  const specs = controllerRouteSpecs(ctrl);
  const out: McpHerramientaInterna[] = [];
  const anota = (lectura: boolean, titulo: string): McpAnotaciones => ({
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
    const descripcion = descripcionDe(entidad.pluralPath.join("/"), accion);
    const modo = spec.name === "post" ? "crear" : spec.name === "put" ? "editar" : spec.name === "list" ? "listar" : "clave";
    const ejecutar: McpEjecutor = async (args: Record<string, unknown>, ctx: McpCtx): Promise<unknown> => {
      if (spec.name === "list") return await ctrl.list(ctx as never);
      if (spec.name === "post") return await ctrl.post(args as never, ctx as never);
      const pks = entidad.meta.pks.map((k) => String(args[k] ?? ""));
      if (spec.name === "get") return await ctrl.get(entidad.pojoFromPks(pks) as never, ctx as never);
      if (spec.name === "delete") return await ctrl.delete(entidad.pojoFromPks(pks) as never, ctx as never);
      return await ctrl.put(entidad.pojoFromPks(pks, args) as never, ctx as never);
    };
    out.push({
      herramienta: {
        name: `${plural}_${accion}`,
        title: `${accion} ${entidad.pluralPath.join("/")}`,
        description: descripcion,
        inputSchema: esquemaEntidad(ctrl, modo),
        annotations: anota(spec.name === "list" || spec.name === "get", `${accion} ${entidad.pluralPath.join("/")}`),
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
  const specConsulta = specs.find((s) => s.name === "list");
  if (specConsulta) {
    const sec = controllerSecurity(ctrl, "query");
    const ruta = routeId("GET", `${entidad.pluralPath.join("/")}?q=`);
    out.push({
      herramienta: {
        name: `${plural}_consultar`,
        title: `consultar ${entidad.pluralPath.join("/")}`,
        description: `Consulta ${entidad.pluralPath.join("/")} con filtros, orden y paginacion.`,
        inputSchema: esquemaEntidad(ctrl, "consultar"),
        annotations: { title: `consultar ${entidad.pluralPath.join("/")}`, readOnlyHint: true, idempotentHint: true, openWorldHint: false },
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
function descripcionDe(plural: string, accion: string): string {
  if (accion === "listar") return `Lista los registros de «${plural}» (los campos de listado).`;
  if (accion === "consultar") return `Consulta «${plural}» con filtros, orden y paginacion.`;
  if (accion === "ver") return `Lee un registro de «${plural}» por su clave primaria.`;
  if (accion === "crear") return `Crea un registro de «${plural}».`;
  if (accion === "editar") return `Cambia un registro de «${plural}» por su clave primaria.`;
  return `Borra un registro de «${plural}» por su clave primaria.`;
}

/** Las herramientas de los procedimientos de una entidad (los `paths` de su JSON). */
function herramientasPathEntidad(ctrl: ServerController<any>): McpHerramientaInterna[] {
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
    out.push({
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
    });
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
      const esquema = z.toJSONSchema(forma, { unrepresentable: "any" }) as unknown as McpEsquema;
      return { ...esquema, $schema: "https://json-schema.org/draft/2020-12/schema" };
    } catch {
      return jsonDe(props, requeridos);
    }
  }
  return jsonDe(props, requeridos);
}

/** Las herramientas de los procedimientos irregulares de un plugin (sus `irregularPaths`). */
function herramientasPathPlugin(plugin: Router["plugins"][number]): McpHerramientaInterna[] {
  const out: McpHerramientaInterna[] = [];
  const irregulares: Record<string, ServerPath> = plugin.def.irregularPaths ?? {};
  for (const [nombre, p] of Object.entries(irregulares)) {
    const ruta = plugin.routes.find((r) => r.method === p.method && r.path === p.path);
    if (!ruta?.handler) continue;
    const sec = routeSecurity(p.security);
    const parametros = parametrosDe(p.path);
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
    });
  }
  return out;
}

/** Las herramientas PROPIAS de la app (las declara el consumidor; su codigo, en `services`). */
export function herramientasPropias(cfg: McpConfig, servicios: Record<string, unknown>): McpHerramientaInterna[] {
  const mapa = (servicios["mcp.herramientas"] ?? {}) as Record<string, McpEjecutor>;
  const out: McpHerramientaInterna[] = [];
  for (const h of cfg.herramientas ?? []) {
    const fn = mapa[h.nombre];
    const accion = h.accion ?? `mcp.${h.nombre}`;
    out.push({
      herramienta: {
        name: nombreMcp(h.nombre),
        title: h.titulo,
        description: h.descripcion ?? `Herramienta «${h.nombre}» de la aplicacion.`,
        inputSchema: h.entrada ?? { $schema: "https://json-schema.org/draft/2020-12/schema", type: "object", properties: {}, required: [] },
        ...(h.salida ? { outputSchema: h.salida } : {}),
        annotations: h.anotaciones ?? { title: h.titulo, readOnlyHint: h.soloLectura ?? false, openWorldHint: false },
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
 * El catalogo COMPLETO de herramientas del servidor: el CRUD de cada entidad publicada, sus procedimientos, los de
 * los plugins y las propias de la app. Si dos herramientas se llaman igual, se queda la primera.
 */
export function catalogoHerramientas(router: Router, cfg: McpConfig, servicios: Record<string, unknown>): McpHerramientaInterna[] {
  const todas: McpHerramientaInterna[] = [];
  for (const ctrl of router.controllers) todas.push(...herramientasEntidad(ctrl));
  for (const ctrl of router.controllers) todas.push(...herramientasPathEntidad(ctrl));
  for (const plugin of router.plugins) todas.push(...herramientasPathPlugin(plugin));
  todas.push(...herramientasPropias(cfg, servicios));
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
      uri: `der://${plural}`,
      name: plural,
      title: plural,
      description: `Los registros de «${plural}» (lectura).`,
      mimeType: "application/json",
    });
  }
  for (const r of cfg.recursos ?? []) {
    out.push({ uri: r.uri, name: r.nombre, title: r.titulo, description: r.descripcion, mimeType: r.mimeType ?? "application/json" });
  }
  return out;
}

/** Los prompts MCP: los que declara la app en su configuracion. */
export function catalogoPrompts(cfg: McpConfig): McpPrompt[] {
  const out: McpPrompt[] = [];
  for (const p of cfg.prompts ?? []) {
    out.push({
      name: p.nombre,
      title: p.titulo,
      description: p.descripcion,
      arguments: (p.argumentos ?? []).map((a) => ({ name: a.nombre, description: a.descripcion, required: a.requerido })),
    });
  }
  return out;
}

/** Lo que el servidor MCP dice de si mismo (lo que devuelve `initialize`). */
export function servidorMcp(cfg: McpConfig, versiones: string[]): McpServidor {
  const capacidades = { tools: { listChanged: false }, resources: { listChanged: false, subscribe: false }, prompts: { listChanged: false } };
  return {
    protocolVersion: versiones[0] ?? VERSION_MCP,
    capabilities: capacidades,
    serverInfo: {
      name: cfg.nombre ?? "der",
      version: cfg.version ?? "1.0.0",
      ...(cfg.descripcion ? { title: cfg.descripcion } : {}),
    },
    ...(cfg.instrucciones ? { instructions: cfg.instrucciones } : {}),
  };
}

/** Comprueba que la peticion JSON-RPC sea valida (version, cabeceras y metodo). */
export function validaPeticion(req: Request, body: unknown, versiones: string[]): McpPeticion {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    throw falloMcp(400, CODIGO_REQUEST, "El cuerpo debe ser un mensaje JSON-RPC 2.0.");
  }
  const peticion = body as McpPeticion;
  if (peticion.jsonrpc !== "2.0") throw falloMcp(400, CODIGO_REQUEST, "El campo `jsonrpc` debe ser \"2.0\".");
  if (typeof peticion.method !== "string" || !peticion.method) throw falloMcp(400, CODIGO_REQUEST, "Falta el metodo JSON-RPC.");
  const meta = (peticion.params?.["_meta"] ?? {}) as Record<string, unknown>;
  const delCuerpo = meta["io.modelcontextprotocol/protocolVersion"];
  const cabecera = req.headers.get("mcp-protocol-version");
  if (cabecera && typeof delCuerpo === "string" && cabecera !== delCuerpo) {
    throw falloMcp(400, CODIGO_REQUEST, "La cabecera MCP-Protocol-Version no coincide con la del cuerpo.", { reason: "HeaderMismatch" });
  }
  const version = cabecera ?? (typeof delCuerpo === "string" ? delCuerpo : undefined);
  if (version && !versiones.includes(version)) {
    throw falloMcp(400, CODIGO_REQUEST, `Version de MCP no soportada: ${version}.`, { reason: "UnsupportedVersion", supported: versiones });
  }
  const metodo = req.headers.get("mcp-method");
  if (metodo && metodo !== peticion.method) {
    throw falloMcp(400, CODIGO_REQUEST, "La cabecera Mcp-Method no coincide con el metodo del cuerpo.", { reason: "HeaderMismatch" });
  }
  return peticion;
}

/** Comprueba que la cabecera Mcp-Name (la de `tools/call`) sea la del cuerpo. */
export function validaNombre(req: Request, peticion: McpPeticion): void {
  const cabecera = req.headers.get("mcp-name");
  if (!cabecera) return;
  const params = (peticion.params ?? {}) as Record<string, unknown>;
  const nombre = params["name"] ?? params["uri"];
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
