/**
 * consultas.ts (plugin de permisos RBAC) — el catálogo de LECTURA del server: quién es el usuario, qué empresa está
 * activa, qué roles tiene, qué permisos dan y cómo se ve el catálogo de acciones. Sin estado: recibe el plugin
 * armado y devuelve datos; el `server.ts` sólo cablea.
 *
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/permisos.md
 */
import { HttpError, ValidationError } from "@Jeff-Aporta/DER/src/00-common/base.ts";
import type { AuthDecision, PermissionContext, SessionInfo } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import type { ServerCtx, ServerPlugin } from "@Jeff-Aporta/DER/src/02-controllers/server/schemas.ts";
import { ctrl, filas, porPk, servicioDe } from "@Jeff-Aporta/DER/src/03-plugins/00-common/index.ts";
import { sql } from "kysely";
import { CABECERA_EMPRESA_PERMISOS, COMODIN, EMPRESA_GLOBAL, MOTIVO_SIN_SESION, TTL_MEMORIA_PERMISOS } from "../schemas.ts";
import type { AccionFila, AsignacionPersona, DecisionPermiso, EscuchaPermisos, MatrizRol, NivelActor, PermisoRolFila, PermisosConfig, PermisosResolved, PeticionBajas, PeticionPersonasPorRol, ProveedorPermisos, QuienesPuedenOpts, RolFila, RolResumen, UsuarioRolFila } from "../schemas.ts";
import { aplicaEnEmpresa, celdasDeMatriz, claveDeAccion, decisionFueraDeCatalogo, normalizarAmbito, permisosEfectivos, resumenDe, rolesVigentes, vigente } from "./index.ts";
import { emitirSuceso, invalidaMemoria, memoriaDe, suscribirSucesos } from "./memoria.ts";

/** Configuracion con los defaults aplicados. */
export function cfg(p: ServerPlugin): PermisosResolved {
  const c = p.cfg as PermisosConfig;
  return { cabeceraEmpresa: c.cabeceraEmpresa ?? CABECERA_EMPRESA_PERMISOS, empresaGlobal: c.empresaGlobal ?? EMPRESA_GLOBAL, acciones: c.acciones ?? [], roles: c.roles ?? [], accionesExtra: c.accionesExtra ?? [], aliases: c.aliases ?? {}, denyByDefault: c.denyByDefault === true, admins: c.admins ?? [], ...(c.rolAdmin === undefined ? {} : { rolAdmin: c.rolAdmin }) };
}

/** Id del usuario de la sesion (el router lo deja en `ctx.state.session` y `ctx.session`). */
export function usuarioDe(ctx: Partial<ServerCtx>): string {
  const s = (ctx.session ?? ctx.state?.["session"]) as SessionInfo | null | undefined;
  const id = s?.id ?? ctx.state?.["iusuario"];
  return id == null ? "" : String(id);
}

/** Empresa activa: la que resuelve el consumidor (`services.contexto`) o la cabecera; vacia = global. */
export async function empresaDe(p: ServerPlugin, ctx: Partial<ServerCtx>, explicita?: string | null): Promise<string> {
  const { cabeceraEmpresa, empresaGlobal } = cfg(p);
  const directa = String(explicita ?? "").trim();
  if (directa) return normalizarAmbito(directa, empresaGlobal);
  const svc = p.services?.["contexto"] as ((req: Request, sesion: SessionInfo | null) => Promise<{ iempresa?: string | null }>) | undefined;
  if (svc && ctx.request) {
    const r = await svc(ctx.request, (ctx.session ?? ctx.state?.["session"]) as SessionInfo | null);
    if (r && r.iempresa) return normalizarAmbito(r.iempresa, empresaGlobal);
  }
  const cabecera = ctx.request?.headers?.get(cabeceraEmpresa) ?? null;
  return normalizarAmbito(cabecera, empresaGlobal);
}

