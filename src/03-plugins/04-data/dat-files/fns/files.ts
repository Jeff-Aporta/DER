/**
 * Catálogo de funciones (plugin de gestión de archivos) — la LÓGICA del plugin: las reglas de aceptación, las rutas y las
 * URLs firmadas. Sin base de datos ni red: el server cablea y estas funciones deciden.
 *
 * - La aceptación: qué se rechaza (vacío, demasiado grande, ejecutable) y con qué motivo.
 * - El nombre: la clave segura del objeto en el almacén (sin rutas ni caracteres raros).
 * - La ruta: la de una carpeta, que se deriva del padre (el consumidor nunca la escribe a mano).
 * - La URL: la firmada de corta vida que sirve el archivo (con su expiración).
 *
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/archivos.md
 */
import { ValidationError } from "@Jeff-Aporta/DER/src/00-common/base.ts";
import { EXTENSIONS_BLOCKED, MEGA, MIMES_BLOCKED } from "../schemas.ts";

/** Nombre seguro para la clave (sin rutas ni caracteres raros, máximo 80). */
export function safeName(name: string): string {
  const base = name.split(/[\\/]/).pop() ?? "archivo";
  const clean = base.normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/[^A-Za-z0-9._-]+/g, "-").replace(/-+/g, "-").replace(/^[-.]+|[-.]+$/g, "");
  return (clean || "archivo").slice(-80);
}

/** Motivo de rechazo de un archivo (o `null` si se acepta): vacío, muy grande o ejecutable. */
export function reasonRejection(name: string, mime: string, bytes: number, maxBytes: number): string | null {
  if (bytes <= 0) return "El archivo está vacío";
  if (bytes > maxBytes) return `El archivo supera ${Math.round(maxBytes / MEGA)} MB`;
  const ext = name.toLowerCase().split(".").pop() ?? "";
  if (name.includes(".") && (EXTENSIONS_BLOCKED as readonly string[]).includes(ext)) return `Tipo de archivo bloqueado (.${ext})`;
  if ((MIMES_BLOCKED as readonly string[]).includes(mime.toLowerCase())) return `Tipo de archivo bloqueado (${mime})`;
  return null;
}
/** @deprecated Renombrado a `reasonRejection` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const motivoRechazo = reasonRejection;


/** La ruta de una carpeta: la del padre más el nombre (la deriva el servidor, nunca el consumidor). */
export function routeOfFolder(routeParent: string | null, name: string): string {
  return `${routeParent ?? ""}/${name}`;
}
/** @deprecated Renombrado a `routeOfFolder` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const rutaDeCarpeta = routeOfFolder;


/** La clave del objeto en el almacén: prefijo/año/mes/uuid-nombre. */
export function fileKey(prefix: string, date: Date, name: string): string {
  return `${prefix}/${date.getUTCFullYear()}/${String(date.getUTCMonth() + 1).padStart(2, "0")}/${crypto.randomUUID()}-${safeName(name)}`;
}

/** El instante de expiración de una URL firmada (epoch en segundos) y su fecha ISO. */
export function expirationOf(ttlSeg: number, ahoraMs: number): { exp: number; expira: string } {
  const exp = Math.floor(ahoraMs / 1000) + ttlSeg;
  return { exp, expira: new Date(exp * 1000).toISOString() };
}

/** La URL de descarga firmada de un archivo: `{base}/archivos/s/descarga?clave=&exp=&sig=`. */
export function signedUrl(base: string, key: string, exp: number, sig: string): string {
  const q = new URLSearchParams({ clave: key, exp: String(exp), sig });
  return `${base}/archivos/s/descarga?${q}`;
}

/** El origen HTTP y el basePath del request: de ahí sale la URL de descarga. */
export function baseOfDownload(origin: string, basePath: string | null): string {
  return `${origin}${basePath ?? ""}`;
}
/** @deprecated Renombrado a `baseOfDownload` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const baseDeDescarga = baseOfDownload;


/** La query de la subida: sólo los valores que vienen (sin los vacíos). */
export function queryOfUpload(options: Record<string, unknown>): URLSearchParams {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(options)) if (v !== undefined && v !== null) q.set(k, String(v));
  return q;
}
/** @deprecated Renombrado a `queryOfUpload` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const queryDeSubida = queryOfUpload;


/** Lee el binario del request: cuerpo crudo o primer archivo de un multipart. */
export async function readBinary(req: Request, nameDado?: string): Promise<{ bytes: Uint8Array; nombre: string; mime: string }> {
  const ct = (req.headers.get("content-type") ?? "").toLowerCase();
  if (ct.startsWith("multipart/form-data")) {
    const form = await req.formData();
    const file = [...form.values()].find((v): v is File => typeof v !== "string");
    if (!file) throw new ValidationError("El formulario no trae archivo");
    return { bytes: new Uint8Array(await file.arrayBuffer()), nombre: nameDado ?? file.name ?? "archivo", mime: file.type || "application/octet-stream" };
  }
  const mime = req.headers.get("x-archivo-mime")?.trim() || ct.split(";")[0]!.trim() || "application/octet-stream";
  return { bytes: new Uint8Array(await req.arrayBuffer()), nombre: nameDado ?? "archivo", mime };
}
/** @deprecated Renombrado a `readBinary` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const leerBinario = readBinary;


/* Alias de compatibilidad (migración de idioma, 11-dic-2026): el nombre viejo sigue funcionando para
   los consumidores que aún lo usan. Se retira en la Ola 6 del plan de idioma. */
/** @deprecated Renombrado a `safeName` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const nameSecure = safeName
/** @deprecated Renombrado a `nameSecure` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const nombreSeguro = nameSecure;
;
/** @deprecated Renombrado a `fileKey` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const keyOfFile = fileKey
/** @deprecated Renombrado a `keyOfFile` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const claveDeArchivo = keyOfFile;
;
/** @deprecated Renombrado a `expirationOf` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const expiracionDe = expirationOf;
/** @deprecated Renombrado a `signedUrl` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const urlFirmada = signedUrl;
