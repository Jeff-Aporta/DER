/**
 * Lado cliente de PUBLIC-CONTROLLERS: lo que usa un módulo servido para armar su plugin sin que el front tenga una copia,
 * y `crearControllers`: el generador de cliente que crea el cliente COMPLETO sólo con el JSON del manifiesto.
 *
 * - `fusionarDefinicion(base, montado)`: la definición serializable que envió el servidor, completada con lo que el
 *   núcleo ya trae del plugin de cliente de DER (sus hooks, su `cfg`, sus `zod` y sus acciones), si el núcleo lo trae.
 * - `instalarAcciones(def, lista)`: monta en la definición las acciones (y sus variantes) que el servidor emitió como
 *   código (ganan sobre las del núcleo: son las del estado montado).
 * - `crearCliente(defs, ops, config)`: el cliente (controllers por entidad, ops tipadas, `call`, token y cabeceras). Lo usan
 *   el módulo ES (que lleva sus defs y sus ops embebidos) y `crearControllers` (que los saca del manifiesto).
 * - `crearControllers(manifiesto, config)`: el cliente completo con SÓLO el JSON del manifiesto (el camino por defecto: el
 *   front sólo necesita la URL del API).
 *
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular: https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/controllers.md
 */
import { z } from "zod";
import { ValidationError } from "@Jeff-Aporta/DER/src/00-common/base.ts";
import type { ClientPlugin, ClientPluginConfig, EndpointDef, IrregularPath, PluginDef, PluginEntity } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import { parseEvents } from "@Jeff-Aporta/DER/src/00-common/sse.ts";
import { zodMessage } from "@Jeff-Aporta/DER/src/01-objects/zod.ts";
import { errorMessage } from "@Jeff-Aporta/DER/src/02-controllers/client/controller.ts";
import { createClient } from "@Jeff-Aporta/DER/src/02-controllers/client/plugin.ts";
import type { JsonSchema, JsonSchemaZod } from "@Jeff-Aporta/DER/src/02-controllers/contratos/schemas.ts";
import type { AccionInstalada, ClienteControllers, DefEndpoint, DefEntidad, DefModulo, DefPath, OpCliente, OpRevisable, OpcionesEventos, OpcionesSubida, PublicControllers, PublicOp } from "@Jeff-Aporta/DER/src/02-controllers/public-controllers/schemas.ts";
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
 * de cliente (`base`), si lo trae. El estado montado manda: las entidades y los paths que el servidor no monta no salen.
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

/** El validador de un JSON Schema (el que sale del Zod del servidor); `null` si el esquema no se puede traducir. */
function validadorDe(esquema: JsonSchema | undefined): z.ZodType | null {
  if (!esquema) return null;
  try {
    return z.fromJSONSchema(esquema as unknown as JsonSchemaZod);
  } catch {
    return null;
  }
}

/** ¿Ese módulo tiene ese path (irregular, de raíz o de una entidad)? */
function tienePath(def: PluginDef, path: string): boolean {
  if (def.irregularPaths?.[path]) return true;
  if (def.rootPaths?.[path]) return true;
  return Object.values(def.entities ?? {}).some((e) => e.paths?.[path] !== undefined);
}

/** ¿Ese error es el de un path que el cliente no define? */
function esPathDesconocido(e: unknown): boolean { return e instanceof Error && /no define el path/.test(e.message); }

/** La URL de una op: su path con las llaves sustituidas por los valores de `params` (si falta una, avisa con su nombre). */
function urlDeOp(op: PublicOp, params: Record<string, string>): string {
  return op.path.replace(/\{(\w+)\}/g, (_m, clave: string) => {
    const valor = params[clave];
    if (valor === undefined) {
      throw new ValidationError(`La op "${op.nombre}" necesita el valor de "${clave}"`);
    }
    return encodeURIComponent(valor);
  });
}

/** El cuerpo de una op: la entrada validada (si la op declara entrada) y la query de un GET. */
function entradaDe(op: PublicOp, entrada: unknown): unknown {
  const valida = validadorDe(op.entrada);
  if (!valida || entrada === undefined) return entrada;
  const parsed = valida.safeParse(entrada);
  if (!parsed.success) throw new ValidationError(zodMessage(parsed.error));
  return parsed.data;
}