/** Todas las acciones del catalogo, en orden de pantalla. */
export async function catalogo(p: ServerPlugin): Promise<AccionFila[]> {
  const acciones = await filas<AccionFila>(p, "acciones", { orderBy: ["orden", "clave"], pageSize: 1000 });
  return acciones;
}

/** Claves del catalogo (para expandir el comodin `*`). */
export async function clavesCatalogo(p: ServerPlugin): Promise<string[]> { return (await catalogo(p)).map((a) => a.clave); }

/** Roles del usuario que aplican en la empresa (asignados a esa empresa o globales). */
export async function rolesDeUsuario(p: ServerPlugin, usuario: string, empresa: string): Promise<RolResumen[]> {
  const { empresaGlobal } = cfg(p);
  if (!usuario) return [];
  const ahoraMs = Date.now();
  const asignados = (await filas<UsuarioRolFila>(p, "usuariosRoles", { where: { iusuario: usuario, iempresa: [empresa, empresaGlobal] }, pageSize: 1000 })).filter((a) => vigente(a, ahoraMs));
  let iroles = [...new Set(asignados.map((a) => String(a.irol)))];
  if (!iroles.length) {
    // UNICO alias de compatibilidad: el consumidor puede derivar claves de rol de su propia tabla (p.ej. crm_miembros.rol)
    const derivar = p.services?.["rolesDerivados"] as ((usuario: string, empresa: string) => Promise<string[] | null | undefined>) | undefined;
    const derivadas = derivar ? await derivar(usuario, empresa) : null;
    if (derivadas && derivadas.length) {
      const filasClave = await filas<RolFila>(p, "roles", { where: { clave: derivadas, bactivo: true }, pageSize: 1000 });
      iroles = [...new Set(filasClave.filter((r) => aplicaEnEmpresa(r, empresa, empresaGlobal)).map((r) => String(r.irol)))];
    }
  }
  if (!iroles.length) return [];
  const filasRol = await filas<RolFila>(p, "roles", { where: { irol: iroles, bactivo: true }, pageSize: 1000 });
  const porIrol = new Map(filasRol.map((r) => [String(r.irol), r]));
  return rolesVigentes(iroles.map((irol) => porIrol.get(irol)).filter((r): r is RolFila => !!r), empresa, empresaGlobal);
}

/**
 * Matriz de un rol como mapa accion -> permitido (incluye la fila comodin `*`).
 * Lee TODAS sus celdas (paginado): si la matriz es mas grande que una pagina, ningun permiso se queda fuera
 * (un rol con parte de su matriz sin leer concede menos permisos de los que tiene).
 */
export async function mapaDeRol(p: ServerPlugin, irol: string): Promise<Map<string, boolean>> {
  const celdas: { clave: string; permitido: boolean }[] = [];
  const pageSize = 500;
  for (let page = 1; ; page++) {
    const lote = await filas<{ clave: string; permitido: boolean }>(p, "rolAccion", { where: { irol }, pageSize, page });
    celdas.push(...lote);
    if (lote.length < pageSize) break;
  }
  return new Map(celdas.map((c) => [String(c.clave), c.permitido === true]));
}

/** Permisos efectivos del usuario en la empresa: mapa COMPLETO accion -> permitido. */
export async function permisosEfectivosDe(p: ServerPlugin, usuario: string, empresa: string): Promise<Record<string, boolean>> {
  const claves = await clavesCatalogo(p);
  const roles = await rolesDeUsuario(p, usuario, empresa);
  const matrices = await Promise.all(roles.map(async (r) => ({ irol: String(r.irol), celdas: await mapaDeRol(p, String(r.irol)) })));
  return permisosEfectivos(matrices, claves);
}

