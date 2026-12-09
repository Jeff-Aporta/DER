/**
 * fns/servidor.ts (plugin `cdn`) — el CABLEADO del servidor: la configuración, los servicios del consumidor y la
 * respuesta del archivo (el prefijo, la ruta segura y el ETag). Sin estado: recibe el plugin armado.
 *
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/cdn.md
 */
import type { ExtraRouteInput, ServerPlugin } from "@Jeff-Aporta/DER/src/02-controllers/server/schemas.ts";
import { claveDeCdn, etagDe, mapaDeCarpetas, mimeDe, rutaSegura } from "@Jeff-Aporta/DER/src/03-plugins/04-datos/dat-cdn/fns/logica.ts";
import { type ConfigCdn, CONTENT_TYPE_JSON_CDN, type ServiciosCdn, TTL_CDN_DEFECTO } from "@Jeff-Aporta/DER/src/03-plugins/04-datos/dat-cdn/schemas.ts";

/** Configuración con los defaults aplicados. */
export function cfgDe(p: ServerPlugin): ConfigCdn { return (p.cfg ?? {}) as ConfigCdn; }

/** Los servicios opcionales del consumidor. */
export function serviciosDe(p: ServerPlugin): ServiciosCdn { return (p.services ?? {}) as ServiciosCdn; }

/** Un error del CDN en JSON (con su estado). */
function errorCdn(mensaje: string, estado: number): Response {
  return new Response(JSON.stringify({ error: mensaje }), { status: estado, headers: { "content-type": CONTENT_TYPE_JSON_CDN } });
}

/** El archivo que se sirve: su tipo MIME, su ETag (hash) y su caché (304 si el cliente ya lo tiene). */
export async function servirArchivo(p: ServerPlugin, i: ExtraRouteInput): Promise<Response> {
  const { ttlSeg, token } = cfgDe(p);
  if (token && i.query.get("token") !== token) return errorCdn("Token inválido", 403);
  const prefijo = (i.params["prefijo"] ?? "").toLowerCase();
  const mapa = mapaDeCarpetas(cfgDe(p).carpetas ?? [], serviciosDe(p).prefijo);
  const carpeta = mapa.get(prefijo);
  if (!carpeta) return errorCdn("No existe ese prefijo", 404);
  const relativa = rutaSegura(i.params["ruta"] ?? "");
  if (!relativa) return errorCdn("Ruta inválida", 400);
  const almacen = serviciosDe(p).almacen;
  if (!almacen) return errorCdn("El plugin no tiene almacén", 503);
  const leido = await almacen.leer(claveDeCdn(carpeta.ruta, relativa));
  if (!leido) return errorCdn("No encontrado", 404);
  const bytes = leido.bytes;
  const etag = `"${await etagDe(bytes)}"`;
  const cabeceras: Record<string, string> = {
    "content-type": leido.mime ?? mimeDe(relativa),
    "content-length": String(bytes.length),
    etag,
    "cache-control": `public, max-age=${ttlSeg ?? TTL_CDN_DEFECTO}`,
    "x-content-type-options": "nosniff",
  };
  const peticion = i.request.headers.get("if-none-match");
  if (peticion && peticion.split(",").map((x) => x.trim()).includes(etag)) return new Response(null, { status: 304, headers: cabeceras });
  return new Response(bytes as BodyInit, { status: 200, headers: cabeceras });
}
