/**
 * controllers.ts — cargador de controllers del front. Equivalente local de `cargarControllers` del kit ISWC (el pin del
 * kit de este front no lo trae): pide el manifiesto `GET {api}/public-controllers` (con `if-none-match` de la versión
 * cacheada), importa por HTTP el módulo del núcleo y los módulos de plugins que la app necesita, y devuelve los
 * clientes ya armados con `crear({ baseUrl, headers })` (la cabecera `x-usuario` del usuario de la sesión).
 */
import type { Cargadores } from "../consts/schemas/controllers.schemas.ts";
import type { Manifiesto, OpcionesCarga } from "../consts/schemas/controllers.schemas.ts";
import { RUTA_MANIFIESTO, ZManifiesto } from "../consts/schemas/controllers.schemas.ts";
import type { Cliente, ClientePermisos, ConfigCliente, Modulo, ModuloPermisos, Nucleo } from "../consts/schemas/der.schemas.ts";

/** Clave del manifiesto cacheado en el navegador. */
const CLAVE_CACHE = "mr:public-controllers";

/** Módulos que la app consume del manifiesto. */
const MODULOS = ["dominio", "identity", "permisos"];

/** Lo que se cachea del manifiesto: su versión y su contenido. */
type Cache = { version: string; manifiesto: Manifiesto };

/** Importa un módulo ESM por URL (el bundle del navegador deja el import dinámico tal cual). */
function importar<T>(url: string): Promise<T> { return import(url) as Promise<T>; }

/** La `baseUrl` sin barra final. */
function base(api: string): string { return api.replace(/\/+$/, ""); }

/** Lee el manifiesto cacheado (o `null`). */
function leerCache(): Cache | null {
  try {
    const texto = localStorage.getItem(CLAVE_CACHE);
    if (!texto) return null;
    const dato = JSON.parse(texto) as Cache;
    return typeof dato?.version === "string" ? dato : null;
  } catch {
    return null;
  }
}

/** Guarda el manifiesto para la próxima carga (y para el `if-none-match`). */
function guardarCache(cache: Cache): void {
  try {
    localStorage.setItem(CLAVE_CACHE, JSON.stringify(cache));
  } catch {
    /* sin almacenamiento: se trabaja sin caché */
  }
}

/**
 * Pide el manifiesto al API. Si la versión cacheada sigue vigente el API responde 304 y se reutiliza el manifiesto
 * guardado; si el API no responde se sigue con el cacheado (si lo hay).
 */
async function pedirManifiesto(api: string): Promise<Manifiesto> {
  const cache = leerCache();
  const cabeceras: Record<string, string> = {};
  if (cache) cabeceras["if-none-match"] = `"${cache.version}"`;
  try {
    const res = await fetch(`${base(api)}/${RUTA_MANIFIESTO}`, { headers: cabeceras });
    if (res.status === 304 && cache) return cache.manifiesto;
    if (!res.ok) throw new Error(`El API respondió ${res.status} al manifiesto de controllers`);
    const manifiesto = ZManifiesto.parse(await res.json());
    guardarCache({ version: manifiesto.version, manifiesto });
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
export async function cargarControllers(api: string, opciones: OpcionesCarga = {}): Promise<Cargadores> {
  const manifiesto = await pedirManifiesto(api);
  const config: ConfigCliente = { baseUrl: base(api), headers: opciones.headers };
  const modulos = opciones.modulos ?? MODULOS;
  const urlDe = (nombre: string): string => {
    const modulo = manifiesto.modulos.find((m) => m.nombre === nombre);
    if (!modulo) throw new Error(`El API no publica el módulo "${nombre}"`);
    return `${base(api)}/${modulo.url}`;
  };
  const nucleo = await importar<Nucleo>(`${base(api)}/${manifiesto.core.url}`);
  let dominio: Cliente | undefined;
  let identity: Cliente | undefined;
  let permisos: ClientePermisos | undefined;
  for (const nombre of modulos) {
    if (nombre === "dominio") dominio = (await importar<Modulo>(urlDe(nombre))).crear(config);
    if (nombre === "identity") identity = (await importar<Modulo>(urlDe(nombre))).crear(config);
    if (nombre === "permisos") permisos = (await importar<ModuloPermisos>(urlDe(nombre))).crear(config);
  }
  if (!dominio) throw new Error("El API no publicó el módulo del dominio");
  if (!identity) throw new Error("El API no publicó el módulo de identidad");
  if (!permisos) throw new Error("El API no publicó el módulo de permisos");
  return { nucleo, dominio, identity, permisos };
}
