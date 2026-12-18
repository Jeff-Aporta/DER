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
import { rows, porPk } from "@Jeff-Aporta/DER/src/03-plugins/00-common/index.ts";
import { HEADER_COMPANY_PERMISSIONS, WILDCARD, COMPANY_GLOBAL, REASON_WITHOUT_SESSION } from "../schemas.ts";
import type { ActionRow, PermissionDecision, MatrizRole, NivelActor, PermissionsConfig, PermissionsResolved, RoleRow, RoleSummary, UsuarioRoleRow } from "../schemas.ts";
import { applyEnCompany, cellsOfMatriz, actionKey, decisionOutsideCatalog, normalizeScope, effectivePermissions, summaryOf, rolesCurrent } from "./index.ts";

/** Configuracion con los defaults aplicados. */
export function cfg(p: ServerPlugin): PermissionsResolved {
  const c = p.cfg as PermissionsConfig;
  return { cabeceraEmpresa: c.cabeceraEmpresa ?? HEADER_COMPANY_PERMISSIONS, empresaGlobal: c.empresaGlobal ?? COMPANY_GLOBAL, acciones: c.acciones ?? [], roles: c.roles ?? [], accionesExtra: c.accionesExtra ?? [], aliases: c.aliases ?? {}, denyByDefault: c.denyByDefault === true, admins: c.admins ?? [], ...(c.rolAdmin === undefined ? {} : { rolAdmin: c.rolAdmin }) };
}

/** Id del usuario de la sesion (el router lo deja en `ctx.state.session` y `ctx.session`). */
export function userOf(ctx: Partial<ServerCtx>): string {
  const s = (ctx.session ?? ctx.state?.["session"]) as SessionInfo | null | undefined;
  const id = s?.id ?? ctx.state?.["iusuario"];
  return id == null ? "" : String(id);
}

/** Empresa activa: la que resuelve el consumidor (`services.contexto`) o la cabecera; vacia = global. */
export async function companyOf(p: ServerPlugin, ctx: Partial<ServerCtx>, explicita?: string | null): Promise<string> {
  const { cabeceraEmpresa: headerCompany, empresaGlobal: companyGlobal } = cfg(p);
  const directa = String(explicita ?? "").trim();
  if (directa) return normalizeScope(directa, companyGlobal);
  const svc = p.services?.["contexto"] as ((req: Request, session: SessionInfo | null) => Promise<{ iempresa?: string | null }>) | undefined;
  if (svc && ctx.request) {
    const r = await svc(ctx.request, (ctx.session ?? ctx.state?.["session"]) as SessionInfo | null);
    if (r && r.iempresa) return normalizeScope(r.iempresa, companyGlobal);
  }
  const header = ctx.request?.headers?.get(headerCompany) ?? null;
  return normalizeScope(header, companyGlobal);
}

/** Todas las acciones del catalogo, en orden de pantalla. */
export async function catalog(p: ServerPlugin): Promise<ActionRow[]> {
  const actions = await rows<ActionRow>(p, "acciones", { orderBy: ["orden", "clave"], pageSize: 1000 });
  return actions;
}

/** Claves del catalogo (para expandir el comodin `*`). */
export async function catalogKeys(p: ServerPlugin): Promise<string[]> { return (await catalog(p)).map((a) => a.clave); }

