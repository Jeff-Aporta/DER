/**
 * `deno task controllers:build`: escribe en la API el artefacto de los controllers de cliente (manifiesto, núcleo, un
 * módulo ESM por plugin y sus `.d.ts`) con `generarControllersCliente`, LA misma función que usa el runtime del plugin
 * `public-controllers` (por eso build y runtime dan los mismos bytes). Es lo que se despliega en Workers/Azure.
 *
 * ```sh
 * deno run -A https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@<pin>/tools/controllers-build.ts --app ./src/app.ts --salida ./public-controllers.gen.json
 * ```
 *
 * El módulo `--app` exporta `routerParaControllers()` (o `router`): el Router ya montado (sobre una base en memoria basta:
 * lo que se genera es la definición, no los datos). Sale con código 1 si algo falla.
 *
 * Skill particular: https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/public-controllers.md
 */
import type { Router } from "@Jeff-Aporta/DER/src/02-controllers/server/router.ts";
import { buildArtifact } from "@Jeff-Aporta/DER/src/02-controllers/public-controllers/generar.ts";

/** El valor de una opción `--nombre valor` (o `--nombre=valor`). */
function option(name: string): string | null {
  const i = Deno.args.findIndex((a) => a === `--${name}` || a.startsWith(`--${name}=`));
  if (i < 0) return null;
  const a = Deno.args[i]!;
  return a.includes("=") ? a.slice(a.indexOf("=") + 1) : (Deno.args[i + 1] ?? null);
}

/** ¿El valor exportado es un Router? (tiene `plugins`, `controllers` y `basePathStr`). */
function esRouter(v: unknown): v is Router {
  return typeof v === "object" && v !== null && "plugins" in v && "controllers" in v && "basePathStr" in v;
}

/** El Router que exporta el módulo de la app. */
async function routerOf(app: string): Promise<Router> {
  const cwd = Deno.cwd().replaceAll("\\", "/").replace(/^\/?/, "/");
  const url = new URL(app, `file://${cwd}/`);
  const mod: Record<string, unknown> = await import(url.href);
  const factory = mod["routerParaControllers"];
  const value: unknown = typeof factory === "function" ? await factory() : mod["router"];
  if (!esRouter(value)) throw new Error(`${app} no exporta routerParaControllers() ni router`);
  return value;
}

if (import.meta.main) {
  const app = option("app");
  const salida = option("salida") ?? "public-controllers.gen.json";
  if (!app) {
    console.error("uso: controllers-build.ts --app <modulo.ts> [--salida public-controllers.gen.json]");
    Deno.exit(1);
  }
  const router = await routerOf(app);
  const { texto: text, version } = await buildArtifact(router);
  await Deno.writeTextFile(salida, text);
  console.log(`public-controllers: ${salida} (versión ${version.slice(0, 16)}, ${text.length} bytes)`);
}
