/**
 * schemas.ts (plugin de gestión de archivos) — tipos (uno por línea), contratos Zod y constantes: carpetas y archivos
 * como en un sistema de ficheros; `origin` + `idorigin` relacionan un archivo con una fila de cualquier otra tabla
 * (p. ej. `errores` / `h`). El almacén lo pone el consumidor.
 *
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/archivos.md
 */
import { z } from "zod";

import type { StorageFiles, BaseCtx, ConMimeFile, ConName, McpPluginDef, MetaDisk, ObjectStorage, DiskOptions, TableRename } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import type { StampAudit } from "@Jeff-Aporta/DER/src/03-plugins/00-common/client.ts";

/** Extensiones ejecutables que nunca se aceptan. */
export const EXTENSIONS_BLOCKED = ["exe", "msi", "msp", "bat", "cmd", "com", "scr", "pif", "cpl", "vbs", "vbe", "js", "jse", "wsf", "wsh", "ps1", "psm1", "jar", "app", "dmg", "pkg", "deb", "rpm", "apk", "sh", "lnk", "reg", "hta", "dll", "sys", "gadget", "msc"] as const
/** @deprecated Renombrado a `EXTENSIONS_BLOCKED` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const EXTENSIONES_BLOQUEADAS = EXTENSIONS_BLOCKED;
;

/** Mimes ejecutables que nunca se aceptan. */
export const MIMES_BLOCKED = ["application/x-msdownload", "application/x-msdos-program", "application/x-ms-installer", "application/x-msi", "application/x-sh", "application/x-bat", "application/java-archive", "application/vnd.android.package-archive", "application/x-executable", "application/x-dosexec", "application/vnd.microsoft.portable-executable"] as const
/** @deprecated Renombrado a `MIMES_BLOCKED` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const MIMES_BLOQUEADOS = MIMES_BLOCKED;
;

/** Un megabyte en bytes (el límite de tamaño se cuenta en MB). */
export const MEGA = 1024 * 1024;

/** Vida por defecto de la URL firmada de un archivo (15 minutos). */
export const TTL_URL_DEFAULT = 900
/** @deprecated Renombrado a `TTL_URL_DEFAULT` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const TTL_URL_DEFECTO = TTL_URL_DEFAULT;
;

/** Tamaño por defecto del archivo (30 MB). */
export const MAX_MB_DEFAULT = 30
/** @deprecated Renombrado a `MAX_MB_DEFAULT` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const MAX_MB_DEFECTO = MAX_MB_DEFAULT;
;

/** Configuración: secreto de las URLs firmadas, vida de la URL y tamaño máximo por archivo. */
export const ZFilesConfig = z.strictObject({ secret: z.string().min(1), ttlSeg: z.number().int().positive().default(TTL_URL_DEFAULT), maxMb: z.number().positive().default(MAX_MB_DEFAULT) })
/** @deprecated Renombrado a `ZFilesConfig` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const ZArchivosConfig = ZFilesConfig;
;

/** Configuración ya validada. */
export type FilesConfig = z.infer<typeof ZFilesConfig>;
/** @deprecated Renombrado a `FilesConfig` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type ArchivosConfig = FilesConfig;


/** Query de `POST archivos/s/subir`: lo común; el resto de la query llega a la política del consumidor. */
export const ZUploadQuery = z.looseObject({ nombre: z.string().min(1).max(200).optional(), icarpeta: z.string().min(1).max(40).optional(), origin: z.string().min(1).max(60).optional(), idorigin: z.string().min(1).max(120).optional(), ancho: z.coerce.number().int().positive().optional(), alto: z.coerce.number().int().positive().optional(), duracion: z.coerce.number().positive().optional() })
/** @deprecated Renombrado a `ZUploadQuery` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const ZSubirQuery = ZUploadQuery;
;

/** Query de subida ya validada. */
export type UploadQuery = z.infer<typeof ZUploadQuery>;
/** @deprecated Renombrado a `UploadQuery` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type SubirQuery = UploadQuery;


/** Cuerpo de `POST archivo/{id}/mover`. */
export const ZMoveInput = z.strictObject({ icarpeta: z.string().min(1).max(40).nullable() })
/** @deprecated Renombrado a `ZMoveInput` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const ZMoverInput = ZMoveInput;
;

/** Datos de `POST archivo/{id}/mover`. */
export type MoveInput = z.infer<typeof ZMoveInput>;
/** @deprecated Renombrado a `MoveInput` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type MoverInput = MoveInput;


/** Fila de carpeta. */
export type Folder = StampAudit & ConName & { icarpeta: string; ipadre: string | null; ruta: string };
/** @deprecated Renombrado a `Folder` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type Carpeta = Folder;


/** Fila de archivo; `origin` + `idorigin` lo relacionan con una fila de cualquier otra tabla. */
export type Archivo = StampAudit & ConName & ConMimeFile & { iarchivo: string; icarpeta: string | null; clave: string; bytes: number; ancho: number | null; alto: number | null; duracion: number | null; origin: string | null; idorigin: string | null };

