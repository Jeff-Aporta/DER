/**
 * Plugin de permisos RBAC: el JSON TRANSVERSAL. TODO el sistema de roles y permisos vive en la base; el codigo
 * solo pide ACCIONES (`usuarios.rol`, `tiquetes.ver`…), nunca compara nombres de rol.
 *
 *   id_roles       (irol, iempresa, grupo, clave, nombre, descripcion, etiqueta, nivel, sistema, bactivo, fhcre)
 *   id_acciones    (clave, grupo, descripcion, orden, sistema)           ← el catalogo
 *   id_matriz      (irol, clave, permitido)                              ← la matriz editable
 *   id_asignaciones(iusuario, iempresa, irol, fhcre, fhasigno, finicial, ffinal, bprincipal)
 *
 * Reglas: `iempresa` null = rol GLOBAL (aplica en cualquier empresa); el `irol` de un rol global es su clave.
 * Los roles de sistema (`sistema: true`, los de la semilla) no se borran, pero SU MATRIZ SE EDITA. Un rol nuevo
 * creado por API funciona sin desplegar. El comodin `*` en la matriz de un rol concede todas las acciones del
 * catalogo (la celda explicita del mismo rol gana).
 *
 * Ejemplo de consumo en el front:
 *
 *   const permisos = createClient(permisosPlugin, { baseUrl: "/api", headers: auth.headers });
 *   const { permisos: mapa } = await permisos.misPermisos();
 *   if (mapa["usuarios.rol"]) { ... },
 *
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular: https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/permisos.md
 */
import { listar, nonNullable, pk } from "@Jeff-Aporta/DER/src/00-common/banderas.ts";
import { BASE_OCULTA } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import type { ClientPlugin, PluginDef } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import { ZAccionInput, ZAsignarRoles, ZCrearRol, ZEditarRol, ZPonerMatriz } from "@Jeff-Aporta/DER/src/03-plugins/02-identidad/id-permisos/schemas.ts";
import type { AccionFila, AccionInput, AsignarRolesInput, CrearRolInput, EditarRolInput, MatrizRol, MisPermisos, PonerMatrizInput, RolResumen, UsuarioRolFila } from "@Jeff-Aporta/DER/src/03-plugins/02-identidad/id-permisos/schemas.ts";

export * from "@Jeff-Aporta/DER/src/03-plugins/02-identidad/id-permisos/schemas.ts";
// La lógica pura vive en el catálogo (`fns/`, cuya entrada es `fns/index.ts`) y la consume el SERVER (`id-permisos/server.ts`): el cliente no la necesita.

