/**
 * schemas.ts (plugin de permisos RBAC) — tipos (uno por linea) y contratos Zod compartidos por client y server.
 *
 * El modelo vive EN LA BASE: `id_roles`, `id_acciones` (el catalogo), `id_matriz` (la matriz rol x accion) e
 * `id_asignaciones` (quien tiene que rol, en que empresa y hasta cuando). El codigo no conoce claves de rol:
 * solo comprueba ACCIONES (`usuarios.rol`, `tiquetes.ver`…). Un rol nuevo se crea por API/base y funciona sin desplegar.
 *
 * Este es EL plugin de permisos de DER: tambien es la PUERTA del registro (`security.permissions`), asi que
 * el servidor decide con la misma matriz que la que ven los front (nada de dos sistemas de permisos).
 *
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular: https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/permisos.md
 */
import { z } from "zod";

import type { FilaAutor, FilaCreada, FilaEmpresa, McpPluginDef, RenombreTabla, ZodOf } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";

/** Sentinela de empresa para roles y asignaciones GLOBALES (aplican en cualquier empresa). */
export const EMPRESA_GLOBAL = "*";

/** Comodin de la matriz: permiso para TODAS las acciones del catalogo (la celda explicita gana). */
export const COMODIN = "*";

/** Motivo de la decisión cuando la petición no trae sesión. */
export const MOTIVO_SIN_SESION = "Sin sesion";
/** Motivo del rechazo cuando el rol es de otra empresa. */
export const MOTIVO_ROL_DE_OTRA_EMPRESA = "Ese rol es de otra empresa";

/** Cabecera por defecto con la empresa activa. */
export const CABECERA_EMPRESA_PERMISOS = "x-empresa";

/**
 * El nombre de la CAPACIDAD que ofrece este plugin: `permisos.quienes`. Otro plugin la pide por el nombre (sin
 * importar este) y con ella sabe QUIEN puede una acción y se entera cuando cambia lo que se puede hacer.
 */
export const NOMBRE_CAPACIDAD_PERMISOS = "permisos.quienes";

/** Cuánto vive la memoria de «quién puede qué» sin volver a preguntarle a la base (ms). */
export const TTL_MEMORIA_PERMISOS = 2000;

/** Una entrada de la memoria: las personas que pueden una acción en una empresa, con el momento en que se calculó. */
export type EntradaMemoria = { personas: string[]; cuando: number };

/** Una asignación con lo mínimo para saber si está vigente (las fechas vacías no acotan nada). */
export type AsignacionVigencia = { finicial: string | Date | null; ffinal: string | Date | null };

/** Una asignación con su persona y su vigencia (la que lee la consulta de «quién puede qué»). */
export type AsignacionPersona = AsignacionVigencia & { iusuario: string };

/** Las opciones de `quienesPueden`: la empresa (y el registro, que usa el canal en vivo para filtrar por fila). */
export type QuienesPuedenOpts = { empresa?: string | null; registro?: string | null };

/** El suceso que se emite cuando cambia lo que se puede hacer (lo consume el canal en vivo: `permisos`). */
export type SucesoPermisos = { tipo: "permisos"; empresa: string; iusuario: string | null };

/** Quien escucha los sucesos de permisos (para repidir lo que puede hacer, sin sondeos). */
export type EscuchaPermisos = (suceso: SucesoPermisos) => void;

/** La capacidad `permisos.quienes`: quién puede una acción en una empresa, y el aviso de que algo cambió. */
export type ProveedorPermisos = { quienesPueden(accion: string, opts?: QuienesPuedenOpts): Promise<string[]>; alCambiar(fn: EscuchaPermisos): () => void };

/** La app DECLARA quien está de baja (opcional): los ids de las personas que ya no cuentan en esa empresa. */
export type PeticionBajas = (empresa: string) => Promise<readonly string[] | null | undefined>;

/** La app que deriva el rol de su propia tabla DECLARA las personas de cada rol (opcional). */
export type PeticionPersonasPorRol = (claveRol: string, empresa: string) => Promise<readonly string[] | null | undefined>;

/** Una accion del catalogo: la clave es lo que el codigo comprueba (`usuarios.rol`). */
export type AccionFila = { clave: string; grupo: string; descripcion: string | null; orden: number; sistema: boolean };

/** Un rol guardado: de sistema (semilla, no se borra) o de empresa (editable/borrable). */
export type RolFila = FilaCreada & { irol: string; iempresa: string | null; grupo: string | null; clave: string; nombre: string; descripcion: string | null; etiqueta: string | null; nivel: number; sistema: boolean; bactivo: boolean };

/** Una celda de la matriz: (rol, accion) -> permitido. */
export type PermisoRolFila = { irol: string; clave: string; permitido: boolean };

