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

import type { Include, McpPluginDef, QuerySpecShape, RefSlow, SessionInfo, TableRename } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import { ZRefSlow } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";

/** Cuántas reacciones admite una persona por entidad si la app no dice otra cosa (una: el modelo de Facebook). */
export const MAX_REACTIONS_POR_USUARIO = 1
/** @deprecated Renombrado a `MAX_REACTIONS_POR_USUARIO` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const MAX_REACCIONES_POR_USUARIO = MAX_REACTIONS_POR_USUARIO;
;

/** El tope duro de reacciones por persona (lo que la app puede pedir en su configuración). */
export const MAX_REACTIONS_LIMIT = 10
/** @deprecated Renombrado a `MAX_REACTIONS_LIMIT` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const MAX_REACCIONES_LIMITE = MAX_REACTIONS_LIMIT;
;

/** Cuántos tipos admite el catálogo de una app. */
export const MAX_TIPOS_REACCION = 50;

/** La longitud del código de un tipo de reacción (la columna y el contrato). */
export const LENGTH_CODE = 64
/** @deprecated Renombrado a `LENGTH_CODE` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const LONGITUD_CODIGO = LENGTH_CODE;
;

/** Tamaño de página por defecto en la lista de votantes. */
export const PAGE_SIZE_VOTERS = 20
/** @deprecated Renombrado a `PAGE_SIZE_VOTERS` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const PAGE_SIZE_VOTANTES = PAGE_SIZE_VOTERS;
;

/** Tamaño de página máximo en la lista de votantes. */
export const MAX_PAGE_VOTERS = 100
/** @deprecated Renombrado a `MAX_PAGE_VOTERS` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const MAX_PAGE_VOTANTES = MAX_PAGE_VOTERS;
;

/** Cuántas referencias se aceptan de una vez en el resumen de varias entidades. */
export const MAX_IREFS_SUMMARY = 200
/** @deprecated Renombrado a `MAX_IREFS_SUMMARY` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const MAX_IREFS_RESUMEN = MAX_IREFS_SUMMARY;
;

/** Cuántas filas se leen de una vez para construir el resumen. */
export const MAX_ROWS_SUMMARY = 1000
/** @deprecated Renombrado a `MAX_ROWS_SUMMARY` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const MAX_FILAS_RESUMEN = MAX_ROWS_SUMMARY;
;

/** Cuántas filas se leen de una vez para la página de votantes. */
export const MAX_ROWS_VOTERS = 1000
/** @deprecated Renombrado a `MAX_ROWS_VOTERS` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const MAX_FILAS_VOTANTES = MAX_ROWS_VOTERS;
;

/** El valor de las sondas de la migración (las filas que se insertan y se borran para saber qué PK tiene la tabla). */
export const PROBE_MIGRACION = "__migra__"
/** @deprecated Renombrado a `PROBE_MIGRACION` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const SONDA_MIGRACION = PROBE_MIGRACION;
;

/** Los campos de una reacción (los que se copian de la tabla vieja a la nueva en la migración). */
export const FIELDS_REACCION = ["tdespacio", "iref", "iusuario", "reaccion"]
/** @deprecated Renombrado a `FIELDS_REACCION` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const CAMPOS_REACCION = FIELDS_REACCION;
;

/** Un tipo de reacción del catálogo: el código (estable, el que se guarda), el emoji que se pinta y su nombre. */
export type ReactionType = { codigo: string; emoji: string; nombre: string | null; orden: number | null };

/** El catálogo de una app: sus tipos y cuántas reacciones admite cada persona (si no lo dice, el general). */
export type ReactionsCatalog = { tipos: ReactionType[]; maxPorUsuario: number | null };

/** La configuración del plugin: el catálogo POR APP (la clave es el `iapp`), el máximo por persona y si se admite un código fuera del catálogo. */
export type ReactionsConfig = { catalogo: Record<string, ReactionsCatalog>; maxPorUsuario: number; permitirCodigoLibre: boolean };

/** Fila de una reacción: el tipo (código) que una persona puso sobre la entidad. */
export type ReactionRow = RefSlow & { iusuario: string; reaccion: string };

/** Datos para reaccionar (o cambiar la reacción) sobre una entidad. */
export type ReaccionarInput = RefSlow & { reaccion: string };

/** Lo que pasó al reaccionar: si la reacción se puso, se retiró o se cambió por otra. */
export type ReactionAction = "puesta" | "retirada" | "cambiada";

/** Lo que pasó al reaccionar: la acción, el tipo que queda (con su emoji) y las reacciones de quien actuó. */
export type ReactionResult = { accion: ReactionAction; reaccion: string | null; emoji: string | null; anterior: string | null; mias: string[] };

