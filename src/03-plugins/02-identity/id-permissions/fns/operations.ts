/**
 * operations.ts (plugin de permisos RBAC) — el catálogo de ESCRITURA del server: crear y editar roles, cambiar la
 * matriz, asignar roles a los usuarios y sembrar el catálogo de acciones y los roles que declara el consumidor.
 * Sin estado: recibe el plugin armado y escribe; el `server.ts` sólo cablea.
 *
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/permisos.md
 */
import { HttpError, ValidationError } from "@Jeff-Aporta/DER/src/00-common/base.ts";
import type { ServerPlugin } from "@Jeff-Aporta/DER/src/02-controllers/server/schemas.ts";
import { ahora, ctrl, row, porPk } from "@Jeff-Aporta/DER/src/03-plugins/00-common/index.ts";
import type { ActionRow, ActionInput, AssignRolesInput, CreateRoleInput, EditarRoleInput, MatrizRole, PutMatrizInput, RoleRow, RoleSummary, RoleSemilla, UsuarioRoleRow } from "../schemas.ts";
import { applyMatrizSemilla, changesOfRole, roleData, unknownOf, requireEditable, irolPara, assignmentReason, normalizeScope, summaryOf } from "./index.ts";
import { searchRole, cfg, catalog, catalogKeys, requireActions, mapOfRole, matrizOf, nivelActor, rolesUsuarioOf } from "./queries.ts";

/** Inserta o cambia una fila por llave. */
async function saveRow(p: ServerPlugin, entity: string, data: Record<string, unknown>): Promise<void> {
  const c = ctrl(p, entity);
  const pojo = c.pojo(data);
  const exists = await porPk<unknown>(p, entity, data);
  if (exists) await c.put(pojo);
  else await c.post(pojo);
}

/**
 * Escribe las celdas de la matriz de un rol (true/false). Toda celda que se ENCIENDE tiene que existir en el
 * catalogo: una celda con una clave desconocida se guardaria pero no concederia nada (el permiso se resuelve
 * por ACCION del catalogo), asi que se avisa en vez de dejar al rol con menos permisos de los que cree.
 */
async function writeMatriz(p: ServerPlugin, irol: string, cells: { clave: string; permitido: boolean }[]): Promise<void> {
  if (!cells.length) return;
  const unknown = unknownOf(cells, await catalogKeys(p));
  if (unknown.length) throw new ValidationError("Acciones que no estan en el catalogo: " + unknown.join(", "));
  for (const cell of cells) await saveRow(p, "rolAccion", { irol, clave: cell.clave, permitido: cell.permitido === true });
}

/** Crea un rol (y su matriz inicial) en el ambito pedido. */
export async function createRole(p: ServerPlugin, actor: string, companyCtx: string, input: CreateRoleInput): Promise<RoleSummary> {
  const { empresaGlobal: companyGlobal } = cfg(p);
  const actorNivel = await nivelActor(p, actor, companyCtx);
  const scope = normalizeScope(input.iempresa ?? companyCtx, companyGlobal);
  if (scope === companyGlobal && !actorNivel.comodin && !actorNivel.editaPermisos) throw new HttpError(403, "Solo quien puede editar los permisos crea roles globales");
  if (scope !== companyGlobal && scope !== companyCtx) throw new HttpError(403, "No puedes crear roles en otra empresa");
  const irol = irolPara(scope, input.clave, companyGlobal);
  const existente = await porPk<RoleRow>(p, "roles", { irol });
  if (existente) throw new ValidationError("Ya existe el rol: " + irol);
  const permissions = input.permisos ?? [];
  await requireActions(p, permissions);
  const data = roleData(irol, scope, companyGlobal, input, ahora());
  await ctrl(p, "roles").post(ctrl(p, "roles").pojo(data));
  if (permissions.length) await writeMatriz(p, irol, permissions.map((key) => ({ clave: key, permitido: true })));
  return summaryOf(data);
}

/** Edita los datos de un rol (no su matriz). */
export async function editarRole(p: ServerPlugin, actor: string, companyCtx: string, irolOCLave: string, input: EditarRoleInput): Promise<RoleSummary> {
  const role = await searchRole(p, companyCtx, irolOCLave);
  requireEditable(await nivelActor(p, actor, companyCtx), companyCtx, role, cfg(p).empresaGlobal);
  const changes = changesOfRole(input);
  const data = { ...row(role), ...changes, irol: String(role.irol) };
  await ctrl(p, "roles").put(ctrl(p, "roles").pojo(data));
  return summaryOf(data);
}