/** Archivo como lo ve un cliente: con su URL firmada. */
/** El contrato del almacén de ficheros es del NÚCLEO: el plugin lo reexporta (su API pública no cambia). */
export type { StorageFiles, MetaDisk, ObjectStorage, DiskOptions };

export type FilePublic = ConName & ConMimeFile & { iarchivo: string; bytes: number; ancho: number | null; alto: number | null; duracion: number | null; origin: string | null; idorigin: string | null; url: string; expira: string };
/** @deprecated Renombrado a `FilePublic` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type ArchivoPublico = FilePublic;


/** Contenido de una carpeta (raíz si `carpeta` es null), lista para pintar un explorador. */
export type TreeFiles = { carpeta: Folder | null; carpetas: Folder[]; archivos: FilePublic[] };
/** @deprecated Renombrado a `TreeFiles` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type ArbolArchivos = TreeFiles;


/** Opciones de la subida desde el cliente; cualquier otra clave viaja en la query. */
export type UploadOptions = { nombre?: string; icarpeta?: string; origin?: string; idorigin?: string; ancho?: number; alto?: number; duracion?: number} & Record<string, string | number | undefined>;

/** Objeto bajado del almacén. */

/** Contrato del almacén: lo implementa el consumidor con el servicio que use. */

/** Lo que se guarda desde el servidor con la op `guardar`. */
export type DataSave = { bytes: Uint8Array; nombre: string; mime: string; icarpeta?: string | null; origin?: string | null; idorigin?: string | null; ancho?: number | null; alto?: number | null; duracion?: number | null; prefijo?: string; extras?: Record<string, unknown>; apporigin?: string | null; pagina?: string | null; ip?: string | null; maxBytes?: number };
/** @deprecated Renombrado a `DataSave` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type DatosGuardar = DataSave;


/** Política del consumidor: quién sube y ve qué, y columnas propias. Todo opcional: sin ella hace falta sesión y se ve lo propio o lo sin dueño. */
export type PoliticaFiles = { limiteBytes?(ctx: BaseCtx): Promise<number> | number; alSubir?(q: UploadQuery, ctx: BaseCtx): Promise<{ prefijo?: string; extras?: Record<string, unknown> } | void> | { prefijo?: string; extras?: Record<string, unknown> } | void; puedeVer?(a: Archivo, ctx: BaseCtx): Promise<boolean> | boolean };
/** @deprecated Renombrado a `PoliticaFiles` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type PoliticaArchivos = PoliticaFiles;


/** Metadatos que se guardan al lado del objeto en el almacen en disco. */

/** Opciones del almacen en disco: vida de los ficheros y reloj inyectable. */

/** Lo que el plugin publica por MCP (lo declara su `server.ts`): lo que el modelo puede listar y llamar. */
export const MCP_FILES: McpPluginDef = {
  entidades: ["carpetas", "archivos"],
  acciones: ["listar", "ver"],
  procedimientos: ["fileUrl", "downloadFile", "moveFile", "fileTree"],
  descripciones: {
    fileUrl: "La URL firmada de corta vida de un archivo (sirve en `<img>` o `<audio>`).",
    downloadFile: "Descarga el binario de un archivo.",
    moveFile: "Mueve un archivo de carpeta (`null` = la raiz).",
    fileTree: "El contenido de una carpeta (o de la raiz), en arbol.",
  },
}
/** @deprecated Renombrado a `MCP_FILES` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const MCP_ARCHIVOS = MCP_FILES;
;

/** Los renombres de las tablas de este plugin (los nombres viejos): los aplica el router al sembrar (idempotentes). */
export const RENAMES_FILES: readonly TableRename[] = [
  { de: "archivos_carpetas", a: "dat_carpetas" },
  { de: "archivos", a: "dat_archivos" },
]
/** @deprecated Renombrado a `RENAMES_FILES` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const RENOMBRES_ARCHIVOS = RENAMES_FILES;
;

/* Alias de compatibilidad (migración de idioma, 11-dic-2026): el nombre viejo sigue funcionando para
   los consumidores que aún lo usan. Se retira en la Ola 6 del plan de idioma. */
/** @deprecated Renombrado a `UploadOptions` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type SubirOpciones = UploadOptions;
