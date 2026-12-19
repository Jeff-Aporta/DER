/**
 * `agents/scripts/diagramas/diagramas.ts` — el diagrama de DER (entidad-relación y de clases) pintado en **SVG y PNG**.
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
 * deno task diagramas -- --carpeta=docs/999-Adjuntos/er/fuentes --salida=docs/999-Adjuntos/er
 * deno task diagramas -- --carpeta=... --salida=... --kit=<checkout del kit> --plugin=<checkout del plugin>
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
export const TAG_CLASE = "iswd-class-diagram";
/** El módulo del diagrama de clases. */
export const SCRIPT_CLASE = "js/components/iswd/vistas/iswd-class-diagram.min.mjs";
/** El estilo del diagrama (`paradigm`; `insoft` es el alias viejo del mismo tema). */
export const ESTILO = "paradigm";
/** El SHA del kit que se pide a raw cuando no hay checkout local. */
export const PIN_KIT = "bf4028d1d8f538a32ad7b5b30e16e8fb465c581b";
/** La herramienta de lote del kit (pinta los SVG y los PNG de las fuentes). */
export const HERRAMIENTA_CDN = `https://raw.githubusercontent.com/Jeff-Aporta/is-webcomponents/${PIN_KIT}/dist/cdn/vendor-distributions/client/tools/render-lote.mjs`;

/** Lo que el render necesita: dónde están las fuentes, dónde van los SVG y PNG, y de dónde sale el kit. */
export type OpcionesRender = { carpeta: string; salida: string; kit?: string; plugin?: string; forzar?: boolean; };

/** El resultado de un render: lo pintado, lo que no cambió y lo que falló. */
export type ResultadoRender = { renderizados: string[]; sinCambios: string[]; fallidos: { slug: string; motivo: string }[]; };

/** Lo mínimo de Playwright que usa el kit (solo el lanzador). */
type Lanzador = { launch(opciones: { headless: boolean; channel?: string }): Promise<unknown>; };

/** La parte de la herramienta de lote del kit que usa este script. */
type ModuloLote = { renderizarLote(opciones: Record<string, unknown>): Promise<{ renderizados: string[]; sinCambios: string[]; fallidos: { slug: string; motivo: string }[] }>; };

/**
 * El JSON que se pinta: la fuente del diagrama (el contrato `EditableLote` del kit).
 *
 * El tipo va aqui y no en `agents/scripts/construccion/schemas.ts` a proposito: esta herramienta la consumen apps que
 * no usan DER (los fronts), y el tipo de `agents/scripts/construccion/schemas.ts` arrastra los tipos de DER (y su zod).
 */
export type FuenteDiagrama = { slug: string; module: string; tag: string; script: string; attrs: Record<string, string>; importMap?: Record<string, string>; payload: unknown; };

/**
 * La fuente de un diagrama (el JSON que se pinta): el `slug`, el custom element, el módulo, los
 * atributos y el `payload` (el `ErSpec` o el `ClassSpec` del kit).
 */