/** Borra un rol de empresa (los de sistema no se borran) y sus asignaciones/matriz. */
export async function deleteRole(p: ServerPlugin, actor: string, companyCtx: string, irolOCLave: string): Promise<{ borrado: boolean }> {
  const role = await searchRole(p, companyCtx, irolOCLave);
  requireEditable(await nivelActor(p, actor, companyCtx), companyCtx, role, cfg(p).empresaGlobal);
  if (role.sistema === true) throw new ValidationError("Los roles de sistema no se borran: cambiales la matriz");
  const irol = String(role.irol);
  const cRoleAction = ctrl(p, "rolAccion");
  const cells = await cRoleAction.query({ where: { irol }, pageSize: 1000 });
  if (cells.length) await cRoleAction.deleteList(cells);
  const cUsu = ctrl(p, "usuariosRoles");
  const assignments = await cUsu.query({ where: { irol }, pageSize: 1000 });
  if (assignments.length) await cUsu.deleteList(assignments);
  await ctrl(p, "roles").delete(ctrl(p, "roles").pojo({ irol }));
  return { borrado: true };
}

/** Cambia celdas de la matriz de un rol. */
export async function putMatriz(p: ServerPlugin, actor: string, companyCtx: string, irolOCLave: string, input: PutMatrizInput): Promise<MatrizRole> {
  const role = await searchRole(p, companyCtx, irolOCLave);
  requireEditable(await nivelActor(p, actor, companyCtx), companyCtx, role, cfg(p).empresaGlobal);
  const keys = input.acciones.map((a) => a.clave);
  await requireActions(p, keys.filter((c) => c !== "*"));
  const irol = String(role.irol);
  if (input.reemplazar) {
    const actuales = await mapOfRole(p, irol);
    const pedidas = new Set(keys);
    const apagar = [...actuales.keys()].filter((c) => !pedidas.has(c)).map((key) => ({ clave: key, permitido: false }));
    await writeMatriz(p, irol, [...input.acciones, ...apagar]);
  } else {
    await writeMatriz(p, irol, input.acciones);
  }
  return matrizOf(p, role);
}

/** Alta/edicion de una accion del catalogo (sin desplegar). */
export async function createAction(p: ServerPlugin, actor: string, companyCtx: string, input: ActionInput): Promise<ActionRow> {
  const actorNivel = await nivelActor(p, actor, companyCtx);
  if (!actorNivel.comodin) throw new HttpError(403, "Solo un rol con permiso total edita el catalogo de acciones");
  const data: ActionRow = { clave: input.clave, grupo: input.grupo, descripcion: input.descripcion ?? null, orden: input.orden ?? 900, sistema: false };
  await saveRow(p, "acciones", data);
  return data;
}

/** Reemplaza los roles del usuario en la empresa. */
export async function assignRoles(p: ServerPlugin, actor: string, companyCtx: string, iusuario: string, input: AssignRolesInput): Promise<{ roles: string[] }> {
  const { empresaGlobal: companyGlobal } = cfg(p);
  const scope = normalizeScope(input.iempresa ?? companyCtx, companyGlobal);
  if (scope !== companyCtx && scope !== companyGlobal) throw new HttpError(403, "No puedes asignar roles en otra empresa");
  const actorNivel = await nivelActor(p, actor, companyCtx);
  const iroles: string[] = [];
  for (const pedido of input.roles) {
    const role = await searchRole(p, scope, pedido);
    const reason = assignmentReason(role, scope, companyGlobal, actorNivel);
    if (reason) throw new HttpError(403, reason);
    iroles.push(String(role.irol));
  }
  const c = ctrl(p, "usuariosRoles");
  const actuales = await c.query({ where: { iusuario, iempresa: scope }, pageSize: 1000 });
  if (actuales.length) await c.deleteList(actuales);
  for (const irol of iroles) await c.post(c.pojo({ iusuario, iempresa: scope, irol, fhcre: ahora(), fhasigno: ahora() }));
  return { roles: iroles };
}

/** Pone los roles de un usuario SIN comprobar actor (semilla de la app o migracion de datos). */
export async function putRoles(p: ServerPlugin, iusuario: string, company: string, keys: string[]): Promise<void> {
  const { empresaGlobal: companyGlobal } = cfg(p);
  const scope = normalizeScope(company, companyGlobal);
  const iroles: string[] = [];
  for (const key of keys) {
    const role = await searchRole(p, scope, key);
    iroles.push(String(role.irol));
  }
  const c = ctrl(p, "usuariosRoles");
  const previos = await c.query({ where: { iusuario, iempresa: scope }, pageSize: 1000 });
  if (previos.length) await c.deleteList(previos);
  for (const irol of iroles) await c.post(c.pojo({ iusuario, iempresa: scope, irol, fhcre: ahora(), fhasigno: ahora() }));
}