/** Las llaves del cliente que NO son acciones (lo que el plugin ya trae). */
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

/** La op del cliente: se llama como una función (la entrada y las llaves de la ruta) y lleva los datos de la op. */
function opDe(cliente: ClientPlugin, op: PublicOp): OpCliente {
  const fn = async (entrada?: unknown, params: Record<string, string> = {}): Promise<unknown> => {
    const path = urlDeOp(op, params);
    const cuerpo = op.metodo === "GET" ? undefined : entradaDe(op, entrada);
    const query = op.metodo === "GET" && entrada !== undefined
      ? `?${new URLSearchParams(entrada as Record<string, string>)}`
      : "";
    const res = await cliente.request(op.metodo, path + query, cuerpo);
    if (res.status === 404) throw new ValidationError(await errorMessage(res));
    if (res.status === 204) return undefined;
    const data = await res.json();
    const salida = validadorDe(op.salida);
    if (!salida) return data;
    const parsed = salida.safeParse(data);
    if (!parsed.success) throw new ValidationError(zodMessage(parsed.error));
    return parsed.data;
  };
  const out: OpCliente = Object.assign(fn, {
    metodo: op.metodo,
    path: op.path,
    clase: op.clase,
    salida: op.salida,
    ...(op.entrada === undefined ? {} : { entrada: op.entrada }),
  });
  if (op.clase === "archivo") out.subir = (archivo: Blob, opciones?: OpcionesSubida) => subirOp(cliente, op, archivo, opciones);
  if (op.clase === "evento") out.eventos = (opciones?: OpcionesEventos) => eventosOp(cliente, op, opciones);
  return out;
}

/** La subida de una op de clase `archivo`: el multipart con el progreso y la cancelación. */
async function subirOp(
  cliente: ClientPlugin,
  op: PublicOp,
  archivo: Blob,
  opciones: OpcionesSubida | undefined,
): Promise<unknown> {
  const datos = new FormData();
  datos.append(opciones?.campo ?? "archivo", archivo, (archivo as File).name ?? "archivo");
  for (const [clave, valor] of Object.entries(opciones?.datos ?? {})) datos.append(clave, valor);
  const headers = new Headers(await cliente.headers());
  headers.delete("content-type");
  const init: RequestInit = { method: op.metodo, headers, body: datos };
  if (opciones?.signal) init.signal = opciones.signal;
  const url = `${cliente.config.baseUrl.replace(/\/+$/, "")}/${op.path}`;
  const res = await (cliente.config.fetch ?? fetch)(url, init);
  if (!res.ok) throw new ValidationError(await errorMessage(res));
  const data = await res.json();
  const salida = validadorDe(op.salida);
  if (!salida) return data;
  const parsed = salida.safeParse(data);
  if (!parsed.success) throw new ValidationError(zodMessage(parsed.error));
  return parsed.data;
}

/** El flujo en vivo de una op de clase `evento`: los mensajes del servidor, uno a uno. */
async function* eventosOp(
  cliente: ClientPlugin,
  op: PublicOp,
  opciones: OpcionesEventos | undefined,
): AsyncIterable<unknown> {
  const ctx = opciones?.signal ? { signal: opciones.signal } : undefined;
  const res = await cliente.request(op.metodo, op.path, undefined, ctx);
  if (res.status === 404) throw new ValidationError(await errorMessage(res));
  if (!res.body) return;
  for await (const evento of parseEvents(res.body)) {
    if (evento.event === "error") throw new ValidationError(evento.data);
    const salida = validadorDe(op.salida);
    if (!salida) {
      yield evento.data;
      continue;
    }
    const parsed = salida.safeParse(JSON.parse(evento.data));
    if (!parsed.success) throw new ValidationError(zodMessage(parsed.error));
    yield parsed.data;
  }
}