export function fuenteDe(slug: string, payload: unknown, opciones: { tag?: string; script?: string; module?: string; attrs?: Record<string, string> } = {}): FuenteDiagrama {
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
export function shaDelKit(plugin: string): string {
  const archivo = join(plugin, "dist", "cdn", "plugin.json");
  if (!existsSync(archivo)) return PIN_KIT;
  const leido = JSON.parse(readFileSync(archivo, "utf8")) as { kit?: { sha?: string } };
  return leido.kit?.sha ?? PIN_KIT;
}

/** Enlaza (o copia) un archivo o carpeta del origen en el destino. */
function enlazar(origen: string, destino: string): void {
  if (!existsSync(origen)) return;
  mkdirSync(join(destino, ".."), { recursive: true });
  symlinkSync(origen, destino);
}

/** Enlaza archivo a archivo los ficheros de una carpeta (los chunks del kit y los del plugin van juntos). */
function enlazarArchivos(origen: string, destino: string): void {
  if (!existsSync(origen)) return;
  mkdirSync(destino, { recursive: true });
  for (const archivo of Deno.readDirSync(origen)) {
    if (!archivo.isFile) continue;
    const ruta = join(destino, archivo.name);
    if (existsSync(ruta)) continue;
    symlinkSync(join(origen, archivo.name), ruta);
  }
}

/**
 * La raíz servida: el kit (núcleo, estilos y el PIN) y el plugin de diagramas (componentes y
 * chunks) en un solo árbol, que es lo que la herramienta de lote sirve por HTTP.
 */
export function raizServida(kit: string | undefined, plugin: string, destino: string): string {
  mkdirSync(join(destino, "dist", "cdn"), { recursive: true });
  enlazar(join(plugin, "dist", "cdn", "js"), join(destino, "dist", "cdn", "js"));
  enlazarArchivos(join(plugin, "dist", "cdn", "_chunks"), join(destino, "dist", "cdn", "_chunks"));
  if (kit) {
    enlazar(join(kit, "dist", "cdn", "core"), join(destino, "dist", "cdn", "core"));
    enlazar(join(kit, "dist", "cdn", "lib"), join(destino, "dist", "cdn", "lib"));
    enlazarArchivos(join(kit, "dist", "cdn", "_chunks"), join(destino, "dist", "cdn", "_chunks"));
    enlazar(join(kit, "dist", "cdn", "is-base.min.css"), join(destino, "dist", "cdn", "is-base.min.css"));
    enlazar(join(kit, "dist", "cdn", "palettes.min.css"), join(destino, "dist", "cdn", "palettes.min.css"));
    const pin = join(kit, "PIN");
    if (existsSync(pin)) copyFileSync(pin, join(destino, "PIN"));
  }
  mkdirSync(join(destino, "dist", "cdn", "styles"), { recursive: true });
  for (const origen of [kit ? join(kit, "dist", "cdn", "styles") : "", join(plugin, "dist", "cdn", "styles")]) {
    if (!origen || !existsSync(origen)) continue;
    for (const archivo of Deno.readDirSync(origen)) {
      if (!archivo.isFile) continue;
      const destinoArchivo = join(destino, "dist", "cdn", "styles", archivo.name);
      if (existsSync(destinoArchivo)) continue;
      copyFileSync(join(origen, archivo.name), destinoArchivo);
    }
  }
  writeFileSync(join(destino, "package.json"), `${JSON.stringify({ name: "iswc-diagramas", private: true }, null, 1)}\n`, "utf8");
  return destino;
}

/** El lanzador de Playwright con el que pinta el kit: Edge y, si no hay, el Chromium de Playwright. */
export function lanzador(kit: string | undefined): Lanzador {
  const real = playwrightDe(kit);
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
function playwrightDe(kit: string | undefined): Lanzador {
  for (const base of [kit ?? "", Deno.cwd()]) {
    if (!base || !existsSync(join(base, "node_modules"))) continue;
    const require = createRequire(`file://${join(base, "package.json")}`);
    const modulo = require("playwright") as { chromium: Lanzador };
    return modulo.chromium;
  }
  throw new Error("diagramas: no hay Playwright (ni en el checkout del kit, ni en el proyecto)");
}

/** La herramienta de lote del kit: la del checkout local si lo hay; si no, la de CDN (fijada a un SHA). */
export function rutaHerramienta(kit: string | undefined): string {
  if (kit) return join(kit, "dist", "cdn", "vendor-distributions", "client", "tools", "render-lote.mjs");
  return HERRAMIENTA_CDN;
}

/** Escribe las fuentes (los JSON que se pintan) en una carpeta. */
export function escribirFuentes(carpeta: string, fuentes: FuenteDiagrama[]): string[] {
  mkdirSync(carpeta, { recursive: true });
  const escritos: string[] = [];
  for (const fuente of fuentes) {
    const ruta = join(carpeta, `${fuente.slug}.json`);
    writeFileSync(ruta, `${JSON.stringify(fuente, null, 1)}\n`, "utf8");
    escritos.push(ruta);
  }
  return escritos;
}

/**
 * Pinta los diagramas: cada fuente de la carpeta sale en **SVG** y en **PNG** en la carpeta de salida.
 * Con checkout local, las fuentes se pintan desde una copia temporal con el mapa de importación
 * (para que el núcleo del kit se sirva del disco y el render no dependa de la red).
 */
export async function renderizar(opciones: OpcionesRender): Promise<ResultadoRender> {
  const { carpeta, salida, forzar } = opciones;
  const kit = opciones.kit ?? Deno.env.get("ISWC_KIT");
  const plugin = opciones.plugin ?? Deno.env.get("ISWC_PLUGIN");
  if (!plugin) throw new Error("diagramas: hace falta el checkout del plugin de diagramas (--plugin=<ruta> o ISWC_PLUGIN)");
  mkdirSync(salida, { recursive: true });
  const trabajo = join(tmpdir(), `iswc-diagramas-${Deno.pid}-${Date.now()}`);
  try {
    const raiz = raizServida(kit, plugin, trabajo);
    const carpetaPintado = copiarFuentes(carpeta, trabajo, kit ? shaDelKit(plugin) : undefined);
    const modulo = await import(`file://${rutaHerramienta(kit)}`) as ModuloLote;
    const resultado = await modulo.renderizarLote({
      carpeta: carpetaPintado,
      salidaSvg: salida,
      salidaPng: salida,
      kit: raiz,
      png: true,
      forzar: forzar === true,
      chromium: lanzador(kit),
    });
    return { renderizados: resultado.renderizados, sinCambios: resultado.sinCambios, fallidos: resultado.fallidos };
  } finally {
    rmSync(trabajo, { recursive: true, force: true });
  }
}

/** La carpeta de fuentes que se pintan: la de origen o una copia con el mapa de importación. */
function copiarFuentes(carpeta: string, trabajo: string, shaKit: string | undefined): string {
  if (!shaKit) return carpeta;
  const destino = join(trabajo, "fuentes");
  mkdirSync(destino, { recursive: true });
  for (const entrada of Deno.readDirSync(carpeta)) {
    if (!entrada.isFile || !entrada.name.endsWith(".json")) continue;
    const fuente = JSON.parse(readFileSync(join(carpeta, entrada.name), "utf8")) as FuenteDiagrama;
    const conMapa = { ...fuente, importMap: importMapLocal(shaKit) };
    writeFileSync(join(destino, entrada.name), `${JSON.stringify(conMapa, null, 1)}\n`, "utf8");
  }
  return destino;
}

if (import.meta.main) {
  const argumentos = Deno.args;
  const valor = (nombre: string): string | undefined => argumentos.find((a) => a.startsWith(`--${nombre}=`))?.slice(`--${nombre}=`.length);
  const carpeta = valor("carpeta");
  const salida = valor("salida");
  if (!carpeta || !salida) {
    console.error("diagramas: hace falta --carpeta=<fuentes> y --salida=<salida>");
    Deno.exit(1);
  }
  const opciones: OpcionesRender = { carpeta, salida, forzar: argumentos.includes("--forzar") };
  const kit = valor("kit") ?? Deno.env.get("ISWC_KIT");
  const plugin = valor("plugin") ?? Deno.env.get("ISWC_PLUGIN");
  if (kit) opciones.kit = kit;
  if (plugin) opciones.plugin = plugin;
  const resultado = await renderizar(opciones);
  console.log(`Diagramas: ${resultado.renderizados.length} pintados · ${resultado.sinCambios.length} sin cambios · ${resultado.fallidos.length} fallidos (SVG y PNG en ${salida}).`);
  for (const fallo of resultado.fallidos) console.error(`  FALLO ${fallo.slug}: ${fallo.motivo}`);
  Deno.exit(resultado.fallidos.length ? 1 : 0);
}