/** Decision con motivo (para `puede`, `exigir` y las pruebas). */
export async function decidir(p: ServerPlugin, usuario: string | null | undefined, empresa: string | null | undefined, clave: string): Promise<DecisionPermiso> {
  const u = String(usuario ?? "").trim();
  if (!u) return { permitido: false, motivo: MOTIVO_SIN_SESION };
  const ambito = normalizarAmbito(empresa, cfg(p).empresaGlobal);
  if ((await personasDeBaja(p, ambito)).has(u)) return { permitido: false, motivo: "La persona esta de baja" };
  const mapa = await permisosEfectivosDe(p, u, ambito);
  const permitido = mapa[clave] === true;
  return { permitido, motivo: permitido ? "Permitido" : "El rol del usuario no tiene la accion: " + clave };
}

/** Todas las filas que cumplen el filtro (pagina hasta el final: ninguna se queda fuera). */
async function filasTodas<T>(p: ServerPlugin, entidad: string, where: Record<string, unknown>): Promise<T[]> {
  const pageSize = 1000;
  const salida: T[] = [];
  for (let page = 1; ; page++) {
    const lote = await filas<T>(p, entidad, { where, pageSize, page });
    salida.push(...lote);
    if (lote.length < pageSize) break;
  }
  return salida;
}

/**
 * Las personas que la APP declara de baja (opcional): ids que ya no cuentan en esa empresa. Lo declara el
 * consumidor con el servicio `personasDeBaja` (por ejemplo, las cuentas inactivas de la identidad). Sin ese
 * servicio no hay bajas: la vigencia de las asignaciones ya aparta a quien dejo de tener el rol.
 */
async function personasDeBaja(p: ServerPlugin, empresa: string): Promise<Set<string>> {
  const peticion = servicioDe<PeticionBajas>(p, "personasDeBaja");
  if (!peticion) return new Set<string>();
  const ids = await peticion(empresa);
  if (!ids || !ids.length) return new Set<string>();
  return new Set(ids.map((i) => String(i)));
}

/**
 * Las personas con una asignación VIGENTE de esos roles en la empresa (o en el ambito global). Se lee DIRECTO de
 * la tabla (sin POJOs: son muchas filas) y en dos partes: las asignaciones SIN limites de vigencia (casi todas:
 * solo hace falta la persona) y las que los tienen (pocas: se miran una a una).
 */
async function personasAsignadas(p: ServerPlugin, iroles: string[], empresa: string, ahoraMs: number): Promise<Set<string>> {
  const personas = new Set<string>();
  if (!iroles.length) return personas;
  const c = ctrl(p, "usuariosRoles");
  const ambitos = [...new Set([empresa, cfg(p).empresaGlobal])];
  const libres = await sql<{ iusuario: string }>`select ${sql.ref("iusuario")} as ${sql.id("iusuario")} from ${sql.table(c.table)} where ${sql.ref("irol")} in (${sql.join(iroles)}) and ${sql.ref("iempresa")} in (${sql.join(ambitos)}) and ${sql.ref("finicial")} is null and ${sql.ref("ffinal")} is null`.execute(c.db.kysely);
  for (const fila of libres.rows) personas.add(String(fila.iusuario));
  const limitadas = await sql<AsignacionPersona>`select ${sql.ref("iusuario")} as ${sql.id("iusuario")}, ${sql.ref("finicial")} as ${sql.id("finicial")}, ${sql.ref("ffinal")} as ${sql.id("ffinal")} from ${sql.table(c.table)} where ${sql.ref("irol")} in (${sql.join(iroles)}) and ${sql.ref("iempresa")} in (${sql.join(ambitos)}) and (${sql.ref("finicial")} is not null or ${sql.ref("ffinal")} is not null)`.execute(c.db.kysely);
  for (const fila of limitadas.rows) {
    if (vigente(fila, ahoraMs)) personas.add(String(fila.iusuario));
  }
  return personas;
}

/**
 * Los roles VIVOS que conceden la accion en la empresa: la celda explicita que la concede o el comodin `*` del
 * rol (la celda explicita que la NIEGA gana sobre el comodin del mismo rol, como en `decidir`).
 */