/** El cliente: los controllers por entidad (de todos sus módulos), las ops tipadas, `call`, el token y las cabeceras. */
export function crearCliente(
  defs: PluginDef[],
  ops: PublicOp[],
  config: ClientPluginConfig,
): ClienteControllers {
  const clientes = defs.map((def) => createClient(def, config));
  const primero = clientes[0];
  if (!primero) throw new Error("public-controllers: el cliente necesita al menos un módulo");
  const controllers: Record<string, unknown> = {};
  for (const cliente of clientes) {
    for (const [clave, ctrl] of Object.entries(cliente.controllers)) controllers[clave] = ctrl;
  }
  const opsCliente: Record<string, OpCliente> = {};
  for (const op of ops) opsCliente[op.nombre] = opDe(primero, op);
  const acciones: Record<string, unknown> = {};
  for (const cliente of clientes) {
    for (const [clave, valor] of Object.entries(cliente)) {
      if (RESERVADAS.has(clave) || typeof valor !== "function") continue;
      acciones[clave] = valor;
    }
  }
  const call = async (path: string, body?: unknown, keys: Record<string, string> = {}): Promise<unknown> => {
    for (const cliente of clientes) {
      if (!tienePath(cliente.def, path)) continue;
      return await cliente.call(path, body, keys);
    }
    throw new Error(`El cliente no define el path "${path}"`);
  };
  return {
    ...acciones,
    name: clientes.map((c) => c.name).join("+"),
    controllers,
    ops: opsCliente,
    call,
    get token(): string | null { return primero.token; },
    setToken(token: string | null): void { for (const cliente of clientes) cliente.setToken(token); },
    headers: async () => await primero.headers(),
    request: (method: string, path: string, body?: unknown) => primero.request(method, path, body),
  };
}

/**
 * FUSIONA varios clientes en uno (los módulos ES que el front carga): los controllers, las ops y el `call` de todos, con el
 * token compartido. Es el equivalente de `crearControllers` para quien carga los módulos uno a uno.
 */
export function fusionarClientes(clientes: ClienteControllers[]): ClienteControllers {
  const primero = clientes[0];
  if (!primero) throw new Error("public-controllers: no hay clientes que fusionar");
  const controllers: Record<string, unknown> = {};
  const ops: Record<string, OpCliente> = {};
  const acciones: Record<string, unknown> = {};
  for (const cliente of clientes) {
    Object.assign(controllers, cliente.controllers);
    Object.assign(ops, cliente.ops);
    for (const [clave, valor] of Object.entries(cliente)) {
      if (RESERVADAS.has(clave) || typeof valor !== "function") continue;
      acciones[clave] = valor;
    }
  }
  return {
    ...acciones,
    name: clientes.map((c) => c.name).join("+"),
    controllers,
    ops,
    call: async (path: string, body?: unknown, keys: Record<string, string> = {}) => {
      for (const cliente of clientes) {
        try {
          return await cliente.call(path, body, keys);
        } catch (e) {
          if (!esPathDesconocido(e)) throw e;
        }
      }
      throw new Error(`El cliente no define el path "${path}"`);
    },
    get token(): string | null { return primero.token; },
    setToken(token: string | null): void { for (const cliente of clientes) cliente.setToken(token); },
    headers: async () => await primero.headers(),
    request: (method: string, path: string, body?: unknown) => primero.request(method, path, body),
  };
}

/**
 * El cliente COMPLETO con SÓLO el JSON del manifiesto: los controllers de cada entidad, las ops tipadas (con su entrada y su
 * salida), `call`, el token y las cabeceras. Es el camino por defecto (el front sólo necesita la URL del API).
 */
export function crearControllers(manifiesto: PublicControllers, config: ClientPluginConfig): ClienteControllers {
  const datos = ZPublicControllers.parse(manifiesto);
  const defs = datos.modulos.map((m) => fusionarDefinicion(null, m.def));
  return crearCliente(defs, datos.ops, config);
}

/** Los problemas de las ops (las que el API debe corregir): una op sin salida, una op que no se puede emitir, un nombre repetido. */
export function verificarOps(ops: OpRevisable[]): string[] {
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
export function verificarManifiesto(manifiesto: PublicControllers): string[] {
  const problemas = verificarOps(manifiesto.ops ?? []);
  const modulos = new Set<string>();
  for (const m of manifiesto.modulos ?? []) {
    if (modulos.has(m.nombre)) problemas.push(`Dos módulos se llaman "${m.nombre}"`);
    modulos.add(m.nombre);
  }
  return problemas;
}
