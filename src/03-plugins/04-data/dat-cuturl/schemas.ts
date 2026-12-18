/**
 * schemas.ts (plugin `cuturl`) — tipos (uno por línea), contratos Zod y constantes: el acortador de URLs de DER.
 *
 * Una tabla de enlaces cortos con un id EN BASE 36 (la bandera `b36`: el motor lo pone, `n.toString(36)`) y su
 * destino. El enlace público es `sitio.com/x/<id>` (el GATEWAY: `GET /x/<id>` responde 302 al destino) y el mismo
 * destino se puede CONSULTAR en JSON por `GET url/{id}`.
 *
 * Un enlace puede ser de UN SOLO USO (la primera vez que se abre lo consume: la segunda da 410) y puede caducar
 * (`expira` o `ttlMinutos`): es lo que sirve para un acceso de un solo uso (un login por WhatsApp, por ejemplo).
 *
 * NOTA DEL AUTOR (8-dic-2026): el código público en BASE 62 queda ELIMINADO. El id es el autoincremental en base 36
 * de la pk `b36` (G3) y `/x/<id>` usa ese id. Los códigos en base 62 que hubieran salido publicados siguen
 * redirigiendo gracias a la tabla de equivalencias `CODIGOS_LEGADOS`.
 *
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/cuturl.md
 */
import { z } from "zod";
import type { McpPluginDef } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";

/** Los estados de un enlace corto (`usado`: el de un solo uso, ya consumido). */
export const STATES_URL = ["activo", "anulado", "usado"] as const
/** @deprecated Renombrado a `STATES_URL` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const ESTADOS_URL = STATES_URL;
;

/** El prefijo de RAÍZ del GATEWAY de redirección (`/x/<id>`: una letra, corto a propósito). */
export const PREFIX_GATEWAY = "x"
/** @deprecated Renombrado a `PREFIX_GATEWAY` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const PREFIJO_GATEWAY = PREFIX_GATEWAY;
;

/**
 * Los códigos LEGADOS (en base 62, con el relleno de 6 posiciones) y el id en base 36 que los sustituye.
 *
 * El código viejo era el número de la fila escrito en base 62 (`000007`, `00000A`…); el id nuevo es ese MISMO
 * número en base 36 (`7`, `10`…). Sólo difieren a partir del 36 (la base 62 añade las mayúsculas). Con esta tabla
 * los enlaces publicados antes del cambio siguen redirigiendo: el GATEWAY reconoce el código viejo y salta a su id.
 */
export const CODES_LEGACY: Readonly<Record<string, string>> = {
  "00000A": "10", "00000B": "11", "00000C": "12", "00000D": "13", "00000E": "14", "00000F": "15", "00000G": "16", "00000H": "17",
  "00000I": "18", "00000J": "19", "00000K": "1a", "00000L": "1b", "00000M": "1c", "00000N": "1d", "00000O": "1e", "00000P": "1f",
  "00000Q": "1g", "00000R": "1h", "00000S": "1i", "00000T": "1j", "00000U": "1k", "00000V": "1l", "00000W": "1m", "00000X": "1n",
  "00000Y": "1o", "00000Z": "1p", "000010": "1q", "000011": "1r", "000012": "1s", "000013": "1t", "000014": "1u", "000015": "1v",
  "000016": "1w", "000017": "1x", "000018": "1y", "000019": "1z", "00001a": "20", "00001b": "21", "00001c": "22", "00001d": "23",
  "00001e": "24", "00001f": "25", "00001g": "26", "00001h": "27", "00001i": "28", "00001j": "29", "00001k": "2a", "00001l": "2b",
  "00001m": "2c", "00001n": "2d", "00001o": "2e", "00001p": "2f", "00001q": "2g", "00001r": "2h", "00001s": "2i", "00001t": "2j",
  "00001u": "2k", "00001v": "2l", "00001w": "2m", "00001x": "2n", "00001y": "2o", "00001z": "2p", "00001A": "2q", "00001B": "2r",
}
/** @deprecated Renombrado a `CODES_LEGACY` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const CODIGOS_LEGADOS = CODES_LEGACY;
;

/** Estado de un enlace corto (`vencido`: lo calcula el plugin al preguntar; no es un valor de la columna). */
export type StateUrl = (typeof STATES_URL)[number] | "vencido";
/** @deprecated Renombrado a `StateUrl` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type EstadoUrl = StateUrl;


/** Una URL corta: el id público (en base 36) y su destino. */
export type UrlCorta = { id: string; destino: string; tipo: string; iempresa: string | null; origin: string | null; idorigin: string | null; estado: StateUrl; expira: string | null; visitas: number; unSoloUso: boolean; fhcre: string | null };

/** Lo que devuelve la creación de un enlace corto. */
export type UrlCreada = { id: string; url: string; destino: string; tipo: string; estado: StateUrl; expira: string | null; unSoloUso: boolean };

