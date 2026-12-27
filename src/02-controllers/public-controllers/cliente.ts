/**
 * Lado client de PUBLIC-CONTROLLERS: lo que usa un módulo servido para armar su plugin sin que el front tenga una copia,
 * y `crearControllers`: el generador de client que crea el client COMPLETO sólo con el JSON del manifiesto.
 *
 * - `fusionarDefinicion(base, montado)`: la definición serializable que envió el servidor, completada con lo que el
 *   núcleo ya trae del plugin de client de DER (sus hooks, su `cfg`, sus `zod` y sus acciones), si el núcleo lo trae.
 * - `instalarAcciones(def, lista)`: monta en la definición las acciones (y sus variantes) que el servidor emitió como
 *   código (ganan sobre las del núcleo: son las del estado montado).
 * - `buildClient(defs, ops, config)`: el client (controllers por entidad, ops tipadas, `call`, token y cabeceras). Lo usan
 *   el módulo ES (que lleva sus defs y sus ops embebidos) y `crearControllers` (que los saca del manifiesto).
 * - `crearControllers(manifiesto, config)`: el client completo con SÓLO el JSON del manifiesto (el camino por defecto: el
 *   front sólo necesita la URL del API).
 *
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular: https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/controllers.md
 */
import { z } from "zod";
import { HttpError, NotFoundError, ValidationError } from "@Jeff-Aporta/DER/src/00-common/base.ts";
import type { ClientPlugin, ClientPluginConfig, EndpointDef, IrregularPath, PluginDef, PluginEntity } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import { parseEvents } from "@Jeff-Aporta/DER/src/00-common/sse.ts";
import { zodMessage } from "@Jeff-Aporta/DER/src/01-objects/zod.ts";
import { errorMessage } from "@Jeff-Aporta/DER/src/02-controllers/client/controller.ts";
import { createClient } from "@Jeff-Aporta/DER/src/02-controllers/client/plugin.ts";
import type { JsonSchema, JsonSchemaZod } from "@Jeff-Aporta/DER/src/02-controllers/contratos/schemas.ts";
import type { AccionInstalada, ClienteControllers, DefEndpoint, DefEntidad, DefModulo, DefPath, OpCliente, OpRevisable, OpcionesEventos, OpcionesOp, OpcionesSubida, PublicControllers, PublicOp } from "@Jeff-Aporta/DER/src/02-controllers/public-controllers/schemas.ts";
import { ZPublicControllers } from "@Jeff-Aporta/DER/src/02-controllers/public-controllers/schemas.ts";

/** Un path del módulo con lo que el núcleo aporta (su `zod` y sus operaciones), si el núcleo trae ese path. */
function pathDe(p: DefPath, base: IrregularPath | undefined): IrregularPath {
  const out: IrregularPath = { ...p };
  if (base?.zod) out.zod = base.zod;
  if (base?.action) out.action = base.action;
  if (base?.variant) out.variant = base.variant;
  if (base?.cfgVariants) out.cfgVariants = base.cfgVariants;
  return out;
}

/** Los paths de un módulo (`irregularPaths` o `rootPaths`) con lo que el núcleo aporta. */
function pathsDe(
  montados: Record<string, DefPath> | undefined,
  base: Record<string, IrregularPath> | undefined,
): Record<string, IrregularPath> | undefined {
  if (!montados) return undefined;
  return Object.fromEntries(
    Object.entries(montados).map(([nombre, p]) => [nombre, pathDe(p, base?.[nombre])]),
  );
}

/** Un endpoint del módulo con el `pre` que el núcleo aporta (si lo trae). */
function endpointDe(ep: DefEndpoint, base: EndpointDef<any> | undefined): EndpointDef<any> {
  const out: EndpointDef<any> = { method: ep.method, scope: ep.scope };
  if (ep.returns !== undefined) out.returns = ep.returns;
  if (ep.path !== undefined) out.path = ep.path;
  if (base?.pre) out.pre = base.pre;
  return out;
}

