/**
 * schemas.ts (plugin de gestión de archivos) — tipos (uno por línea), contratos Zod y constantes: carpetas y archivos
 * como en un sistema de ficheros; `origin` + `idorigin` relacionan un archivo con una fila de cualquier otra tabla
 * (p. ej. `errores` / `17`). El almacén lo pone el consumidor.
 *
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/archivos.md
 */
import { z } from "zod";
import type { BaseCtx, ConMimeArchivo, ConNombre, McpPluginDef } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import type { SelloAuditoria } from "@Jeff-Aporta/DER/src/03-plugins/00-common/schemas.ts";

/** Extensiones ejecutables que nunca se aceptan. */
export const EXTENSIONES_BLOQUEADAS = ["exe", "msi", "msp", "bat", "cmd", "com", "scr", "pif", "cpl", "vbs", "vbe", "js", "jse", "wsf", "wsh", "ps1", "psm1", "jar", "app", "dmg", "pkg", "deb", "rpm", "apk", "sh", "lnk", "reg", "hta", "dll", "sys", "gadget", "msc"] as const;

/** Mimes ejecutables que nunca se aceptan. */
export const MIMES_BLOQUEADOS = ["application/x-msdownload", "application/x-msdos-program", "application/x-ms-installer", "application/x-msi", "application/x-sh", "application/x-bat", "application/java-archive", "application/vnd.android.package-archive", "application/x-executable", "application/x-dosexec", "application/vnd.microsoft.portable-executable"] as const;

/** Un megabyte en bytes (el límite de tamaño se cuenta en MB). */
export const MEGA = 1024 * 1024;

/** Vida por defecto de la URL firmada de un archivo (15 minutos). */
export const TTL_URL_DEFECTO = 900;

/** Tamaño por defecto del archivo (30 MB). */
export const MAX_MB_DEFECTO = 30;

/** El tipo MIME de lo que no se sabe: lo que no trae `content-type` ni `x-archivo-mime`. */
export const MIME_ARCHIVOS = "application/octet-stream";

/** El nombre por defecto de un archivo (si el cliente no lo manda). */
export const NOMBRE_GENERAL = "archivo";

/** El prefijo por defecto de la clave del objeto (si no hay `origin`). */
export const PREFIJO_GENERAL = "general";

/** El margen que se acepta sobre el límite (la cabecera `content-length` no siempre es exacta). */
export const MARGEN_SUBIDA = 64 * 1024;

/** Configuración: secreto de las URLs firmadas, vida de la URL y tamaño máximo por archivo. */
export const ZArchivosConfig = z.strictObject({ secret: z.string().min(1), ttlSeg: z.number().int().positive().default(TTL_URL_DEFECTO), maxMb: z.number().positive().default(MAX_MB_DEFECTO) });

/** Configuración ya validada. */
export type ArchivosConfig = z.infer<typeof ZArchivosConfig>;

/** Query de `POST archivos/subir`: lo común; el resto de la query llega a la política del consumidor. */
export const ZSubirQuery = z.looseObject({ nombre: z.string().min(1).max(200).optional(), icarpeta: z.coerce.number().int().positive().optional(), origin: z.string().min(1).max(60).optional(), idorigin: z.string().min(1).max(120).optional(), ancho: z.coerce.number().int().positive().optional(), alto: z.coerce.number().int().positive().optional(), duracion: z.coerce.number().positive().optional() });

/** Query de subida ya validada. */
export type SubirQuery = z.infer<typeof ZSubirQuery>;

/** Cuerpo de `POST archivo/{id}/mover`. */
export const ZMoverInput = z.strictObject({ icarpeta: z.number().int().positive().nullable() });

/** Datos de `POST archivo/{id}/mover`. */
export type MoverInput = z.infer<typeof ZMoverInput>;

/** Fila de carpeta. */
export type Carpeta = SelloAuditoria & ConNombre & { icarpeta: number; ipadre: number | null; ruta: string };

/** Fila de archivo; `origin` + `idorigin` lo relacionan con una fila de cualquier otra tabla. */
export type Archivo = SelloAuditoria & ConNombre & ConMimeArchivo & { iarchivo: number; icarpeta: number | null; clave: string; bytes: number; ancho: number | null; alto: number | null; duracion: number | null; origin: string | null; idorigin: string | null };

/** Archivo como lo ve un cliente: con su URL firmada. */
export type ArchivoPublico = ConNombre & ConMimeArchivo & { iarchivo: number; bytes: number; ancho: number | null; alto: number | null; duracion: number | null; origin: string | null; idorigin: string | null; url: string; expira: string };

/** Contenido de una carpeta (raíz si `carpeta` es null), lista para pintar un explorador. */
export type ArbolArchivos = { carpeta: Carpeta | null; carpetas: Carpeta[]; archivos: ArchivoPublico[] };

/** Opciones de la subida desde el cliente; cualquier otra clave viaja en la query. */
export type SubirOpciones = { nombre?: string; icarpeta?: number; origin?: string; idorigin?: string; ancho?: number; alto?: number; duracion?: number} & Record<string, string | number | undefined>;

/** Objeto bajado del almacén. */
export type ObjetoAlmacen = { cuerpo: BodyInit | null; mime?: string; bytes?: number };

/** Contrato del almacén: lo implementa el consumidor con el servicio que use. */
export type AlmacenArchivos = { subir(clave: string, bytes: Uint8Array, meta: ConNombre & ConMimeArchivo): Promise<void>; bajar(clave: string): Promise<ObjetoAlmacen | null>; borrar(clave: string): Promise<void> };

/** Lo que se guarda desde el servidor con la op `guardar`. */
export type DatosGuardar = { bytes: Uint8Array; nombre: string; mime: string; icarpeta?: number | null; origin?: string | null; idorigin?: string | null; ancho?: number | null; alto?: number | null; duracion?: number | null; prefijo?: string; extras?: Record<string, unknown>; apporigin?: string | null; pagina?: string | null; ip?: string | null; maxBytes?: number };

/** Política del consumidor: quién sube y ve qué, y columnas propias. Todo opcional: sin ella hace falta sesión y se ve lo propio o lo sin dueño. */
export type PoliticaArchivos = { limiteBytes?(ctx: BaseCtx): Promise<number> | number; alSubir?(q: SubirQuery, ctx: BaseCtx): Promise<{ prefijo?: string; extras?: Record<string, unknown> } | void> | { prefijo?: string; extras?: Record<string, unknown> } | void; puedeVer?(a: Archivo, ctx: BaseCtx): Promise<boolean> | boolean };

/** Metadatos que se guardan al lado del objeto en el almacen en disco. */
export type MetaDisco = ConNombre & ConMimeArchivo & { expira: number; bytes: number };

/** Opciones del almacen en disco: vida de los ficheros y reloj inyectable. */
export type OpcionesDisco = { ttlSeg?: number; ahora?: (() => number) };

/** Lo que el plugin publica por MCP (lo declara su `server.ts`): lo que el modelo puede listar y llamar. */
export const MCP_ARCHIVOS: McpPluginDef = {
  entidades: ["carpetas", "archivos"],
  acciones: ["listar", "ver"],
  procedimientos: ["urlArchivo", "descargarArchivo", "moverArchivo", "arbolArchivos"],
  descripciones: {
    urlArchivo: "La URL firmada de corta vida de un archivo (sirve en `<img>` o `<audio>`).",
    descargarArchivo: "Descarga el binario de un archivo.",
    moverArchivo: "Mueve un archivo de carpeta (`null` = la raiz).",
    arbolArchivos: "El contenido de una carpeta (o de la raiz), en arbol.",
  },
};
