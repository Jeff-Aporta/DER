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
import type { ConMimeArchivo, McpPluginDef } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import { z } from "zod";

/** Una carpeta que se expone: `ruta` (donde está) y, si se quiere, el `prefijo` con el que se sirve. */
export type CarpetaCdn = { ruta: string; prefijo?: string; nombre?: string};

/** El almacén del consumidor: lee los bytes de un archivo (ruta absoluta). `null` si no está. */
export type AlmacenCdn = { leer(ruta: string): Promise<{ bytes: Uint8Array; mime?: string} | null> };

/** Servicios opcionales del consumidor: la regla de prefijo y el almacén de bytes. */
export type ServiciosCdn = { prefijo?: ((carpeta: CarpetaCdn) => string); almacen?: AlmacenCdn};

/** Configuración del plugin: qué carpetas se exponen y cómo se sirven. */
export type ConfigCdn = { carpetas?: CarpetaCdn[]; ttlSeg?: number; basePublica?: string; token?: string};

/** Un archivo servido: lo que el servidor contesta (y lo que el cliente puede pedir). */
export type ArchivoCdn = ConMimeArchivo & { prefijo: string; ruta: string; bytes: number; etag: string };

/** Una carpeta expuesta con su prefijo (lo que el servidor tiene registrado). */
export type CarpetaPorPrefijo = { prefijo: string; carpeta: CarpetaCdn };

/** Zod de una carpeta expuesta. */
export const ZCarpetaCdn = z.strictObject({ ruta: z.string().trim().min(1).max(400), prefijo: z.string().trim().min(1).max(120).optional(), nombre: z.string().trim().min(1).max(120).optional() });

/** El tipo MIME de lo que no se conoce: lo que no está en `TIPOS_MIME`. */
export const MIME_CDN = "application/octet-stream";

/** La cabecera con la que el plugin contesta los errores en JSON. */
export const CONTENT_TYPE_JSON_CDN = "application/json";

/** Los segundos que se cachea un archivo del CDN si el consumidor no dice otra cosa. */
export const TTL_CDN_DEFECTO = 3600;

/** Zod de la configuración del plugin. */
export const ZCdnConfig = z.strictObject({ carpetas: z.array(ZCarpetaCdn).max(200).default([]), ttlSeg: z.number().int().min(0).max(31_536_000).default(TTL_CDN_DEFECTO), basePublica: z.string().trim().max(300).optional(), token: z.string().trim().min(8).max(200).optional() });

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