/** Una entidad del módulo: la definición serializable con los hooks, el `cfg` y los `zod` que el núcleo aporta. */
function entidadDe(e: DefEntidad, base: PluginEntity | undefined): PluginEntity {
  const out: PluginEntity = {
    schema: e.schema,
    name: e.name,
    singular: e.singular,
    plural: e.plural,
    table: e.table,
    exposed: e.exposed,
    administrable: e.administrable,
  };
  if (e.singularSuffix !== undefined) out.singularSuffix = e.singularSuffix;
  if (e.pluralSuffix !== undefined) out.pluralSuffix = e.pluralSuffix;
  if (e.getInclude !== undefined) out.getInclude = e.getInclude;
  if (e.pageSize !== undefined) out.pageSize = e.pageSize;
  if (e.maxPageSize !== undefined) out.maxPageSize = e.maxPageSize;
  if (e.security !== undefined) out.security = e.security;
  if (e.itemHooksOnLists !== undefined) out.itemHooksOnLists = e.itemHooksOnLists;
  if (e.cfg) out.cfg = { zod: base?.cfg?.zod ?? z.looseObject({}) };
  else if (base?.cfg) out.cfg = base.cfg;
  if (base?.hooks) out.hooks = base.hooks;
  if (e.endpoints) {
    out.endpoints = Object.fromEntries(
      Object.entries(e.endpoints).map(([n, ep]) => [n, endpointDe(ep, base?.endpoints?.[n])]),
    );
  }
  if (e.paths) {
    out.paths = Object.fromEntries(Object.entries(e.paths).map(([n, p]) => [n, pathDe(p, base?.paths?.[n])]));
  }
  return out;
}

/**
 * La definición de un módulo: la serializable que envió el servidor (`montado`) con lo que el núcleo ya trae del plugin
 * de client (`base`), si lo trae. El estado montado manda: las entidades y los paths que el servidor no monta no salen.
 */
export function fusionarDefinicion(base: PluginDef | null | undefined, montado: DefModulo): PluginDef {
  const def: PluginDef = { name: montado.name };
  if (montado.entities) {
    def.entities = Object.fromEntries(
      Object.entries(montado.entities).map(([clave, e]) => [clave, entidadDe(e, base?.entities?.[clave])]),
    );
  }
  const irregulares = pathsDe(montado.irregularPaths, base?.irregularPaths);
  if (irregulares) def.irregularPaths = irregulares;
  const raiz = pathsDe(montado.rootPaths, base?.rootPaths);
  if (raiz) def.rootPaths = raiz;
  return def;
}

/** Monta en la definición las acciones (y sus variantes) que el servidor emitió como código; lanza si alguna no encuentra su path. */
export function instalarAcciones(def: PluginDef, lista: AccionInstalada[]): PluginDef {
  for (const { ruta, accion, variant } of lista) {
    let destino: Record<string, unknown> | undefined = def;
    for (const clave of ruta) destino = destino?.[clave] as Record<string, unknown> | undefined;
    if (!destino || typeof destino !== "object") {
      throw new Error(
        `public-controllers: la acción "${ruta.join(".")}" no encontró su path (${ruta.join(".")})`,
      );
    }
    if (accion) destino["action"] = accion;
    if (variant) {
      const previas = destino["variant"] as Record<string, unknown> | undefined;
      destino["variant"] = { ...previas, ...variant };
    }
  }
  return def;
}

/** Los validadores ya armados (uno por esquema del manifiesto): traducirlo en cada llamada cuesta más que la petición. */
const VALIDATORS = new WeakMap<JsonSchema, { zod: z.ZodType | null }>();

/** El validador de un JSON Schema (el que sale del Zod del servidor); `null` si el esquema no se puede traducir. */
function validatorOf(esquema: JsonSchema | undefined): z.ZodType | null {
  if (!esquema) return null;
  const guardado = VALIDATORS.get(esquema);
  if (guardado) return guardado.zod;
  let zod: z.ZodType | null = null;
  try {
    zod = z.fromJSONSchema(esquema as unknown as JsonSchemaZod);
  } catch { /* un esquema que Zod no traduce no se valida */ }
  VALIDATORS.set(esquema, { zod });
  return zod;
}

