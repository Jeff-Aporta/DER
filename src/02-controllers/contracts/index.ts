/**
 * Plugin de CONTRATOS (transversal + cliente): el contrato homogéneo que el servidor publica y que cualquier front
 * descarga para saber de verdad qué hay, cómo se llama y qué forma tiene.
 *
 * - El SERVIDOR sirve `GET contratos`: las entidades montadas (con su JSON Schema y sus rutas), las rutas irregulares y
 *   una `version` (hash sha256 del contenido: cambia si cambia un esquema). Nada de lo que el servidor no publica.
 * - El CLIENTE (`contractsClient`) descarga ese contrato, arma los validadores (`z.fromJSONSchema`) y expone un CRUD
 *   genérico: `listar`, `ver`, `crear`, `editar`, `borrar` y `llamar` (una ruta irregular). Todas las peticiones llevan
 *   la cabecera `x-app` y todas las respuestas se validan contra el esquema del contrato.
 *
 * ```ts
 * const api = contractsClient({ servidor: "https://api.ejemplo.com/api", iapp: "riogo24" });
 * const items = await api.listar("catalogo.item", { q: "limonada", pagina: 1, tamano: 20 });
 * const uno = await api.ver("catalogo.item", "lim-001");
 * ```
 *
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular: https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/plugins.md · https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/contratos.md
 */
import { z } from "zod";
import type { ClientPlugin, PluginDef } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import { encodeQuery } from "@Jeff-Aporta/DER/src/01-objects/query.ts";
import { zodMessage } from "@Jeff-Aporta/DER/src/01-objects/zod.ts";
import type { StorageContracts, ClientContracts, ContractEntity, Contracts, JsonSchema, JsonSchemaZod, ContractsClientOptions, CallOptions, ListOptions } from "@Jeff-Aporta/DER/src/02-controllers/contracts/schemas.ts";
import { ZContracts } from "@Jeff-Aporta/DER/src/02-controllers/contracts/schemas.ts";

export * from "@Jeff-Aporta/DER/src/02-controllers/contracts/schemas.ts";

/** JSON transversal de contratos: la ruta pública que sirve el contrato (`GET contratos`). */
export const contractsPlugin: PluginDef = {
  name: "contratos",
  irregularPaths: {
    contratos: {
      method: "GET",
      path: "contratos",
      security: "public",
      returns: "json",
      action: {
        /** `GET contratos`: el contrato del servidor (entidades, esquemas, rutas y versión). */
        fn: function contratos(this: ClientPlugin): Promise<Contracts> {
          return this.call<Contracts>("contratos");
        },
      },
    },
  },
}
/** @deprecated Renombrado a `contractsPlugin` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const contratosPlugin = contractsPlugin;
;

/** La clave del caché local: el contrato de cada servidor (con su versión). */
function keyOf(server: string): string { return `der.contratos:${server}`; }

/** El `localStorage` del navegador, si este entorno lo tiene (en el servidor no). */
function storageLocal(): StorageContracts | null {
  try {
    const local = (globalThis as { localStorage?: StorageContracts }).localStorage;
    return local ?? null;
  } catch {
    return null;
  }
}

/** El texto de un JSON Schema de una columna es de texto (string) si lo dice en `type` o en algún `anyOf`. */
function esText(schema: JsonSchema): boolean {
  if (schema.type === "string") return true;
  const anyOf = Array.isArray(schema["anyOf"]) ? (schema["anyOf"] as JsonSchema[]) : [];
  return anyOf.some((x) => x.type === "string");
}

/** Las columnas de texto de la entidad (las que el `q` de la lista busca). */
function columnsOfText(schema: JsonSchema): string[] {
  return Object.entries(schema.properties ?? {}).filter(([, p]) => esText(p)).map(([k]) => k);
}

/**
 * Cliente de contratos: descarga `GET contratos` (con la cabecera `x-app`), arma los validadores desde el JSON Schema y
 * expone el CRUD genérico de cualquier entidad. Cachea por versión en memoria y en el `localStorage` (si existe).
 */
