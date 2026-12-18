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
 *   const permisos = createClient(permissionsPlugin, { baseUrl: "/api", headers: auth.headers });
 *   const { permisos: mapa } = await permisos.misPermisos();
 *   if (mapa["usuarios.rol"]) { ... },
 *
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular: https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/permisos.md
 */
import { list, nonNullable, pk } from "@Jeff-Aporta/DER/src/00-common/flags.ts";
import { BASE_HIDDEN } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import type { ClientPlugin, PluginDef } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import { ZActionInput, ZAssignRoles, ZCreateRole, ZEditarRole, ZPutMatriz } from "./schemas.ts";
import type { ActionRow, ActionInput, AssignRolesInput, CreateRoleInput, EditarRoleInput, MatrizRole, MisPermissions, PutMatrizInput, RoleSummary, UsuarioRoleRow } from "./schemas.ts";

export * from "./schemas.ts";
// La lógica pura vive en el catálogo (`fns/`, cuya entrada es `fns/index.ts`) y la consume el SERVER (`id-permissions/server.ts`): el cliente no la necesita.

/** JSON transversal de permisos: las cuatro tablas (sin CRUD publicado) y los paths `permisos/...`. */
export const permissionsPlugin: PluginDef = {
  name: "permisos",
  description: "Qué puede hacer cada quien: roles, catálogo de acciones y matriz rol por acción guardados en la base, con asignación de roles a usuarios por empresa y la puerta de permisos del router. El código solo comprueba acciones, nunca nombres de rol.",
  groups: {
    catalogo: { name: "Catálogo", description: "Los roles y las acciones que existen en la app (los declara el consumidor y se editan sin desplegar)." },
    asignacion: { name: "Matriz y asignaciones", description: "Lo que concede cada rol (matriz rol por acción) y a quién se le asignó cada rol en cada empresa." },
  },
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
      description: "Un rol, global (sin empresa) o propio de una empresa, con su nombre, etiqueta y nivel; el nivel ordena y limita quién puede editarlo, pero no concede permisos.",
      groups: ["catalogo"],
      ...BASE_HIDDEN,
      schema: {
        description: "Tabla `id_roles`: un rol por fila, global o de una empresa.",
        columns: {
          irol: { type: "string", pk, length: 160, listar: list, description: "Identificador del rol: la clave si es global (`root`) o `empresa:clave` si es de una empresa (`acme:supervisor`)." },
          iempresa: { type: "string", length: 40, listar: list, description: "Empresa dueña del rol; nulo significa rol global, que aplica en cualquier empresa." },
          grupo: { type: "string", length: 60, listar: list, description: "Grupo con que se agrupa el rol para mostrarlo." },
          clave: { type: "string", length: 60, nonNullable, listar: list, description: "Clave corta del rol dentro de su ámbito (por ejemplo `admin`)." },
          nombre: { type: "string", length: 120, nonNullable, listar: list, description: "Nombre legible del rol." },
          descripcion: { type: "text", description: "Texto que explica para qué sirve el rol." },
          etiqueta: { type: "string", length: 30, description: "Rótulo corto del rol para el badge de la interfaz." },
          nivel: { type: "int", default: 0, listar: list, description: "Número que ordena los roles y desempata el rol principal; nadie edita ni asigna un rol de nivel igual o superior al suyo. No concede permisos." },
          sistema: { type: "bool", default: false, listar: list, description: "Si el rol es de fábrica: no se borra, pero su matriz sí se edita." },
          bactivo: { type: "bool", default: true, listar: list, description: "Si el rol está activo; un rol dado de baja deja de contar." },
          fhcre: { type: "datetime", description: "Fecha y hora en que se creó el rol." },
        },
        relations: { permisos: { kind: "many", target: "permisos.rolaccion", on: { irol: "irol" } } },
      },
    },
    acciones: {
      name: "@name.accion",
      singular: "@singular/accion",
      plural: "@plural/acciones",
      table: "id_acciones",
      description: "Una acción del catálogo (por ejemplo `usuarios.rol`): lo único que el código comprueba para permitir o negar.",
      groups: ["catalogo"],
      ...BASE_HIDDEN,
      schema: {
        description: "Tabla `id_acciones`: el catálogo de acciones comprobables.",
        columns: {
          clave: { type: "string", pk, length: 120, listar: list, description: "Clave de la acción, con forma `modulo.accion` (por ejemplo `tiquetes.ver`); es la llave primaria." },
          grupo: { type: "string", length: 60, nonNullable, listar: list, description: "Grupo (módulo) al que pertenece la acción." },
          descripcion: { type: "string", length: 300, description: "Texto que explica qué permite la acción." },
          orden: { type: "int", default: 0, listar: list, description: "Posición con que se ordena la acción dentro de su grupo." },
          sistema: { type: "bool", default: false, listar: list, description: "Si la acción es de fábrica: no se borra." },
        },
      },
    },
    rolAccion: {
      name: "@name.rolaccion",
      singular: "@singular/celda",
      plural: "@plural/celdas",
      table: "id_matriz",
      description: "Una celda de la matriz: si un rol tiene permitida o no una acción del catálogo.",
      groups: ["asignacion"],
      ...BASE_HIDDEN,
      schema: {
        description: "Tabla `id_matriz`: una fila por par rol y acción, con si está permitido.",
        columns: {
          irol: { type: "string", pk, length: 160, listar: list, description: "Rol al que pertenece la celda." },
          clave: { type: "string", pk, length: 120, listar: list, description: "Acción del catálogo a la que se refiere la celda." },
          permitido: { type: "bool", default: false, listar: list, description: "Si el rol tiene concedida la acción; la celda explícita gana sobre el comodín `*` del mismo rol." },
        },
        relations: { rol: { kind: "one", target: "permisos.rol", on: { irol: "irol" } }, accion: { kind: "one", target: "permisos.accion", on: { clave: "clave" } } },
      },
    },
    usuariosRoles: {
      name: "@name.usuariorol",
      singular: "@singular/asignacion",
      plural: "@plural/asignaciones",
      table: "id_asignaciones",
      description: "La asignación de un rol a un usuario en una empresa, con su vigencia y si es el rol principal.",
      groups: ["asignacion"],
      ...BASE_HIDDEN,
      schema: {
        description: "Tabla `id_asignaciones`: una fila por usuario, empresa y rol asignado.",
        columns: {
          iusuario: { type: "string", pk, length: 120, listar: list, description: "Usuario al que se le asigna el rol." },
          iempresa: { type: "string", pk, length: 40, listar: list, description: "Empresa en la que vale la asignación (la global se escribe `*`)." },
          irol: { type: "string", pk, length: 160, listar: list, description: "Rol asignado." },
          fhcre: { type: "datetime", listar: list, description: "Fecha y hora en que se creó la asignación." },
          fhasigno: { type: "datetime", description: "Fecha y hora en que se asignó el rol al usuario." },
          finicial: { type: "datetime", description: "Inicio de la vigencia de la asignación." },
          ffinal: { type: "datetime", description: "Fin de la vigencia de la asignación." },
          bprincipal: { type: "bool", default: false, listar: list, description: "Si es el rol principal del usuario en esa empresa." },
        },
        relations: { rol: { kind: "one", target: "permisos.rol", on: { irol: "irol" } } },
      },
    },
  },
  irregularPaths: {
    mios: {
      description: "Devuelve el rol de la sesión y el mapa completo acción a permitido, que es lo que pinta el front.",
      method: "GET",
      path: "@plural/mios",
      security: "protected",
      returns: "json",
      action: {
        /** GET permisos/s/mios: el rol de la sesion y el mapa COMPLETO accion -> permitido (para el front). */
        fn: function mios(this: ClientPlugin): Promise<MisPermissions> { return this.call<MisPermissions>("mios"); },
        nombre: "misPermisos",
      },
    },
    puede: {
      description: "Responde si la sesión tiene permitida la acción indicada en `clave` en la empresa activa.",
      method: "GET",
      path: "@plural/puede",
      security: "protected",
      returns: "json",
      action: {
        /** GET permisos/s/puede?clave=usuarios.rol: decision para la sesion en la empresa activa. */
        fn: function puede(this: ClientPlugin, key: string): Promise<{ permitido: boolean }> {
          // el GET manda el cuerpo como query: `GET permisos/s/puede?clave=usuarios.rol`
          return this.call<{ permitido: boolean }>("puede", { clave: key });
        },
      },
    },
    roles: {
      description: "Lista el catálogo de roles visibles: los globales y los de la empresa activa.",
      method: "GET",
      path: "@roles#plural",
      security: "protected",
      returns: "json",
      action: {
        /** GET permisos/s/roles: catalogo de roles (globales + los de la empresa activa). */
        fn: function roles(this: ClientPlugin): Promise<RoleSummary[]> { return this.call<RoleSummary[]>("roles"); }
      },
    },
    createRole: {
      description: "Crea un rol nuevo, de la empresa activa o global, y opcionalmente su matriz de acciones.",
      method: "POST",
      path: "$roles",
      security: "protected",
      zod: ZCreateRole,
      returns: "json",
      action: {
        /** POST permisos/s/roles: crea un rol nuevo (de la empresa activa o global) y opcionalmente su matriz. */
        fn: function createRole(this: ClientPlugin, input: CreateRoleInput): Promise<RoleSummary> { return this.call<RoleSummary>("createRole", input); }
      },
    },
    editarRol: {
      description: "Cambia el nombre, la descripción, la etiqueta, el nivel o la baja de un rol.",
      method: "PUT",
      path: "%rol",
      security: "protected",
      zod: ZEditarRole,
      returns: "json",
      action: {
        /** PUT permisos/s/roles/{irol}: nombre, descripcion, etiqueta, nivel o baja del rol. */
        fn: function editarRol(this: ClientPlugin, irol: string, input: EditarRoleInput): Promise<RoleSummary> {
          return this.call<RoleSummary>("editarRol", input, { irol });
        },
      },
    },
    borrarRol: {
      description: "Borra un rol de empresa; los roles de sistema no se pueden borrar.",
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
      description: "Devuelve la matriz de un rol contra todo el catálogo de acciones.",
      method: "GET",
      path: "%rol/matriz",
      security: "protected",
      returns: "json",
      action: {
        /** GET permisos/s/roles/{irol}/matriz: la matriz del rol contra TODO el catalogo. */
        fn: function matriz(this: ClientPlugin, irol: string): Promise<MatrizRole> {
          return this.call<MatrizRole>("matriz", undefined, { irol });
        },
      },
    },
    ponerMatriz: {
      description: "Cambia celdas de la matriz de un rol y devuelve la matriz resultante.",
      method: "PUT",
      path: "$matriz",
      security: "protected",
      zod: ZPutMatriz,
      returns: "json",
      action: {
        /** PUT permisos/s/roles/{irol}/matriz: cambia celdas de la matriz (y devuelve la matriz final). */
        fn: function ponerMatriz(this: ClientPlugin, irol: string, input: PutMatrizInput): Promise<MatrizRole> {
          return this.call<MatrizRole>("ponerMatriz", input, { irol });
        },
      },
    },
    acciones: {
      description: "Lista el catálogo completo de acciones del sistema.",
      method: "GET",
      path: "@acciones#plural",
      security: "protected",
      returns: "json",
      action: {
        /** GET permisos/s/acciones: el catalogo completo de acciones del sistema. */
        fn: function acciones(this: ClientPlugin): Promise<ActionRow[]> { return this.call<ActionRow[]>("acciones"); }
      },
    },
    createAction: {
      description: "Da de alta o edita una acción del catálogo sin necesidad de desplegar.",
      method: "PUT",
      path: "$acciones",
      security: "protected",
      zod: ZActionInput,
      returns: "json",
      action: {
        /** PUT permisos/s/acciones: alta/edicion de una accion del catalogo (sin desplegar). */
        fn: function createAction(this: ClientPlugin, input: ActionInput): Promise<ActionRow> { return this.call<ActionRow>("createAction", input); }
      },
    },
    rolesUsuario: {
      description: "Lista los roles asignados a un usuario en la empresa activa.",
      method: "GET",
      path: "@plural/usuarios/{iusuario}/roles",
      security: "protected",
      returns: "json",
      action: {
        /** GET permisos/s/usuarios/{iusuario}/roles: roles asignados al usuario en la empresa activa. */
        fn: function rolesUsuario(this: ClientPlugin, iusuario: string): Promise<UsuarioRoleRow[]> {
          return this.call<UsuarioRoleRow[]>("rolesUsuario", undefined, { iusuario });
        },
      },
    },
    asignarRoles: {
      description: "Reemplaza los roles de un usuario en la empresa activa por los indicados.",
      method: "PUT",
      path: "$rolesUsuario",
      security: "protected",
      zod: ZAssignRoles,
      returns: "json",
      action: {
        /** PUT permisos/s/usuarios/{iusuario}/roles: reemplaza los roles del usuario en la empresa activa. */
        fn: function asignarRoles(this: ClientPlugin, iusuario: string, input: AssignRolesInput): Promise<{ roles: string[] }> {
          return this.call<{ roles: string[] }>("asignarRoles", input, { iusuario });
        },
      },
    },
  },
};

/* Alias de compatibilidad (migración de idioma, 11-dic-2026): el nombre viejo sigue funcionando para
   los consumidores que aún lo usan. Se retira en la Ola 6 del plan de idioma. */
/** @deprecated Renombrado a `permissionsPlugin` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const permisosPlugin = permissionsPlugin;
