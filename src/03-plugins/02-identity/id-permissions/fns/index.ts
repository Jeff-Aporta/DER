/**
 * fns/index.ts (plugin de permisos RBAC) — la ENTRADA del catálogo de funciones: la LÓGICA pura, sin base ni HTTP:
 * las reglas del RBAC y las decisiones que el server aplica sobre ellas. El server cablea (lee la base y llama); aquí
 * se decide. (Las funciones que leen y escriben la base viven en `fns/queries.ts` y `fns/operations.ts`.)
 *
 * - El ambito de un rol es su `iempresa` (null = GLOBAL, aplica en cualquier empresa).
 * - El `irol` de un rol global ES su clave (`propietario`); el de un rol de empresa lleva el ambito
 *   (`acme:supervisor`). Asi la columna `rol` que ya usan los consumidores (p.ej. `crm_miembros.rol`)
 *   sigue siendo legible y no hay que traducir nada.
 * - El permiso se resuelve por ACCION: para cada rol vigente del usuario, la celda explicita de la accion
 *   gana sobre el comodin `*` del mismo rol; los roles se SUMAN (union: el permiso de cualquiera vale).
 * - `nivel` solo ordena y desempata (para el rol principal y para el badge); NO concede permisos.
 *
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/permisos.md
 */
import { HttpError } from "@Jeff-Aporta/DER/src/00-common/base.ts";
import type { ActionRow, CellMatriz, CellsRole, CreateRoleInput, EditarRoleInput, NivelActor, RoleRow, RoleSummary } from "../schemas.ts";
import { WILDCARD, COMPANY_GLOBAL, REASON_ROLE_OF_OTHER_COMPANY } from "../schemas.ts";

/** Etiqueta legible del rol: la configurada en la base, o la clave en mayusculas. */
export function labelOf(role: Pick<RoleSummary, "clave" | "etiqueta">): string {
  const e = String(role.etiqueta ?? "").trim();
  return e || role.clave.trim().toUpperCase();
}
/** @deprecated Renombrado a `labelOf` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const etiquetaDe = labelOf;


/** Un rol aplica en la empresa si es global o si es de esa empresa. */
export function applyEnCompany(role: Pick<RoleSummary, "iempresa">, company: string, global: string = COMPANY_GLOBAL): boolean {
  const e = String(role.iempresa ?? "").trim();
  return !e || e === global || e === company;
}
/** @deprecated Renombrado a `applyEnCompany` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const aplicaEnEmpresa = applyEnCompany;


/** Normaliza el ambito: vacio/todas/all -> global; el resto en minusculas. */
export function normalizeScope(v: string | null | undefined, global: string = COMPANY_GLOBAL): string {
  const t = String(v ?? "").trim().toLowerCase();
  if (!t || t === "todas" || t === "all") return global;
  return t;
}
/** @deprecated Renombrado a `normalizeScope` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const normalizarAmbito = normalizeScope;


/** Ordena roles del que mas puede al que menos (nivel desc, luego clave). */
function ordenarRoles(roles: RoleSummary[]): RoleSummary[] { return [...roles].sort((a, b) => Number(b.nivel ?? 0) - Number(a.nivel ?? 0) || a.clave.localeCompare(b.clave)); }

/**
 * Permiso EFECTIVO de un usuario: recorre sus roles y, para cada accion del catalogo, gana la primera
 * respuesta (comodin si el rol lo trae, si no la celda explicita; el rol puede negar en concreto lo que
 * el comodin le daria). La union entre roles es "cualquiera que lo permita".
 */
export function effectivePermissions(roles: readonly CellsRole[], catalog: readonly string[]): Record<string, boolean> {
  const salida: Record<string, boolean> = {};
  for (const key of catalog) {
    let allowed = false;
    for (const { celdas: cells } of roles) {
      if (cells.has(key)) {
        if (cells.get(key) === true) {
          allowed = true;
          break;
        }
        continue;
      }
      if (cells.get(WILDCARD) === true) {
        allowed = true;
        break;
      }
    }
    salida[key] = allowed;
  }
  return salida;
}