/** ¿Ese módulo tiene ese path (irregular, de raíz o de una entidad)? */
function tienePath(def: PluginDef, path: string): boolean {
  if (def.irregularPaths?.[path]) return true;
  if (def.rootPaths?.[path]) return true;
  return Object.values(def.entities ?? {}).some((e) => e.paths?.[path] !== undefined);
}

/** ¿Ese error es el de un path que el client no define? */
function esPathDesconocido(e: unknown): boolean { return e instanceof Error && /no define el path/.test(e.message); }

/** La URL de una op: su path con las llaves sustituidas por los valores de `params` (si falta una, avisa con su nombre). */
function urlOfOp(op: PublicOp, params: Record<string, string>): string {
  return op.path.replace(/\{(\w+)\}/g, (_m, clave: string) => {
    const value = params[clave];
    if (value === undefined) {
      throw new ValidationError(`La op "${op.nombre}" necesita el valor de "${clave}"`);
    }
    return encodeURIComponent(value);
  });
}

/** El cuerpo de una op: la entrada validada (si la op declara entrada) y la query de un GET. */
function inputOf(op: PublicOp, entrada: unknown): unknown {
  const valida = validatorOf(op.entrada);
  if (!valida || entrada === undefined) return entrada;
  const parsed = valida.safeParse(entrada);
  if (!parsed.success) throw new ValidationError(zodMessage(parsed.error));
  return parsed.data;
}

/** Las llaves del client que NO son acciones (lo que el plugin ya trae). */
const RESERVADAS: ReadonlySet<string> = new Set([
  "name",
  "def",
  "config",
  "cfg",
  "controllers",
  "state",
  "token",
  "setToken",
  "headers",
  "request",
  "call",
]);

/** La query de un GET: los campos con valor (uno sin valor no viaja como el texto «undefined»); una lista repite su clave. */
function queryOf(entrada: unknown): string {
  if (typeof entrada !== "object" || entrada === null) return "";
  const query = new URLSearchParams();
  for (const [clave, value] of Object.entries(entrada)) {
    for (const uno of Array.isArray(value) ? value : [value]) {
      if (uno !== undefined && uno !== null) query.append(clave, String(uno));
    }
  }
  const texto = query.toString();
  return texto ? `?${texto}` : "";
}

/** La salida de la op, validada con su esquema (un 404 conserva su código y el mensaje del servidor). */
async function outputOf(op: PublicOp, res: Response): Promise<unknown> {
  if (res.status === 404) throw new NotFoundError(await errorMessage(res));
  if (res.status === 204) return undefined;
  const data = await res.json();
  const output = validatorOf(op.salida);
  if (!output) return data;
  const parsed = output.safeParse(data);
  if (!parsed.success) throw new ValidationError(zodMessage(parsed.error));
  return parsed.data;
}

/** El contexto de la petición con las cabeceras y la cancelación que pide quien llama. */
function contextOf(opciones: OpcionesOp | undefined): OpcionesOp | undefined {
  if (!opciones?.signal && !opciones?.headers) return undefined;
  return {
    ...(opciones.signal ? { signal: opciones.signal } : {}),
    ...(opciones.headers ? { headers: opciones.headers } : {}),
  };
}

/**
 * La op del cliente: se llama como una función (la entrada, las llaves de la ruta y, si hace falta, sus cabeceras y su
 * cancelación) y lleva los fields de la op.
 */