export function contractsClient(opts: ContractsClientOptions): ClientContracts {
  const server = opts.servidor.replace(/\/+$/, "");
  const pedir = opts.fetch ?? ((url: string, init?: RequestInit) => globalThis.fetch(url, init));
  const storage = opts.almacen ?? storageLocal();
  let cache: Contracts | null = null;
  const validadores = new Map<string, z.ZodType | null>();

  /** Una petición al API: siempre con la cabecera `x-app` (si hay app) y con el cuerpo en JSON. */
  async function pedirJson(method: string, path: string, body?: unknown): Promise<unknown> {
    const headers: Record<string, string> = {};
    if (opts.iapp) headers["x-app"] = opts.iapp;
    if (body !== undefined) headers["content-type"] = "application/json";
    const res = await pedir(`${server}/${path}`, {
      method: method,
      headers,
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    const text = await res.text();
    let data: unknown = undefined;
    if (text) {
      try {
        data = JSON.parse(text);
      } catch {
        data = text;
      }
    }
    if (!res.ok) {
      const error = data && typeof data === "object" ? (data as { error?: unknown }).error : undefined;
      const detail = typeof error === "string" ? error : text || "sin cuerpo";
      throw new Error(`[${method} ${path}] ${res.status}: ${detail}`);
    }
    return data;
  }

  /** El validador de un JSON Schema (memoizado; `null` si el esquema no se puede traducir). */
  function validadorOf(key: string, schema: JsonSchema): z.ZodType | null {
    if (validadores.has(key)) return validadores.get(key) ?? null;
    let validador: z.ZodType | null = null;
    try {
      validador = z.fromJSONSchema(schema as unknown as JsonSchemaZod);
    } catch {
      validador = null;
    }
    validadores.set(key, validador);
    return validador;
  }

  /** Valida lo que llegó contra el esquema del contrato (si hay validador). */
  function validar(key: string, schema: JsonSchema, data: unknown, que: string): void {
    const validador = validadorOf(key, schema);
    if (!validador) return;
    const parsed = validador.safeParse(data);
    if (!parsed.success) throw new Error(`La respuesta de ${que} no cumple el contrato: ${zodMessage(parsed.error)}`);
  }

  /** Guarda el contrato en el almacén local (si lo hay): es una ayuda, nunca un requisito. */
  function saveCache(contract: Contracts): void {
    if (!storage) return;
    try {
      storage.setItem(keyOf(server), JSON.stringify(contract));
    } catch (err) {
      console.warn("[contratos] no se pudo cachear el contrato:", err);
    }
  }

  /** El contrato cacheado en el navegador (si lo hay y si aún cumple el formato). */
  function readCache(): Contracts | null {
    if (!storage) return null;
    let text: string | null = null;
    try {
      text = storage.getItem(keyOf(server));
    } catch (err) {
      console.warn("[contratos] no se pudo leer el contrato cacheado:", err);
      return null;
    }
    if (!text) return null;
    try {
      const parsed = ZContracts.safeParse(JSON.parse(text));
      return parsed.success ? (parsed.data as Contracts) : null;
    } catch {
      return null;
    }
  }

  /** Descarga el contrato del servidor (y lo cachea). */
  async function descargar(): Promise<Contracts> {
    const plugins = opts.plugins?.length ? `?plugins=${opts.plugins.map((p) => encodeURIComponent(p)).join(",")}` : "";
    const data = await pedirJson("GET", `contratos${plugins}`);
    const parsed = ZContracts.safeParse(data);
    if (!parsed.success) throw new Error(`El contrato del servidor no cumple el formato: ${zodMessage(parsed.error)}`);
    const contract = parsed.data as Contracts;
    cache = contract;
    saveCache(contract);
    return contract;
  }

  /** El contrato: el de memoria, el del navegador o (si no hay otro) el del servidor. */
  async function contracts(): Promise<Contracts> {
    if (cache) return cache;
    try {
      return await descargar();
    } catch (err) {
      const save = readCache();
      if (!save) throw err;
      cache = save;
      return save;
    }
  }

  /** La entidad del contrato (por nombre, singular o plural). */
  function entityOf(contract: Contracts, name: string): ContractEntity {
    const entity = contract.entidades.find((x) => x.nombre === name || x.singular === name || x.plural === name);
    if (!entity) {
      const hay = contract.entidades.map((x) => x.nombre).join(", ") || "ninguna";
      throw new Error(`El contrato no tiene la entidad "${name}" (las que hay: ${hay})`);
    }
    return entity;
  }

  /** La consulta (la de DER) que sale de las opciones de la lista. */
  function queryOf(entity: ContractEntity, options?: ListOptions): Record<string, unknown> | undefined {
    if (!options) return undefined;
    const spec: Record<string, unknown> = {};
    const where: Record<string, unknown> = {};
    const text = options.q?.trim();
    if (text) {
      const columns = columnsOfText(entity.esquema);
      if (columns.length) where["$or"] = columns.map((c) => ({ [c]: { contains: text } }));
    }
    if (options.filtros) for (const [k, v] of Object.entries(options.filtros)) where[k] = v;
    if (Object.keys(where).length) spec["where"] = where;
    if (options.orden) spec["orderBy"] = options.orden;
    if (options.pagina !== undefined) spec["page"] = options.pagina;
    if (options.tamano !== undefined) spec["pageSize"] = options.tamano;
    if (options.incluir) spec["include"] = options.incluir;
    if (options.campos) spec["select"] = options.campos;
    return Object.keys(spec).length ? spec : undefined;
  }

  /** La ruta con las pks puestos (en el orden de las pks de la entidad). */
  function routeConPk(route: string, pks: string[], id: string | string[], method: string): string {
    if (!route) throw new Error(`El servidor no publica ${method} para esta entidad`);
    const parts = Array.isArray(id) ? id.map((x) => String(x)) : (pks.length > 1 ? String(id).split("/") : [String(id)]);
    let i = 0;
    return route.replace(/\{[^}]+\}/g, () => encodeURIComponent(parts[i++] ?? ""));
  }

  /** La ruta con sus parámetros de path puestos (`{iitem}` → el valor). */
  function routeConParams(route: string, params: Record<string, string>): string {
    return route.replace(/\{(\w+)\}/g, (_m, k: string) => encodeURIComponent(params[k] ?? ""));
  }

  /** La lista de una entidad (con filtros, página y orden si los hay). */
  async function listar(name: string, options?: ListOptions): Promise<unknown[]> {
    const contract = await contracts();
    const entity = entityOf(contract, name);
    if (!entity.rutas.list) throw new Error(`El servidor no publica la lista de "${entity.nombre}"`);
    const spec = queryOf(entity, options);
    const query = spec ? `?q=${encodeQuery(spec)}` : "";
    const data = await pedirJson("GET", `${entity.rutas.list}${query}`);
    const lista = Array.isArray(data) ? data : null;
    if (!lista) throw new Error(`La lista de "${entity.nombre}" no devolvió un arreglo`);
    for (const item of lista) validar(entity.nombre, entity.esquema, item, `GET ${entity.rutas.list}`);
    return lista;
  }

  /** El detalle de una entidad (por sus pks). */
  async function see(name: string, id: string | string[]): Promise<unknown> {
    const contract = await contracts();
    const entity = entityOf(contract, name);
    const route = routeConPk(entity.rutas.get, entity.pk, id, "GET");
    const data = await pedirJson("GET", route);
    validar(entity.nombre, entity.esquema, data, `GET ${route}`);
    return data;
  }

  /** Crea una fila (la ruta de alta de la entidad). */
  async function create(name: string, body: unknown): Promise<unknown> {
    const contract = await contracts();
    const entity = entityOf(contract, name);
    if (!entity.rutas.post) throw new Error(`El servidor no publica el alta de "${entity.nombre}"`);
    const data = await pedirJson("POST", entity.rutas.post, body);
    validar(entity.nombre, entity.esquema, data, `POST ${entity.rutas.post}`);
    return data;
  }

  /** Cambia una fila (la ruta de cambio de la entidad). */
  async function editar(name: string, id: string | string[], body: unknown): Promise<unknown> {
    const contract = await contracts();
    const entity = entityOf(contract, name);
    const route = routeConPk(entity.rutas.put, entity.pk, id, "PUT");
    const data = await pedirJson("PUT", route, body);
    validar(entity.nombre, entity.esquema, data, `PUT ${route}`);
    return data;
  }

  /** Borra una fila (la ruta de baja de la entidad). */
  async function borrar(name: string, id: string | string[]): Promise<unknown> {
    const contract = await contracts();
    const entity = entityOf(contract, name);
    const route = routeConPk(entity.rutas.delete, entity.pk, id, "DELETE");
    const data = await pedirJson("DELETE", route);
    validar(entity.nombre, entity.esquema, data, `DELETE ${route}`);
    return data;
  }

  /** Llama a una ruta irregular del contrato (con su método y sus parámetros). */
  async function call(route: string, body?: unknown, options?: CallOptions): Promise<unknown> {
    const contract = await contracts();
    const extra = contract.rutasExtra.find((r) => r.path === route);
    const method = options?.metodo ?? extra?.metodo ?? "POST";
    const path = routeConParams(route, options?.params ?? {});
    const data = await pedirJson(method, path, body);
    if (extra?.salida) validar(`${route}:salida`, extra.salida, data, `${method} ${route}`);
    return data;
  }

  return {
    contratos: contracts,
    recargar: descargar,
    entidad: async (name: string): Promise<ContractEntity> => entityOf(await contracts(), name),
    listar,
    ver: see,
    crear: create,
    editar,
    borrar,
    llamar: call,
  };
}

/* Alias de compatibilidad (migración de idioma, 11-dic-2026): el nombre viejo sigue funcionando para
   los consumidores que aún lo usan. Se retira en la Ola 6 del plan de idioma. */
/** @deprecated Renombrado a `contractsClient` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const clientContracts = contractsClient
/** @deprecated Renombrado a `clientContracts` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const clienteContratos = clientContracts;
;