/** JSON transversal de permisos: las cuatro tablas (sin CRUD publicado) y los paths `permisos/...`. */
export const permisosPlugin: PluginDef = {
  name: "permisos",
  singular: "permisos",
  plural: "permisos/s",
  // %rol -> permisos/s/roles/{irol} (la ruta de un rol, con su llave)
  alias: { rol: "@roles#plural/{irol}" },
  entities: {
    roles: {
      name: "@name.rol",
      singular: "@singular/rol",
      plural: "@plural/roles",
      table: "id_roles",
      ...BASE_OCULTA,
      schema: {
        columns: {
          irol: { type: "string", pk, length: 160, listar },
          iempresa: { type: "string", length: 40, listar },
          grupo: { type: "string", length: 60, listar },
          clave: { type: "string", length: 60, nonNullable, listar },
          nombre: { type: "string", length: 120, nonNullable, listar },
          descripcion: { type: "text" },
          etiqueta: { type: "string", length: 30 },
          nivel: { type: "int", default: 0, listar },
          sistema: { type: "bool", default: false, listar },
          bactivo: { type: "bool", default: true, listar },
          fhcre: { type: "datetime" },
        },
        relations: { permisos: { kind: "many", target: "permisos.rolaccion", on: { irol: "irol" } } },
      },
    },
    acciones: {
      name: "@name.accion",
      singular: "@singular/accion",
      plural: "@plural/acciones",
      table: "id_acciones",
      ...BASE_OCULTA,
      schema: {
        columns: {
          clave: { type: "string", pk, length: 120, listar },
          grupo: { type: "string", length: 60, nonNullable, listar },
          descripcion: { type: "string", length: 300 },
          orden: { type: "int", default: 0, listar },
          sistema: { type: "bool", default: false, listar },
        },
      },
    },
    rolAccion: {
      name: "@name.rolaccion",
      singular: "@singular/celda",
      plural: "@plural/celdas",
      table: "id_matriz",
      ...BASE_OCULTA,
      schema: {
        columns: {
          irol: { type: "string", pk, length: 160, listar },
          clave: { type: "string", pk, length: 120, listar },
          permitido: { type: "bool", default: false, listar },
        },
        relations: { rol: { kind: "one", target: "permisos.rol", on: { irol: "irol" } }, accion: { kind: "one", target: "permisos.accion", on: { clave: "clave" } } },
      },
    },
    usuariosRoles: {
      name: "@name.usuariorol",
      singular: "@singular/asignacion",
      plural: "@plural/asignaciones",
      table: "id_asignaciones",
      ...BASE_OCULTA,
      schema: {
        columns: {
          iusuario: { type: "string", pk, length: 120, listar },
          iempresa: { type: "string", pk, length: 40, listar },
          irol: { type: "string", pk, length: 160, listar },
          fhcre: { type: "datetime", listar },
          fhasigno: { type: "datetime" },
          finicial: { type: "datetime" },
          ffinal: { type: "datetime" },
          bprincipal: { type: "bool", default: false, listar },
        },
        relations: { rol: { kind: "one", target: "permisos.rol", on: { irol: "irol" } } },
      },
    },
  },
  irregularPaths: {
    mios: {
      method: "GET",
      path: "@plural/mios",
      security: "protected",
      returns: "json",
      action: {
        /** GET permisos/s/mios: el rol de la sesion y el mapa COMPLETO accion -> permitido (para el front). */
        fn: function misPermisos(this: ClientPlugin): Promise<MisPermisos> { return this.call<MisPermisos>("mios"); },
        nombre: "misPermisos",
      },
    },
    puede: {
      method: "GET",
      path: "@plural/puede",
      security: "protected",
      returns: "json",
      action: {
        /** GET permisos/s/puede?clave=usuarios.rol: decision para la sesion en la empresa activa. */
        fn: function puede(this: ClientPlugin, clave: string): Promise<{ permitido: boolean }> {
          // el GET manda el cuerpo como query: `GET permisos/s/puede?clave=usuarios.rol`
          return this.call<{ permitido: boolean }>("puede", { clave });
        },
      },
    },
    roles: {
      method: "GET",
      path: "@roles#plural",
      security: "protected",
      returns: "json",
      action: {
        /** GET permisos/s/roles: catalogo de roles (globales + los de la empresa activa). */
        fn: function roles(this: ClientPlugin): Promise<RolResumen[]> { return this.call<RolResumen[]>("roles"); }
      },
    },
    crearRol: {
      method: "POST",
      path: "$roles",
      security: "protected",
      zod: ZCrearRol,
      returns: "json",
      action: {
        /** POST permisos/s/roles: crea un rol nuevo (de la empresa activa o global) y opcionalmente su matriz. */
        fn: function crearRol(this: ClientPlugin, input: CrearRolInput): Promise<RolResumen> { return this.call<RolResumen>("crearRol", input); }
      },
    },
    editarRol: {
      method: "PUT",
      path: "%rol",
      security: "protected",
      zod: ZEditarRol,
      returns: "json",
      action: {
        /** PUT permisos/s/roles/{irol}: nombre, descripcion, etiqueta, nivel o baja del rol. */
        fn: function editarRol(this: ClientPlugin, irol: string, input: EditarRolInput): Promise<RolResumen> {
          return this.call<RolResumen>("editarRol", input, { irol });
        },
      },
    },
    borrarRol: {
      method: "DELETE",
      path: "$editarRol",
      security: "protected",
      returns: "json",
      action: {
        /** DELETE permisos/s/roles/{irol}: borra un rol de empresa (los de sistema no se borran). */
        fn: function borrarRol(this: ClientPlugin, irol: string): Promise<{ borrado: boolean }> {
          return this.call<{ borrado: boolean }>("borrarRol", undefined, { irol });
        },
      },
    },
    matriz: {
      method: "GET",
      path: "%rol/matriz",
      security: "protected",
      returns: "json",
      action: {
        /** GET permisos/s/roles/{irol}/matriz: la matriz del rol contra TODO el catalogo. */
        fn: function matriz(this: ClientPlugin, irol: string): Promise<MatrizRol> {
          return this.call<MatrizRol>("matriz", undefined, { irol });
        },
      },
    },
    ponerMatriz: {
      method: "PUT",
      path: "$matriz",
      security: "protected",
      zod: ZPonerMatriz,
      returns: "json",
      action: {
        /** PUT permisos/s/roles/{irol}/matriz: cambia celdas de la matriz (y devuelve la matriz final). */
        fn: function ponerMatriz(this: ClientPlugin, irol: string, input: PonerMatrizInput): Promise<MatrizRol> {
          return this.call<MatrizRol>("ponerMatriz", input, { irol });
        },
      },
    },
    acciones: {
      method: "GET",
      path: "@acciones#plural",
      security: "protected",
      returns: "json",
      action: {
        /** GET permisos/s/acciones: el catalogo completo de acciones del sistema. */
        fn: function acciones(this: ClientPlugin): Promise<AccionFila[]> { return this.call<AccionFila[]>("acciones"); }
      },
    },
    crearAccion: {
      method: "PUT",
      path: "$acciones",
      security: "protected",
      zod: ZAccionInput,
      returns: "json",
      action: {
        /** PUT permisos/s/acciones: alta/edicion de una accion del catalogo (sin desplegar). */
        fn: function crearAccion(this: ClientPlugin, input: AccionInput): Promise<AccionFila> { return this.call<AccionFila>("crearAccion", input); }
      },
    },
    rolesUsuario: {
      method: "GET",
      path: "@plural/usuarios/{iusuario}/roles",
      security: "protected",
      returns: "json",
      action: {
        /** GET permisos/s/usuarios/{iusuario}/roles: roles asignados al usuario en la empresa activa. */
        fn: function rolesUsuario(this: ClientPlugin, iusuario: string): Promise<UsuarioRolFila[]> {
          return this.call<UsuarioRolFila[]>("rolesUsuario", undefined, { iusuario });
        },
      },
    },
    asignarRoles: {
      method: "PUT",
      path: "$rolesUsuario",
      security: "protected",
      zod: ZAsignarRoles,
      returns: "json",
      action: {
        /** PUT permisos/s/usuarios/{iusuario}/roles: reemplaza los roles del usuario en la empresa activa. */
        fn: function asignarRoles(this: ClientPlugin, iusuario: string, input: AsignarRolesInput): Promise<{ roles: string[] }> {
          return this.call<{ roles: string[] }>("asignarRoles", input, { iusuario });
        },
      },
    },
  },
};
