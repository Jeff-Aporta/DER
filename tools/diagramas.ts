/**
 * `tools/diagramas.ts` — el diagrama de DER (entidad-relación y de clases) pintado en **SVG y PNG**.
 *
 * Qué hace, paso a paso:
 *
 * 1. Toma las fuentes JSON del diagrama (el contrato `EditableLote` del kit: `slug`, `tag`, `script`,
 *    `attrs` y `payload`) y las monta en una **raíz servida** única: el núcleo del kit (`core/`) y el
 *    plugin de diagramas (`iswd-*`: `js/` y `_chunks/`) en el mismo árbol.
 * 2. Llama a la herramienta de lote del kit (`render-lote.mjs`, fijada a un SHA) para pintar cada
 *    diagrama: el **SVG** y el **PNG** (el PNG sale con el doble de escala).
 *
 * El navegador es **Playwright en headless**: primero **Edge** (el del sistema, canal `msedge`) y, si
 * no está, el **Chromium** de Playwright. El render es siempre del kit (nunca se dibuja a mano).
 *
 * ```bash
 * deno task diagrams -- --carpeta=docs/999-Adjuntos/er/fuentes --salida=docs/999-Adjuntos/er
 * deno task diagrams -- --carpeta=... --salida=... --kit=<checkout del kit> --plugin=<checkout del plugin>
 * ```
 *
 * Las rutas de los checkouts (`--kit` y `--plugin`) son opcionales: sin ellos, el núcleo del kit se
 * pide por CDN (con el SHA que declara el plugin) y el render necesita red.
 */
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { tmpdir } from "node:os";

/** El custom element del diagrama ER del plugin de diagramas y su módulo dentro de `dist/cdn/`. */
export const TAG_ER = "iswd-er-diagram";
/** El módulo del diagrama ER (el que pinta el ER). */
export const SCRIPT_ER = "js/components/iswd/vistas/iswd-er-diagram.min.mjs";
/** El custom element del diagrama de clases y su módulo. */
export const TAG_CLASS = "iswd-class-diagram";
/** El módulo del diagrama de clases. */
export const SCRIPT_CLASS = "js/components/iswd/vistas/iswd-class-diagram.min.mjs";
/** El estilo del diagrama (`paradigm`; `insoft` es el alias viejo del mismo tema). */
export const ESTILO = "paradigm";
/** El SHA del kit que se pide a raw cuando no hay checkout local. */
export const PIN_KIT = "bf4028d1d8f538a32ad7b5b30e16e8fb465c581b";
/** La herramienta de lote del kit (pinta los SVG y los PNG de las fuentes). */
export const TOOL_CDN = `https://raw.githubusercontent.com/Jeff-Aporta/is-webcomponents/${PIN_KIT}/dist/cdn/vendor-distributions/client/tools/render-lote.mjs`;

/** Lo que el render necesita: dónde están las fuentes, dónde van los SVG y PNG, y de dónde sale el kit. */
export type OptionsRender = { carpeta: string; salida: string; kit?: string; plugin?: string; forzar?: boolean; };

/** El resultado de un render: lo pintado, lo que no cambió y lo que falló. */
export type ResultRender = { renderizados: string[]; sinCambios: string[]; fallidos: { slug: string; motivo: string }[]; };

/** Lo mínimo de Playwright que usa el kit (solo el lanzador). */
type Lanzador = { launch(opciones: { headless: boolean; channel?: string }): Promise<unknown>; };

/** La parte de la herramienta de lote del kit que usa este script. */
type ModuleBatch = { renderizarLote(opciones: Record<string, unknown>): Promise<{ renderizados: string[]; sinCambios: string[]; fallidos: { slug: string; motivo: string }[] }>; };

/**
 * El JSON que se pinta: la fuente del diagrama (el contrato `EditableLote` del kit).
 *
 * El tipo va aqui y no en `tools/schemas.ts` a proposito: esta herramienta la consumen apps que
 * no usan DER (los fronts), y el tipo de `tools/schemas.ts` arrastra los tipos de DER (y su zod).
 */
export type SourceDiagrama = { slug: string; module: string; tag: string; script: string; attrs: Record<string, string>; importMap?: Record<string, string>; payload: unknown; };

/**
 * La fuente de un diagrama (el JSON que se pinta): el `slug`, el custom element, el módulo, los
 * atributos y el `payload` (el `ErSpec` o el `ClassSpec` del kit).
 */