/** Configuración del plugin: el dominio público con el que se arman los enlaces (`/x/<id>`). */
export type ConfigUrl = { basePublica?: string };

/** Los filtros del listado de enlaces. */
export type FiltersUrl = { origin?: string; idorigin?: string; iempresa?: string; tipo?: string; limite?: number };
/** @deprecated Renombrado a `FiltersUrl` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type FiltrosUrl = FiltersUrl;


/** Lo que devuelve la anulación de un enlace. */
export type UrlAnulada = { id: string; estado: string };

/** Lo que devuelve la anulación en bloque. */
export type UrlAnuladas = { anulados: string[] };

/** La fila plana de un enlace (la de la tabla). */
export type RowUrl = Record<string, unknown>;
/** @deprecated Renombrado a `RowUrl` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type FilaUrl = RowUrl;


/**
 * Lo que contesta el GATEWAY (`GET /x/<id>`): o el destino al que redirigir (302) o el motivo por el que no se puede
 * (410 si el enlace ya no sirve; 404 si no existe o el id no es válido).
 */
export type Redirect = { ok: true; id: string; destino: string } | { ok: false; id: string; estado: "invalido" | "inexistente" | "anulado" | "usado" | "vencido" };

/**
 * Lo que la lógica del plugin necesita del controller de enlaces (el server se lo pasa). Es un contrato propio: así
 * `fns/` no depende del servidor y la misma lógica sirve para cualquier motor.
 */
export type CuturlController = { get(pk: Record<string, unknown>): Promise<RowUrl | null>; post(fila: Record<string, unknown>): Promise<RowUrl>; put(fila: Record<string, unknown>): Promise<RowUrl>; delete(pk: Record<string, unknown>): Promise<void>; query(query: Record<string, unknown>): Promise<RowUrl[]> };

/** Zod de la configuración del plugin. */
export const ZUrlConfig = z.strictObject({ basePublica: z.string().trim().max(300).optional() });

/** Zod del alta de un enlace corto. */
export const ZCreateUrl = z.strictObject({ destino: z.string().trim().min(1).max(2000), tipo: z.string().trim().min(1).max(40).default("pago"), iempresa: z.string().trim().max(40).nullish(), origin: z.string().trim().max(80).nullish(), idorigin: z.string().trim().max(120).nullish(), expira: z.string().trim().max(40).nullish(), unSoloUso: z.boolean().default(false), ttlMinutos: z.number().int().min(1).max(10080).optional() })
/** @deprecated Renombrado a `ZCreateUrl` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const ZCrearUrl = ZCreateUrl;
;

/** Zod de la anulación en bloque: todos los del origen menos el que se conserva. */
export const ZRevokeSeveral = z.strictObject({ origin: z.string().trim().min(1).max(80), idorigin: z.string().trim().min(1).max(120), conservar: z.string().trim().min(1).max(40).nullish(), iempresa: z.string().trim().max(40).nullish() })
/** @deprecated Renombrado a `ZRevokeSeveral` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const ZAnularVarios = ZRevokeSeveral;
;

/** Zod de los filtros del listado. */
export const ZListUrl = z.strictObject({ origin: z.string().trim().max(80).optional(), idorigin: z.string().trim().max(120).optional(), iempresa: z.string().trim().max(40).optional(), tipo: z.string().trim().max(40).optional(), limite: z.number().int().min(1).max(500).optional() })
/** @deprecated Renombrado a `ZListUrl` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const ZListarUrl = ZListUrl;
;

/** Lo que el plugin publica por MCP (lo declara su `server.ts`): lo que el modelo puede listar y llamar. */
export const MCP_CUTURL: McpPluginDef = {
  entidades: [],
  acciones: [],
  procedimientos: ["crear", "resolver", "anular", "anularVarios", "listar"],
  descripciones: {
    crear: "Crea un enlace corto y devuelve su id (base 36) y su URL publica (/x/<id>).",
    resolver: "El destino del enlace (o su estado, si ya no sirve): consulta SIN redirigir.",
    anular: "Mata el enlace (ya no resuelve).",
    anularVarios: "Anula todos los enlaces de un origen (menos el que se conserva).",
    listar: "Los enlaces del consumidor (por origen, empresa o tipo).",
  },
};

/* Alias de compatibilidad (migración de idioma, 11-dic-2026): el nombre viejo sigue funcionando para
   los consumidores que aún lo usan. Se retira en la Ola 6 del plan de idioma. */
/** @deprecated Renombrado a `Redirect` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type Redireccion = Redirect;
/** @deprecated Renombrado a `CuturlController` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type ControllerCuturl = CuturlController;
/** @deprecated Renombrado a `ControllerCuturl` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type ControladorCuturl = ControllerCuturl;