/** Asignacion de un rol a un usuario en una empresa (sentinela global = `*`). */
export type UsuarioRolFila = FilaCreada & FilaEmpresa & FilaAutor & { irol: string; fhasigno: string | null; finicial: string | null; ffinal: string | null; bprincipal: boolean };

/** Rol tal como lo ve el front (sin columnas internas). */
export type RolResumen = { irol: string; iempresa: string | null; grupo: string | null; clave: string; nombre: string; descripcion: string | null; etiqueta: string | null; nivel: number; sistema: boolean };

/** Una celda de la matriz ya unida con el catalogo (para pintar la pantalla de roles). */
export type CeldaMatriz = { clave: string; grupo: string; descripcion: string | null; orden: number; permitido: boolean };

/** La matriz de un rol: el rol y todas las acciones del catalogo con su valor. */
export type MatrizRol = { rol: RolResumen; acciones: CeldaMatriz[] };

/** Lo que devuelve `GET permisos/s/mios`: el rol de la sesion y el mapa COMPLETO accion -> permitido. */
export type MisPermisos = FilaEmpresa & FilaAutor & { rol: RolResumen | null; roles: RolResumen[]; permisos: Record<string, boolean>; permitidas: string[] };

/** Cuerpo de `POST permisos/s/roles`. `permisos` siembra la matriz del rol nuevo. */
export type CrearRolInput = { clave: string; nombre: string; iempresa?: string | null; descripcion?: string | null; etiqueta?: string | null; nivel?: number; permisos?: string[]};

/** Cuerpo de `PUT permisos/s/roles/{irol}` (todo opcional). `sistema` no se puede cambiar. */
export type EditarRolInput = { nombre?: string; descripcion?: string | null; etiqueta?: string | null; nivel?: number; bactivo?: boolean};

/** Cuerpo de `PUT permisos/s/roles/{irol}/matriz`. `reemplazar` = deja en false las acciones que no vengan. */
export type PonerMatrizInput = { acciones: { clave: string; permitido: boolean }[]; reemplazar?: boolean};

/** Cuerpo de `PUT permisos/s/usuarios/{iusuario}/roles`: los roles del usuario EN ESA empresa. */
export type AsignarRolesInput = { iempresa?: string | null; roles: string[] };

/** Cuerpo de `PUT permisos/s/acciones`: alta/edicion de una accion del catalogo. */
export type AccionInput = { clave: string; grupo: string; descripcion?: string | null; orden?: number};

/** Resultado de una decision de permiso con su motivo (para logs y pruebas). */
export type DecisionPermiso = { permitido: boolean; motivo: string };

/**
 * Configuracion del plugin. `acciones` y `roles` son la SIEMBRA que declara el CONSUMIDOR: DER no trae ningun
 * rol ni ninguna accion quemados (el catalogo y los roles son dato de la app, no de la libreria).
 */
export type PermisosConfig = { cabeceraEmpresa?: string; empresaGlobal?: string; acciones?: readonly AccionSemilla[]; roles?: readonly RolSemilla[]; accionesExtra?: AccionInput[]; asignaciones?: AsignacionSemilla[]; aliases?: Record<string, string>; denyByDefault?: boolean; admins?: string[]; rolAdmin?: string};

/** Configuracion con los defaults aplicados. */
export type PermisosResolved = { cabeceraEmpresa: string; empresaGlobal: string; acciones: readonly AccionSemilla[]; roles: readonly RolSemilla[]; accionesExtra: AccionInput[]; aliases: Record<string, string>; denyByDefault: boolean; admins: string[]; rolAdmin?: string };

/** Asignacion de roles sembrada por el consumidor (para arrancar con usuarios ya repartidos). */
export type AsignacionSemilla = FilaAutor & { iempresa?: string | null; roles: string[] };

/** Verbos del plugin armado (server): lo que usan los consumidores desde codigo y los handlers. */
export type VerbosPermisos = { puede(usuario: string | null | undefined, empresa: string | null | undefined, clave: string): Promise<boolean>; exigir(usuario: string | null | undefined, empresa: string | null | undefined, clave: string): Promise<void>; permisosDe(usuario: string, empresa: string): Promise<Record<string, boolean>>; rolesDe(usuario: string, empresa: string): Promise<RolResumen[]>; misPermisos(usuario: string, empresa: string): Promise<MisPermisos>; catalogo(): Promise<AccionFila[]>; roles(empresa?: string | null): Promise<RolResumen[]>; matriz(irol: string): Promise<MatrizRol>; crearRol(actor: string, empresa: string, input: CrearRolInput): Promise<RolResumen>; editarRol(actor: string, empresa: string, irol: string, input: EditarRolInput): Promise<RolResumen>; borrarRol(actor: string, empresa: string, irol: string): Promise<{ borrado: boolean }>; ponerMatriz(actor: string, empresa: string, irol: string, input: PonerMatrizInput): Promise<MatrizRol>; crearAccion(actor: string, empresa: string, input: AccionInput): Promise<AccionFila>; rolesUsuario(iusuario: string, empresa: string): Promise<UsuarioRolFila[]>; asignarRoles(actor: string, empresa: string, iusuario: string, input: AsignarRolesInput): Promise<{ roles: string[] }>; quitarRol(actor: string, empresa: string, iusuario: string, irol: string): Promise<{ roles: string[] }>; ponerRoles(iusuario: string, empresa: string, claves: string[]): Promise<void>; exigirPermiso(ctx: unknown, clave: string, empresa?: string | null): Promise<void>; tienePermiso(ctx: unknown, clave: string, empresa?: string | null): Promise<boolean>; quienesPueden(accion: string, opts?: QuienesPuedenOpts): Promise<string[]>; invalidarPermisos(): void };

