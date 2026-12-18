/**
 * Seguridad del lab: los plugins de identidad (entidad `usuarios`) y permisos (acciones, roles y matrices) de DER tal
 * cual, pero SIN contraseñas: la puerta `extract` la define el consumidor (este archivo) y lee la cabecera `x-usuario`
 * que pone el selector de usuario del front. Así el sistema de permisos de DER se evalúa de verdad en cada request y se
 * puede comparar qué deja hacer cada rol.
 *
 * El lab es de una sola empresa: los roles del lab son GLOBALES (el ámbito `*` de DER), así que no hace falta la
 * cabecera `x-empresa` y la matriz de cada rol se resuelve en el ámbito global.
 */
import type { Database } from "@Jeff-Aporta/DER/src/02-controllers/server/index.ts";
import { createServer, HttpError } from "@Jeff-Aporta/DER/src/02-controllers/server/index.ts";
import { registry } from "@Jeff-Aporta/DER/src/01-objects/registry.ts";
import { identityServer } from "@Jeff-Aporta/DER/src/03-plugins/02-identity/id-identity/server.ts";
import { permissionsServer } from "@Jeff-Aporta/DER/src/03-plugins/02-identity/id-permissions/server.ts";
import type { RoleSemilla } from "@Jeff-Aporta/DER/src/03-plugins/02-identity/id-permissions/index.ts";
import type { SessionInfo } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import { ENTITIES } from "./domain/index.ts";
import type { SecurityPlugins, UsuarioLab, UsuarioSemilla, VerbsPermissions } from "./schemas.ts";

/** Cabecera con la que el front "inicia sesión" (sin contraseña: es un laboratorio). */
export const HEADER_USUARIO = "x-usuario";
/** Ámbito de los roles del lab: el global de DER (una sola empresa). */
const SCOPE_LAB = "*";
/** Contraseña ficticia de todos los usuarios del lab: la exige el hook de `usuarios` de DER, nunca se usa para entrar. */
const PASSWORD_LAB = "sin-clave-laboratorio";

/** Los roles del lab: el admin es el de sistema (comodín) y cada rol habilita lo suyo. Los DECLARA el lab (`cfg.roles`): el plugin de permisos no trae ningún rol. */
const ROLES_LAB: RoleSemilla[] = [
  { clave: "admin", etiqueta: "ADMIN", nombre: "Administrador", descripcion: "El administrador del lab: el comodín (todo)", nivel: 100, permisos: "*" },
  { clave: "base", etiqueta: "BASE", nombre: "Consulta: sólo lectura y reportes", descripcion: "Consulta: sólo lectura y reportes", nivel: 10, permisos: ["reportes.alertas", "reportes.ranking", "reportes.fieles", "reportes.cubo"] },
  { clave: "vendedor", etiqueta: "VENDEDOR", nombre: "Vendedor: registra y anula ventas", descripcion: "Vendedor: registra y anula ventas", nivel: 20, permisos: ["ventas.registrar", "ventas.anular"] },
  { clave: "bodega", etiqueta: "BODEGA", nombre: "Bodega: compras y transferencias de inventario", descripcion: "Bodega: compras y transferencias de inventario", nivel: 30, permisos: ["inventario.comprar", "inventario.transferir"] },
  { clave: "catalogo", etiqueta: "GERENTE", nombre: "Gerente: catálogo, precios y limpieza", descripcion: "Gerente: catálogo, precios y limpieza", nivel: 40, permisos: ["catalogo.escribir", "productos.ajustar-precios", "productos.limpiar"] },
];

/** La clave DER del rol de cada etiqueta del lab (`ADMIN` es el rol de sistema que siembra el plugin). */
const KEY_POR_LABEL: Record<string, string> = { ADMIN: "admin", BASE: "base", VENDEDOR: "vendedor", BODEGA: "bodega", GERENTE: "catalogo" };
/** La etiqueta que ve el front por clave de rol. */
const LABEL_POR_KEY: Record<string, string> = { admin: "ADMIN", base: "BASE", vendedor: "VENDEDOR", bodega: "BODEGA", catalogo: "GERENTE" };

