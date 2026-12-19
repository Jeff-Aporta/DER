/**
 * `deno task controllers:build`: escribe en la API el artefacto de los controllers de cliente (manifiesto, núcleo, un
 * módulo ESM por plugin y sus `.d.ts`) con `generarControllersCliente`, LA misma función que usa el runtime del plugin
 * `public-controllers` (por eso build y runtime dan los mismos bytes). Es lo que se despliega en Workers/Azure.
 *
 * ```sh
 * deno run -A https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@<pin>/agents/scripts/construccion/controllers-build.ts --app ./src/app.ts --salida ./public-controllers.gen.json
 * ```
 *
 * El módulo `--app` exporta `routerParaControllers()` (o `router`): el Router ya montado (sobre una base en memoria basta:
 * lo que se genera es la definición, no los datos). Sale con código 1 si algo falla.
 *
 * Skill particular: https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/public-controllers.md
 */
import type { Router } from "@Jeff-Aporta/DER/src/02-controllers/server/router.ts";
import { construirArtefacto } from "@Jeff-Aporta/DER/src/02-controllers/public-controllers/generar.ts";

/** El valor de una opción `--nombre valor` (o `--nombre=valor`). */
function opcion(nombre: string): string | null {
  const i = Deno.args.findIndex((a) => a === `--${nombre}` || a.startsWith(`--${nombre}=`));
  if (i < 0) return null;
  const a = Deno.args[i]!;
  return a.includes("=") ? a.slice(a.indexOf("=") + 1) : (Deno.args[i + 1] ?? null);
}

/** ¿El valor exportado es un Router? (tiene `plugins`, `controllers` y `basePathStr`). */
function esRouter(v: unknown): v is Router {
  return typeof v === "object" && v !== null && "plugins" in v && "controllers" in v && "basePathStr" in v;
}

/** El Router que exporta el módulo de la app. */
async function routerDe(app: string): Promise<Router> {
  const cwd = Deno.cwd().replaceAll("\\", "/").replace(/^\/?/, "/");
  const url = new URL(app, `file://${cwd}/`);
  const mod: Record<string, unknown> = await import(url.href);
  const fabrica = mod["routerParaControllers"];
  const valor: unknown = typeof fabrica === "function" ? await fabrica() : mod["router"];
  if (!esRouter(valor)) throw new Error(`${app} no exporta routerParaControllers() ni router`);
  return valor;
}

if (import.meta.main) {
  const app = opcion("app");
  const salida = opcion("salida") ?? "public-controllers.gen.json";
  if (!app) {
    console.error("uso: controllers-build.ts --app <modulo.ts> [--salida public-controllers.gen.json]");
    Deno.exit(1);
  }
  const router = await routerDe(app);
  const { texto, version } = await construirArtefacto(router);
  await Deno.writeTextFile(salida, texto);
  console.log(`public-controllers: ${salida} (versión ${version.slice(0, 16)}, ${texto.length} bytes)`);
}