/** El resumen de una entidad: el total, cuántas por tipo y las del usuario que consulta. */
export type ReactionsSummary = { total: number; porTipo: Record<string, number>; mias: string[] };

/** Quién reaccionó y con qué (las reacciones no son anónimas: se pueden auditar). */
export type ReactionVoter = { iusuario: string; reaccion: string };

/** Página de votantes de una entidad. */
export type PageVoters = { filas: ReactionVoter[]; total: number; page: number; pageSize: number };
/** @deprecated Renombrado a `PageVoters` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type PaginaVotantes = PageVoters;


/** Filtros de la página de votantes: sólo un tipo (o todos) y la paginación. */
export type VoterOptions = { reaccion?: string | null; page?: number; pageSize?: number };

/** El catálogo que ve el front: los tipos de la app y cuántas reacciones admite cada persona. */
export type CatalogSeen = { iapp: string | null; tipos: ReactionType[]; maxPorUsuario: number };
/** @deprecated Renombrado a `CatalogSeen` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type CatalogoVisto = CatalogSeen;


/** El evento de una reacción (lo que va hacia las notificaciones: quién reaccionó y sobre qué). */
export type ReactionEvent = { tipo: ReactionAction; tdespacio: string; iref: string; iusuario: string; reaccion: string; emoji: string; anterior: string | null; iapp: string | null };

/** Los servicios que el consumidor da al plugin: el evento hacia las notificaciones y el contexto (la app activa). */
export type ReactionsServices = { alReaccionar?: (event: ReactionEvent) => unknown; contexto?: (request: Request, session: SessionInfo | null) => Promise<{ iapp?: string | null } | null> };

/** El contexto de la lógica: la configuración del plugin y la app activa. */
export type ReactionsContext = { cfg: ReactionsConfig; iapp: string | null };

/**
 * Lo que la lógica del plugin necesita del controller de reacciones (el server se lo pasa). Es un contrato propio:
 * así `fns/` no depende del servidor y la misma lógica sirve para cualquier motor.
 */
export type ReactionsController = { get(clave: Record<string, unknown>, ctx?: { include?: Include }): Promise<ReactionRow | null>; post(row: Record<string, unknown>): Promise<ReactionRow>; delete(clave: Record<string, unknown>): Promise<ReactionRow | null>; query(query: QuerySpecShape, ctx?: { include?: Include }): Promise<ReactionRow[]> };

/** Verbos de servidor de reacciones (sin HTTP): el consumidor pone su propia sesión delante (y la app, si quiere el catálogo). */
export type ReactionsVerbs = { reaccionar(usuario: string, input: ReaccionarInput, iapp?: string | null): Promise<ReactionResult>; cambiar(usuario: string, input: ReaccionarInput, iapp?: string | null): Promise<ReactionResult>; quitar(usuario: string, tdespacio: string, iref: string, reaccion?: string | null, iapp?: string | null): Promise<ReactionResult>; resumen(tdespacio: string, irefs: string[], usuario?: string | null): Promise<Record<string, ReactionsSummary>>; votantes(tdespacio: string, iref: string, options?: VoterOptions): Promise<PageVoters>; catalogo(iapp?: string | null): Promise<CatalogSeen> };

/** Zod de un tipo de reacción del catálogo. */
export const ZReactionType = z.strictObject({ codigo: z.string().trim().min(1).max(LENGTH_CODE), emoji: z.string().trim().min(1).max(16), nombre: z.string().trim().max(80).nullish().default(null), orden: z.number().int().min(0).max(999).nullish().default(null) });

/** Zod del catálogo de una app. */
export const ZReactionsCatalog = z.strictObject({ tipos: z.array(ZReactionType).max(MAX_TIPOS_REACCION).default([]), maxPorUsuario: z.number().int().min(1).max(MAX_REACTIONS_LIMIT).nullish().default(null) });

/** Zod de la configuración del plugin. */
export const ZReactionsConfig = z.strictObject({ catalogo: z.record(z.string().min(1).max(40), ZReactionsCatalog).default({}), maxPorUsuario: z.number().int().min(1).max(MAX_REACTIONS_LIMIT).default(MAX_REACTIONS_POR_USUARIO), permitirCodigoLibre: z.boolean().default(true) });

/** Zod de la reacción sobre una entidad. */
export const ZReaccionar = ZRefSlow.extend({ reaccion: z.string().trim().min(1).max(LENGTH_CODE) });

