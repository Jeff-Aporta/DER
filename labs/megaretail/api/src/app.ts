/**
 * Arma la app completa sobre una base: controllers del dominio, plugins de identidad/permisos, router con basePath `/api`,
 * las rutas del front (`GET /api/app…`) y la ruta pública `GET /api/lab/usuarios` del selector de usuario.
 */
import { createRouter, createServer, HttpError } from "@Jeff-Aporta/DER/src/02-controllers/server/index.ts";
import { cors, exposeErrors } from "@Jeff-Aporta/DER/src/00-common/banderas.ts";
import { sqliteDatabase } from "@Jeff-Aporta/DER/src/02-controllers/server/sqlite.ts";
import { publicControllersServer } from "@Jeff-Aporta/DER/src/02-controllers/public-controllers/server.ts";
import type { Database, Router } from "@Jeff-Aporta/DER/src/02-controllers/server/index.ts";
import { buildControllers } from "./controllers.ts";
import { frontRoutes } from "./front.ts";
import { buildSecurity, seedSecurity, usuariosLab } from "./security.ts";
import { seedDatos } from "./seed.ts";
import type { App, AppOptions } from "./schemas.ts";

/** basePath del API. */
export const BASE_PATH = "/api";
/** El artefacto de los controllers de cliente (manifiesto + módulos): lo escribe `deno task controllers:build`. */
const ARTEFACTO_CONTROLLERS = "./public-controllers.gen.json";
/** El núcleo de los controllers de cliente (el lado cliente de DER + zod): el mismo DER que usa el API, pineado por SHA. */
const NUCLEO_URL = "https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@66caa75281b8a268adc352b2d497fa8b52afc90b/src/02-controllers/public-controllers/core.js";

let nucleoCache: Promise<string> | null = null;

/**
 * El texto del núcleo: lo sirve `public-controllers` como `core.<hash>.js` y lo importan los módulos de cliente.
 * El API consume DER por CDN (no hay `core.js` en el disco), así que se pide una vez al CDN pineado y se cachea.
 */
function nucleo(): Promise<string> {
  if (!nucleoCache) {
    nucleoCache = (async () => {
      const res = await fetch(NUCLEO_URL);
      if (!res.ok) throw new HttpError(500, `public-controllers: no se pudo leer el núcleo (${res.status})`);
      return await res.text();
    })();
  }
  return nucleoCache;
}

/** La app lista: `await app.seed()` crea tablas, DER de permisos y usuarios; `await app.seedDatos()` los datos de muestra. */
export function buildApp(db: Database, opts: AppOptions = {}): App {
  const controllers = buildControllers(db);
  const plugins = buildSecurity(db);
  // `services.nucleo`: el texto del núcleo de cliente (en Workers/Azure, `services.artefacto` + `cfg.runtime: "nunca"`).
  const publico = createServer(publicControllersServer, { db, cfg: { dominio: "dominio", artefacto: ARTEFACTO_CONTROLLERS }, services: { nucleo } });
  const router = createRouter(Object.values(controllers), {
    basePath: BASE_PATH,
    cors,
    exposeErrors,
    plugins: [plugins.auth, plugins.permisos, publico],
    routes: [
      ...frontRoutes(opts.front),
      { method: "GET", path: "lab/usuarios", security: "public", handler: () => usuariosLab(plugins) },
    ],
    docView: { title: "MegaRetail · API" },
  });
  return {
    db,
    controllers,
    plugins,
    router,
    async seed() {
      await router.seed();
      await seedSecurity(plugins);
    },
    seedDatos: () => seedDatos(controllers),
  };
}

/**
 * El Router ya montado, para `deno task controllers:build` (que genera el artefacto de los controllers de cliente).
 * La base en memoria basta: lo que se genera es la DEFINICIÓN de lo que el servidor publica, no los datos.
 */
export async function routerParaControllers(): Promise<Router> {
  const app = buildApp(sqliteDatabase(":memory:"));
  return app.router;
}