/** Usuarios de muestra y sus roles. `dario` es el rol base (sólo lectura y reportes). */
export const USERS_SEMILLA: UsuarioSemilla[] = [
  { iusuario: "admin", nombre: "Administrador", email: "admin@megaretail.test", roles: ["ADMIN"] },
  { iusuario: "ana", nombre: "Ana Vendedora", email: "ana@megaretail.test", roles: ["VENDEDOR"] },
  { iusuario: "beto", nombre: "Beto Bodega", email: "beto@megaretail.test", roles: ["BODEGA"] },
  { iusuario: "carla", nombre: "Carla Gerente", email: "carla@megaretail.test", roles: ["GERENTE"] },
  { iusuario: "dario", nombre: "Darío Consulta", email: "dario@megaretail.test", roles: ["BASE"] },
];

/** Alias legibles de las acciones de seguridad (la ruta real → la clave del catálogo que se evalúa). */
function aliases(): Record<string, string> {
  const out: Record<string, string> = {
    "POST:/ventas/registrar": "ventas.registrar",
    "POST:/venta/{id_venta}/anular": "ventas.anular",
    "POST:/inventarios/compra": "inventario.comprar",
    "POST:/inventarios/transferencia": "inventario.transferir",
    "GET:/inventarios/alertas": "reportes.alertas",
    "GET:/vendedores/ranking": "reportes.ranking",
    "GET:/clientes/fieles": "reportes.fieles",
    "GET:/ventas/cubo": "reportes.cubo",
    "POST:/productos/ajuste-precios": "productos.ajustar-precios",
    "POST:/productos/limpieza": "productos.limpiar",
    "POST:/usuario": "seguridad.administrar",
    "PUT:/usuario/{iusuario}": "seguridad.administrar",
    "DELETE:/usuario/{iusuario}": "seguridad.administrar",
  };
  const escrituras = (singular: string, plural: string, pks: string[], alias: string) => {
    const P = pks.map((k) => `{${k}}`).join("/");
    for (const id of [`POST:/${singular}`, `PUT:/${singular}/${P}`, `DELETE:/${singular}/${P}`, `POST:/${plural}`, `PUT:/${plural}`, `DELETE:/${plural}`]) out[id] = alias;
  };
  for (const e of Object.values(ENTITIES)) {
    if (e.def.administrable === false) continue;
    escrituras(e.singularPath.join("/"), e.pluralPath.join("/"), e.meta.pks, "catalogo.escribir");
  }
  return out;
}

/** Las acciones del plugin de permisos: las declara el lab (el plugin no trae ninguna quemada). */
const ACTIONS_PERMISSIONS = [
  { clave: "permisos.ver", grupo: "permisos", descripcion: "Ver los roles, la matriz y el catálogo de acciones" },
  { clave: "permisos.editar", grupo: "permisos", descripcion: "Crear y editar roles, matriz y acciones" },
  { clave: "permisos.asignar", grupo: "permisos", descripcion: "Asignar roles a los usuarios" },
];

/** Acciones propias del lab: se suman al catálogo del sistema (grupo.accion). */
const ACTIONS_LAB = [
  { clave: "ventas.registrar", grupo: "ventas", descripcion: "Registrar una venta" },
  { clave: "ventas.anular", grupo: "ventas", descripcion: "Anular una venta" },
  { clave: "inventario.comprar", grupo: "inventario", descripcion: "Registrar una compra" },
  { clave: "inventario.transferir", grupo: "inventario", descripcion: "Transferir inventario" },
  { clave: "catalogo.escribir", grupo: "catalogo", descripcion: "Escribir en el catálogo" },
  { clave: "productos.ajustar-precios", grupo: "productos", descripcion: "Ajustar precios" },
  { clave: "productos.limpiar", grupo: "productos", descripcion: "Limpiar el catálogo" },
  { clave: "seguridad.administrar", grupo: "seguridad", descripcion: "Administrar usuarios y roles" },
  { clave: "reportes.alertas", grupo: "reportes", descripcion: "Ver las alertas de stock" },
  { clave: "reportes.ranking", grupo: "reportes", descripcion: "Ver el ranking de vendedores" },
  { clave: "reportes.fieles", grupo: "reportes", descripcion: "Ver los clientes fieles" },
  { clave: "reportes.cubo", grupo: "reportes", descripcion: "Ver el cubo de ventas" },
];