/** Roles del usuario que aplican en la empresa (asignados a esa empresa o globales). */
export async function rolesOfUsuario(p: ServerPlugin, usuario: string, empresa: string): Promise<RoleSummary[]> {
  const { empresaGlobal: companyGlobal } = cfg(p);
  if (!usuario) return [];
  const assigned = await rows<UsuarioRoleRow>(p, "usuariosRoles", { where: { iusuario: usuario, iempresa: [empresa, companyGlobal] }, pageSize: 1000 });
  let iroles = [...new Set(assigned.map((a) => String(a.irol)))];
  if (!iroles.length) {
    // UNICO alias de compatibilidad: el consumidor puede derivar claves de rol de su propia tabla (p.ej. crm_miembros.rol)
    const derivar = p.services?.["rolesDerivados"] as ((usuario: string, empresa: string) => Promise<string[] | null | undefined>) | undefined;
    const derivadas = derivar ? await derivar(usuario, empresa) : null;
    if (derivadas && derivadas.length) {
      const rowsKey = await rows<RoleRow>(p, "roles", { where: { clave: derivadas, bactivo: true }, pageSize: 1000 });
      iroles = [...new Set(rowsKey.filter((r) => applyEnCompany(r, empresa, companyGlobal)).map((r) => String(r.irol)))];
    }
  }
  if (!iroles.length) return [];
  const rowsRole = await rows<RoleRow>(p, "roles", { where: { irol: iroles, bactivo: true }, pageSize: 1000 });
  const porIrol = new Map(rowsRole.map((r) => [String(r.irol), r]));
  return rolesCurrent(iroles.map((irol) => porIrol.get(irol)).filter((r): r is RoleRow => !!r), empresa, companyGlobal);
}

/**
 * Matriz de un rol como mapa accion -> permitido (incluye la fila comodin `*`).
 * Lee TODAS sus celdas (paginado): si la matriz es mas grande que una pagina, ningun permiso se queda fuera
 * (un rol con parte de su matriz sin leer concede menos permisos de los que tiene).
 */
export async function mapOfRole(p: ServerPlugin, irol: string): Promise<Map<string, boolean>> {
  const cells: { clave: string; permitido: boolean }[] = [];
  const pageSize = 500;
  for (let page = 1; ; page++) {
    const batch = await rows<{ clave: string; permitido: boolean }>(p, "rolAccion", { where: { irol }, pageSize, page });
    cells.push(...batch);
    if (batch.length < pageSize) break;
  }
  return new Map(cells.map((c) => [String(c.clave), c.permitido === true]));
}

/** Permisos efectivos del usuario en la empresa: mapa COMPLETO accion -> permitido. */
export async function effectivePermissionsOf(p: ServerPlugin, usuario: string, company: string): Promise<Record<string, boolean>> {
  const keys = await catalogKeys(p);
  const roles = await rolesOfUsuario(p, usuario, company);
  const matrices = await Promise.all(roles.map(async (r) => ({ irol: String(r.irol), celdas: await mapOfRole(p, String(r.irol)) })));
  return effectivePermissions(matrices, keys);
}

/** Decision con motivo (para `puede`, `exigir` y las pruebas). */
export async function decidir(p: ServerPlugin, usuario: string | null | undefined, company: string | null | undefined, key: string): Promise<PermissionDecision> {
  const u = String(usuario ?? "").trim();
  if (!u) return { permitido: false, motivo: REASON_WITHOUT_SESSION };
  const map = await effectivePermissionsOf(p, u, normalizeScope(company, cfg(p).empresaGlobal));
  const allowed = map[key] === true;
  return { permitido: allowed, motivo: allowed ? "Permitido" : "El rol del usuario no tiene la accion: " + key };
}

/** Rol por `irol` o por clave (en el ambito de la empresa). */
export async function searchRole(p: ServerPlugin, company: string, irolOCLave: string): Promise<RoleRow> {
  const { empresaGlobal: companyGlobal } = cfg(p);
  const direct = await porPk<RoleRow>(p, "roles", { irol: irolOCLave });
  if (direct) return direct;
  const rowsRole = await rows<RoleRow>(p, "roles", { where: { clave: irolOCLave, $or: [{ iempresa: null }, { iempresa: company }, { iempresa: companyGlobal }] }, pageSize: 20 });
  const own = rowsRole.find((r) => (r.iempresa == null ? company === companyGlobal : String(r.iempresa) === company));
  const cualquiera = own ?? rowsRole[0];
  if (!cualquiera) throw new HttpError(404, "No existe el rol: " + irolOCLave);
  return cualquiera;
}

