/**
 * Plugin de PUBLIC-CONTROLLERS (transversal + cliente): el endpoint único que sirve los controllers de cliente que DER
 * genera del estado montado en el servidor, para que ningún front tenga su propia copia (vendor).
 *
 * - El SERVIDOR sirve `GET public-controllers` (el manifiesto: el contrato del servidor, el núcleo y los módulos),
 *   `GET public-controllers/core.<hash>.js` (el núcleo cliente de DER + zod: UNA sola copia, un solo `registry`) y
 *   `GET public-controllers/<modulo>.<hash>.js` (un módulo ESM por plugin y por las entidades del consumidor).
 * - El CLIENTE importa un módulo por su URL y llama `crear({ baseUrl, headers, fetch, token, onToken, onFail })`: lo
 *   que devuelve es exactamente lo que devuelve `createClient` con el JSON del plugin (controllers, `call`, token y acciones).
 *
 * ```ts
 * const publico = createServer(publicControllersServer, { db, cfg: {} });
 * const router = createRouter(ctrls, { basePath: "/api", cors: true, plugins: [catalogo, publico] });
 * // en el front: const m = await import(`${api}/public-controllers/demo.<hash>.js`); const demo = m.crear({ baseUrl: api });
 * ```
 *
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular: https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/controllers.md
 */
import type { ClientPlugin, PluginDef } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import type { PublicControllers } from "@Jeff-Aporta/DER/src/02-controllers/public-controllers/schemas.ts";

export * from "@Jeff-Aporta/DER/src/02-controllers/public-controllers/schemas.ts";
export * from "@Jeff-Aporta/DER/src/02-controllers/public-controllers/cliente.ts";

/** JSON transversal de public-controllers: el manifiesto y los archivos que sirve (todo público: el front los carga antes de tener sesión). */
export const publicControllersPlugin: PluginDef = {
  name: "public-controllers",
  irregularPaths: {
    manifiesto: {
      method: "GET",
      path: "public-controllers",
      security: "public",
      returns: "json",
      action: {
        /** `GET public-controllers`: el manifiesto (el contrato del servidor, el núcleo y los módulos de cliente). */
        fn: function manifiesto(this: ClientPlugin): Promise<PublicControllers> {
          return this.call<PublicControllers>("manifiesto");
        },
      },
    },
    archivo: {
      method: "GET",
      path: "public-controllers/{*ruta}",
      security: "public",
      returns: "void",
      action: {
        /** La URL de un archivo del endpoint a partir de su nombre en el manifiesto (`core.<hash>.js`, `<modulo>.<hash>.js`). */
        fn: function url(this: ClientPlugin, archivo: string): string {
          const base = String(this.config?.baseUrl ?? "").replace(/\/+$/, "");
          return `${base}/public-controllers/${archivo.split("/").map(encodeURIComponent).join("/")}`;
        },
        nombre: "url",
      },
      variant: {
        /** Importa un módulo del endpoint por su archivo (`await publico.importar("demo.<hash>.js")`). */
        importar(this: ClientPlugin, archivo: string): Promise<unknown> {
          return import(this["url"](archivo));
        },
      },
    },
  },
};
