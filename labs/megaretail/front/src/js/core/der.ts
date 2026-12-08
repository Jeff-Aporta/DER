/**
 * der.ts — los clientes DER del front, ahora servidos por HTTP por el API (plugin `public-controllers`): el núcleo
 * (registro de entidades, `Obj` y el patrón de fecha ISO), el módulo del dominio (las once entidades del lab y sus
 * paths), el de identidad (usuarios) y el de permisos (perfil, roles y matriz). Todas las peticiones llevan la cabecera
 * `x-usuario` del usuario de la sesión del lab. Las entidades se buscan por su plural en el registro del núcleo.
 */
import type { Cliente, ClientePermisos, Controlador, Entidad, Nucleo, ObjUtil } from "../consts/schemas/der.schemas.ts";
import type { Perfil, UsuarioLab } from "../consts/schemas/ui.schemas.ts";
import { ZPerfilServido, ZUsuarioLab } from "../consts/schemas/ui.schemas.ts";
import { estado } from "./estado.ts";
import { cargarControllers } from "./controllers.ts";

/** Cabecera de sesión del lab. */
export const CABECERA_USUARIO = "x-usuario";

let baseUrl = "/api";
let nucleoCargado: Nucleo | null = null;
let clientesCargados: { dominio: Cliente; identity: Cliente; permisos: ClientePermisos } | null = null;

/** Cabeceras de toda petición: el usuario activo (si lo hay). */
function headers(): HeadersInit {
  return estado.usuario ? { [CABECERA_USUARIO]: estado.usuario } : {};
}

/** Conecta el front con el API: carga el manifiesto, el núcleo y los módulos, y arma los clientes. */
export async function conectar(api = "/api"): Promise<void> {
  baseUrl = api;
  const cargados = await cargarControllers(api, { headers: () => headers() });
  nucleoCargado = cargados.nucleo;
  clientesCargados = { dominio: cargados.dominio, identity: cargados.identity, permisos: cargados.permisos };
}

/**
 * Fija el núcleo de DER sin pasar por el API (lo usa el cargador al conectar y las pruebas, que toman el núcleo del
 * contrato publicado). Los clientes siguen necesitando `conectar()`.
 */
export function fijarNucleo(nucleo: Nucleo): void {
  nucleoCargado = nucleo;
}

/** El núcleo de DER servido por el API (registro, `Obj` e `ISO_DATETIME`). */
export function nucleo(): Nucleo {
  if (!nucleoCargado) throw new Error("El núcleo de DER no está cargado: falta conectar() con el API");
  return nucleoCargado;
}

/** Las utilidades `Obj` del núcleo. */
export function obj(): ObjUtil {
  return nucleo().Obj;
}

/** Los clientes (lanza si el front todavía no conectó). */
function armados(): { dominio: Cliente; identity: Cliente; permisos: ClientePermisos } {
  if (!clientesCargados) throw new Error("El front no está conectado: falta llamar a conectar()");
  return clientesCargados;
}

/** El cliente del dominio (las entidades del lab y sus paths). */
export function dominio(): Cliente {
  return armados().dominio;
}

/** El cliente de identidad (usuarios). */
function identidad(): Cliente {
  return armados().identity;
}

/** El cliente de permisos (perfil, roles y matriz). */
export function permisos(): ClientePermisos {
  return armados().permisos;
}

/** Entidad registrada por su plural, o `null`. */
export function entidad(plural: string): Entidad | null {
  const registro = nucleo().registry;
  return registro.has(plural) ? (registro.entity(plural) ?? null) : null;
}

/** Entidad por su `name` (lo que usan las relaciones), o `null`. */
export function entidadPorNombre(name: string): Entidad | null {
  return nucleo().registry.byName(name) ?? null;
}

/** Controller de una entidad por su plural (de cualquiera de los clientes). */
export function controller(plural: string): Controlador {
  for (const cliente of [dominio(), identidad(), permisos()]) {
    const encontrado = Object.values(cliente.controllers).find((c) => c.entity.pluralPath.join("/") === plural);
    if (encontrado) return encontrado;
  }
  throw new Error(`No hay controller para "${plural}"`);
}

/** Usuarios del lab para el selector (ruta pública). */
export async function usuariosLab(): Promise<UsuarioLab[]> {
  const res = await fetch(`${baseUrl}/lab/usuarios`);
  if (!res.ok) throw new Error(`No se pudo leer la lista de usuarios (${res.status})`);
  return ZUsuarioLab.array().parse(await res.json());
}

/** Perfil de permisos del usuario activo (anónimo si no hay usuario). */
export async function perfil(): Promise<Perfil> {
  const datos = ZPerfilServido.parse(await permisos().misPermisos());
  return {
    usuario: datos.iusuario,
    irol: datos.rol?.clave ?? null,
    etiqueta: datos.rol?.etiqueta ?? null,
    roles: datos.roles,
    permisos: datos.permisos,
    permitidas: datos.permitidas,
  };
}