async function rolesQueConceden(p: ServerPlugin, clave: string, empresa: string): Promise<RolFila[]> {
  const { empresaGlobal } = cfg(p);
  const celdas = await filasTodas<PermisoRolFila>(p, "rolAccion", { clave: [clave, COMODIN] });
  const explicitas = new Map<string, boolean>();
  const conComodin = new Set<string>();
  for (const celda of celdas) {
    const irol = String(celda.irol);
    if (String(celda.clave) === clave) explicitas.set(irol, celda.permitido === true);
    else if (celda.permitido === true) conComodin.add(irol);
  }
  const conceden = new Set<string>();
  for (const [irol, permitido] of explicitas) if (permitido) conceden.add(irol);
  for (const irol of conComodin) if (!explicitas.has(irol)) conceden.add(irol);
  if (!conceden.size) return [];
  const roles = await filas<RolFila>(p, "roles", { where: { irol: [...conceden], bactivo: true }, pageSize: 1000 });
  return roles.filter((r) => aplicaEnEmpresa(r, empresa, empresaGlobal));
}

/**
 * La CAPACIDAD `permisos.quienes`: quien la pide (por el nombre, sin importar este plugin) sabe QUIEN puede una
 * accion en una empresa y se entera cuando cambia lo que se puede hacer (el suceso `permisos`).
 */
export function proveedorPermisos(p: ServerPlugin): ProveedorPermisos {
  return {
    quienesPueden: (accion: string, opts?: QuienesPuedenOpts) => quienesPueden(p, accion, opts),
    alCambiar: (fn: EscuchaPermisos) => suscribirSucesos(p, fn),
  };
}

/**
 * Avisa de que los permisos han cambiado FUERA de este plugin (la app edita la base directamente): se invalida la
 * memoria y se emite el suceso `permisos`, para que la siguiente pregunta ya dé el resultado nuevo.
 */
export function invalidaPermisos(p: ServerPlugin): void {
  invalidaMemoria(p);
  emitirSuceso(p, { tipo: "permisos", empresa: cfg(p).empresaGlobal, iusuario: null });
}

/**
 * QUIEN puede la accion en la empresa: la consulta INVERTIDA (de los roles que la conceden a sus personas).
 * Da el MISMO resultado que preguntar persona por persona (`decidir`), pero en una sola consulta.
 *
 * - Los roles GLOBALES cuentan en cualquier empresa; los de otra empresa, no.
 * - Solo cuentan las asignaciones VIGENTES (las que ya empezó y no han terminado).
 * - La celda explicita de la matriz gana sobre el comodin `*` del mismo rol.
 * - Las personas que la app declara de baja no cuentan (servicio `personasDeBaja`).
 *
 * El resultado se MEMORIZA por accion y empresa, y se invalida con cada cambio de rol, de matriz o de
 * asignacion (que ademas emite el suceso `permisos`).
 */
export async function quienesPueden(p: ServerPlugin, accion: string, opts?: QuienesPuedenOpts): Promise<string[]> {
  const { empresaGlobal } = cfg(p);
  const empresa = normalizarAmbito(opts?.empresa ?? empresaGlobal, empresaGlobal);
  const clave = String(accion ?? "").trim();
  if (!clave) return [];
  const memoria = memoriaDe(p);
  const ahoraMs = Date.now();
  const guardada = memoria.get(clave + "|" + empresa);
  if (guardada && ahoraMs - guardada.cuando < TTL_MEMORIA_PERMISOS) return guardada.personas;
  const personas = await calculaQuienes(p, clave, empresa, ahoraMs);
  memoria.set(clave + "|" + empresa, { personas, cuando: ahoraMs });
  return personas;
}

/** El calculo de `quienesPueden` (sin memoria): de los roles que conceden la accion a las personas que los tienen. */
async function calculaQuienes(p: ServerPlugin, clave: string, empresa: string, ahoraMs: number): Promise<string[]> {
  const acciones = await clavesCatalogo(p);
  if (!acciones.includes(clave)) return [];
  const roles = await rolesQueConceden(p, clave, empresa);
  if (!roles.length) return [];
  const iroles = roles.map((r) => String(r.irol));
  const personas = await personasAsignadas(p, iroles, empresa, ahoraMs);
  const derivadas = await personasDerivadas(p, roles, empresa, ahoraMs);
  for (const persona of derivadas) personas.add(persona);
  for (const baja of await personasDeBaja(p, empresa)) personas.delete(baja);
  return [...personas].sort();
}

