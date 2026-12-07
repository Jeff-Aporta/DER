/**
 * Plugin de PUBLIC-CONTROLLERS (server): el endpoint único `GET public-controllers`. Lo que sirve lo genera
 * `generarControllersCliente` (`generar.ts`): por defecto el artefacto de `deno task controllers:build` y, según
 * `cfg.runtime` («si-falta» por defecto), lo regenera en el runtime si falta o no coincide con lo montado.
 *
 * ```ts
 * const publico = createServer(publicControllersServer, { db, cfg: { artefacto: "./public-controllers.gen.json" } });
 * const router = createRouter(ctrls, { basePath: "/api", cors, plugins: [catalogo, publico] });
 * ```
 *
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular: https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/controllers.md
 */
import { HttpError, Obj } from "@Jeff-Aporta/DER/src/00-common/base.ts";
import type { ExtraRouteInput, ServerPlugin, ServerPluginDef } from "@Jeff-Aporta/DER/src/02-controllers/server/schemas.ts";
import { publicControllersPlugin } from "@Jeff-Aporta/DER/src/02-controllers/public-controllers/index.ts";
import { cfgDelPlugin, publicar, serviciosDelPlugin, TTL_INMUTABLE } from "@Jeff-Aporta/DER/src/02-controllers/public-controllers/generar.ts";
import type { PublicControllers } from "@Jeff-Aporta/DER/src/02-controllers/public-controllers/schemas.ts";
import { ZPublicControllersConfig } from "@Jeff-Aporta/DER/src/02-controllers/public-controllers/schemas.ts";

export * from "@Jeff-Aporta/DER/src/02-controllers/public-controllers/index.ts";
export { analizarOp, construirArtefacto, generarControllersCliente, leerArtefacto, publicar, serializarArtefacto } from "@Jeff-Aporta/DER/src/02-controllers/public-controllers/generar.ts";

// ===================================================================================== el plugin

/** ¿La petición ya tiene ese ETag? (cabecera `If-None-Match`, con comillas o sin ellas y con varios separados por comas). */
function coincide(req: Request, etag: string): boolean {
  const pedido = req.headers.get("if-none-match");
  if (!pedido) return false;
  const limpio = etag.replace(/"/g, "");
  return pedido.split(",").map((x) => x.trim().replace(/^W\//, "").replace(/"/g, "")).includes(limpio);
}

/** Las cabeceras de una respuesta del endpoint: pública, sin credenciales, sin `sniff` del tipo y con su caché. */
function cabecerasDe(tipo: string, etag: string, cache: string, bytes?: number): Record<string, string> {
  const out: Record<string, string> = {
    "content-type": tipo,
    etag,
    "cache-control": cache,
    "x-content-type-options": "nosniff",
    "access-control-allow-origin": "*",
  };
  if (bytes !== undefined) out["content-length"] = String(bytes);
  return out;
}

/** JSON del server de public-controllers: el manifiesto y los archivos que sirven los controllers de cliente. */
export const publicControllersServer: ServerPluginDef = Obj.insert(publicControllersPlugin, {
  cfg: ZPublicControllersConfig,
  irregularPaths: {
    manifiesto: {
      async handler(this: ServerPlugin, i: ExtraRouteInput): Promise<Response> {
        const router = this.router;
        if (!router) throw new HttpError(500, "El plugin de public-controllers necesita un router");
        const publicado = await publicar(router, cfgDelPlugin(this), serviciosDelPlugin(this));
        const etag = `"${publicado.manifiesto.version}"`;
        const headers = { ...cabecerasDe("application/json", etag, "no-cache"), "x-der-origen": publicado.origen };
        if (coincide(i.request, etag)) return new Response(null, { status: 304, headers });
        const manifiesto: PublicControllers = { ...publicado.manifiesto, generado: publicado.generado };
        return Response.json(manifiesto, { headers });
      },
    },
    archivo: {
      async handler(this: ServerPlugin, i: ExtraRouteInput): Promise<Response> {
        const router = this.router;
        if (!router) throw new HttpError(500, "El plugin de public-controllers necesita un router");
        const { archivos } = await publicar(router, cfgDelPlugin(this), serviciosDelPlugin(this));
        const archivo = archivos.get(i.params["ruta"] ?? "");
        if (!archivo) {
          return Response.json({ error: "No encontrado" }, {
            status: 404,
            headers: { "access-control-allow-origin": "*" },
          });
        }
        const extra: Record<string, string> = archivo.tipos ? { "x-typescript-types": `./${archivo.tipos}` } : {};
        if (coincide(i.request, archivo.etag)) {
          return new Response(null, {
            status: 304,
            headers: { ...cabecerasDe(archivo.tipo, archivo.etag, TTL_INMUTABLE), ...extra },
          });
        }
        return new Response(archivo.bytes, {
          status: 200,
          headers: { ...cabecerasDe(archivo.tipo, archivo.etag, TTL_INMUTABLE, archivo.bytes.length), ...extra },
        });
      },
    },
  },
}) as ServerPluginDef;
