/**
 * schemas.ts (plugin de reacciones) — tipos (uno por línea), contratos Zod y constantes: TODA entidad puede recibir
 * reacciones (publicaciones, comentarios, tiquetes, mensajes…), con el CATÁLOGO de tipos que declara cada app.
 * El modelo es el de una red social (tipo Facebook/Teams): la reacción es un TIPO del catálogo (su código y su emoji),
 * una persona puede dejar una o varias según lo que diga la configuración de la app, y los conteos salen por tipo.
 * La PK es (tdespacio, iref, iusuario, reaccion): una fila por persona y tipo sobre la entidad.
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/reacciones.md
 */
import { z } from "zod";

import type { Include, McpPluginDef, QuerySpecShape, RefDespacio, SessionInfo, RenombreTabla } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import { ZRefDespacio } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";

/** Cuántas reacciones admite una persona por entidad si la app no dice otra cosa (una: el modelo de Facebook). */
export const MAX_REACCIONES_POR_USUARIO = 1;

/** El tope duro de reacciones por persona (lo que la app puede pedir en su configuración). */
export const MAX_REACCIONES_LIMITE = 10;

/** Cuántos tipos admite el catálogo de una app. */
export const MAX_TIPOS_REACCION = 50;

/** La longitud del código de un tipo de reacción (la columna y el contrato). */
export const LONGITUD_CODIGO = 64;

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

/** El valor de las sondas de la migración (las filas que se insertan y se borran para saber qué PK tiene la tabla). */
export const SONDA_MIGRACION = "__migra__";

/** Los campos de una reacción (los que se copian de la tabla vieja a la nueva en la migración). */
export const CAMPOS_REACCION = ["tdespacio", "iref", "iusuario", "reaccion"];

/** Un tipo de reacción del catálogo: el código (estable, el que se guarda), el emoji que se pinta y su nombre. */
export type TipoReaccion = { codigo: string; emoji: string; nombre: string | null; orden: number | null };

/** El catálogo de una app: sus tipos y cuántas reacciones admite cada persona (si no lo dice, el general). */
export type CatalogoReacciones = { tipos: TipoReaccion[]; maxPorUsuario: number | null };

/** La configuración del plugin: el catálogo POR APP (la clave es el `iapp`), el máximo por persona y si se admite un código fuera del catálogo. */
export type ReaccionesConfig = { catalogo: Record<string, CatalogoReacciones>; maxPorUsuario: number; permitirCodigoLibre: boolean };

/** Fila de una reacción: el tipo (código) que una persona puso sobre la entidad. */
export type ReaccionFila = RefDespacio & { iusuario: string; reaccion: string };

/** Datos para reaccionar (o cambiar la reacción) sobre una entidad. */
export type ReaccionarInput = RefDespacio & { reaccion: string };

/** Lo que pasó al reaccionar: si la reacción se puso, se retiró o se cambió por otra. */
export type AccionReaccion = "puesta" | "retirada" | "cambiada";

/** Lo que pasó al reaccionar: la acción, el tipo que queda (con su emoji) y las reacciones de quien actuó. */
export type ResultadoReaccion = { accion: AccionReaccion; reaccion: string | null; emoji: string | null; anterior: string | null; mias: string[] };

/** El resumen de una entidad: el total, cuántas por tipo y las del usuario que consulta. */
export type ResumenReacciones = { total: number; porTipo: Record<string, number>; mias: string[] };

/** Quién reaccionó y con qué (las reacciones no son anónimas: se pueden auditar). */
export type VotanteReaccion = { iusuario: string; reaccion: string };

/** Página de votantes de una entidad. */
export type PaginaVotantes = { filas: VotanteReaccion[]; total: number; page: number; pageSize: number };

/** Filtros de la página de votantes: sólo un tipo (o todos) y la paginación. */
export type OpcionesVotantes = { reaccion?: string | null; page?: number; pageSize?: number };

/** El catálogo que ve el front: los tipos de la app y cuántas reacciones admite cada persona. */
export type CatalogoVisto = { iapp: string | null; tipos: TipoReaccion[]; maxPorUsuario: number };

/** El evento de una reacción (lo que va hacia las notificaciones: quién reaccionó y sobre qué). */
export type EventoReaccion = { tipo: AccionReaccion; tdespacio: string; iref: string; iusuario: string; reaccion: string; emoji: string; anterior: string | null; iapp: string | null };

/** Los servicios que el consumidor da al plugin: el evento hacia las notificaciones y el contexto (la app activa). */
export type ServiciosReacciones = { alReaccionar?: (evento: EventoReaccion) => unknown; contexto?: (request: Request, sesion: SessionInfo | null) => Promise<{ iapp?: string | null } | null> };

/** El contexto de la lógica: la configuración del plugin y la app activa. */
export type ContextoReacciones = { cfg: ReaccionesConfig; iapp: string | null };