function opOf(client: ClientPlugin, op: PublicOp): OpCliente {
  const send = (entrada: unknown, params: Record<string, string>, opciones: OpcionesOp | undefined): Promise<Response> => {
    const isGet = op.metodo === "GET";
    const path = urlOfOp(op, params) + (isGet ? queryOf(entrada) : "");
    return client.request(op.metodo, path, isGet ? undefined : inputOf(op, entrada), contextOf(opciones));
  };
  const fn = async (entrada?: unknown, params: Record<string, string> = {}, opciones?: OpcionesOp): Promise<unknown> =>
    outputOf(op, await send(entrada, params, opciones));
  const out: OpCliente = Object.assign(fn, {
    metodo: op.metodo,
    path: op.path,
    clase: op.clase,
    salida: op.salida,
    ...(op.entrada === undefined ? {} : { entrada: op.entrada }),
  });
  if (op.clase === "archivo" && op.metodo === "GET") {
    out.bajar = async (entrada?: unknown, params: Record<string, string> = {}, opciones?: OpcionesOp) => {
      const res = await send(entrada, params, opciones);
      if (res.status === 404) throw new NotFoundError(await errorMessage(res));
      return await res.blob();
    };
  }
  if (op.clase === "archivo" && op.metodo !== "GET") {
    out.subir = (archivo: Blob, opciones?: OpcionesSubida) => uploadOp(client, op, archivo, opciones);
  }
  if (op.clase === "evento") out.eventos = (opciones?: OpcionesEventos) => eventsOp(client, op, opciones);
  return out;
}

/** La subida de una op de clase `archivo`: el multipart con el progreso y la cancelación. */
async function uploadOp(
  client: ClientPlugin,
  op: PublicOp,
  archivo: Blob,
  opciones: OpcionesSubida | undefined,
): Promise<unknown> {
  const fields = new FormData();
  fields.append(opciones?.campo ?? "archivo", archivo, (archivo as File).name ?? "archivo");
  for (const [clave, value] of Object.entries(opciones?.datos ?? {})) fields.append(clave, value);
  const headers = new Headers(await client.headers());
  headers.delete("content-type");
  for (const [clave, value] of new Headers(opciones?.headers)) headers.set(clave, value);
  const init: RequestInit = { method: op.metodo, headers, body: fields };
  if (opciones?.signal) init.signal = opciones.signal;
  const url = `${client.config.baseUrl.replace(/\/+$/, "")}/${urlOfOp(op, opciones?.params ?? {})}`;
  const res = await (client.config.fetch ?? fetch)(url, init);
  if (!res.ok && res.status !== 404) {
    const message = await errorMessage(res);
    throw res.status === 400 ? new ValidationError(message) : new HttpError(res.status, message);
  }
  return await outputOf(op, res);
}

/** El flujo en vivo de una op de clase `evento`: los mensajes del servidor, uno a uno. */
async function* eventsOp(
  client: ClientPlugin,
  op: PublicOp,
  opciones: OpcionesEventos | undefined,
): AsyncIterable<unknown> {
  const ctx = opciones?.signal ? { signal: opciones.signal } : undefined;
  const res = await client.request(op.metodo, urlOfOp(op, opciones?.params ?? {}), undefined, ctx);
  if (res.status === 404) throw new NotFoundError(await errorMessage(res));
  if (!res.body) return;
  for await (const evento of parseEvents(res.body)) {
    if (evento.event === "error") throw new ValidationError(evento.data);
    const output = validatorOf(op.salida);
    if (!output) {
      yield evento.data;
      continue;
    }
    const parsed = output.safeParse(JSON.parse(evento.data));
    if (!parsed.success) throw new ValidationError(zodMessage(parsed.error));
    yield parsed.data;
  }
}

/** El cliente: los controllers por entidad (de todos sus módulos), las ops tipadas, `call`, el token y las cabeceras. */
export function buildClient(
  defs: PluginDef[],
  ops: PublicOp[],
  config: ClientPluginConfig,
): ClienteControllers {
  const clients = defs.map((def) => createClient(def, config));
  const first = clients[0];
  if (!first) throw new Error("public-controllers: el cliente necesita al menos un módulo");
  const controllers: Record<string, unknown> = {};
  for (const client of clients) {
    for (const [clave, ctrl] of Object.entries(client.controllers)) controllers[clave] = ctrl;
  }
  const clientOps: Record<string, OpCliente> = {};
  for (const op of ops) clientOps[op.nombre] = opOf(first, op);
  const acciones: Record<string, unknown> = {};
  for (const client of clients) {
    for (const [clave, value] of Object.entries(client)) {
      if (RESERVADAS.has(clave) || typeof value !== "function") continue;
      acciones[clave] = value;
    }
  }
  const call = async (path: string, body?: unknown, keys: Record<string, string> = {}): Promise<unknown> => {
    for (const client of clients) {
      if (!tienePath(client.def, path)) continue;
      return await client.call(path, body, keys);
    }
    throw new Error(`El cliente no define el path "${path}"`);
  };
  return {
    ...acciones,
    name: clients.map((c) => c.name).join("+"),
    controllers,
    ops: clientOps,
    call,
    get token(): string | null { return first.token; },
    setToken(token: string | null): void { for (const client of clients) client.setToken(token); },
    headers: async () => await first.headers(),
    request: (method: string, path: string, body?: unknown) => first.request(method, path, body),
  };
}

