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
import type { ActionRow, CeldaMatriz, CeldasRol, CrearRolInput, EditarRolInput, NivelActor, RolFila, RolResumen } from "../schemas.ts";
import { COMODIN, EMPRESA_GLOBAL, MOTIVO_ROL_DE_OTRA_EMPRESA } from "../schemas.ts";

/** Etiqueta legible del rol: la configurada en la base, o la clave en mayusculas. */
export function etiquetaDe(rol: Pick<RolResumen, "clave" | "etiqueta">): string {
  const e = String(rol.etiqueta ?? "").trim();
  return e || rol.clave.trim().toUpperCase();
}

/** Un rol aplica en la empresa si es global o si es de esa empresa. */
export function aplicaEnEmpresa(rol: Pick<RolResumen, "iempresa">, empresa: string, global: string = EMPRESA_GLOBAL): boolean {
  const e = String(rol.iempresa ?? "").trim();
  return !e || e === global || e === empresa;
}

/** Normaliza el ambito: vacio/todas/all -> global; el resto en minusculas. */
export function normalizarAmbito(v: string | null | undefined, global: string = EMPRESA_GLOBAL): string {
  const t = String(v ?? "").trim().toLowerCase();
  if (!t || t === "todas" || t === "all") return global;
  return t;
}

/** Ordena roles del que mas puede al que menos (nivel desc, luego clave). */
function ordenarRoles(roles: RolResumen[]): RolResumen[] { return [...roles].sort((a, b) => Number(b.nivel ?? 0) - Number(a.nivel ?? 0) || a.clave.localeCompare(b.clave)); }

/**
 * Permiso EFECTIVO de un usuario: recorre sus roles y, para cada accion del catalogo, gana la primera
 * respuesta (comodin si el rol lo trae, si no la celda explicita; el rol puede negar en concreto lo que
 * el comodin le daria). La union entre roles es "cualquiera que lo permita".
 */
export function effectivePermissions(roles: readonly CeldasRol[], catalogo: readonly string[]): Record<string, boolean> {
  const salida: Record<string, boolean> = {};
  for (const clave of catalogo) {
    let permitido = false;
    for (const { celdas } of roles) {
      if (celdas.has(clave)) {
        if (celdas.get(clave) === true) {
          permitido = true;
          break;
        }
        continue;
      }
      if (celdas.get(COMODIN) === true) {
        permitido = true;
        break;
      }
    }
    salida[clave] = permitido;
  }
  return salida;
}

/** Fila de rol -> resumen publico (lo que ve el front). */
export function resumenDe(r: Record<string, unknown>): RolResumen {
  return { irol: String(r["irol"]), iempresa: r["iempresa"] == null ? null : String(r["iempresa"]), grupo: r["grupo"] == null ? null : String(r["grupo"]), clave: String(r["clave"]), nombre: String(r["nombre"]), descripcion: r["descripcion"] == null ? null : String(r["descripcion"]), etiqueta: r["etiqueta"] == null ? null : String(r["etiqueta"]), nivel: Number(r["nivel"] ?? 0), sistema: r["sistema"] === true };
}

/** Un rol de la base aplicable a la empresa, ya como resumen publico (los inactivos no aplican). */
export function rolesVigentes(roles: readonly RolFila[], empresa: string, global: string = EMPRESA_GLOBAL): RolResumen[] {
  const aplicables = roles.filter((r) => r.bactivo !== false && aplicaEnEmpresa(r, empresa, global)).map(resumenDe);
  return ordenarRoles(aplicables);
}

/** El rol de MAYOR nivel entre los vigentes (para el badge y el endpoint de mis permisos). */
export function rolPrincipal(roles: RolResumen[]): RolResumen | null { return roles[0] ?? null; }

/** `irol` de un rol del ambito (la clave si es global, "empresa:clave" si es de empresa). */
export function irolPara(empresa: string, clave: string, global: string = EMPRESA_GLOBAL): string { return empresa === global ? clave : empresa + ":" + clave; }

/**
 * Un rol global solo lo toca quien tiene comodin; no se toca el de otra empresa ni uno de nivel igual o superior.
 */
export function exigirEditable(actor: NivelActor, empresa: string, rol: RolFila, global: string = EMPRESA_GLOBAL): void {
  const ambito = rol.iempresa == null ? global : String(rol.iempresa);
  if (ambito === global && !actor.comodin && !actor.editaPermisos) throw new HttpError(403, "Solo quien puede editar los permisos edita los roles globales");
  if (ambito !== global && ambito !== empresa) throw new HttpError(403, MOTIVO_ROL_DE_OTRA_EMPRESA);
  if (!actor.comodin && Number(rol.nivel ?? 0) >= actor.nivel) throw new HttpError(403, "No puedes editar un rol de nivel igual o superior al tuyo");
}

/**
 * Celdas iniciales de la matriz de un rol de la semilla: el comodin y su lista explicita de acciones.
 * Toda accion de la lista tiene que existir en el catalogo: si no, la celda se guardaria pero NUNCA concederia
 * nada (el permiso se resuelve por ACCION del catalogo) y el rol perderia permisos sin que nadie lo note.
 */