/** Las personas con alguna asignacion vigente en la empresa (o globales): mandan sus asignaciones, no el rol derivado. */
async function personasConAsignacion(p: ServerPlugin, empresa: string, ahoraMs: number): Promise<Set<string>> {
  const c = ctrl(p, "usuariosRoles");
  const ambitos = [...new Set([empresa, cfg(p).empresaGlobal])];
  const libres = await sql<{ iusuario: string }>`select distinct ${sql.ref("iusuario")} as ${sql.id("iusuario")} from ${sql.table(c.table)} where ${sql.ref("iempresa")} in (${sql.join(ambitos)}) and ${sql.ref("finicial")} is null and ${sql.ref("ffinal")} is null`.execute(c.db.kysely);
  const personas = new Set(libres.rows.map((f) => String(f.iusuario)));
  const limitadas = await sql<AsignacionPersona>`select ${sql.ref("iusuario")} as ${sql.id("iusuario")}, ${sql.ref("finicial")} as ${sql.id("finicial")}, ${sql.ref("ffinal")} as ${sql.id("ffinal")} from ${sql.table(c.table)} where ${sql.ref("iempresa")} in (${sql.join(ambitos)}) and (${sql.ref("finicial")} is not null or ${sql.ref("ffinal")} is not null)`.execute(c.db.kysely);
  for (const fila of limitadas.rows) {
    if (vigente(fila, ahoraMs)) personas.add(String(fila.iusuario));
  }
  return personas;
}

/**
 * Las personas que la app DERIVA (las que guardan el rol en su propia tabla, no en las asignaciones). La app las
 * declara con el servicio `personasPorRol` (clave de rol y empresa). Solo cuentan las que NO tienen ninguna
 * asignacion vigente: si tienen una, mandan sus asignaciones (como en `decidir`).
 */
async function personasDerivadas(p: ServerPlugin, roles: RolFila[], empresa: string, ahoraMs: number): Promise<string[]> {
  const peticion = servicioDe<PeticionPersonasPorRol>(p, "personasPorRol");
  if (!peticion) return [];
  const conAsignacion = await personasConAsignacion(p, empresa, ahoraMs);
  const personas = new Set<string>();
  for (const rol of roles) {
    const ids = await peticion(String(rol.clave), empresa);
    if (!ids) continue;
    for (const id of ids) {
      const persona = String(id);
      if (!conAsignacion.has(persona)) personas.add(persona);
    }
  }
  return [...personas];
}

/** Rol por `irol` o por clave (en el ambito de la empresa). */
export async function buscarRol(p: ServerPlugin, empresa: string, irolOCLave: string): Promise<RolFila> {
  const { empresaGlobal } = cfg(p);
  const directo = await porPk<RolFila>(p, "roles", { irol: irolOCLave });
  if (directo) return directo;
  const filasRol = await filas<RolFila>(p, "roles", { where: { clave: irolOCLave, $or: [{ iempresa: null }, { iempresa: empresa }, { iempresa: empresaGlobal }] }, pageSize: 20 });
  const propio = filasRol.find((r) => (r.iempresa == null ? empresa === empresaGlobal : String(r.iempresa) === empresa));
  const cualquiera = propio ?? filasRol[0];
  if (!cualquiera) throw new HttpError(404, "No existe el rol: " + irolOCLave);
  return cualquiera;
}

