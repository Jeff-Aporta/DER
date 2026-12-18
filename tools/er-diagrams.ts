/**
 * `tools/er-diagrams.ts` — el diagrama entidad-relación de CADA plugin de DER (y el general de todo el modelo),
 * en SVG, con el kit de diagramas de iswc-base y el estilo `paradigm` (el que antes se llamaba `insoft`).
 *
 * ```bash
 * deno task er:diagrams                    # escribe las fuentes y renderiza los SVG (kit por CDN)
 * deno task er:diagrams --kit=<checkout>   # con un checkout local del kit (sin red)
 * deno task er:diagrams --sin-render       # solo las fuentes JSON (para revisarlas)
 * ```
 *
 * Qué hace, paso a paso:
 *
 * 1. Lee los schemas de cada plugin (`src/03-plugins/<plugin>/index.ts`) y arma el `ErSpec` del kit
 *    (`src/01-objects/diagram.ts`): columnas, claves, relaciones y cardinalidades.
 * 2. Escribe la fuente de cada diagrama en `docs/999-Adjuntos/er/fuentes/<plugin>.json` (la que renderiza el SVG).
 * 3. Llama a la herramienta de lote del kit (`render-lote.mjs`, fijada a un SHA) para pintar los SVG en
 *    `docs/999-Adjuntos/er/<plugin>.svg`.
 *
 * El SVG lo pinta el kit (nunca a mano): el `diagram-style` es `paradigm` y el tema del ER es el mismo.
 * Con un kit viejo que no conozca `paradigm`, el alias `insoft` resuelve al mismo tema.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { erDiagramPayload } from "@Jeff-Aporta/DER/src/01-objects/diagram.ts";
import type { Entity } from "@Jeff-Aporta/DER/src/01-objects/entity.ts";
import type { DiagramGroup } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import { FOLDER_ER, PLUGINS, defOf } from "@Jeff-Aporta/DER/tools/docs-plugins.ts";
import { renderizar as renderizarDiagramas } from "@Jeff-Aporta/DER/tools/diagramas.ts";
import type { SourceEr } from "./schemas.ts";

/** La raíz del repo (el script vive en `tools/`). */
const ROOT = new URL("../", import.meta.url);

/** El SHA del kit: la herramienta de lote se pide a raw con ese SHA (nunca `main`). */
export const PIN_KIT = "71727885caceb0839ba1fd0cdaf91347874e0fff";

/** El custom element del diagrama ER y su módulo dentro de `dist/cdn/` del kit. */
export const TAG_ER = "iswd-er-diagram";
export const SCRIPT_ER = "js/components/iswd/vistas/iswd-er-diagram.min.mjs";

/** El estilo del diagrama: `paradigm` (el canónico). Con un kit viejo, el alias `insoft` es el mismo. */
export const ESTILO_ER = "paradigm";

/** La fuente del diagrama de un plugin (la misma forma que las del kit). El título va dentro del payload. */
export function sourceOf(slug: string, payload: unknown): SourceEr {
  return {
    slug,
    module: "DER",
    tag: TAG_ER,
    script: SCRIPT_ER,
    attrs: { "diagram-style": ESTILO_ER },
    payload,
  };
}

/** Las entidades de un plugin (las del `PluginDef`, como entidades del ER). */
async function entitiesOf(folder: string): Promise<Entity<any>[]> {
  const leido = await defOf(folder);
  if (!leido) return [];
  return leido[1];
}

/**
 * Las fuentes de TODOS los diagramas: una por plugin con entidades y una general (todo el modelo, agrupado
 * por dominio de plugin).
 */