/** Fila de rol -> resumen publico (lo que ve el front). */
export function summaryOf(r: Record<string, unknown>): RoleSummary {
  return { irol: String(r["irol"]), iempresa: r["iempresa"] == null ? null : String(r["iempresa"]), grupo: r["grupo"] == null ? null : String(r["grupo"]), clave: String(r["clave"]), nombre: String(r["nombre"]), descripcion: r["descripcion"] == null ? null : String(r["descripcion"]), etiqueta: r["etiqueta"] == null ? null : String(r["etiqueta"]), nivel: Number(r["nivel"] ?? 0), sistema: r["sistema"] === true };
}
/** @deprecated Renombrado a `summaryOf` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const resumenDe = summaryOf;


/** Un rol de la base aplicable a la empresa, ya como resumen publico (los inactivos no aplican). */
export function rolesCurrent(roles: readonly RoleRow[], company: string, global: string = COMPANY_GLOBAL): RoleSummary[] {
  const aplicables = roles.filter((r) => r.bactivo !== false && applyEnCompany(r, company, global)).map(summaryOf);
  return ordenarRoles(aplicables);
}
/** @deprecated Renombrado a `rolesCurrent` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const rolesVigentes = rolesCurrent;


/** El rol de MAYOR nivel entre los vigentes (para el badge y el endpoint de mis permisos). */
export function rolePrincipal(roles: RoleSummary[]): RoleSummary | null { return roles[0] ?? null; }
/** @deprecated Renombrado a `rolePrincipal` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const rolPrincipal = rolePrincipal;


/** `irol` de un rol del ambito (la clave si es global, "empresa:clave" si es de empresa). */
export function irolPara(company: string, key: string, global: string = COMPANY_GLOBAL): string { return company === global ? key : company + ":" + key; }

/**
 * Un rol global solo lo toca quien tiene comodin; no se toca el de otra empresa ni uno de nivel igual o superior.
 */
export function requireEditable(actor: NivelActor, company: string, role: RoleRow, global: string = COMPANY_GLOBAL): void {
  const scope = role.iempresa == null ? global : String(role.iempresa);
  if (scope === global && !actor.comodin && !actor.editaPermisos) throw new HttpError(403, "Solo quien puede editar los permisos edita los roles globales");
  if (scope !== global && scope !== company) throw new HttpError(403, REASON_ROLE_OF_OTHER_COMPANY);
  if (!actor.comodin && Number(role.nivel ?? 0) >= actor.nivel) throw new HttpError(403, "No puedes editar un rol de nivel igual o superior al tuyo");
}
/** @deprecated Renombrado a `requireEditable` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const exigirEditable = requireEditable;


/**
 * Celdas iniciales de la matriz de un rol de la semilla: el comodin y su lista explicita de acciones.
 * Toda accion de la lista tiene que existir en el catalogo: si no, la celda se guardaria pero NUNCA concederia
 * nada (el permiso se resuelve por ACCION del catalogo) y el rol perderia permisos sin que nadie lo note.
 */
export function applyMatrizSemilla(role: { clave: string; permisos: "*" | readonly string[] }, catalog: readonly string[]): { clave: string; permitido: boolean }[] {
  if (role.permisos === "*") return [{ clave: WILDCARD, permitido: true }, ...catalog.map((key) => ({ clave: key, permitido: true }))];
  const conocidas = new Set(catalog);
  const unknown = role.permisos.filter((key) => !conocidas.has(key));
  if (unknown.length) throw new Error(`El rol "${role.clave}" de la semilla trae acciones que no estan en el catalogo: ${unknown.join(", ")}`);
  return role.permisos.map((key) => ({ clave: key, permitido: true }));
}
/** @deprecated Renombrado a `applyMatrizSemilla` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const aplicarMatrizSemilla = applyMatrizSemilla;


/** La clave de la accion que se comprueba: la de la ruta, traducida por los alias del consumidor. */
export function actionKey(aliases: Record<string, string>, action: string): string { return aliases[action] ?? action; }

/**
 * La decision cuando la accion NO esta en el catalogo: el comodin de un rol lo permite todo (tambien lo que no
 * esta en el catalogo); si no, se permite o se niega segun `denyByDefault` (la puerta solo empieza a negar cuando
 * el consumidor la configura).
 */
export function decisionOutsideCatalog(wildcard: boolean, denyByDefault: boolean, key: string): { allowed: boolean; reason?: string; value?: boolean } {
  if (wildcard) return { allowed: true, value: true };
  if (denyByDefault) return { allowed: false, reason: "La accion no esta en el catalogo: " + key };
  return { allowed: true, value: true };
}

