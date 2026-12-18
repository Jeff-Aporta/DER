/**
 * schemas.ts (plugin `cdn`) — tipos (uno por línea), contratos Zod y constantes: servir carpetas del servidor por HTTP
 * para que otra app las importe por URL.
 *
 * Es TRANSVERSAL: no sabe de qué es la carpeta (una app, una biblioteca, un diagrama, un catálogo); sólo sabe exponerla
 * bajo un PREFIJO y servir sus archivos con su tipo MIME, su ETag y su caché. Los bytes los pone el consumidor
 * (`services.almacen`): el plugin no toca el disco.
 *
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/cdn.md
 */
import type { ConMimeFile, McpPluginDef } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import { z } from "zod";

/** Una carpeta que se expone: `ruta` (donde está) y, si se quiere, el `prefijo` con el que se sirve. */
export type FolderCdn = { ruta: string; prefijo?: string; nombre?: string};
/** @deprecated Renombrado a `FolderCdn` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type CarpetaCdn = FolderCdn;


/** El almacén del consumidor: lee los bytes de un archivo (ruta absoluta). `null` si no está. */
export type StorageCdn = { leer(route: string): Promise<{ bytes: Uint8Array; mime?: string} | null> };
/** @deprecated Renombrado a `StorageCdn` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type AlmacenCdn = StorageCdn;


/** Servicios opcionales del consumidor: la regla de prefijo y el almacén de bytes. */
export type ServicesCdn = { prefijo?: ((folder: FolderCdn) => string); almacen?: StorageCdn};
/** @deprecated Renombrado a `ServicesCdn` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type ServiciosCdn = ServicesCdn;


/** Configuración del plugin: qué carpetas se exponen y cómo se sirven. */
export type ConfigCdn = { carpetas?: FolderCdn[]; ttlSeg?: number; basePublica?: string; token?: string};

/** Un archivo servido: lo que el servidor contesta (y lo que el cliente puede pedir). */
export type FileCdn = ConMimeFile & { prefijo: string; ruta: string; bytes: number; etag: string };
/** @deprecated Renombrado a `FileCdn` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type ArchivoCdn = FileCdn;


/** Una carpeta expuesta con su prefijo (lo que el servidor tiene registrado). */
export type FolderPorPrefix = { prefijo: string; carpeta: FolderCdn };
/** @deprecated Renombrado a `FolderPorPrefix` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type CarpetaPorPrefijo = FolderPorPrefix;


/** Zod de una carpeta expuesta. */
export const ZFolderCdn = z.strictObject({ ruta: z.string().trim().min(1).max(400), prefijo: z.string().trim().min(1).max(120).optional(), nombre: z.string().trim().min(1).max(120).optional() })
/** @deprecated Renombrado a `ZFolderCdn` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const ZCarpetaCdn = ZFolderCdn;
;

/** Zod de la configuración del plugin. */
export const ZCdnConfig = z.strictObject({ carpetas: z.array(ZFolderCdn).max(200).default([]), ttlSeg: z.number().int().min(0).max(31_536_000).default(3600), basePublica: z.string().trim().max(300).optional(), token: z.string().trim().min(8).max(200).optional() });

/** Los tipos MIME que el plugin conoce; lo demás se sirve como `application/octet-stream`. */
export const TIPOS_MIME: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".htm": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".map": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".txt": "text/plain; charset=utf-8",
  ".md": "text/markdown; charset=utf-8",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".ttf": "font/ttf",
  ".wasm": "application/wasm",
  ".pdf": "application/pdf",
  ".zip": "application/zip",
};

/** Lo que el plugin publica por MCP (lo declara su `server.ts`): lo que el modelo puede listar y llamar. */
export const MCP_CDN: McpPluginDef = {
  entidades: [],
  acciones: [],
  procedimientos: ["archivo"],
  descripciones: {
    archivo: "El archivo publico del CDN (lo que otra app importa por URL).",
  },
};
