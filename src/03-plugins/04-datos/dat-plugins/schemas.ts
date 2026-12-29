/**
 * schemas.ts (plugin `plugins`) — tipos, contratos Zod, constantes y el MCP del REGISTRO DE PLUGINS: los plugins
 * transversales que una app adopta (los públicos de un repo, con su SHA, y los privados que expone otra app).
 *
 * - Un MANIFIESTO dice qué plugin es, de dónde sale (`url` o `api`), qué hash tiene su contenido y a qué apps se
 *   concede. En lo público el `sha` (40 hex) es obligatorio: es el commit exacto del que se carga.
 * - Lo PRIVADO exige el token de una APP (un JWT HS256 con `tipo: "app"`): un usuario humano nunca carga un plugin
 *   privado, y una app sin permiso tampoco.
 * - El `ruta` (la ruta dentro de la carpeta del plugin) se valida con la regla del núcleo (`rutaSegura`): no puede
 *   salir de la carpeta.
 *
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/plugins.md
 */
import { z } from "zod";
import type { McpPluginDef, ZodOf } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";

/** Los orígenes de un plugin: `publico` (un repo o un CDN) o `privado` (lo expone una app). */
export const ORIGENES_PLUGIN = ["publico", "privado"] as const;

/** De dónde sale un plugin: de un repo público o de una app. */
export type OrigenPlugin = (typeof ORIGENES_PLUGIN)[number];

/** La configuración del plugin: el secreto con el que se firman los tokens de las apps y qué app puede cargar qué plugin. CERRADO POR DEFECTO: lo que no está en `apps`, no se carga. */
export type ConfigPlugins = { secreto?: string; apps?: Record<string, string[]> };

/** El manifiesto tal como lo manda quien carga el plugin (aún sin normalizar). */
export type ManifiestoCrudo = { nombre: string; origen: OrigenPlugin; url?: string | null; api?: string | null; sha?: string | null; hash: string; ruta?: string | null; apps?: string[]; expuesto?: boolean; protegido?: boolean };

/** La carga: el manifiesto y, si viene, el contenido (para verificar el hash sin salir a la red). */
export type EntradaCarga = { nombre: string; origen: OrigenPlugin; url?: string | null; api?: string | null; sha?: string | null; hash: string; ruta?: string | null; apps?: string[]; expuesto?: boolean; protegido?: boolean; contenido?: string | null };

/** El manifiesto ya normalizado: todo resuelto (lo que se guarda y lo que se compara). */
export type ManifiestoPlugin = { nombre: string; origen: OrigenPlugin; url: string | null; api: string | null; sha: string | null; hash: string; ruta: string | null; apps: string[]; expuesto: boolean; protegido: boolean };

/** Lo que devuelve la carga: el plugin admitido y quién lo pidió. */
export type ResultadoCarga = { nombre: string; origen: OrigenPlugin; hash: string; sha: string | null; ruta: string | null; app: string | null; expuesto: boolean; protegido: boolean; registrado: boolean };

/** Un plugin registrado (la fila de la tabla `dat_plugins`). */
export type PluginRegistrado = { nombre: string; origen: OrigenPlugin; hash: string; sha: string | null; ruta: string | null; apps: string[]; expuesto: boolean; protegido: boolean; fhcre: string | null; fhmod: string | null };

/** La identidad de una app (lo que dice su token): quién es y qué permisos lleva. */
export type IdentidadApp = { app: string; permisos: string[]; jti: string };

/** La fila plana de un plugin registrado (lo que ve la lógica). */
export type FilaPlugin = Record<string, unknown>;

/** Lo que la lógica necesita del controller de plugins (el server se lo pasa): así `fns/` no depende del motor y la misma lógica sirve para cualquier base de datos. */
export type ControladorPlugins = { get(pk: Record<string, unknown>): Promise<FilaPlugin | null>; post(fila: Record<string, unknown>): Promise<FilaPlugin>; put(fila: Record<string, unknown>): Promise<FilaPlugin>; query(consulta: Record<string, unknown>): Promise<FilaPlugin[]> };

/** Zod de la configuración del plugin. */
export const ZPluginsConfig: ZodOf<ConfigPlugins> = z.strictObject({
  secreto: z.string().trim().min(32, "el secreto de los tokens de las apps necesita 32 caracteres").optional(),
  apps: z.record(z.string().trim().min(1).max(80), z.array(z.string().trim().min(1).max(80)).max(200)).optional(),
});

/** El manifiesto en JSON (la forma base: la carga le añade el contenido). */
const ZManifiestoBase = z.strictObject({
  nombre: z.string().trim().min(1).max(80).regex(/^[a-z0-9][a-z0-9._-]*$/, "el nombre del plugin va en minúsculas, con guiones o puntos"),
  origen: z.enum(ORIGENES_PLUGIN),
  url: z.string().trim().max(500).nullish(),
  api: z.string().trim().max(500).nullish(),
  sha: z.string().trim().regex(/^[0-9a-f]{40}$/, "el sha son 40 caracteres en hexadecimal").nullish(),
  hash: z.string().trim().regex(/^[0-9a-f]{64}$/, "el hash son 64 caracteres en hexadecimal (sha-256)"),
  ruta: z.string().trim().max(300).nullish(),
  apps: z.array(z.string().trim().min(1).max(80)).max(200).optional(),
  expuesto: z.boolean().optional(),
  protegido: z.boolean().optional(),
});

/** Zod del manifiesto de un plugin. */
export const ZManifiestoPlugin: ZodOf<ManifiestoCrudo> = ZManifiestoBase;

/** Zod de la carga: el manifiesto y, si viene, el contenido cuyo hash se verifica. */
export const ZCargaPlugin: ZodOf<EntradaCarga> = ZManifiestoBase.extend({
  contenido: z.string().max(2000000).nullish(),
});

/** Zod de la consulta de un plugin por su nombre. */
export const ZConsultaPlugin: ZodOf<{ nombre: string }> = z.strictObject({
  nombre: z.string().trim().min(1).max(80),
});

/** Lo que el plugin publica por MCP (lo declara su `server.ts`): lo que el modelo puede listar y llamar. */
export const MCP_PLUGINS: McpPluginDef = {
  entidades: [],
  acciones: [],
  procedimientos: ["cargar", "consultar", "listar"],
  descripciones: {
    cargar: "Carga un plugin por su manifiesto: verifica el hash de su contenido y los permisos de la app que lo pide.",
    consultar: "El manifiesto del plugin registrado con ese nombre.",
    listar: "Los plugins que esta app ha adoptado (los registrados).",
  },
  fichas: {
    cargar: { resumen: "Cargar el plugin {nombre} desde {origen}: su código se ejecutará en la app", delicada: true },
  },
};
