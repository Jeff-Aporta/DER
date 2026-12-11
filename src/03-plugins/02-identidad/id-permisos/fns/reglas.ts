/**
 * fns/reglas.ts (plugin de permisos RBAC) — las REGLAS puras de los roles: su ámbito (global o de empresa), su etiqueta,
 * su orden por nivel y los permisos efectivos de un usuario (la unión de los roles vigentes). Sin base ni HTTP: el server
 * cablea, aquí se decide.
 *
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/permisos.md
 */
import type { CeldasRol, RolFila, RolResumen } from "@Jeff-Aporta/DER/src/03-plugins/02-identidad/id-permisos/schemas.ts";
import { COMODIN, EMPRESA_GLOBAL } from "@Jeff-Aporta/DER/src/03-plugins/02-identidad/id-permisos/schemas.ts";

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
export function permisosEfectivos(roles: readonly CeldasRol[], catalogo: readonly string[]): Record<string, boolean> {
  const salida: Record<string, boolean> = {};
  for (const clave of catalogo) {
    let permitido = false;
    for (const { celdas } of roles) {
      if (celdas.has(clave)) {
        if (celdas.get(clave) === true) { permitido = true; break; }
        continue;
      }
      if (celdas.get(COMODIN) === true) { permitido = true; break; }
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