/** Celdas de la matriz de un rol: el mapa accion -> permitido (admite la fila comodin `*`). */
export type CeldasRol = { irol: string; celdas: ReadonlyMap<string, boolean> };

/** Lo que puede hacer el actor sobre los roles: su nivel, si tiene el comodin y si edita permisos. */
export type NivelActor = { nivel: number; comodin: boolean; editaPermisos: boolean };

/** Una accion de la semilla del catalogo. */
export type AccionSemilla = { clave: string; grupo: string; descripcion: string };

/** Un rol de la semilla, con la lista de acciones permitidas ("*" = todo el catalogo). */
export type RolSemilla = { clave: string; nombre: string; descripcion: string; etiqueta: string; nivel: number; grupo?: string; permisos: "*" | string[] };

const texto = (max: number) => z.string().trim().min(1).max(max);
/** Clave de accion: `grupo.accion` en minusculas, con puntos y guiones. */
export const ZClaveAccion = z.string().trim().regex(/^[a-z][a-z0-9_-]*(\.[a-z0-9_-]+)+$/, "La accion debe ser grupo.accion (minusculas, puntos y guiones)");
/** Clave de rol: minusculas, digitos, guiones y guion bajo. */
export const ZClaveRol = z.string().trim().regex(/^[a-z0-9][a-z0-9_-]{1,59}$/, "La clave del rol va en minusculas (letras, digitos, - y _)");

/** Zod del alta de un rol. */
export const ZCrearRol: ZodOf<CrearRolInput> = z.strictObject({ clave: ZClaveRol, nombre: texto(120), iempresa: z.string().trim().max(40).nullish(), descripcion: z.string().max(1000).nullish(), etiqueta: z.string().trim().max(30).nullish(), nivel: z.number().int().min(0).max(1000).optional(), permisos: z.array(ZClaveAccion).max(1000).optional() });

/** Zod de la edicion de un rol. */
export const ZEditarRol: ZodOf<EditarRolInput> = z.strictObject({ nombre: texto(120).optional(), descripcion: z.string().max(1000).nullish(), etiqueta: z.string().trim().max(30).nullish(), nivel: z.number().int().min(0).max(1000).optional(), bactivo: z.boolean().optional() });

/** Zod de la matriz de un rol. */
export const ZPonerMatriz: ZodOf<PonerMatrizInput> = z.strictObject({ acciones: z.array(z.strictObject({ clave: ZClaveAccion, permitido: z.boolean() })).max(2000), reemplazar: z.boolean().optional() });

/** Zod de la asignacion de roles. */
export const ZAsignarRoles: ZodOf<AsignarRolesInput> = z.strictObject({ iempresa: z.string().trim().max(40).nullish(), roles: z.array(z.union([ZClaveRol, z.string().trim().min(1).max(120)])).max(50) });

/** Zod del alta/edicion de una accion del catalogo. */
export const ZAccionInput: ZodOf<AccionInput> = z.strictObject({ clave: ZClaveAccion, grupo: z.string().trim().regex(/^[a-z][a-z0-9_-]*$/, "El grupo va en minusculas").max(60), descripcion: z.string().max(300).nullish(), orden: z.number().int().min(0).max(10000).optional() });

/** Zod de las opciones de `quienesPueden` (la empresa y, si hace falta, el registro). */
export const ZQuienesPuedenOpts: ZodOf<QuienesPuedenOpts> = z.strictObject({ empresa: z.string().trim().max(40).nullish(), registro: z.string().trim().max(160).nullish() });

/** Zod de una accion de la semilla que declara el consumidor. */
export const ZAccionSemilla: ZodOf<AccionSemilla> = z.strictObject({ clave: ZClaveAccion, grupo: z.string().trim().regex(/^[a-z][a-z0-9_-]*$/, "El grupo va en minusculas").max(60), descripcion: z.string().trim().min(1).max(300) });

