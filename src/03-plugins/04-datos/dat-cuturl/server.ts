/**
 * Plugin `cuturl` (server): el acortador de URLs. Aquí NO hay lógica: la lógica vive en `fns/` (el código en base 62,
 * el fragmento público, el alta, la resolución y la anulación); este fichero CABLEA (los handlers de las rutas y los
 * verbos).
 *
 * - Alta: se crea la fila y se quema el CÓDIGO (base 62 del id, con relleno al largo mínimo). El id lo pone el motor
 *   (autoincremental) y el código se deriva de él: corto, estable y sensible a mayúsculas.
 * - El enlace público lleva el TIPO de prefijo: `sitio.com#u-<tipo>-<codigo>` (por ejemplo `#u-login-000007`). El
 *   servidor resuelve igual el código pelado (`000007`) y el código con el prefijo (`login-000007`).
 * - Resolver: `GET url/{codigo}` redirige al destino (302) si el enlace está activo y no ha vencido; si está anulado,
 *   usado o vencido, contesta 410 con el estado; si no existe, 404. Cada visita suma al contador.
 * - Un enlace de UN SOLO USO se consume al abrirlo (la segunda vez contesta 410 `usado`); consultarlo con `?json=1`
 *   (para preguntar el destino) NO lo consume.
 * - Anular: `POST url/{codigo}/anular` mata un enlace; `POST urls/anular` mata todos los de un origen (menos el que se
 *   conserva): es lo que evita pagar dos veces el mismo pago.
 * - Aislamiento: la empresa sale del `services.contexto` del consumidor (o de la cabecera); si no hay, no se filtra.
 *
 * ```ts
 * const urls = createServer(cuturlServer, { db, cfg: { basePublica: "https://miapp.com" }, services: { contexto } });
 * ```
 *
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/cuturl.md
 */
import { Obj } from "@Jeff-Aporta/DER/src/00-common/base.ts";
import type { ExtraRouteInput, ServerCtx, ServerPlugin, ServerPluginDef } from "@Jeff-Aporta/DER/src/02-controllers/server/schemas.ts";
import { ahora } from "@Jeff-Aporta/DER/src/03-plugins/00-common/tablas.ts";
import { cuturlPlugin } from "@Jeff-Aporta/DER/src/03-plugins/04-datos/dat-cuturl/index.ts";
import { anularUrl, anularVarios, comoUrl, crearUrl, listarUrls, porCodigo, separaFragmento, urlPublica } from "@Jeff-Aporta/DER/src/03-plugins/04-datos/dat-cuturl/fns/logica.ts";
import { anularUrlEn, anularVariosUrl, cfgDe, controladorDe, crearUrlEn, listarUrl, resolverUrl } from "@Jeff-Aporta/DER/src/03-plugins/04-datos/dat-cuturl/fns/servidor.ts";
import { LARGO_MINIMO_CODIGO, MCP_CUTURL, ZUrlConfig } from "@Jeff-Aporta/DER/src/03-plugins/04-datos/dat-cuturl/schemas.ts";

export * from "@Jeff-Aporta/DER/src/03-plugins/04-datos/dat-cuturl/index.ts";

/** JSON del server del acortador: el alta, la resolución, la anulación y el listado. */
export const cuturlServer: ServerPluginDef = Obj.insert(cuturlPlugin, {
  mcp: MCP_CUTURL,
  cfg: ZUrlConfig,
  entities: {
    urls: {
      indexes: [{ columns: ["tipo"], name: "ix_dat_urls_tipo" }, { columns: ["origin", "idorigin"], name: "ix_dat_urls_origen" }],
    },
  },
  irregularPaths: {
    crear: {
      handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx) { return crearUrlEn(this, i, ctx); },
    },
    resolver: {
      handler(this: ServerPlugin, i: ExtraRouteInput) { return resolverUrl(this, i); },
    },
    anular: {
      handler(this: ServerPlugin, i: ExtraRouteInput) { return anularUrlEn(this, i); },
    },
    anularVarios: {
      handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx) { return anularVariosUrl(this, i, ctx); },
    },
    listar: {
      handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx) { return listarUrl(this, i, ctx); },
    },
  },
  /** Verbos de codigo (lo que usa el servidor para resolver y anular sin HTTP). */
  setup(this: ServerPlugin) {
    this["crearUrl"] = (iempresa: string | null, input: unknown) => crearUrl(controladorDe(this), cfgDe(this).basePublica ?? "", cfgDe(this).largoMinimo ?? LARGO_MINIMO_CODIGO, iempresa, input, ahora);
    this["resolverUrl"] = async (codigo: string) => {
      const f = await porCodigo(controladorDe(this), separaFragmento(codigo).codigo);
      return f ? comoUrl(f) : null;
    };
    this["anularUrl"] = (codigo: string) => anularUrl(controladorDe(this), codigo, ahora);
    this["anularVariosUrl"] = (iempresa: string | null, input: unknown) => anularVarios(controladorDe(this), iempresa, input, ahora);
    this["listarUrls"] = (iempresa: string | null, filtros: unknown) => listarUrls(controladorDe(this), iempresa, filtros);
    this["urlPublica"] = (codigo: string, tipo?: string | null) => urlPublica(cfgDe(this).basePublica ?? "", codigo, tipo);
  },
}) as ServerPluginDef;
