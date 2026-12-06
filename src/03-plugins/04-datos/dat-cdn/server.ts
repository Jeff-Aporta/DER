/**
 * Plugin `cdn` (server): sirve las carpetas que el consumidor expone, bajo un prefijo y con su ETag.
 *
 * - El PREFIJO sale de la regla del consumidor (`services.prefijo`; por defecto, la unión de las dos últimas carpetas).
 *   Si dos carpetas dan el mismo prefijo, el registro falla: es un error de configuración (dos carpetas en la misma
 *   ruta pública), no algo que se resuelva en runtime.
 * - La ruta relativa se valida ANTES de leer: no puede ser absoluta, no puede llevar `..` y no puede ir fuera de la
 *   carpeta. Los directorios no se listan (no hay índice): lo que no es un archivo es un 404.
 * - Cada respuesta lleva su tipo MIME, su ETag (hash del contenido) y su caché; con `If-None-Match` se contesta 304.
 * - Si la configuración trae `token`, las peticiones deben traerlo (`?token=`): el CDN puede ser privado.
 *
 * ```ts
 * const cdn = createServer(cdnServer, { db, cfg: { carpetas: [{ ruta: "dist/cdn/iswc-diagrams" }] }, services: { almacen: discoLector("dist/cdn") } });
 * ```
 *
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/cdn.md
 */
import { Obj } from "@Jeff-Aporta/DER/src/00-common/base.ts";
import type { ExtraRouteInput, ServerCtx, ServerPlugin, ServerPluginDef } from "@Jeff-Aporta/DER/src/02-controllers/server/schemas.ts";
import { type AlmacenCdn, type CarpetaCdn, type ConfigCdn, type ServiciosCdn, mimeDe, ZCdnConfig } from "@Jeff-Aporta/DER/src/03-plugins/04-datos/dat-cdn/schemas.ts";
import { cdnPlugin } from "@Jeff-Aporta/DER/src/03-plugins/04-datos/dat-cdn/index.ts";

export * from "@Jeff-Aporta/DER/src/03-plugins/04-datos/dat-cdn/index.ts";

/** Configuración con los defaults aplicados. */
function cfg(p: ServerPlugin): ConfigCdn {
  return (p.cfg ?? {}) as ConfigCdn;
}

/** Los servicios opcionales del consumidor. */
const servicios = (p: ServerPlugin): ServiciosCdn => (p.services ?? {}) as ServiciosCdn;

/**
 * El prefijo por defecto: la unión de las DOS ÚLTIMAS carpetas (`a/b/iswc` → `b-iswc`). El consumidor puede cambiar la
 * regla (`services.prefijo`) o fijar el prefijo de cada carpeta (`carpeta.prefijo`).
 */
export function prefijoPorDefecto(carpeta: CarpetaCdn): string {
  const partes = carpeta.ruta.replace(/\\/g, "/").split("/").filter(Boolean);
  const ultimas = partes.slice(-2);
  return (ultimas.length ? ultimas.join("-") : (carpeta.nombre ?? "cdn")).toLowerCase().replace(/[^a-z0-9_-]+/g, "-").replace(/^-+|-+$/g, "");
}

/** El prefijo de una carpeta: el que declara, o el que dice la regla. */
export function prefijoDe(carpeta: CarpetaCdn, regla?: (carpeta: CarpetaCdn) => string): string {
  if (carpeta.prefijo) return carpeta.prefijo;
  const propio = regla ? regla(carpeta) : "";
  return (propio || prefijoPorDefecto(carpeta)).toLowerCase().replace(/[^a-z0-9_-]+/g, "-").replace(/^-+|-+$/g, "");
}

/**
 * La ruta relativa SEGURA dentro de la carpeta: `null` si tries a salir (absoluta, `..`, vacía). Devuelve la ruta ya
 * normalizada (sin `./` ni `//`).
 */
export function rutaSegura(relativa: string): string | null {
  if (!relativa) return null;
  if (relativa.includes("\0")) return null;
  if (relativa.startsWith("/")) return null;
  const partes = relativa.split("/").filter((p) => p !== "" && p !== ".");
  if (!partes.length) return null;
  if (partes.some((p) => p === "..")) return null;
  return partes.join("/");
}