/** Anade roles a un usuario SIN quitar los que ya tiene (lo usa la semilla: no pisa lo que el dueno haya cambiado). */
async function agregarRoles(p: ServerPlugin, iusuario: string, company: string, keys: string[]): Promise<void> {
  const { empresaGlobal: companyGlobal } = cfg(p);
  const scope = normalizeScope(company, companyGlobal);
  const c = ctrl(p, "usuariosRoles");
  const actuales = await c.query({ where: { iusuario, iempresa: scope }, pageSize: 1000 });
  const yaThis = new Set(actuales.map((a) => String((row(a) as UsuarioRoleRow).irol)));
  for (const key of keys) {
    const role = await searchRole(p, scope, key);
    const irol = String(role.irol);
    if (yaThis.has(irol)) continue;
    await c.post(c.pojo({ iusuario, iempresa: scope, irol, fhcre: ahora(), fhasigno: ahora() }));
    yaThis.add(irol);
  }
}

/** Quita un rol concreto de un usuario. */
export async function removeRole(p: ServerPlugin, actor: string, companyCtx: string, iusuario: string, irolOCLave: string): Promise<{ roles: string[] }> {
  const { empresaGlobal: companyGlobal } = cfg(p);
  const role = await searchRole(p, companyCtx, irolOCLave);
  const actorNivel = await nivelActor(p, actor, companyCtx);
  if (!actorNivel.comodin && Number(role.nivel ?? 0) >= actorNivel.nivel) throw new HttpError(403, "No puedes quitar un rol de nivel igual o superior al tuyo");
  const c = ctrl(p, "usuariosRoles");
  for (const scope of [companyCtx, companyGlobal]) {
    const rowsP = await c.query({ where: { iusuario, iempresa: scope, irol: String(role.irol) }, pageSize: 10 });
    if (rowsP.length) await c.deleteList(rowsP);
  }
  return { roles: (await rolesUsuarioOf(p, iusuario, companyCtx)).map((r) => String(r.irol)) };
}

/**
 * Semilla: el catalogo de acciones y los roles que DECLARA EL CONSUMIDOR (`cfg.acciones` y `cfg.roles`), con su
 * matriz, y (si se configuro) las asignaciones. Solo crea lo que falta: si la accion, el rol o la celda ya estan
 * en la base, no se tocan (el dueno puede cambiar cualquier permiso por API/base y no pierde sus cambios al
 * reiniciar). DER no trae NINGUN rol ni NINGUNA accion: el catalogo es dato de la app.
 */
export async function sembrar(p: ServerPlugin): Promise<void> {
  const { acciones: actions, roles, accionesExtra: actionsExtra } = cfg(p);
  const existentes = await catalog(p);
  const conocidas = new Set(existentes.map((a) => a.clave));
  const order = existentes.reduce((max, a) => Math.max(max, Number(a.orden ?? 0)), 0);
  let orderSiguiente = order + 10;
  const cAcc = ctrl(p, "acciones");
  // las acciones que declaran los plugins montados (`acciones` del PluginDef) se suman a la semilla
  const declared = (p.router?.plugins ?? []).flatMap((x) => x.def.acciones ?? []);
  const extra = [...actionsExtra, ...declared];
  const semilla = [...actions.map((a) => ({ ...a, sistema: true })), ...extra.map((a) => ({ clave: a.clave, grupo: a.grupo, descripcion: a.descripcion ?? "", sistema: false }))];
  for (const a of semilla) {
    if (conocidas.has(a.clave)) continue;
    await cAcc.post(cAcc.pojo({ clave: a.clave, grupo: a.grupo, descripcion: a.descripcion || null, orden: orderSiguiente, sistema: a.sistema }));
    conocidas.add(a.clave);
    orderSiguiente += 10;
  }
  const cRoles = ctrl(p, "roles");
  const keysCatalogActuales = new Set((await catalog(p)).map((a) => a.clave));
  for (const role of roles as readonly RoleSemilla[]) {
    const exists = await porPk<RoleRow>(p, "roles", { irol: role.clave });
    if (exists) continue;
    await cRoles.post(cRoles.pojo({ irol: role.clave, iempresa: null, clave: role.clave, nombre: role.nombre, descripcion: role.descripcion, etiqueta: role.etiqueta, nivel: role.nivel, sistema: true, bactivo: true, fhcre: ahora() }));
    const cells = applyMatrizSemilla(role, [...keysCatalogActuales]);
    await writeMatriz(p, role.clave, cells);
  }
  const assignments = (p.cfg["asignaciones"] ?? []) as { iusuario: string; iempresa?: string | null; roles: string[] }[];
  for (const a of assignments) await agregarRoles(p, a.iusuario, a.iempresa ?? cfg(p).empresaGlobal, a.roles);
  const roleAdmin = cfg(p).rolAdmin;
  if (roleAdmin) {
    for (const admin of cfg(p).admins) await agregarRoles(p, admin, cfg(p).empresaGlobal, [roleAdmin]);
  }
}