export function aplicarMatrizSemilla(rol: { clave: string; permisos: "*" | readonly string[] }, catalogo: readonly string[]): { clave: string; permitido: boolean }[] {
  if (rol.permisos === "*") return [{ clave: COMODIN, permitido: true }, ...catalogo.map((clave) => ({ clave, permitido: true }))];
  const conocidas = new Set(catalogo);
  const desconocidas = rol.permisos.filter((clave) => !conocidas.has(clave));
  if (desconocidas.length) throw new Error(`El rol "${rol.clave}" de la semilla trae acciones que no estan en el catalogo: ${desconocidas.join(", ")}`);
  return rol.permisos.map((clave) => ({ clave, permitido: true }));
}

/** La clave de la accion que se comprueba: la de la ruta, traducida por los alias del consumidor. */
export function actionKey(aliases: Record<string, string>, accion: string): string { return aliases[accion] ?? accion; }

/**
 * La decision cuando la accion NO esta en el catalogo: el comodin de un rol lo permite todo (tambien lo que no
 * esta en el catalogo); si no, se permite o se niega segun `denyByDefault` (la puerta solo empieza a negar cuando
 * el consumidor la configura).
 */
export function decisionOutsideCatalog(comodin: boolean, denyByDefault: boolean, clave: string): { allowed: boolean; reason?: string; value?: boolean } {
  if (comodin) return { allowed: true, value: true };
  if (denyByDefault) return { allowed: false, reason: "La accion no esta en el catalogo: " + clave };
  return { allowed: true, value: true };
}

/** La matriz de un rol contra el catalogo: una celda por accion (el comodin concede lo que no tiene celda). */
export function celdasDeMatriz(acciones: readonly ActionRow[], celdas: ReadonlyMap<string, boolean>): CeldaMatriz[] {
  return acciones.map((a) => ({ clave: a.clave, grupo: a.grupo, descripcion: a.descripcion, orden: a.orden, permitido: celdas.get(a.clave) ?? (celdas.get(COMODIN) === true) }));
}

/** La fila de un rol nuevo (la que se inserta): el `irol` ya trae el ambito. */
export function roleData(irol: string, ambito: string, ambitoGlobal: string, input: CrearRolInput, fhcre: string): Record<string, unknown> {
  return { irol, iempresa: ambito === ambitoGlobal ? null : ambito, clave: input.clave, nombre: input.nombre, descripcion: input.descripcion ?? null, etiqueta: input.etiqueta ?? null, nivel: input.nivel ?? 10, sistema: false, bactivo: true, fhcre };
}

/** Los cambios de un rol (lo que se escribe: `undefined` = no se toca). */
export function cambiosDeRol(input: EditarRolInput): Record<string, unknown> {
  return Object.fromEntries(Object.entries({ nombre: input.nombre, descripcion: input.descripcion, etiqueta: input.etiqueta, nivel: input.nivel, bactivo: input.bactivo }).filter(([, v]) => v !== undefined));
}

/**
 * Si el actor puede asignar ese rol al usuario: los globales se asignan en ambito global, un rol de otra empresa
 * no, y un rol de nivel igual o superior al del actor tampoco (salvo que el actor tenga el comodin).
 */
export function assignmentReason(rol: RolFila, ambito: string, ambitoGlobal: string, actor: NivelActor): string | null {
  const ambitoRol = rol.iempresa == null ? ambitoGlobal : String(rol.iempresa);
  if (ambitoRol === ambitoGlobal && ambito !== ambitoGlobal) return "Los roles globales se asignan en ambito global";
  if (ambitoRol !== ambitoGlobal && ambitoRol !== ambito) return MOTIVO_ROL_DE_OTRA_EMPRESA;
  if (!actor.comodin && Number(rol.nivel ?? 0) >= actor.nivel) return "No puedes asignar un rol de nivel igual o superior al tuyo";
  return null;
}

/** Las celdas encendidas que NO son el comodin y que el catalogo no conoce (no concedes nada: hay que avisar). */
export function desconocidasDe(celdas: readonly { clave: string; permitido: boolean }[], catalogo: readonly string[]): string[] {
  const conocidas = new Set(catalogo);
  const encendidas = [...new Set(celdas.filter((celda) => celda.permitido === true).map((celda) => celda.clave))].filter((clave) => clave !== COMODIN);
  return encendidas.filter((clave) => !conocidas.has(clave));
}

/** Las migraciones de datos del plugin (las tablas viejas de permisos): las declara el plugin, no el núcleo. */
export * from "./migration.ts";

/* Alias de compatibilidad (migración de idioma, 11-dic-2026): el nombre viejo sigue funcionando para
   los consumidores que aún lo usan. Se retira en la Ola 6 del plan de idioma. */
/** @deprecated Renombrado a `effectivePermissions` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const permisosEfectivos = effectivePermissions;
/** @deprecated Renombrado a `actionKey` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const claveDeAccion = actionKey;
/** @deprecated Renombrado a `decisionOutsideCatalog` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const decisionFueraDeCatalogo = decisionOutsideCatalog;
/** @deprecated Renombrado a `roleData` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const datosDeRol = roleData;
/** @deprecated Renombrado a `assignmentReason` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const motivoDeAsignacion = assignmentReason;
