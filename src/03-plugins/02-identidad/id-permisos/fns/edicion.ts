/**
 * fns/edicion.ts (plugin de permisos RBAC) — la EDICIÓN de un rol: su `irol` (global o de empresa), quién puede
 * tocarlo, la matriz inicial de la semilla, la fila que se inserta y los cambios que se escriben. Sin base ni HTTP: el
 * server cablea, aquí se decide.
 *
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/permisos.md
 */
import { HttpError } from "@Jeff-Aporta/DER/src/00-common/base.ts";
import type { CrearRolInput, EditarRolInput, NivelActor, RolFila } from "@Jeff-Aporta/DER/src/03-plugins/02-identidad/id-permisos/schemas.ts";
import { COMODIN, EMPRESA_GLOBAL, MOTIVO_ROL_DE_OTRA_EMPRESA } from "@Jeff-Aporta/DER/src/03-plugins/02-identidad/id-permisos/schemas.ts";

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

/** La fila de un rol nuevo (la que se inserta): el `irol` ya trae el ambito. */
export function datosDeRol(irol: string, ambito: string, ambitoGlobal: string, input: CrearRolInput, fhcre: string): Record<string, unknown> {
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
export function motivoDeAsignacion(rol: RolFila, ambito: string, ambitoGlobal: string, actor: NivelActor): string | null {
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