export function sourceOf(slug: string, payload: unknown, opciones: { tag?: string; script?: string; module?: string; attrs?: Record<string, string> } = {}): SourceDiagrama {
  return {
    slug,
    module: opciones.module ?? "DER",
    tag: opciones.tag ?? TAG_ER,
    script: opciones.script ?? SCRIPT_ER,
    attrs: opciones.attrs ?? { "diagram-style": ESTILO },
    payload,
  };
}

/** El mapa de importación que lleva el núcleo del kit al disco local (cuando hay checkout). */
export function importMapLocal(shaKit: string): Record<string, string> {
  return { [`https://cdn.jsdelivr.net/gh/Jeff-Aporta/is-webcomponents@${shaKit}/dist/cdn/`]: "/dist/cdn/" };
}

/** El SHA del kit que declara el plugin de diagramas (de su `dist/cdn/plugin.json`). */
export function shaOfKit(plugin: string): string {
  const file = join(plugin, "dist", "cdn", "plugin.json");
  if (!existsSync(file)) return PIN_KIT;
  const leido = JSON.parse(readFileSync(file, "utf8")) as { kit?: { sha?: string } };
  return leido.kit?.sha ?? PIN_KIT;
}

/** Enlaza (o copia) un archivo o carpeta del origen en el destino. */
function enlazar(origin: string, target: string): void {
  if (!existsSync(origin)) return;
  mkdirSync(join(target, ".."), { recursive: true });
  symlinkSync(origin, target);
}

/** Enlaza archivo a archivo los ficheros de una carpeta (los chunks del kit y los del plugin van juntos). */
function enlazarFiles(origin: string, target: string): void {
  if (!existsSync(origin)) return;
  mkdirSync(target, { recursive: true });
  for (const file of Deno.readDirSync(origin)) {
    if (!file.isFile) continue;
    const route = join(target, file.name);
    if (existsSync(route)) continue;
    symlinkSync(join(origin, file.name), route);
  }
}

/**
 * La raíz servida: el kit (núcleo, estilos y el PIN) y el plugin de diagramas (componentes y
 * chunks) en un solo árbol, que es lo que la herramienta de lote sirve por HTTP.
 */
export function rootServida(kit: string | undefined, plugin: string, target: string): string {
  mkdirSync(join(target, "dist", "cdn"), { recursive: true });
  enlazar(join(plugin, "dist", "cdn", "js"), join(target, "dist", "cdn", "js"));
  enlazarFiles(join(plugin, "dist", "cdn", "_chunks"), join(target, "dist", "cdn", "_chunks"));
  if (kit) {
    enlazar(join(kit, "dist", "cdn", "core"), join(target, "dist", "cdn", "core"));
    enlazar(join(kit, "dist", "cdn", "lib"), join(target, "dist", "cdn", "lib"));
    enlazarFiles(join(kit, "dist", "cdn", "_chunks"), join(target, "dist", "cdn", "_chunks"));
    enlazar(join(kit, "dist", "cdn", "is-base.min.css"), join(target, "dist", "cdn", "is-base.min.css"));
    enlazar(join(kit, "dist", "cdn", "palettes.min.css"), join(target, "dist", "cdn", "palettes.min.css"));
    const pin = join(kit, "PIN");
    if (existsSync(pin)) copyFileSync(pin, join(target, "PIN"));
  }
  mkdirSync(join(target, "dist", "cdn", "styles"), { recursive: true });
  for (const origin of [kit ? join(kit, "dist", "cdn", "styles") : "", join(plugin, "dist", "cdn", "styles")]) {
    if (!origin || !existsSync(origin)) continue;
    for (const file of Deno.readDirSync(origin)) {
      if (!file.isFile) continue;
      const targetFile = join(target, "dist", "cdn", "styles", file.name);
      if (existsSync(targetFile)) continue;
      copyFileSync(join(origin, file.name), targetFile);
    }
  }
  writeFileSync(join(target, "package.json"), `${JSON.stringify({ name: "iswc-diagramas", private: true }, null, 1)}\n`, "utf8");
  return target;
}

/** El lanzador de Playwright con el que pinta el kit: Edge y, si no hay, el Chromium de Playwright. */
export function lanzador(kit: string | undefined): Lanzador {
  const real = playwrightOf(kit);
  return {
    launch(opciones: { headless: boolean; channel?: string }): Promise<unknown> {
      return real.launch(opciones).catch((error: unknown) => {
        if (!opciones.channel) throw error;
        return real.launch({ headless: opciones.headless });
      });
    },
  };
}

/** Playwright: el del checkout del kit si lo hay; si no, el del proyecto; si no, no hay render. */
function playwrightOf(kit: string | undefined): Lanzador {
  for (const base of [kit ?? "", Deno.cwd()]) {
    if (!base || !existsSync(join(base, "node_modules"))) continue;
    const require = createRequire(`file://${join(base, "package.json")}`);
    const module = require("playwright") as { chromium: Lanzador };
    return module.chromium;
  }
  throw new Error("diagramas: no hay Playwright (ni en el checkout del kit, ni en el proyecto)");
}