/** La matriz de un rol contra el catalogo: una celda por accion (el comodin concede lo que no tiene celda). */
export function cellsOfMatriz(actions: readonly ActionRow[], cells: ReadonlyMap<string, boolean>): CellMatriz[] {
  return actions.map((a) => ({ clave: a.clave, grupo: a.grupo, descripcion: a.descripcion, orden: a.orden, permitido: cells.get(a.clave) ?? (cells.get(WILDCARD) === true) }));
}
/** @deprecated Renombrado a `cellsOfMatriz` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const celdasDeMatriz = cellsOfMatriz;


/** La fila de un rol nuevo (la que se inserta): el `irol` ya trae el ambito. */
export function roleData(irol: string, scope: string, scopeGlobal: string, input: CreateRoleInput, fhcre: string): Record<string, unknown> {
  return { irol, iempresa: scope === scopeGlobal ? null : scope, clave: input.clave, nombre: input.nombre, descripcion: input.descripcion ?? null, etiqueta: input.etiqueta ?? null, nivel: input.nivel ?? 10, sistema: false, bactivo: true, fhcre };
}

/** Los cambios de un rol (lo que se escribe: `undefined` = no se toca). */
export function changesOfRole(input: EditarRoleInput): Record<string, unknown> {
  return Object.fromEntries(Object.entries({ nombre: input.nombre, descripcion: input.descripcion, etiqueta: input.etiqueta, nivel: input.nivel, bactivo: input.bactivo }).filter(([, v]) => v !== undefined));
}
/** @deprecated Renombrado a `changesOfRole` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const cambiosDeRol = changesOfRole;


/**
 * Si el actor puede asignar ese rol al usuario: los globales se asignan en ambito global, un rol de otra empresa
 * no, y un rol de nivel igual o superior al del actor tampoco (salvo que el actor tenga el comodin).
 */
export function assignmentReason(role: RoleRow, scope: string, scopeGlobal: string, actor: NivelActor): string | null {
  const scopeRole = role.iempresa == null ? scopeGlobal : String(role.iempresa);
  if (scopeRole === scopeGlobal && scope !== scopeGlobal) return "Los roles globales se asignan en ambito global";
  if (scopeRole !== scopeGlobal && scopeRole !== scope) return REASON_ROLE_OF_OTHER_COMPANY;
  if (!actor.comodin && Number(role.nivel ?? 0) >= actor.nivel) return "No puedes asignar un rol de nivel igual o superior al tuyo";
  return null;
}

/** Las celdas encendidas que NO son el comodin y que el catalogo no conoce (no concedes nada: hay que avisar). */
export function unknownOf(cells: readonly { clave: string; permitido: boolean }[], catalog: readonly string[]): string[] {
  const conocidas = new Set(catalog);
  const encendidas = [...new Set(cells.filter((cell) => cell.permitido === true).map((cell) => cell.clave))].filter((key) => key !== WILDCARD);
  return encendidas.filter((key) => !conocidas.has(key));
}
/** @deprecated Renombrado a `unknownOf` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const desconocidasDe = unknownOf;


/** Las migraciones de datos del plugin (las tablas viejas de permisos): las declara el plugin, no el núcleo. */
export * from "./migration.ts";

/* Alias de compatibilidad (migración de idioma, 11-dic-2026): el nombre viejo sigue funcionando para
   los consumidores que aún lo usan. Se retira en la Ola 6 del plan de idioma. */
/** @deprecated Renombrado a `effectivePermissions` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const permissionsEfectivos = effectivePermissions
/** @deprecated Renombrado a `permissionsEfectivos` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const permisosEfectivos = permissionsEfectivos;
;
/** @deprecated Renombrado a `actionKey` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const keyOfAction = actionKey
/** @deprecated Renombrado a `keyOfAction` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const claveDeAccion = keyOfAction;
;
/** @deprecated Renombrado a `decisionOutsideCatalog` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const decisionFueraOfCatalog = decisionOutsideCatalog
/** @deprecated Renombrado a `decisionFueraOfCatalog` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const decisionFueraDeCatalogo = decisionFueraOfCatalog;
;
/** @deprecated Renombrado a `roleData` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const dataOfRole = roleData
/** @deprecated Renombrado a `dataOfRole` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const datosDeRol = dataOfRole;
;
/** @deprecated Renombrado a `assignmentReason` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const reasonOfAssignment = assignmentReason
/** @deprecated Renombrado a `reasonOfAssignment` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const motivoDeAsignacion = reasonOfAssignment;
;
