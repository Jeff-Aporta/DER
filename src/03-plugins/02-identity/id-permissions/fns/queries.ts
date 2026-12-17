/**
 * queries.ts (plugin de permisos RBAC) — el catálogo de LECTURA del server: quién es el usuario, qué empresa está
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
import { filas, porPk } from "@Jeff-Aporta/DER/src/03-plugins/00-common/index.ts";
import { CABECERA_EMPRESA_PERMISOS, COMODIN, EMPRESA_GLOBAL, MOTIVO_SIN_SESION } from "../schemas.ts";
import type { ActionRow, PermissionDecision, MatrizRol, NivelActor, PermisosConfig, PermisosResolved, RolFila, RolResumen, UsuarioRolFila } from "../schemas.ts";
import { aplicaEnEmpresa, celdasDeMatriz, actionKey, decisionOutsideCatalog, normalizarAmbito, effectivePermissions, resumenDe, rolesVigentes } from "./index.ts";

/** Configuracion con los defaults aplicados. */
export function cfg(p: ServerPlugin): PermisosResolved {
  const c = p.cfg as PermisosConfig;
  return { cabeceraEmpresa: c.cabeceraEmpresa ?? CABECERA_EMPRESA_PERMISOS, empresaGlobal: c.empresaGlobal ?? EMPRESA_GLOBAL, acciones: c.acciones ?? [], roles: c.roles ?? [], accionesExtra: c.accionesExtra ?? [], aliases: c.aliases ?? {}, denyByDefault: c.denyByDefault === true, admins: c.admins ?? [], ...(c.rolAdmin === undefined ? {} : { rolAdmin: c.rolAdmin }) };
}

/** Id del usuario de la sesion (el router lo deja en `ctx.state.session` y `ctx.session`). */
export function userOf(ctx: Partial<ServerCtx>): string {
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
export async function catalogo(p: ServerPlugin): Promise<ActionRow[]> {
  const acciones = await filas<ActionRow>(p, "acciones", { orderBy: ["orden", "clave"], pageSize: 1000 });
  return acciones;
}

/** Claves del catalogo (para expandir el comodin `*`). */
export async function catalogKeys(p: ServerPlugin): Promise<string[]> { return (await catalogo(p)).map((a) => a.clave); }

/** Roles del usuario que aplican en la empresa (asignados a esa empresa o globales). */
export async function rolesDeUsuario(p: ServerPlugin, usuario: string, empresa: string): Promise<RolResumen[]> {
  const { empresaGlobal } = cfg(p);
  if (!usuario) return [];
  const asignados = await filas<UsuarioRolFila>(p, "usuariosRoles", { where: { iusuario: usuario, iempresa: [empresa, empresaGlobal] }, pageSize: 1000 });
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
export async function effectivePermissionsOf(p: ServerPlugin, usuario: string, empresa: string): Promise<Record<string, boolean>> {
  const claves = await catalogKeys(p);
  const roles = await rolesDeUsuario(p, usuario, empresa);
  const matrices = await Promise.all(roles.map(async (r) => ({ irol: String(r.irol), celdas: await mapaDeRol(p, String(r.irol)) })));
  return effectivePermissions(matrices, claves);
}

/** Decision con motivo (para `puede`, `exigir` y las pruebas). */
export async function decidir(p: ServerPlugin, usuario: string | null | undefined, empresa: string | null | undefined, clave: string): Promise<PermissionDecision> {
  const u = String(usuario ?? "").trim();
  if (!u) return { permitido: false, motivo: MOTIVO_SIN_SESION };
  const mapa = await effectivePermissionsOf(p, u, normalizarAmbito(empresa, cfg(p).empresaGlobal));
  const permitido = mapa[clave] === true;
  return { permitido, motivo: permitido ? "Permitido" : "El rol del usuario no tiene la accion: " + clave };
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
export async function requireActions(p: ServerPlugin, claves: string[]): Promise<void> {
  if (!claves.length) return;
  const conocidas = new Set(await catalogKeys(p));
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
  const clave = actionKey(aliases, action);
  const usuario = userOf({ session: info } as Partial<ServerCtx>);
  if (!usuario) return { allowed: false, reason: MOTIVO_SIN_SESION };
  const claims = (info?.claims ?? {}) as { iempresa?: unknown };
  const empresa = normalizarAmbito(String(claims.iempresa ?? ""), empresaGlobal);
  const acciones = await catalogKeys(this);
  if (!acciones.includes(clave)) {
    // el comodin de un rol lo permite todo, tambien lo que no esta en el catalogo
    const comodin = (await nivelActor(this, usuario, empresa)).comodin;
    return decisionOutsideCatalog(comodin, denyByDefault, clave);
  }
  const d = await decidir(this, usuario, empresa, clave);
  return { allowed: d.permitido, value: d.permitido, reason: d.motivo };
}

/* Alias de compatibilidad (migración de idioma, 11-dic-2026): el nombre viejo sigue funcionando para
   los consumidores que aún lo usan. Se retira en la Ola 6 del plan de idioma. */
/** @deprecated Renombrado a `userOf` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const usuarioDe = userOf;