/** El hash del contenido (ETag): sha-256 en hexadecimal. */
async function etagDe(bytes: Uint8Array): Promise<string> {
  const buffer = await crypto.subtle.digest("SHA-256", bytes as unknown as BufferSource);
  return [...new Uint8Array(buffer)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** El mapa de prefijos: prefijo → carpeta. Falla si dos carpetas dan el mismo prefijo. */
export function mapaDeCarpetas(carpetas: CarpetaCdn[], regla?: (carpeta: CarpetaCdn) => string): Map<string, CarpetaCdn> {
  const mapa = new Map<string, CarpetaCdn>();
  for (const carpeta of carpetas) {
    const prefijo = prefijoDe(carpeta, regla);
    if (!prefijo) throw new Error(`La carpeta "${carpeta.ruta}" no tiene prefijo`);
    if (mapa.has(prefijo)) throw new Error(`Dos carpetas con el mismo prefijo de CDN: "${prefijo}" (${mapa.get(prefijo)?.ruta} y ${carpeta.ruta})`);
    mapa.set(prefijo, carpeta);
  }
  return mapa;
}

/** JSON del server del CDN: la regla de prefijo, la validacion de la ruta y el ETag. */
export const cdnServer: ServerPluginDef = Obj.insert(cdnPlugin, {
  cfg: ZCdnConfig,
  irregularPaths: {
    archivo: {
      async handler(this: ServerPlugin, i: ExtraRouteInput, _ctx: ServerCtx): Promise<Response> {
        const { ttlSeg, token } = cfg(this) as ConfigCdn & { token?: string | undefined };
        if (token && i.query.get("token") !== token) return new Response(JSON.stringify({ error: "Token inválido" }), { status: 403, headers: { "content-type": "application/json" } });
        const prefijo = (i.params["prefijo"] ?? "").toLowerCase();
        const mapa = mapaDeCarpetas(cfg(this).carpetas ?? [], servicios(this).prefijo);
        const carpeta = mapa.get(prefijo);
        if (!carpeta) return new Response(JSON.stringify({ error: "No existe ese prefijo" }), { status: 404, headers: { "content-type": "application/json" } });
        const relativa = rutaSegura(i.params["ruta"] ?? "");
        if (!relativa) return new Response(JSON.stringify({ error: "Ruta inválida" }), { status: 400, headers: { "content-type": "application/json" } });
        const almacen = servicios(this).almacen as AlmacenCdn | undefined;
        if (!almacen) return new Response(JSON.stringify({ error: "El plugin no tiene almacén" }), { status: 503, headers: { "content-type": "application/json" } });
        const clave = `${carpeta.ruta.replace(/\\/g, "/").replace(/\/+$/, "")}/${relativa}`;
        const leido = await almacen.leer(clave);
        if (!leido) return new Response(JSON.stringify({ error: "No encontrado" }), { status: 404, headers: { "content-type": "application/json" } });
        const bytes = leido.bytes;
        const etag = `"${await etagDe(bytes)}"`;
        const cabeceras: Record<string, string> = {
          "content-type": leido.mime ?? mimeDe(relativa),
          "content-length": String(bytes.length),
          etag,
          "cache-control": `public, max-age=${ttlSeg ?? 3600}`,
          "x-content-type-options": "nosniff",
        };
        const peticion = i.request.headers.get("if-none-match");
        if (peticion && peticion.split(",").map((x) => x.trim()).includes(etag)) return new Response(null, { status: 304, headers: cabeceras });
        return new Response(bytes as unknown as BodyInit, { status: 200, headers: cabeceras });
      },
    },
  },
  /**
   * Registra el mapa de prefijos: si dos carpetas dan el MISMO prefijo, es un error de configuración y se falla
   * AL REGISTRAR (no en runtime, cuando alguien pida un archivo).
   */
  setup(this: ServerPlugin) {
    const mapa = mapaDeCarpetas(cfg(this).carpetas ?? [], servicios(this).prefijo);
    this.state["carpetas"] = [...mapa.entries()].map(([prefijo, carpeta]) => ({ prefijo, carpeta }));
  },
}) as ServerPluginDef;