/** Zod de la retirada de una reacción (la de un tipo o todas las de la persona sobre la entidad). */
export const ZRemoveReaction = z.strictObject({ tdespacio: z.string().trim().min(1).max(60), iref: z.string().trim().min(1).max(120), reaccion: z.string().trim().min(1).max(LENGTH_CODE).nullish() });

/** Lo que el plugin publica por MCP (sis-mcp lo lee como `def.mcp`): la entidad y sus procedimientos. */
export const MCP_REACTIONS: McpPluginDef = {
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
}
/** @deprecated Renombrado a `MCP_REACTIONS` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const MCP_REACCIONES = MCP_REACTIONS;
;

/** Los renombres de las tablas de este plugin (los nombres viejos): los aplica el router al sembrar (idempotentes). */
export const RENAMES_REACTIONS: readonly TableRename[] = [
  { de: "reacciones_reacciones", a: "com_reacciones" },
]
/** @deprecated Renombrado a `RENAMES_REACTIONS` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const RENOMBRES_REACCIONES = RENAMES_REACTIONS;
;

/* Alias de compatibilidad (migración de idioma, 11-dic-2026): el nombre viejo sigue funcionando para
   los consumidores que aún lo usan. Se retira en la Ola 6 del plan de idioma. */
/** @deprecated Renombrado a `ReactionType` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type TipoReaccion = ReactionType;
/** @deprecated Renombrado a `ReactionsCatalog` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type CatalogReactions = ReactionsCatalog;
/** @deprecated Renombrado a `CatalogReactions` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type CatalogoReacciones = CatalogReactions;

/** @deprecated Renombrado a `ReactionsConfig` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type ReaccionesConfig = ReactionsConfig;
/** @deprecated Renombrado a `ReactionRow` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type ReaccionRow = ReactionRow;
/** @deprecated Renombrado a `ReaccionRow` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type ReaccionFila = ReaccionRow;

/** @deprecated Renombrado a `ReactionAction` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type ActionReaccion = ReactionAction;
/** @deprecated Renombrado a `ActionReaccion` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type AccionReaccion = ActionReaccion;

/** @deprecated Renombrado a `ReactionResult` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type ResultReaccion = ReactionResult;
/** @deprecated Renombrado a `ResultReaccion` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type ResultadoReaccion = ResultReaccion;

/** @deprecated Renombrado a `ReactionsSummary` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type SummaryReactions = ReactionsSummary;
/** @deprecated Renombrado a `SummaryReactions` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type ResumenReacciones = SummaryReactions;

/** @deprecated Renombrado a `ReactionVoter` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type VoterReaccion = ReactionVoter;
/** @deprecated Renombrado a `VoterReaccion` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type VotanteReaccion = VoterReaccion;

/** @deprecated Renombrado a `VoterOptions` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type OptionsVoters = VoterOptions;
/** @deprecated Renombrado a `OptionsVoters` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type OpcionesVotantes = OptionsVoters;

/** @deprecated Renombrado a `ReactionEvent` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type EventReaccion = ReactionEvent;
/** @deprecated Renombrado a `EventReaccion` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type EventoReaccion = EventReaccion;

/** @deprecated Renombrado a `ReactionsServices` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type ServicesReactions = ReactionsServices;
/** @deprecated Renombrado a `ServicesReactions` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type ServiciosReacciones = ServicesReactions;

/** @deprecated Renombrado a `ReactionsContext` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type ContextReactions = ReactionsContext;
/** @deprecated Renombrado a `ContextReactions` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type ContextoReacciones = ContextReactions;

/** @deprecated Renombrado a `ReactionsController` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type ControllerReactions = ReactionsController;
/** @deprecated Renombrado a `ControllerReactions` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type ControladorReacciones = ControllerReactions;

/** @deprecated Renombrado a `ReactionsVerbs` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type VerbsReactions = ReactionsVerbs;
/** @deprecated Renombrado a `VerbsReactions` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type VerbosReacciones = VerbsReactions;

/** @deprecated Renombrado a `ZReactionType` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const ZTipoReaccion = ZReactionType;
/** @deprecated Renombrado a `ZReactionsCatalog` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const ZCatalogReactions = ZReactionsCatalog
/** @deprecated Renombrado a `ZCatalogReactions` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const ZCatalogoReacciones = ZCatalogReactions;
;
/** @deprecated Renombrado a `ZReactionsConfig` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const ZReaccionesConfig = ZReactionsConfig;
/** @deprecated Renombrado a `ZRemoveReaction` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const ZRemoveReaccion = ZRemoveReaction
/** @deprecated Renombrado a `ZRemoveReaccion` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const ZQuitarReaccion = ZRemoveReaccion;
;
