/**
 * Helper de almacenamiento en disco para DER: implementa el contrato `AlmacenArchivos` del plugin de archivos
 * (igual que `r2.ts` lo hace con R2), pero en una carpeta del disco.
 *
 * Sirve para el consumidor que corre en un servidor propio y no en un Worker de Cloudflare: el API guarda los
 * ficheros en una carpeta y los sirve con las URLs firmadas que ya da el plugin de archivos.
 *
 * ```ts
 * const archivos = createServer(filesServer, { db, cfg: { secret: "env:JWT_SECRET" }, services: { almacen: discoAlmacen("datos/archivos", { ttlSeg: 30 * 86400 }) } });
 * export const purgar = () => purgarDisco("datos/archivos", { ttlSeg: 30 * 86400 });
 * ```
 *
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/archivos.md
 */
import type { StorageFiles, MetaDisk, ObjectStorage, DiskOptions } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";

/** Vida por defecto de un fichero en disco: 30 dias. */
const TTL_DISK_30D = 30 * 24 * 60 * 60;

/** Extension del fichero de metadatos que va al lado del objeto (caducidad, mime, nombre). */
const META_DISK = ".meta.json";

/** La clave del objeto es una ruta relativa dentro de la carpeta: se limpian los `..` y las barras. */
function keySecure(key: string): string {
  return key
    .replace(/\\/g, "/")
    .split("/")
    .filter((p) => p && p !== "." && p !== "..")
    .map((p) => p.replace(/[^A-Za-z0-9._-]+/g, "_"))
    .join("/");
}

/** La carpeta de un fichero (sin node:path, para que tambien funcione en Workers). */
function dirnameOf(route: string): string {
  const i = route.lastIndexOf("/");
  return i <= 0 ? "/" : route.slice(0, i);
}

/** La ruta absoluta del objeto dentro de la carpeta. */
export function routeOf(base: string, key: string): string {
  const clean = keySecure(key);
  const root = base.replace(/[/\\]+$/, "");
  return clean ? root + "/" + clean : root;
}
/** @deprecated Renombrado a `routeOf` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const rutaDe = routeOf;


/** El fichero de metadatos de un objeto. */
function metaOf(base: string, key: string): string { return routeOf(base, key) + META_DISK; }

/** Escribe los metadatos al lado del objeto. */
async function writeMeta(base: string, key: string, meta: MetaDisk): Promise<void> {
  const route = metaOf(base, key);
  await Deno.mkdir(dirnameOf(route), { recursive: true });
  await Deno.writeTextFile(route, JSON.stringify(meta));
}

/** Lee los metadatos de un objeto (o null si no estan). */
async function readMeta(base: string, key: string): Promise<MetaDisk | null> {
  try {
    const text = await Deno.readTextFile(metaOf(base, key));
    const v = JSON.parse(text) as MetaDisk;
    return typeof v?.expira === "number" ? v : null;
  } catch {
    return null;
  }
}

/**
 * El almacen en disco: cumple el contrato `AlmacenArchivos` y ademas deja el fichero con su caducidad.
 * Con `ttlSeg` de 30 dias, el objeto se purga a los 30 dias con `purgarDisco`.
 */
export function diskStorage(base: string, options: DiskOptions = {}): StorageFiles & {
  /** Sube el objeto y devuelve su caducidad (epoch en segundos). */
  subirConCaducidad(clave: string, bytes: Uint8Array, meta: { mime: string; nombre: string; ttlSeg?: number}): Promise<{ clave: string; expira: number }>;
  /** La caducidad que tendria un objeto (la guardada o la de ahora + TTL). */
  expiracion(clave: string): Promise<number>;
} {
  const ttlSeg = options.ttlSeg ?? TTL_DISK_30D;
  const ahora = options.ahora ?? Date.now;

  return {
    async subir(clave: string, bytes: Uint8Array, meta: { mime: string; nombre: string }): Promise<void> {
      await this.subirConCaducidad(clave, bytes, meta);
    },

    async subirConCaducidad(
      clave: string,
      bytes: Uint8Array,
      meta: { mime: string; nombre: string; ttlSeg?: number},
    ): Promise<{ clave: string; expira: number }> {
      const vida = meta.ttlSeg ?? ttlSeg;
      const expires = Math.floor((ahora() + vida * 1000) / 1000);
      const route = routeOf(base, clave);
      await Deno.mkdir(dirnameOf(route), { recursive: true });
      await Deno.writeFile(route, bytes);
      await writeMeta(base, clave, { expira: expires, mime: meta.mime || "application/octet-stream", nombre: meta.nombre, bytes: bytes.length });
      return { clave, expira: expires };
    },

    async expiracion(clave: string): Promise<number> {
      const meta = await readMeta(base, clave);
      if (meta) return meta.expira;
      return Math.floor((ahora() + ttlSeg * 1000) / 1000);
    },

    async bajar(clave: string): Promise<ObjectStorage | null> {
      const route = routeOf(base, clave);
      try {
        const bytes = await Deno.readFile(route);
        const meta = await readMeta(base, clave);
        return { cuerpo: bytes as unknown as BodyInit, bytes: bytes.length, ...(meta?.mime === undefined ? {} : { mime: meta.mime }) };
      } catch {
        return null;
      }
    },

    async borrar(clave: string): Promise<void> {
      for (const route of [routeOf(base, clave), metaOf(base, clave)]) {
        try {
          await Deno.remove(route);
        } catch {
          // si no esta, no hay nada que borrar
        }
      }
    },
  };
}
/** @deprecated Renombrado a `diskStorage` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const discoAlmacen = diskStorage;


/**
 * Purga los objetos vencidos de la carpeta (los que pasaron su caducidad). Borra tambien su fichero de
 * metadatos y las carpetas que quedan vacias.
 */
export async function purgeDisk(
  base: string,
  options: DiskOptions & { prefijo?: string} = {},
): Promise<{ borrados: number; escaneados: number }> {
  const ttlSeg = options.ttlSeg ?? TTL_DISK_30D;
  const ahora = (options.ahora ?? Date.now)();
  let escaneados = 0;
  let borrados = 0;

  const visitar = async (dir: string): Promise<void> => {
    let entradas: Deno.DirEntry[];
    try {
      entradas = await Array.fromAsync(Deno.readDir(dir));
    } catch {
      return;
    }
    for (const e of entradas) {
      const route = dir + "/" + e.name;
      if (e.isDirectory) {
        await visitar(route);
        continue;
      }
      if (e.name.endsWith(META_DISK)) continue;
      escaneados++;
      const key = route.slice(base.length + 1);
      if (options.prefijo && !key.startsWith(options.prefijo)) continue;
      const meta = await readMeta(base, key);
      const expires = meta?.expira ?? Math.floor((ahora + ttlSeg * 1000) / 1000);
      if (expires * 1000 <= ahora) {
        try {
          await Deno.remove(route);
        } catch {
          // ya no estaba
        }
        try {
          await Deno.remove(metaOf(base, key));
        } catch {
          // ya no estaba
        }
        borrados++;
      }
    }
  };

  await visitar(base.replace(/[/\\]+$/, ""));
  return { borrados, escaneados };
}
/** @deprecated Renombrado a `purgeDisk` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const purgarDisco = purgeDisk;