/** Nivel maximo del actor (para impedir que se asigne o edite un rol igual o superior). */
export async function nivelActor(p: ServerPlugin, actor: string, company: string): Promise<NivelActor> {
  const roles = await rolesOfUsuario(p, actor, company);
  let nivel = 0;
  let wildcard = false;
  let editaPermissions = false;
  for (const r of roles) {
    nivel = Math.max(nivel, Number(r.nivel ?? 0));
    const cells = await mapOfRole(p, String(r.irol));
    if (cells.get(WILDCARD) === true) wildcard = true;
    if (cells.get("permisos.editar") === true) editaPermissions = true;
  }
  return { nivel, comodin: wildcard, editaPermisos: editaPermissions };
}

/** Valida que las acciones existan en el catalogo. */
export async function requireActions(p: ServerPlugin, keys: string[]): Promise<void> {
  if (!keys.length) return;
  const conocidas = new Set(await catalogKeys(p));
  const faltan = [...new Set(keys)].filter((c) => !conocidas.has(c));
  if (faltan.length) throw new ValidationError("Acciones que no estan en el catalogo: " + faltan.join(", "));
}

/** Roles visibles en una empresa: los globales + los de esa empresa. */
export async function rolesVisible(p: ServerPlugin, company: string): Promise<RoleSummary[]> {
  const { empresaGlobal: companyGlobal } = cfg(p);
  const donde = company === companyGlobal ? { bactivo: true } : { bactivo: true, $or: [{ iempresa: null }, { iempresa: company }, { iempresa: companyGlobal }] };
  const rowsRole = await rows<RoleRow>(p, "roles", { where: donde, orderBy: [{ field: "nivel", dir: "desc" }, "clave"], pageSize: 1000 });
  return rowsRole.map(summaryOf);
}

/** La matriz de un rol contra todo el catalogo. */
export async function matrizOf(p: ServerPlugin, role: RoleRow): Promise<MatrizRole> {
  const cells = await mapOfRole(p, String(role.irol));
  const actions = await catalog(p);
  return { rol: summaryOf(role), acciones: cellsOfMatriz(actions, cells) };
}

/** Roles asignados a un usuario en una empresa (sin expandir globales). */
export function rolesUsuarioOf(p: ServerPlugin, usuario: string, company: string): Promise<UsuarioRoleRow[]> {
  const { empresaGlobal: companyGlobal } = cfg(p);
  return rows<UsuarioRoleRow>(p, "usuariosRoles", { where: { iusuario: usuario, iempresa: [company, companyGlobal] }, orderBy: ["iempresa", "irol"], pageSize: 1000 });
}

/**
 * La PUERTA de permisos del registro: decide con la MISMA matriz que ven los front. La accion de la ruta es su id
 * estable (`GET:/permisos/s/roles`); `cfg.aliases` la traduce a una clave del catalogo (`permisos.ver`). Si la clave
 * no esta en el catalogo se permite (o se niega si `cfg.denyByDefault`), de modo que la puerta solo empieza a
 * negar cuando el consumidor la configura.
 */
export async function gate(this: ServerPlugin, info: SessionInfo | null, action: string, _entity: string | null, _ctx: PermissionContext): Promise<AuthDecision> {
  const { aliases, denyByDefault, empresaGlobal: companyGlobal } = cfg(this);
  const key = actionKey(aliases, action);
  const usuario = userOf({ session: info } as Partial<ServerCtx>);
  if (!usuario) return { allowed: false, reason: REASON_WITHOUT_SESSION };
  const claims = (info?.claims ?? {}) as { iempresa?: unknown };
  const company = normalizeScope(String(claims.iempresa ?? ""), companyGlobal);
  const actions = await catalogKeys(this);
  if (!actions.includes(key)) {
    // el comodin de un rol lo permite todo, tambien lo que no esta en el catalogo
    const wildcard = (await nivelActor(this, usuario, company)).comodin;
    return decisionOutsideCatalog(wildcard, denyByDefault, key);
  }
  const d = await decidir(this, usuario, company, key);
  return { allowed: d.permitido, value: d.permitido, reason: d.motivo };
}

/* Alias de compatibilidad (migración de idioma, 11-dic-2026): el nombre viejo sigue funcionando para
   los consumidores que aún lo usan. Se retira en la Ola 6 del plan de idioma. */
/** @deprecated Renombrado a `userOf` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const usuarioOf = userOf;
