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
 *   if (mapa["usuarios.rol"]) { ... }
 *
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular: https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/permisos.md
 */
import { listar, nonNullable, pk, security } from "@Jeff-Aporta/DER/src/00-common/banderas.ts";
import type { ClientPlugin, PluginDef } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import { type AccionFila, type AccionInput, type AsignarRolesInput, type CrearRolInput, type EditarRolInput, type MatrizRol, type MisPermisos, type PonerMatrizInput, type RolResumen, type UsuarioRolFila, ZAccionInput, ZAsignarRoles, ZCrearRol, ZEditarRol, ZPonerMatriz } from "@Jeff-Aporta/DER/src/03-plugins/02-identidad/id-permisos/schemas.ts";

export * from "@Jeff-Aporta/DER/src/03-plugins/02-identidad/id-permisos/schemas.ts";
// La lógica pura vive en `lu.ts` y la consume el SERVER (`id-permisos/server.ts`): el cliente no la necesita.

/** La puerta de las entidades de permisos: no se publican por CRUD (el plugin las sirve por sus rutas). */
const base = { exposed: false, administrable: false, security } as const;

/** JSON transversal de permisos: las cuatro tablas (sin CRUD publicado) y los paths `permisos/...`. */
export const permisosPlugin: PluginDef = {
  name: "permisos",
  singular: "permisos",
  plural: "permisos",
  // @rol -> permisos/roles/{irol} (la ruta de un rol, con su llave)
  alias: { rol: "@plural/roles/{irol}" },
  mcp: { entidades: ["roles", "acciones", "rolAccion", "usuariosRoles"], acciones: ["listar", "ver"], procedimientos: ["mios", "puede", "roles", "crearRol", "editarRol", "borrarRol", "matriz", "ponerMatriz", "acciones", "crearAccion", "rolesUsuario", "asignarRoles"] },
  entities: {
    roles: {
      name: "@name.rol",
      singular: "@singular/rol",
      plural: "@plural/roles",
      table: "id_roles",
      ...base,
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
      ...base,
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
      ...base,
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
      ...base,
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
      path: "permisos/mios",
      security: "protected",
      returns: "json",
      ops: {
        /** GET permisos/mios: el rol de la sesion y el mapa COMPLETO accion -> permitido (para el front). */
        misPermisos(this: ClientPlugin): Promise<MisPermisos> {
          return this.call<MisPermisos>("mios");
        },
      },
    },
    puede: {
      method: "GET",
      path: "permisos/puede",
      security: "protected",
      returns: "json",
      ops: {
        /** GET permisos/puede?clave=usuarios.rol: decision para la sesion en la empresa activa. */
        puede(this: ClientPlugin, clave: string): Promise<{ permitido: boolean }> {
          // el GET manda el cuerpo como query: `GET permisos/puede?clave=usuarios.rol`
          return this.call<{ permitido: boolean }>("puede", { clave });
        },
      },
    },
    roles: {
      method: "GET",
      path: "permisos/roles",
      security: "protected",
      returns: "json",
      ops: {
        /** GET permisos/roles: catalogo de roles (globales + los de la empresa activa). */
        roles(this: ClientPlugin): Promise<RolResumen[]> {
          return this.call<RolResumen[]>("roles");
        },
      },
    },
    crearRol: {
      method: "POST",
      path: "permisos/roles",
      security: "protected",
      zod: ZCrearRol,
      returns: "json",
      ops: {
        /** POST permisos/roles: crea un rol nuevo (de la empresa activa o global) y opcionalmente su matriz. */
        crearRol(this: ClientPlugin, input: CrearRolInput): Promise<RolResumen> {
          return this.call<RolResumen>("crearRol", input);
        },
      },
    },
    editarRol: {
      method: "PUT",
      path: "@rol",
      security: "protected",
      zod: ZEditarRol,
      returns: "json",
      ops: {
        /** PUT permisos/roles/{irol}: nombre, descripcion, etiqueta, nivel o baja del rol. */
        editarRol(this: ClientPlugin, irol: string, input: EditarRolInput): Promise<RolResumen> {
          return this.call<RolResumen>("editarRol", input, { irol });
        },
      },
    },
    borrarRol: {
      method: "DELETE",
      path: "@rol",
      security: "protected",
      returns: "json",
      ops: {
        /** DELETE permisos/roles/{irol}: borra un rol de empresa (los de sistema no se borran). */
        borrarRol(this: ClientPlugin, irol: string): Promise<{ borrado: boolean }> {
          return this.call<{ borrado: boolean }>("borrarRol", undefined, { irol });
        },
      },
    },
    matriz: {
      method: "GET",
      path: "@rol/matriz",
      security: "protected",
      returns: "json",
      ops: {
        /** GET permisos/roles/{irol}/matriz: la matriz del rol contra TODO el catalogo. */
        matriz(this: ClientPlugin, irol: string): Promise<MatrizRol> {
          return this.call<MatrizRol>("matriz", undefined, { irol });
        },
      },
    },
    ponerMatriz: {
      method: "PUT",
      path: "@rol/matriz",
      security: "protected",
      zod: ZPonerMatriz,
      returns: "json",
      ops: {
        /** PUT permisos/roles/{irol}/matriz: cambia celdas de la matriz (y devuelve la matriz final). */
        ponerMatriz(this: ClientPlugin, irol: string, input: PonerMatrizInput): Promise<MatrizRol> {
          return this.call<MatrizRol>("ponerMatriz", input, { irol });
        },
      },
    },
    acciones: {
      method: "GET",
      path: "permisos/acciones",
      security: "protected",
      returns: "json",
      ops: {
        /** GET permisos/acciones: el catalogo completo de acciones del sistema. */
        acciones(this: ClientPlugin): Promise<AccionFila[]> {
          return this.call<AccionFila[]>("acciones");
        },
      },
    },
    crearAccion: {
      method: "PUT",
      path: "permisos/acciones",
      security: "protected",
      zod: ZAccionInput,
      returns: "json",
      ops: {
        /** PUT permisos/acciones: alta/edicion de una accion del catalogo (sin desplegar). */
        crearAccion(this: ClientPlugin, input: AccionInput): Promise<AccionFila> {
          return this.call<AccionFila>("crearAccion", input);
        },
      },
    },
    rolesUsuario: {
      method: "GET",
      path: "permisos/usuarios/{iusuario}/roles",
      security: "protected",
      returns: "json",
      ops: {
        /** GET permisos/usuarios/{iusuario}/roles: roles asignados al usuario en la empresa activa. */
        rolesUsuario(this: ClientPlugin, iusuario: string): Promise<UsuarioRolFila[]> {
          return this.call<UsuarioRolFila[]>("rolesUsuario", undefined, { iusuario });
        },
      },
    },
    asignarRoles: {
      method: "PUT",
      path: "permisos/usuarios/{iusuario}/roles",
      security: "protected",
      zod: ZAsignarRoles,
      returns: "json",
      ops: {
        /** PUT permisos/usuarios/{iusuario}/roles: reemplaza los roles del usuario en la empresa activa. */
        asignarRoles(this: ClientPlugin, iusuario: string, input: AsignarRolesInput): Promise<{ roles: string[] }> {
          return this.call<{ roles: string[] }>("asignarRoles", input, { iusuario });
        },
      },
    },
  },
};
