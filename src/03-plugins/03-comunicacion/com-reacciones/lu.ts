/**
 * lu.ts (plugin de reacciones) — la LÓGICA del plugin: las operaciones de negocio y las funciones puras.
 * Sin base de datos propia ni HTTP: las operaciones trabajan sobre el controller que les pasa el server (que lo cablea).
 *
 * - `reaccionar` / `quitar`: la reacción de un usuario sobre una entidad (una por usuario y entidad).
 * - `resumen` / `votantes`: las métricas y quién reaccionó (las reacciones no son anónimas).
 * - Las puras: la paginación normalizada, el resumen construido y la validación del contrato.
 *
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/reacciones.md
 */
import { ValidationError } from "@Jeff-Aporta/DER/src/00-common/base.ts";
import { zodMessage } from "@Jeff-Aporta/DER/src/01-objects/zod.ts";
import { type ControladorReacciones, MAX_FILAS_RESUMEN, MAX_FILAS_VOTANTES, MAX_IREFS_RESUMEN, MAX_PAGE_VOTANTES, type OpcionesVotantes, type PaginaVotantes, PAGE_SIZE_VOTANTES, type ReaccionarInput, type ReaccionFila, type ResumenReacciones, type VotanteReaccion, ZReaccionar } from "@Jeff-Aporta/DER/src/03-plugins/03-comunicacion/com-reacciones/schemas.ts";

/** Valida la reacción con el contrato del plugin (400 si no cuadra). */
export function validarReaccion(input: unknown): ReaccionarInput {
  const r = ZReaccionar.safeParse(input);
  if (!r.success) throw new ValidationError(zodMessage(r.error));
  return r.data;
}

/** Normaliza la paginación: la página desde 1 y el tamaño entre 1 y el máximo. */
export function paginaDeVotantes(page: number | null | undefined, pageSize: number | null | undefined): { page: number; pageSize: number } {
  const p = Math.max(1, Math.trunc(Number(page ?? 1)) || 1);
  const ps = Math.max(1, Math.trunc(Number(pageSize ?? PAGE_SIZE_VOTANTES)) || PAGE_SIZE_VOTANTES);
  return { page: p, pageSize: Math.min(MAX_PAGE_VOTANTES, ps) };
}

/** La fila plana de una reacción (la que sale de la base, con sus columnas sueltas). */
export function reaccionDe(fila: Record<string, unknown>): ReaccionFila {
  return { tdespacio: String(fila["tdespacio"] ?? ""), iref: String(fila["iref"] ?? ""), iusuario: String(fila["iusuario"] ?? ""), reaccion: String(fila["reaccion"] ?? "") };
}

/** El resumen de cada entidad: total, cuántas por reacción y la de quien consulta (o null). */
export function resumenDeReacciones(filas: readonly ReaccionFila[], usuario: string | null): Record<string, ResumenReacciones> {
  const out: Record<string, ResumenReacciones> = {};
  for (const f of filas) {
    const resumen = out[f.iref] ?? { total: 0, porReaccion: {}, mia: null };
    resumen.total++;
    resumen.porReaccion[f.reaccion] = (resumen.porReaccion[f.reaccion] ?? 0) + 1;
    if (usuario && f.iusuario === usuario) resumen.mia = f.reaccion;
    out[f.iref] = resumen;
  }
  return out;
}

/** Reacciona (o cambia la reacción) de `usuario` sobre la entidad. */
export async function reaccionar(ctrl: ControladorReacciones, usuario: string, input: unknown): Promise<ReaccionFila> {
  const i = validarReaccion(input);
  if (!usuario) throw new ValidationError("Reaccionar requiere iniciar sesión");
  const claves = { tdespacio: i.tdespacio, iref: i.iref, iusuario: usuario };
  const datos = { ...claves, reaccion: i.reaccion };
  const actual = await ctrl.get(claves);
  if (!actual) return ctrl.post(datos);
  const guardada = await ctrl.put(datos);
  return guardada ?? actual;
}

/** Retira la reacción de `usuario` (la reacción, a diferencia de la calificación, se puede quitar). */
export async function quitar(ctrl: ControladorReacciones, usuario: string, tdespacio: string, iref: string): Promise<boolean> {
  const claves = { tdespacio, iref, iusuario: usuario };
  const actual = await ctrl.get(claves);
  if (!actual) return false;
  await ctrl.delete(claves);
  return true;
}

/** Resumen de VARIAS entidades en una sola consulta: total, por reacción y la de `usuario`. */
export async function resumenReacciones(ctrl: ControladorReacciones, tdespacio: string, irefs: string[], usuario: string | null): Promise<Record<string, ResumenReacciones>> {
  const out: Record<string, ResumenReacciones> = {};
  for (const r of irefs) out[r] = { total: 0, porReaccion: {}, mia: null };
  if (!irefs.length) return out;
  const filas = await ctrl.query({ where: { tdespacio, iref: irefs.slice(0, MAX_IREFS_RESUMEN) }, select: ["iref", "iusuario", "reaccion"], pageSize: MAX_FILAS_RESUMEN });
  const calculado = resumenDeReacciones(filas, usuario);
  for (const iref of Object.keys(calculado)) {
    const resumen = calculado[iref];
    if (!resumen) continue;
    if (out[iref]) out[iref] = resumen;
  }
  return out;
}

/** Quién reaccionó (paginado; opcionalmente sólo una reacción): para el modal de votantes. */
export async function votantes(ctrl: ControladorReacciones, tdespacio: string, iref: string, opciones: OpcionesVotantes): Promise<PaginaVotantes> {
  const { page, pageSize } = paginaDeVotantes(opciones.page, opciones.pageSize);
  const where: Record<string, unknown> = { tdespacio, iref };
  if (opciones.reaccion) where["reaccion"] = opciones.reaccion;
  const filas = await ctrl.query({ where, select: ["iusuario", "reaccion"], orderBy: ["iusuario"], pageSize: MAX_FILAS_VOTANTES });
  const todos: VotanteReaccion[] = filas.map((f) => ({ iusuario: f.iusuario, reaccion: f.reaccion }));
  return { filas: todos.slice((page - 1) * pageSize, page * pageSize), total: todos.length, page, pageSize };
}
