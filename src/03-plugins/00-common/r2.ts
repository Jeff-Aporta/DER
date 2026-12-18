/**
 * Helper de Cloudflare R2 para DER: subida, bajada, caducidad por objeto y purga automática.
 * Implementa el contrato `AlmacenArchivos` del plugin de archivos, por lo que ambos se pueden enlazar sin adaptadores.
 *
 * ```ts
 * const archivos = createServer(filesServer, { db, cfg: { secret: env.SIGN_SECRET }, services: { almacen: r2Almacen(env.FILES) } });
 * export const scheduled = r2CronHandler(env.FILES);
 * ```
 *
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/plugins.md
 */
import type { R2Storage, R2BucketLike, R2Descriptor, R2ObjectLike, R2Options, R2PurgeResult } from "./schemas.ts";

/** Vida predeterminada de un objeto del canal: 72 horas. */
export const TTL_R2_72H = 72 * 60 * 60;
/** Metadato R2 donde se guarda la caducidad del objeto (epoch en segundos). */
export const META_EXPIRES_R2 = "der-expira"
/** @deprecated Renombrado a `META_EXPIRES_R2` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const META_EXPIRA_R2 = META_EXPIRES_R2;
;
/** Metadato R2 con el tamaño del objeto al subirlo. */
const META_BYTES_R2 = "der-bytes";

/** Instante de caducidad de un objeto: el metadato explícito o, si falta, su subida más la vida predeterminada. */
function r2Expiration(object: R2ObjectLike, ttlSeg = TTL_R2_72H): number {
  const guardada = Number(object.customMetadata?.[META_EXPIRES_R2]);
  if (Number.isFinite(guardada) && guardada > 0) return guardada * 1000;
  return object.uploaded.getTime() + ttlSeg * 1000;
}

/** Purga los objetos vencidos recorriendo todas las páginas del prefijo. */
export async function r2PurgeExpired(bucket: R2BucketLike, options: R2Options = {}): Promise<R2PurgeResult> {
  const ttlSeg = options.ttlSeg ?? TTL_R2_72H;
  const ahora = (options.now ?? Date.now)();
  let cursor: string | undefined;
  let escaneados = 0;
  let borrados = 0;
  do {
    const page = await bucket.list({
      limit: 1000,
      include: ["customMetadata"],
      ...(options.prefix !== undefined ? { prefix: options.prefix } : {}),
      ...(cursor !== undefined ? { cursor } : {}),
    });
    for (const object of page.objects) {
      escaneados++;
      if (r2Expiration(object, ttlSeg) <= ahora) {
        await bucket.delete(object.key);
        borrados++;
      }
    }
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor !== undefined);
  return { escaneados, borrados };
}

/** Fábrica del almacén DER sobre un binding R2: TTL de 72 horas por defecto. */
export function r2Storage(bucket: R2BucketLike, options: R2Options = {}): R2Storage {
  const ttlSeg = options.ttlSeg ?? TTL_R2_72H;
  const ahora = options.now ?? Date.now;
  return {
    /** Sube un objeto con la vida predeterminada (cumple el contrato `AlmacenArchivos`). */
    async subir(key: string, bytes: Uint8Array, meta: { mime: string; nombre: string }): Promise<void> {
      await this.subirConCaducidad(key, bytes, meta);
    },
    /** Sube un objeto y devuelve su ficha con la caducidad calculada. */
    async subirConCaducidad(key: string, bytes: Uint8Array, meta: { mime: string; nombre: string; ttlSeg?: number }): Promise<R2Descriptor> {
      const vida = meta.ttlSeg ?? ttlSeg;
      if (!Number.isFinite(vida) || vida <= 0) throw new Error("La caducidad R2 debe ser positiva");
      const expiresMs = ahora() + vida * 1000;
      await bucket.put(key, bytes, {
        httpMetadata: { contentType: meta.mime || "application/octet-stream" },
        customMetadata: {
          [META_EXPIRES_R2]: String(Math.floor(expiresMs / 1000)),
          [META_BYTES_R2]: String(bytes.length),
        },
      });
      return { clave: key, bytes: bytes.length, mime: meta.mime || "application/octet-stream", expira: new Date(expiresMs).toISOString() };
    },
    /** Baja un objeto; si venció, lo borra y devuelve `null`. */
    async bajar(key: string): Promise<{ cuerpo: BodyInit | null; mime?: string; bytes?: number } | null> {
      const object = await bucket.get(key);
      if (!object) return null;
      if (r2Expiration(object, ttlSeg) <= ahora()) {
        await bucket.delete(key);
        return null;
      }
      return {
        cuerpo: object.body ?? null,
        ...(object.httpMetadata?.contentType !== undefined ? { mime: object.httpMetadata.contentType } : {}),
        bytes: object.size,
      };
    },
    /** Borra un objeto (si no existe, no falla). */
    async borrar(key: string): Promise<void> { await bucket.delete(key); },
    /** Purga los vencidos de este almacén. */
    async purgarVencidos(): Promise<R2PurgeResult> {
      return await r2PurgeExpired(bucket, { ...options, ttlSeg });
    },
  };
}
/** @deprecated Renombrado a `r2Storage` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const r2Almacen = r2Storage;


/** Handler de Cron de Cloudflare: purga los objetos vencidos de R2. */
export function r2CronHandler(bucket: R2BucketLike, options: R2Options = {}): () => Promise<R2PurgeResult> {
  return async (): Promise<R2PurgeResult> => await r2PurgeExpired(bucket, options);
}
