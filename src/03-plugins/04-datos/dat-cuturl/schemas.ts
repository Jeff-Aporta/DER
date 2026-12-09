/**
 * schemas.ts (plugin `cuturl`) — tipos (uno por línea), contratos Zod y constantes: el acortador de URLs de DER.
 *
 * Una tabla de enlaces cortos con un CÓDIGO público (base 62) y su destino. Sirve para los links de pago (y de lo que
 * quiera la app): el enlace público es `sitio.com#u-<tipo>-<codigo>` (el TIPO va de prefijo) y el servidor lo resuelve
 * en `GET url/{codigo}`.
 *
 * Un enlace puede ser de UN SOLO USO (la primera vez que se abre lo consume: la segunda da 410) y puede caducar
 * (`expira` o `ttlMinutos`): es lo que sirve para un acceso de un solo uso (un login por WhatsApp, por ejemplo).
 *
 * NOTA DEL AUTOR: se pidió «base 36 case sensitive», pero base 36 NO distingue mayúsculas (`a` y `A` son el mismo
 * digito). Por eso el código usa BASE 62 (`0-9a-zA-Z`), que sí es sensible a mayúsculas.
 *
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/cuturl.md
 */
import { z } from "zod";
import { security } from "@Jeff-Aporta/DER/src/00-common/banderas.ts";
import type { McpPluginDef } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";

/** Los dígitos de la base 62 (sensible a mayúsculas: `a` no es `A`). */
export const DIGITOS_BASE62 = "0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ";

/** El estado de un enlace que sirve (el de fábrica). */
export const ESTADO_ACTIVO = "activo";

/** El estado de un enlace que ya no sirve porque se anuló. */
export const ESTADO_ANULADO = "anulado";

/** El estado de un enlace de UN SOLO USO que ya se consumió. */
export const ESTADO_USADO = "usado";

/** El estado de un enlace que ya no sirve porque venció. */
export const ESTADO_VENCIDO = "vencido";

/** Los estados de un enlace corto (`usado`: el de un solo uso, ya consumido). */
export const ESTADOS_URL = [ESTADO_ACTIVO, ESTADO_ANULADO, ESTADO_USADO] as const;

/** El tipo de enlace por defecto (el de los links de pago). */
export const TIPO_PAGO = "pago";

/** El largo mínimo del código público del enlace (relleno de ceros a la izquierda). */
export const LARGO_MINIMO_CODIGO = 6;

/** El prefijo del fragmento público del enlace (`#u-<tipo>-<codigo>`). */
export const PREFIJO_FRAGMENTO = "u-";

/** Estado de un enlace corto. */
export type EstadoUrl = (typeof ESTADOS_URL)[number];

/** Una URL corta: el código público y su destino. */
export type UrlCorta = { codigo: string; destino: string; tipo: string; iempresa: string | null; origin: string | null; idorigin: string | null; estado: EstadoUrl; expira: string | null; visitas: number; unSoloUso: boolean; fhcre: string | null };

/** Lo que devuelve la creación de un enlace corto. */
export type UrlCreada = { codigo: string; url: string; destino: string; tipo: string; estado: EstadoUrl; expira: string | null; unSoloUso: boolean };

/** Configuración del plugin: el dominio público con el que se arman los enlaces y el largo mínimo del código. */
export type ConfigUrl = { basePublica?: string; largoMinimo?: number};

/** Los filtros del listado de enlaces. */
export type FiltrosUrl = { origin?: string; idorigin?: string; iempresa?: string; tipo?: string; limite?: number};

/** Lo que devuelve la anulación de un enlace. */
export type UrlAnulada = { codigo: string; estado: string };

/** Lo que devuelve la anulación en bloque. */
export type UrlAnuladas = { anulados: string[] };

/** La fila plana de un enlace (la de la tabla). */
export type FilaUrl = Record<string, unknown>;

/**
 * Lo que la lógica del plugin necesita del controller de enlaces (el server se lo pasa). Es un contrato propio: así
 * `fns/logica.ts` no depende del servidor y la misma lógica sirve para cualquier motor.
 */
export type ControladorCuturl = { get(pk: Record<string, unknown>): Promise<FilaUrl | null>; post(fila: Record<string, unknown>): Promise<FilaUrl>; put(fila: Record<string, unknown>): Promise<FilaUrl>; delete(pk: Record<string, unknown>): Promise<void>; query(consulta: Record<string, unknown>): Promise<FilaUrl[]> };

/** La puerta de la entidad de enlaces: no se publica por CRUD (el plugin la sirve por sus rutas). */
export const PUERTA_URLS = { exposed: false, administrable: false, security } as const;

/** La cabecera con la que el plugin contesta los errores en JSON. */
export const CONTENT_TYPE_JSON_CUTURL = "application/json";

/** Zod de la configuración del plugin. */
export const ZUrlConfig = z.strictObject({ basePublica: z.string().trim().max(300).optional(), largoMinimo: z.number().int().min(1).max(16).default(LARGO_MINIMO_CODIGO) });

/** Zod del alta de un enlace corto. */
export const ZCrearUrl = z.strictObject({ destino: z.string().trim().min(1).max(2000), tipo: z.string().trim().min(1).max(40).default(TIPO_PAGO), iempresa: z.string().trim().max(40).nullish(), origin: z.string().trim().max(80).nullish(), idorigin: z.string().trim().max(120).nullish(), expira: z.string().trim().max(40).nullish(), unSoloUso: z.boolean().default(false), ttlMinutos: z.number().int().min(1).max(10080).optional() });

/** Zod de la anulación en bloque: todos los del origen menos el que se conserva. */
export const ZAnularVarios = z.strictObject({ origin: z.string().trim().min(1).max(80), idorigin: z.string().trim().min(1).max(120), conservar: z.string().trim().min(1).max(24).nullish(), iempresa: z.string().trim().max(40).nullish() });

/** Zod de los filtros del listado. */
export const ZListarUrl = z.strictObject({ origin: z.string().trim().max(80).optional(), idorigin: z.string().trim().max(120).optional(), iempresa: z.string().trim().max(40).optional(), tipo: z.string().trim().max(40).optional(), limite: z.number().int().min(1).max(500).optional() });

/** Lo que el plugin publica por MCP (lo declara su `server.ts`): lo que el modelo puede listar y llamar. */
export const MCP_CUTURL: McpPluginDef = {
  entidades: [],
  acciones: [],
  procedimientos: ["crear", "resolver", "anular", "anularVarios", "listar"],
  descripciones: {
    crear: "Crea un enlace corto y devuelve su codigo y su URL publica.",
    resolver: "El destino del enlace (o su estado, si ya no sirve).",
    anular: "Mata el enlace (ya no resuelve).",
    anularVarios: "Anula todos los enlaces de un origen (menos el que se conserva).",
    listar: "Los enlaces del consumidor (por origen, empresa o tipo).",
  },
};
