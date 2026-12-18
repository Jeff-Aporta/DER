/**
 * controllers.ts — cargador de controllers del front. Equivalente local de `cargarControllers` del kit ISWC (el pin del
 * kit de este front no lo trae): pide el manifiesto `GET {api}/public-controllers` (con `if-none-match` de la versión
 * cacheada), importa por HTTP el módulo del núcleo y los módulos de plugins que la app necesita, y devuelve los
 * clientes ya armados con `crear({ baseUrl, headers })` (la cabecera `x-usuario` del usuario de la sesión).
 */
import { ROUTE_MANIFIESTO, ZManifiesto } from "../consts/schemas.ts";
import type { Cargadores, Manifiesto, OptionsCarga, Client, ClientPermissions, ConfigClient, Module, ModulePermissions, Core } from "../consts/schemas.ts";

/** Clave del manifiesto cacheado en el navegador. */
const KEY_CACHE = "mr:public-controllers";

/** Módulos que la app consume del manifiesto. */
const MODULES = ["dominio", "identity", "permisos"];

/** Lo que se cachea del manifiesto: su versión y su contenido. */
type Cache = { version: string; manifiesto: Manifiesto };

/** Importa un módulo ESM por URL (el bundle del navegador deja el import dinámico tal cual). */
function importar<T>(url: string): Promise<T> { return import(url) as Promise<T>; }

/** La `baseUrl` sin barra final. */
function base(api: string): string { return api.replace(/\/+$/, ""); }

/** Lee el manifiesto cacheado (o `null`). */
function readCache(): Cache | null {
  try {
    const text = localStorage.getItem(KEY_CACHE);
    if (!text) return null;
    const dato = JSON.parse(text) as Cache;
    return typeof dato?.version === "string" ? dato : null;
  } catch {
    return null;
  }
}

/** Guarda el manifiesto para la próxima carga (y para el `if-none-match`). */
function saveCache(cache: Cache): void {
  try {
    localStorage.setItem(KEY_CACHE, JSON.stringify(cache));
  } catch {
    /* sin almacenamiento: se trabaja sin caché */
  }
}

/**
 * Pide el manifiesto al API. Si la versión cacheada sigue vigente el API responde 304 y se reutiliza el manifiesto
 * guardado; si el API no responde se sigue con el cacheado (si lo hay).
 */
async function pedirManifiesto(api: string): Promise<Manifiesto> {
  const cache = readCache();
  const cabeceras: Record<string, string> = {};
  if (cache) cabeceras["if-none-match"] = `"${cache.version}"`;
  try {
    const res = await fetch(`${base(api)}/${ROUTE_MANIFIESTO}`, { headers: cabeceras });
    if (res.status === 304 && cache) return cache.manifiesto;
    if (!res.ok) throw new Error(`El API respondió ${res.status} al manifiesto de controllers`);
    const manifiesto = ZManifiesto.parse(await res.json());
    saveCache({ version: manifiesto.version, manifiesto });
    return manifiesto;
  } catch (err) {
    if (cache) return cache.manifiesto;
    throw err;
  }
}

/**
 * Carga el núcleo y los módulos de plugins y devuelve los clientes ya armados. `api` es la base del API (el mismo
 * `basePath` que usa el manifiesto); `headers` son las cabeceras de toda petición (el usuario activo).
 */
export async function loadControllers(api: string, options: OptionsCarga = {}): Promise<Cargadores> {
  const manifiesto = await pedirManifiesto(api);
  const config: ConfigClient = { baseUrl: base(api), headers: options.headers };
  const modules = options.modulos ?? MODULES;
  const urlOf = (nombre: string): string => {
    const module = manifiesto.modulos.find((m) => m.nombre === nombre);
    if (!module) throw new Error(`El API no publica el módulo "${nombre}"`);
    return `${base(api)}/${module.url}`;
  };
  const core = await importar<Core>(`${base(api)}/${manifiesto.core.url}`);
  let domain: Client | undefined;
  let identity: Client | undefined;
  let permissions: ClientPermissions | undefined;
  for (const nombre of modules) {
    if (nombre === "dominio") domain = (await importar<Module>(urlOf(nombre))).crear(config);
    if (nombre === "identity") identity = (await importar<Module>(urlOf(nombre))).crear(config);
    if (nombre === "permisos") permissions = (await importar<ModulePermissions>(urlOf(nombre))).crear(config);
  }
  if (!domain) throw new Error("El API no publicó el módulo del dominio");
  if (!identity) throw new Error("El API no publicó el módulo de identidad");
  if (!permissions) throw new Error("El API no publicó el módulo de permisos");
  return { nucleo: core, dominio: domain, identity, permisos: permissions };
}