export async function sources(): Promise<{ archivo: string; fuente: SourceEr }[]> {
  const out: { archivo: string; fuente: SourceEr }[] = [];
  const domainOf = new Map<string, string>();
  const todas: Entity<any>[] = [];
  for (const { carpeta, titulo: title, dominio } of PLUGINS) {
    const crudas = await entitiesOf(carpeta);
    if (!crudas.length) continue;
    domainOf.set(carpeta, dominio);
    const payload = erDiagramPayload(crudas, { title: title });
    out.push({ archivo: `${carpeta}.json`, fuente: sourceOf(carpeta, payload) });
    todas.push(...crudas);
  }
  // El general: todas las entidades, agrupadas por el dominio de su plugin.
  const groups: DiagramGroup[] = [];
  for (const [i, [carpeta, dominio]] of [...domainOf].entries()) {
    groups.push({ id: `g_${carpeta.replace(/[^a-z0-9]+/gi, "_")}`, name: dominio, hue: (i * 47) % 360 });
  }
  const idGroup = (name: string): string | undefined => {
    const plugin = name.split(".")[0] ?? "";
    return groups.find((g) => g.id === `g_${plugin.replace(/[^a-z0-9]+/gi, "_")}`)?.id;
  };
  const general = erDiagramPayload(todas, {
    title: "DER · modelo de datos de los plugins",
    direction: "LR",
    groups: groups,
    groupOf: (entity) => idGroup(entity.name),
  });
  out.push({ archivo: "der.json", fuente: sourceOf("der", general) });
  return out;
}

/** Escribe las fuentes JSON en `docs/999-Adjuntos/er/fuentes/` (o en la carpeta que se le pase). */
export async function writeSources(target?: string): Promise<string[]> {
  const dir = new URL(`${target ?? `docs/${FOLDER_ER}/fuentes/`}`, ROOT);
  mkdirSync(dir, { recursive: true });
  const escritos: string[] = [];
  for (const { archivo: file, fuente: source } of await sources()) {
    const route = new URL(file, dir);
    writeFileSync(route, `${JSON.stringify(source, null, 1)}\n`, "utf-8");
    escritos.push(`docs/${FOLDER_ER}/fuentes/${file}`);
  }
  return escritos;
}

/**
 * Pinta los diagramas (SVG y PNG) con la herramienta del repo (`tools/diagramas.ts`): el kit pinta,
 * con Playwright en headless (Edge y, si no hay, Chromium). Con checkout local (`--kit` y `--plugin`),
 * el núcleo del kit y los componentes se sirven del disco (sin red).
 */
export async function renderizar(opciones: { kit?: string; plugin?: string } = {}): Promise<number> {
  const result = await renderizarDiagramas({
    carpeta: `docs/${FOLDER_ER}/fuentes`,
    salida: `docs/${FOLDER_ER}`,
    ...opciones.kit ? { kit: opciones.kit } : {},
    ...opciones.plugin ? { plugin: opciones.plugin } : {},
  });
  return result.fallidos.length ? 1 : 0;
}

/** Genera las fuentes y (opcionalmente) los SVG y los PNG. */
export async function generate(opts: { kit?: string; plugin?: string; render?: boolean } = {}): Promise<string[]> {
  const escritos = await writeSources();
  if (opts.render !== false) {
    const code = await renderizar(opts);
    if (code !== 0) throw new Error(`er-diagramas: el render de los diagramas salió con ${code}`);
  }
  return escritos;
}

if (import.meta.main) {
  const args = Deno.args;
  const value = (name: string): string | undefined => args.find((a) => a.startsWith(`--${name}=`))?.slice(`--${name}=`.length);
  const withoutRender = args.includes("--sin-render");
  const opciones: { kit?: string; plugin?: string } = {};
  const kit = value("kit") ?? Deno.env.get("ISWC_KIT");
  const plugin = value("plugin") ?? Deno.env.get("ISWC_PLUGIN");
  if (kit) opciones.kit = kit;
  if (plugin) opciones.plugin = plugin;
  const escritos = await generate({ ...opciones, render: !withoutRender });
  console.log(`Diagramas ER: ${escritos.length} fuentes${withoutRender ? " (sin renderizar)" : ` y SVG + PNG en docs/${FOLDER_ER}/`}.`);
}
