/**
 * schemas.ts (plugin de reacciones) — tipos (uno por línea), contratos Zod y constantes: toda entidad puede recibir
 * reacciones (publicaciones, comentarios, tiquetes, mensajes…).
 * Una reacción es un emoji (o clave corta) que un usuario pone sobre una entidad; con eso salen las métricas de
 * reacciones más y menos usadas, y las de cada usuario.
 * La PK es (tdespacio, iref, iusuario): un usuario reacciona una vez por entidad.
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/reacciones.md
 */
import { z } from "zod";
import type { Include, QuerySpecShape, RefDespacio } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import { ZRefDespacio } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import type { Reaccion } from "@Jeff-Aporta/DER/src/03-plugins/00-common/schemas.ts";

/** Fila de una reacción. */
export type ReaccionFila = RefDespacio & { iusuario: string; reaccion: Reaccion };
/** Datos para reaccionar (o cambiar la reacción) sobre una entidad. */
export type ReaccionarInput = RefDespacio & { reaccion: string };
/** Zod de la reacción sobre una entidad. */
export const ZReaccionar = ZRefDespacio.extend({ reaccion: z.string().min(1).max(64) });
/** Resumen de una entidad: total, cuántas por reacción y la de quien consulta (o null). */
export type ResumenReacciones = { total: number; porReaccion: Record<string, number>; mia: string | null };
/** Quién reaccionó y con qué (las reacciones no son anónimas: se pueden auditar). */
export type VotanteReaccion = { iusuario: string; reaccion: string };
/** Página de votantes de una entidad. */
export type PaginaVotantes = { filas: VotanteReaccion[]; total: number; page: number; pageSize: number };
/** Filtros de la página de votantes: sólo una reacción (o todas) y la paginación. */
export type OpcionesVotantes = { reaccion?: string | null; page?: number; pageSize?: number };
/** Verbos de servidor de reacciones (sin HTTP): el consumidor pone su propia sesión delante. */
export type VerbosReacciones = { reaccionar(usuario: string, input: ReaccionarInput): Promise<ReaccionFila>; quitar(usuario: string, tdespacio: string, iref: string): Promise<boolean>; resumen(tdespacio: string, irefs: string[], usuario?: string | null): Promise<Record<string, ResumenReacciones>>; votantes(tdespacio: string, iref: string, opciones?: OpcionesVotantes): Promise<PaginaVotantes> };
/**
 * Lo que la lógica del plugin necesita del controller de reacciones (el server se lo pasa). Es un contrato propio:
 * así `lu.ts` no depende del servidor y la misma lógica sirve para cualquier motor.
 */
export type ControladorReacciones = { get(clave: Record<string, unknown>, ctx?: { include?: Include }): Promise<ReaccionFila | null>; post(fila: Record<string, unknown>): Promise<ReaccionFila>; put(fila: Record<string, unknown>): Promise<ReaccionFila | null>; delete(clave: Record<string, unknown>): Promise<ReaccionFila | null>; query(consulta: QuerySpecShape, ctx?: { include?: Include }): Promise<ReaccionFila[]> };
/** Tamaño de página por defecto en la lista de votantes. */
export const PAGE_SIZE_VOTANTES = 20;
/** Tamaño de página máximo en la lista de votantes. */
export const MAX_PAGE_VOTANTES = 100;
/** Cuántas referencias se aceptan de una vez en el resumen de varias entidades. */
export const MAX_IREFS_RESUMEN = 200;
/** Cuántas filas se leen de una vez para construir el resumen. */
export const MAX_FILAS_RESUMEN = 1000;
/** Cuántas filas se leen de una vez para la página de votantes. */
export const MAX_FILAS_VOTANTES = 1000;
