/**
 * der.ts — los clientes DER del front, ahora servidos por HTTP por el API (plugin `public-controllers`): el núcleo
 * (registro de entidades, `Obj` y el patrón de fecha ISO), el módulo del dominio (las once entidades del lab y sus
 * paths), el de identidad (usuarios) y el de permisos (perfil, roles y matriz). Todas las peticiones llevan la cabecera
 * `x-usuario` del usuario de la sesión del lab. Las entidades se buscan por su plural en el registro del núcleo.
 */
import { ZProfileServed, ZUsuarioLab } from "../consts/schemas.ts";
import type { Client, ClientPermissions, Controller, Entity, Core, ObjUtil, Profile, UsuarioLab } from "../consts/schemas.ts";
import { state } from "./state.ts";
import { loadControllers } from "./controllers.ts";

/** Cabecera de sesión del lab. */
export const HEADER_USUARIO = "x-usuario";

let baseUrl = "/api";
let coreLoaded: Core | null = null;
let clientsCargados: { dominio: Client; identity: Client; permisos: ClientPermissions } | null = null;

/** Cabeceras de toda petición: el usuario activo (si lo hay). */
function headers(): HeadersInit { return state.usuario ? { [HEADER_USUARIO]: state.usuario } : {}; }

/** Conecta el front con el API: carga el manifiesto, el núcleo y los módulos, y arma los clientes. */
export async function conectar(api = "/api"): Promise<void> {
  baseUrl = api;
  const cargados = await loadControllers(api, { headers: () => headers() });
  coreLoaded = cargados.nucleo;
  clientsCargados = { dominio: cargados.dominio, identity: cargados.identity, permisos: cargados.permisos };
}

/**
 * Fija el núcleo de DER sin pasar por el API (lo usa el cargador al conectar y las pruebas, que toman el núcleo del
 * contrato publicado). Los clientes siguen necesitando `conectar()`.
 */
export function fijarCore(nucleo: Core): void { coreLoaded = nucleo; }

/** El núcleo de DER servido por el API (registro, `Obj` e `ISO_DATETIME`). */
export function nucleo(): Core {
  if (!coreLoaded) throw new Error("El núcleo de DER no está cargado: falta conectar() con el API");
  return coreLoaded;
}

/** Las utilidades `Obj` del núcleo. */
export function obj(): ObjUtil { return nucleo().Obj; }

/** Los clientes (lanza si el front todavía no conectó). */
function armados(): { dominio: Client; identity: Client; permisos: ClientPermissions } {
  if (!clientsCargados) throw new Error("El front no está conectado: falta llamar a conectar()");
  return clientsCargados;
}

/** El cliente del dominio (las entidades del lab y sus paths). */
export function domain(): Client { return armados().dominio; }

/** El cliente de identidad (usuarios). */
function identity(): Client { return armados().identity; }

/** El cliente de permisos (perfil, roles y matriz). */
export function permissions(): ClientPermissions { return armados().permisos; }

/** Entidad registrada por su plural, o `null`. */
export function entity(plural: string): Entity | null {
  const record = nucleo().registry;
  return record.has(plural) ? (record.entity(plural) ?? null) : null;
}

/** Entidad por su `name` (lo que usan las relaciones), o `null`. */
export function entityPorName(name: string): Entity | null { return nucleo().registry.byName(name) ?? null; }

/** Controller de una entidad por su plural (de cualquiera de los clientes). */
export function controller(plural: string): Controller {
  for (const client of [domain(), identity(), permissions()]) {
    const found = Object.values(client.controllers).find((c) => c.entity.pluralPath.join("/") === plural);
    if (found) return found;
  }
  throw new Error(`No hay controller para "${plural}"`);
}

/** Usuarios del lab para el selector (ruta pública). */
export async function usersLab(): Promise<UsuarioLab[]> {
  const res = await fetch(`${baseUrl}/lab/usuarios`);
  if (!res.ok) throw new Error(`No se pudo leer la lista de usuarios (${res.status})`);
  return ZUsuarioLab.array().parse(await res.json());
}

/** Perfil de permisos del usuario activo (anónimo si no hay usuario). */
export async function profile(): Promise<Profile> {
  const data = ZProfileServed.parse(await permissions().misPermisos());
  return {
    usuario: data.iusuario,
    irol: data.rol?.clave ?? null,
    etiqueta: data.rol?.etiqueta ?? null,
    roles: data.roles,
    permisos: data.permisos,
    permitidas: data.permitidas,
  };
}