/**
 * FUSIONA varios clients en uno (los módulos ES que el front carga): los controllers, las ops y el `call` de todos, con el
 * token compartido. Es el equivalente de `crearControllers` para quien carga los módulos uno a uno.
 */
export function mergeClients(clients: ClienteControllers[]): ClienteControllers {
  const first = clients[0];
  if (!first) throw new Error("public-controllers: no hay clientes que fusionar");
  const controllers: Record<string, unknown> = {};
  const ops: Record<string, OpCliente> = {};
  const acciones: Record<string, unknown> = {};
  for (const client of clients) {
    Object.assign(controllers, client.controllers);
    Object.assign(ops, client.ops);
    for (const [clave, value] of Object.entries(client)) {
      if (RESERVADAS.has(clave) || typeof value !== "function") continue;
      acciones[clave] = value;
    }
  }
  return {
    ...acciones,
    name: clients.map((c) => c.name).join("+"),
    controllers,
    ops,
    call: async (path: string, body?: unknown, keys: Record<string, string> = {}) => {
      for (const client of clients) {
        try {
          return await client.call(path, body, keys);
        } catch (e) {
          if (!esPathDesconocido(e)) throw e;
        }
      }
      throw new Error(`El cliente no define el path "${path}"`);
    },
    get token(): string | null { return first.token; },
    setToken(token: string | null): void { for (const client of clients) client.setToken(token); },
    headers: async () => await first.headers(),
    request: (method: string, path: string, body?: unknown) => first.request(method, path, body),
  };
}

/**
 * El client COMPLETO con SÓLO el JSON del manifiesto: los controllers de cada entidad, las ops tipadas (con su entrada y su
 * output), `call`, el token y las cabeceras. Es el camino por defecto (el front sólo necesita la URL del API).
 */
export function crearControllers(manifiesto: PublicControllers, config: ClientPluginConfig): ClienteControllers {
  const fields = ZPublicControllers.parse(manifiesto);
  const defs = fields.modulos.map((m) => fusionarDefinicion(null, m.def));
  return buildClient(defs, fields.ops, config);
}

/** Los problemas de las ops (las que el API debe corregir): una op sin output, una op que no se puede emitir, un nombre repetido. */
export function checkOps(ops: OpRevisable[]): string[] {
  const problemas: string[] = [];
  const vistos = new Set<string>();
  for (const op of ops) {
    if (!op.salida) problemas.push(`La op "${op.nombre}" no declara su salida`);
    if (op.emitido === false) problemas.push(`La op "${op.nombre}" no se puede emitir`);
    if (vistos.has(op.nombre)) problemas.push(`Dos ops se llaman "${op.nombre}"`);
    vistos.add(op.nombre);
  }
  return problemas;
}

/** Los problemas del manifiesto (todos): los de sus ops y los de sus módulos. */
export function checkManifest(manifiesto: PublicControllers): string[] {
  const problemas = checkOps(manifiesto.ops ?? []);
  const modulos = new Set<string>();
  for (const m of manifiesto.modulos ?? []) {
    if (modulos.has(m.nombre)) problemas.push(`Dos módulos se llaman "${m.nombre}"`);
    modulos.add(m.nombre);
  }
  return problemas;
}