/** La herramienta de lote del kit: la del checkout local si lo hay; si no, la de CDN (fijada a un SHA). */
export function routeTool(kit: string | undefined): string {
  if (kit) return join(kit, "dist", "cdn", "vendor-distributions", "client", "tools", "render-lote.mjs");
  return TOOL_CDN;
}

/** Escribe las fuentes (los JSON que se pintan) en una carpeta. */
export function writeSources(carpeta: string, sources: SourceDiagrama[]): string[] {
  mkdirSync(carpeta, { recursive: true });
  const escritos: string[] = [];
  for (const source of sources) {
    const route = join(carpeta, `${source.slug}.json`);
    writeFileSync(route, `${JSON.stringify(source, null, 1)}\n`, "utf8");
    escritos.push(route);
  }
  return escritos;
}

/**
 * Pinta los diagramas: cada fuente de la carpeta sale en **SVG** y en **PNG** en la carpeta de salida.
 * Con checkout local, las fuentes se pintan desde una copia temporal con el mapa de importación
 * (para que el núcleo del kit se sirva del disco y el render no dependa de la red).
 */
export async function renderizar(opciones: OptionsRender): Promise<ResultRender> {
  const { carpeta, salida, forzar } = opciones;
  const kit = opciones.kit ?? Deno.env.get("ISWC_KIT");
  const plugin = opciones.plugin ?? Deno.env.get("ISWC_PLUGIN");
  if (!plugin) throw new Error("diagramas: hace falta el checkout del plugin de diagramas (--plugin=<ruta> o ISWC_PLUGIN)");
  mkdirSync(salida, { recursive: true });
  const job = join(tmpdir(), `iswc-diagramas-${Deno.pid}-${Date.now()}`);
  try {
    const root = rootServida(kit, plugin, job);
    const folderPintado = copiarSources(carpeta, job, kit ? shaOfKit(plugin) : undefined);
    const module = await import(`file://${routeTool(kit)}`) as ModuleBatch;
    const resultado = await module.renderizarLote({
      carpeta: folderPintado,
      salidaSvg: salida,
      salidaPng: salida,
      kit: root,
      png: true,
      forzar: forzar === true,
      chromium: lanzador(kit),
    });
    return { renderizados: resultado.renderizados, sinCambios: resultado.sinCambios, fallidos: resultado.fallidos };
  } finally {
    rmSync(job, { recursive: true, force: true });
  }
}

/** La carpeta de fuentes que se pintan: la de origen o una copia con el mapa de importación. */
function copiarSources(carpeta: string, job: string, shaKit: string | undefined): string {
  if (!shaKit) return carpeta;
  const target = join(job, "fuentes");
  mkdirSync(target, { recursive: true });
  for (const input of Deno.readDirSync(carpeta)) {
    if (!input.isFile || !input.name.endsWith(".json")) continue;
    const source = JSON.parse(readFileSync(join(carpeta, input.name), "utf8")) as SourceDiagrama;
    const conMap = { ...source, importMap: importMapLocal(shaKit) };
    writeFileSync(join(target, input.name), `${JSON.stringify(conMap, null, 1)}\n`, "utf8");
  }
  return target;
}

if (import.meta.main) {
  const args = Deno.args;
  const value = (name: string): string | undefined => args.find((a) => a.startsWith(`--${name}=`))?.slice(`--${name}=`.length);
  const carpeta = value("carpeta");
  const salida = value("salida");
  if (!carpeta || !salida) {
    console.error("diagramas: hace falta --carpeta=<fuentes> y --salida=<salida>");
    Deno.exit(1);
  }
  const opciones: OptionsRender = { carpeta, salida, forzar: args.includes("--forzar") };
  const kit = value("kit") ?? Deno.env.get("ISWC_KIT");
  const plugin = value("plugin") ?? Deno.env.get("ISWC_PLUGIN");
  if (kit) opciones.kit = kit;
  if (plugin) opciones.plugin = plugin;
  const resultado = await renderizar(opciones);
  console.log(`Diagramas: ${resultado.renderizados.length} pintados · ${resultado.sinCambios.length} sin cambios · ${resultado.fallidos.length} fallidos (SVG y PNG en ${salida}).`);
  for (const failure of resultado.fallidos) console.error(`  FALLO ${failure.slug}: ${failure.motivo}`);
  Deno.exit(resultado.fallidos.length ? 1 : 0);
}