/** Nivel maximo del actor (para impedir que se asigne o edite un rol igual o superior). */
export async function nivelActor(p: ServerPlugin, actor: string, empresa: string): Promise<NivelActor> {
  const roles = await rolesDeUsuario(p, actor, empresa);
  let nivel = 0;
  let comodin = false;
  let editaPermisos = false;
  for (const r of roles) {
    nivel = Math.max(nivel, Number(r.nivel ?? 0));
    const celdas = await mapaDeRol(p, String(r.irol));
    if (celdas.get(COMODIN) === true) comodin = true;
    if (celdas.get("permisos.editar") === true) editaPermisos = true;
  }
  return { nivel, comodin, editaPermisos };
}

/** Valida que las acciones existan en el catalogo. */
export async function exigirAcciones(p: ServerPlugin, claves: string[]): Promise<void> {
  if (!claves.length) return;
  const conocidas = new Set(await clavesCatalogo(p));
  const faltan = [...new Set(claves)].filter((c) => !conocidas.has(c));
  if (faltan.length) throw new ValidationError("Acciones que no estan en el catalogo: " + faltan.join(", "));
}

/** Roles visibles en una empresa: los globales + los de esa empresa. */
export async function rolesVisibles(p: ServerPlugin, empresa: string): Promise<RolResumen[]> {
  const { empresaGlobal } = cfg(p);
  const donde = empresa === empresaGlobal ? { bactivo: true } : { bactivo: true, $or: [{ iempresa: null }, { iempresa: empresa }, { iempresa: empresaGlobal }] };
  const filasRol = await filas<RolFila>(p, "roles", { where: donde, orderBy: [{ field: "nivel", dir: "desc" }, "clave"], pageSize: 1000 });
  return filasRol.map(resumenDe);
}

/** La matriz de un rol contra todo el catalogo. */
export async function matrizDe(p: ServerPlugin, rol: RolFila): Promise<MatrizRol> {
  const celdas = await mapaDeRol(p, String(rol.irol));
  const acciones = await catalogo(p);
  return { rol: resumenDe(rol), acciones: celdasDeMatriz(acciones, celdas) };
}

/** Roles asignados a un usuario en una empresa (sin expandir globales). */
export function rolesUsuarioDe(p: ServerPlugin, usuario: string, empresa: string): Promise<UsuarioRolFila[]> {
  const { empresaGlobal } = cfg(p);
  return filas<UsuarioRolFila>(p, "usuariosRoles", { where: { iusuario: usuario, iempresa: [empresa, empresaGlobal] }, orderBy: ["iempresa", "irol"], pageSize: 1000 });
}

/**
 * La PUERTA de permisos del registro: decide con la MISMA matriz que ven los front. La accion de la ruta es su id
 * estable (`GET:/permisos/s/roles`); `cfg.aliases` la traduce a una clave del catalogo (`permisos.ver`). Si la clave
 * no esta en el catalogo se permite (o se niega si `cfg.denyByDefault`), de modo que la puerta solo empieza a
 * negar cuando el consumidor la configura.
 */
export async function puerta(this: ServerPlugin, info: SessionInfo | null, action: string, _entity: string | null, _ctx: PermissionContext): Promise<AuthDecision> {
  const { aliases, denyByDefault, empresaGlobal } = cfg(this);
  const clave = claveDeAccion(aliases, action);
  const usuario = usuarioDe({ session: info } as Partial<ServerCtx>);
  if (!usuario) return { allowed: false, reason: MOTIVO_SIN_SESION };
  const claims = (info?.claims ?? {}) as { iempresa?: unknown };
  const empresa = normalizarAmbito(String(claims.iempresa ?? ""), empresaGlobal);
  const acciones = await clavesCatalogo(this);
  if (!acciones.includes(clave)) {
    // el comodin de un rol lo permite todo, tambien lo que no esta en el catalogo
    const comodin = (await nivelActor(this, usuario, empresa)).comodin;
    return decisionFueraDeCatalogo(comodin, denyByDefault, clave);
  }
  const d = await decidir(this, usuario, empresa, clave);
  return { allowed: d.permitido, value: d.permitido, reason: d.motivo };
}
