/**
 * schemas.ts (plugin `historial`) — tipos, contratos Zod y constantes del historial de acciones: quién hizo qué, desde
 * dónde y qué cambió. Sólo `zod`.
 *
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/historial.md
 */
import { z } from "zod";
import type { McpPluginDef } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";

/** La acción (permiso) que abre la lectura del historial. */
export const PERMISO_VER_HISTORIAL = "historial.ver";
/** Filas por página si no se pide otra cosa. */
const LIMITE_POR_DEFECTO = 50;
/** Lo más que se puede pedir en una página. */
const LIMITE_MAXIMO = 200;
/** Lo más largo que se guarda de un texto dentro de `antes`, `despues` o `detalle`. */
export const HISTORIAL_MAX_TEXTO = 2000;
/** Lo más hondo que se recorre un valor anidado. */
export const HISTORIAL_MAX_PROFUNDIDAD = 8;

/** Configuración: los campos que NUNCA se guardan, además de los que delatan un secreto por su nombre. */
export const ZHistorialConfig = z.strictObject({ nunca: z.array(z.string().min(1)).default([]), nuncaPorEntidad: z.record(z.string(), z.array(z.string().min(1))).default({}) });
/** Configuración ya validada. */
export type HistorialConfig = z.infer<typeof ZHistorialConfig>;

/** Zod de quién actúa: su id y cómo se llamaba EN ESE MOMENTO (se copia: no se busca después). */
const ZActorHistorial = z.strictObject({ id: z.string().min(1).max(120), nombre: z.string().max(200).nullish(), apodo: z.string().max(120).nullish(), telefono: z.string().max(80).nullish() });
/** Quién actúa. */
export type ActorHistorial = z.infer<typeof ZActorHistorial>;

/** Un registro cualquiera: el de antes o el de después. */
const ZRegistro = z.record(z.string(), z.unknown());
/** Zod de una acción por guardar. `actor: null` es una tarea automática, sin persona detrás. */
export const ZAccionHistorial = z.strictObject({ accion: z.string().trim().min(1).max(120), actor: ZActorHistorial.nullable(), app: z.string().max(120).nullish(), empresa: z.string().max(120).nullish(), entidad: z.string().max(120).nullish(), entidadId: z.string().max(200).nullish(), antes: ZRegistro.nullish(), despues: ZRegistro.nullish(), detalle: ZRegistro.nullish() });
/** Una acción por guardar. */
export type AccionHistorial = z.infer<typeof ZAccionHistorial>;

/** Una fecha que se pueda leer. */
const ZFecha = z.string().refine((v) => !Number.isNaN(Date.parse(v)), "La fecha no es válida");
/** Zod de los filtros de lectura (llegan por la query). */
export const ZFiltrosHistorial = z.strictObject({ persona: z.string().min(1).optional(), empresa: z.string().min(1).optional(), app: z.string().min(1).optional(), entidad: z.string().min(1).optional(), entidadId: z.string().min(1).optional(), accion: z.string().min(1).optional(), desde: ZFecha.optional(), hasta: ZFecha.optional(), cursor: z.string().min(1).optional(), limite: z.coerce.number().int().min(1).max(LIMITE_MAXIMO).default(LIMITE_POR_DEFECTO) });
/** Filtros de lectura ya validados. */
export type FiltrosHistorial = z.infer<typeof ZFiltrosHistorial>;
/** Filtros tal como los escribe quien consulta. */
export type ConsultaHistorial = z.input<typeof ZFiltrosHistorial>;

/** Lo que se le deja ver a una sesión: `null` = todo; una lista = solo esas empresas (vacía = ninguna). */
export type AlcanceHistorial = { empresas: string[] | null };

/** Una acción guardada, como la recibe quien consulta. */
export type FilaHistorial = { id: string; fecha: string; accion: string; actor: { id: string; nombre: string | null; apodo: string | null; telefono: string | null } | null; app: string | null; empresa: string | null; entidad: string | null; entidadId: string | null; ip: string | null; antes: Record<string, unknown> | null; despues: Record<string, unknown> | null; omitidos: string[]; detalle: Record<string, unknown> | null };
/** Una página: las filas, de la más nueva a la más vieja, y el cursor de la siguiente (`null` = no hay más). */
export type PaginaHistorial = { filas: FilaHistorial[]; siguiente: string | null };
/** Lo que cambió, ya sin secretos: solo los campos distintos y los nombres de los que se callaron. */
export type CambioHistorial = { antes: Record<string, unknown> | null; despues: Record<string, unknown> | null; omitidos: string[] };
/** Un valor limpio y los nombres de los campos que se quitaron de él. */
export type ValorLimpio = { valor: unknown; omitidos: string[] };

/** Lo que se publica por MCP: solo la lectura, que pasa por su ruta (mismo permiso y mismo alcance). */
export const MCP_HISTORIAL: McpPluginDef = { entidades: [], acciones: [], procedimientos: ["historial"], descripciones: { historial: "Quién hizo cada cosa, desde dónde y qué cambió (filtros por persona, empresa y fecha; avanza con cursor)." } };