/** Zod de un rol de la semilla que declara el consumidor (`"*"` = todo el catalogo). */
export const ZRolSemilla: ZodOf<RolSemilla> = z.strictObject({ clave: ZClaveRol, nombre: texto(120), descripcion: z.string().trim().min(1).max(1000), etiqueta: texto(30), nivel: z.number().int().min(0).max(1000), grupo: z.string().trim().min(1).max(60).optional(), permisos: z.union([z.literal("*"), z.array(ZClaveAccion).max(1000)]) });

/** Zod de la configuracion del plugin. */
export const ZAsignacionSemilla: ZodOf<AsignacionSemilla> = z.strictObject({ iusuario: z.string().trim().min(1).max(120), iempresa: z.string().trim().max(40).nullish(), roles: z.array(z.string().trim().min(1).max(160)).max(50) });
/** Zod de la configuracion del plugin. */
/**
 * Zod de la configuracion del plugin.
 *
 * Sin anotacion `ZodOf<PermisosConfig>`: esa config anida schemas (acciones, roles, accionesExtra, asignaciones) y
 * `ZodOf` solo ensancha el primer nivel; para que casara habria que reescribir los tipos anidados (y el detector
 * `undefined-opcional` prohibe el `| undefined` que lleva la salida de Zod). El tipo sale del Zod, que ya lo declara.
 */
export const ZPermisosConfig = z.strictObject({ cabeceraEmpresa: z.string().trim().min(1).max(60).optional(), empresaGlobal: z.string().trim().min(1).max(10).optional(), acciones: z.array(ZAccionSemilla).max(2000).optional(), roles: z.array(ZRolSemilla).max(500).optional(), accionesExtra: z.array(ZAccionInput).max(500).optional(), asignaciones: z.array(ZAsignacionSemilla).max(5000).optional(), aliases: z.record(z.string(), z.string().trim().min(1).max(120)).optional(), denyByDefault: z.boolean().optional(), admins: z.array(z.string().trim().min(1).max(120)).max(500).optional(), rolAdmin: z.string().trim().min(1).max(60).optional() });

/** Lo que el plugin publica por MCP (lo declara su `server.ts`): lo que el modelo puede listar y llamar. */
export const MCP_PERMISOS: McpPluginDef = {
  entidades: ["roles", "acciones", "rolAccion", "usuariosRoles"],
  acciones: ["listar", "ver"],
  procedimientos: ["mios", "puede", "roles", "crearRol", "editarRol", "borrarRol", "matriz", "ponerMatriz", "acciones", "crearAccion", "rolesUsuario", "asignarRoles"],
  descripciones: {
    mios: "El rol de la sesion y el mapa completo accion -> permitido.",
    puede: "Si la sesion puede una accion concreta.",
    roles: "Los roles del ambito (con su etiqueta y su nivel).",
    crearRol: "Crea un rol (de empresa o global) y, si se pide, su matriz.",
    editarRol: "Cambia el nombre, la descripcion, la etiqueta, el nivel o la baja de un rol.",
    borrarRol: "Borra un rol de empresa (los de sistema no se borran).",
    matriz: "La matriz del rol contra todo el catalogo de acciones.",
    ponerMatriz: "Cambia celdas de la matriz de un rol y devuelve la matriz final.",
    acciones: "El catalogo de acciones del sistema.",
    crearAccion: "Da de alta o edita una accion del catalogo.",
    rolesUsuario: "Los roles asignados a un usuario en la empresa activa.",
    asignarRoles: "Reemplaza los roles de un usuario en la empresa activa.",
  },
  fichas: {
    crearRol: { resumen: "Crear el rol {nombre}" },
    editarRol: { resumen: "Cambiar el rol {irol}", delicada: true },
    borrarRol: { resumen: "Borrar el rol {irol}: quien lo tenga pierde sus permisos", delicada: true, objetivo: "$matriz" },
    ponerMatriz: { resumen: "Cambiar los permisos del rol {irol}: {acciones}", delicada: true, objetivo: "$matriz" },
    crearAccion: { resumen: "Dar de alta o cambiar la acción {clave}" },
    asignarRoles: { resumen: "Dejar al usuario {iusuario} solo con los roles {roles}", delicada: true, objetivo: "$rolesUsuario" },
  },
};

/** Los renombres de las tablas de este plugin (los nombres viejos): los aplica el router al sembrar (idempotentes). */
export const RENOMBRES_PERMISOS: readonly RenombreTabla[] = [
  { de: "rbac_roles", a: "id_roles" },
  { de: "rbac_acciones", a: "id_acciones" },
  { de: "rbac_matriz", a: "id_matriz" },
  { de: "rbac_usuarios_roles", a: "id_asignaciones" },
];
