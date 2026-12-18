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
import { cfgOfPlugin, publish, servicesOfPlugin, TTL_INMUTABLE } from "@Jeff-Aporta/DER/src/02-controllers/public-controllers/generar.ts";
import type { PublicControllers } from "@Jeff-Aporta/DER/src/02-controllers/public-controllers/schemas.ts";
import { ZPublicControllersConfig } from "@Jeff-Aporta/DER/src/02-controllers/public-controllers/schemas.ts";

export * from "@Jeff-Aporta/DER/src/02-controllers/public-controllers/index.ts";
export { analyzeAction, buildArtifact, generateControllersClient, readArtifact, publish } from "@Jeff-Aporta/DER/src/02-controllers/public-controllers/generar.ts";

// ===================================================================================== el plugin

/** ¿La petición ya tiene ese ETag? (cabecera `If-None-Match`, con comillas o sin ellas y con varios separados por comas). */
function matches(req: Request, etag: string): boolean {
  const pedido = req.headers.get("if-none-match");
  if (!pedido) return false;
  const clean = etag.replace(/"/g, "");
  return pedido.split(",").map((x) => x.trim().replace(/^W\//, "").replace(/"/g, "")).includes(clean);
}

/** Las cabeceras de una respuesta del endpoint: pública, sin credenciales, sin `sniff` del tipo y con su caché. */
function cabecerasOf(tipo: string, etag: string, cache: string, bytes?: number): Record<string, string> {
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
        const published = await publish(router, cfgOfPlugin(this), servicesOfPlugin(this));
        const etag = `"${published.manifiesto.version}"`;
        const headers = { ...cabecerasOf("application/json", etag, "no-cache"), "x-der-origen": published.origen };
        if (matches(i.request, etag)) return new Response(null, { status: 304, headers });
        const manifiesto: PublicControllers = { ...published.manifiesto, generado: published.generado };
        return Response.json(manifiesto, { headers });
      },
    },
    archivo: {
      async handler(this: ServerPlugin, i: ExtraRouteInput): Promise<Response> {
        const router = this.router;
        if (!router) throw new HttpError(500, "El plugin de public-controllers necesita un router");
        const { archivos: files } = await publish(router, cfgOfPlugin(this), servicesOfPlugin(this));
        const file = files.get(i.params["ruta"] ?? "");
        if (!file) {
          return Response.json({ error: "No encontrado" }, {
            status: 404,
            headers: { "access-control-allow-origin": "*" },
          });
        }
        const extra: Record<string, string> = file.tipos ? { "x-typescript-types": `./${file.tipos}` } : {};
        if (matches(i.request, file.etag)) {
          return new Response(null, {
            status: 304,
            headers: { ...cabecerasOf(file.tipo, file.etag, TTL_INMUTABLE), ...extra },
          });
        }
        return new Response(file.bytes, {
          status: 200,
          headers: { ...cabecerasOf(file.tipo, file.etag, TTL_INMUTABLE, file.bytes.length), ...extra },
        });
      },
    },
  },
}) as ServerPluginDef;