/**
 * Lo que la lógica del plugin necesita del controller de reacciones (el server se lo pasa). Es un contrato propio:
 * así `fns/` no depende del servidor y la misma lógica sirve para cualquier motor.
 */
export type ControladorReacciones = { get(clave: Record<string, unknown>, ctx?: { include?: Include }): Promise<ReaccionFila | null>; post(fila: Record<string, unknown>): Promise<ReaccionFila>; delete(clave: Record<string, unknown>): Promise<ReaccionFila | null>; query(consulta: QuerySpecShape, ctx?: { include?: Include }): Promise<ReaccionFila[]> };

/** Verbos de servidor de reacciones (sin HTTP): el consumidor pone su propia sesión delante (y la app, si quiere el catálogo). */
export type VerbosReacciones = { reaccionar(usuario: string, input: ReaccionarInput, iapp?: string | null): Promise<ResultadoReaccion>; cambiar(usuario: string, input: ReaccionarInput, iapp?: string | null): Promise<ResultadoReaccion>; quitar(usuario: string, tdespacio: string, iref: string, reaccion?: string | null, iapp?: string | null): Promise<ResultadoReaccion>; resumen(tdespacio: string, irefs: string[], usuario?: string | null): Promise<Record<string, ResumenReacciones>>; votantes(tdespacio: string, iref: string, opciones?: OpcionesVotantes): Promise<PaginaVotantes>; catalogo(iapp?: string | null): Promise<CatalogoVisto> };

/** Zod de un tipo de reacción del catálogo. */
export const ZTipoReaccion = z.strictObject({ codigo: z.string().trim().min(1).max(LONGITUD_CODIGO), emoji: z.string().trim().min(1).max(16), nombre: z.string().trim().max(80).nullish().default(null), orden: z.number().int().min(0).max(999).nullish().default(null) });

/** Zod del catálogo de una app. */
export const ZCatalogoReacciones = z.strictObject({ tipos: z.array(ZTipoReaccion).max(MAX_TIPOS_REACCION).default([]), maxPorUsuario: z.number().int().min(1).max(MAX_REACCIONES_LIMITE).nullish().default(null) });

/** Zod de la configuración del plugin. */
export const ZReaccionesConfig = z.strictObject({ catalogo: z.record(z.string().min(1).max(40), ZCatalogoReacciones).default({}), maxPorUsuario: z.number().int().min(1).max(MAX_REACCIONES_LIMITE).default(MAX_REACCIONES_POR_USUARIO), permitirCodigoLibre: z.boolean().default(true) });

/** Zod de la reacción sobre una entidad. */
export const ZReaccionar = ZRefDespacio.extend({ reaccion: z.string().trim().min(1).max(LONGITUD_CODIGO) });

/** Zod de la retirada de una reacción (la de un tipo o todas las de la persona sobre la entidad). */
export const ZQuitarReaccion = z.strictObject({ tdespacio: z.string().trim().min(1).max(60), iref: z.string().trim().min(1).max(120), reaccion: z.string().trim().min(1).max(LONGITUD_CODIGO).nullish() });

/** Lo que el plugin publica por MCP (sis-mcp lo lee como `def.mcp`): la entidad y sus procedimientos. */
export const MCP_REACCIONES: McpPluginDef = {
  entidades: ["reacciones"],
  acciones: ["listar", "ver", "crear", "editar", "borrar"],
  procedimientos: ["reaccionar", "cambiar", "quitar", "resumen", "votantes", "catalogo"],
  descripciones: {
    reaccionar: "Conmuta la reaccion de la sesion sobre la entidad (si la tenia, la quita).",
    cambiar: "Deja la reaccion de la sesion sobre la entidad exactamente como se pide.",
    quitar: "Retira la reaccion de la sesion (la de un tipo o todas).",
    resumen: "El resumen de reacciones de varias entidades (las de la sesion, en `mias`).",
    votantes: "Quien reacciono (no anonimo), paginado.",
    catalogo: "Los tipos de reaccion de la app y cuantas admite cada persona.",
  },
  fichas: {
    reacciones_crear: { resumen: "Reaccionar con {reaccion} a {tdespacio} {iref}" },
    reacciones_editar: { resumen: "Cambiar la reacción a {tdespacio} {iref}" },
    reacciones_borrar: { resumen: "Quitar la reacción {reaccion} de {tdespacio} {iref}", delicada: true },
    reaccionar: { resumen: "Poner o quitar {reaccion} en {tdespacio} {iref}" },
    cambiar: { resumen: "Dejar {reaccion} como tu reacción a {tdespacio} {iref}" },
    quitar: { resumen: "Quitar tu reacción de {tdespacio} {iref}" },
  },
};

/** Los renombres de las tablas de este plugin (los nombres viejos): los aplica el router al sembrar (idempotentes). */
export const RENOMBRES_REACCIONES: readonly RenombreTabla[] = [
  { de: "reacciones_reacciones", a: "com_reacciones" },
];