/** Los verbos del plugin de permisos que usa el lab (el plugin los deja como métodos dinámicos). */
function verbs(p: SecurityPlugins["permisos"]): VerbsPermissions {
  return {
    rolesUsuario: (iusuario, company) => p["rolesUsuario"](iusuario, company),
    ponerRoles: (iusuario, company, keys) => p["ponerRoles"](iusuario, company, keys),
  };
}

/** Arma identidad + permisos sobre la base y conecta la puerta `extract` del lab (gana sobre la del plugin de identidad). */
export function buildSecurity(db: Database): SecurityPlugins {
  const secret = Deno.env.get("JWT_SECRET") ?? "megaretail-lab-sin-seguridad-0000000000000000";
  const auth = createServer(identityServer, { db, cfg: { secret, admin: { usuario: "admin", password: PASSWORD_LAB, nombre: "Administrador" } } });
  const permissions = createServer(permissionsServer, { db, cfg: { admins: ["admin"], rolAdmin: "admin", roles: ROLES_LAB, acciones: ACTIONS_PERMISSIONS, aliases: aliases(), accionesExtra: ACTIONS_LAB } });
  // las puertas son un singleton por proceso: se limpian para que no quede la de una app anterior (pruebas)
  registry.secure(null);
  registry.secure({
    extract: async (req: Request): Promise<SessionInfo | null> => {
      const iusuario = req.headers.get(HEADER_USUARIO)?.trim();
      if (!iusuario) return null;
      const u = await auth.controllers["usuarios"]!.get({ iusuario }, { include: {} });
      if (!u) throw new HttpError(401, `Usuario desconocido: ${iusuario}`);
      if (u.bactivo === false) throw new HttpError(401, `Usuario inactivo: ${iusuario}`);
      return { id: iusuario, nombre: u.nombre ?? iusuario };
    },
  });
  return { auth, permisos: permissions };
}

/** Siembra los usuarios de muestra y sus asignaciones (idempotente). Los ROLES los siembra el plugin de permisos con `cfg.roles`. Correr después de `router.seed()`. */
export async function seedSecurity(p: SecurityPlugins): Promise<void> {
  const users = p.auth.controllers["usuarios"]!;
  for (const u of USERS_SEMILLA) {
    if (await users.get({ iusuario: u.iusuario }, { include: {} })) continue;
    await users.post({ iusuario: u.iusuario, nombre: u.nombre, email: u.email, password: PASSWORD_LAB });
  }
  const perms = verbs(p.permisos);
  for (const u of USERS_SEMILLA) {
    const keys = u.roles.map((label) => KEY_POR_LABEL[label]).filter((key): key is string => !!key && key !== "admin");
    if (keys.length) await perms.ponerRoles(u.iusuario, SCOPE_LAB, keys);
  }
}

/** Usuarios con sus roles, para el selector del front (ruta pública `GET lab/usuarios`). */
export async function usersLab(p: SecurityPlugins): Promise<UsuarioLab[]> {
  const perms = verbs(p.permisos);
  const users = await p.auth.controllers["usuarios"]!.list();
  const out: UsuarioLab[] = [];
  for (const u of users) {
    const assignments = await perms.rolesUsuario(String(u.iusuario), SCOPE_LAB);
    out.push({
      iusuario: String(u.iusuario),
      nombre: u.nombre ?? null,
      bactivo: u.bactivo !== false,
      roles: assignments.map((a) => LABEL_POR_KEY[a.irol] ?? a.irol),
    });
  }
  return out;
}
