/**
 * `tools/er-diagramas.ts` — el diagrama entidad-relación de CADA plugin de DER (y el general de todo el modelo),
 * en SVG, con el kit de diagramas de iswc-base y el estilo `paradigm` (el que antes se llamaba `insoft`).
 *
 * ```bash
 * deno task er:diagramas                    # escribe las fuentes y renderiza los SVG (kit por CDN)
 * deno task er:diagramas --kit=<checkout>   # con un checkout local del kit (sin red)
 * deno task er:diagramas --sin-render       # solo las fuentes JSON (para revisarlas)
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
import { mkdirSync, readdirSync, writeFileSync } from "node:fs";
import { erDiagramPayload } from "@Jeff-Aporta/DER/src/01-objects/diagram.ts";
import type { Entity } from "@Jeff-Aporta/DER/src/01-objects/entity.ts";
import type { DiagramGroup } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import { CARPETA_ER, PLUGINS, defDe } from "@Jeff-Aporta/DER/tools/docs-plugins.ts";

/** La raíz del repo (el script vive en `tools/`). */
const RAIZ = new URL("../", import.meta.url);

/** El SHA del kit: la herramienta de lote se pide a raw con ese SHA (nunca `main`). */
export const PIN_KIT = "71727885caceb0839ba1fd0cdaf91347874e0fff";

/** La herramienta de lote del kit (pinta los SVG de las fuentes). */
const HERRAMIENTA_CDN = `https://raw.githubusercontent.com/Jeff-Aporta/is-webcomponents/${PIN_KIT}/dist/cdn/vendor-distributions/client/tools/render-lote.mjs`;

/** El custom element del diagrama ER y su módulo dentro de `dist/cdn/` del kit. */
export const TAG_ER = "iswd-er-diagram";
export const SCRIPT_ER = "js/components/iswd/vistas/iswd-er-diagram.min.mjs";

/** El estilo del diagrama: `paradigm` (el canónico). Con un kit viejo, el alias `insoft` es el mismo. */
export const ESTILO_ER = "paradigm";

/** Una fuente de diagrama (el contrato `EditableLote` del kit). */
export interface FuenteEr {
  slug: string;
  module: string;
  tag: string;
  script: string;
  attrs: Record<string, string>;
  importMap?: Record<string, string>;
  payload: unknown;
}

/**
 * El SHA del kit (is-webcomponents) del que importan los componentes de diagramas: con un checkout local
 * el import map los apunta a la copia servida en local (sin red); con el kit por CDN no hace falta.
 */
export const SHA_KIT_COMPONENTES = "2a651e44bbd1316b96942f14f26ff1c6175ac2c8";

/** El import map para el render con checkout local (los componentes piden el kit por CDN). */
export function importMapLocal(): Record<string, string> {
  return { [`https://cdn.jsdelivr.net/gh/Jeff-Aporta/is-webcomponents@${SHA_KIT_COMPONENTES}/dist/cdn/`]: "/dist/cdn/" };
}

/** La fuente del diagrama de un plugin (la misma forma que las del kit). El título va dentro del payload. */
export function fuenteDe(slug: string, payload: unknown): FuenteEr {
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
async function entidadesDe(carpeta: string): Promise<Entity<any>[]> {
  const leido = await defDe(carpeta);
  if (!leido) return [];
  return leido[1];
}

/**
 * Las fuentes de TODOS los diagramas: una por plugin con entidades y una general (todo el modelo, agrupado
 * por dominio de plugin).
 */
export async function fuentes(): Promise<{ archivo: string; fuente: FuenteEr }[]> {
  const out: { archivo: string; fuente: FuenteEr }[] = [];
  const dominioDe = new Map<string, string>();
  const todas: Entity<any>[] = [];
  for (const { carpeta, titulo, dominio } of PLUGINS) {
    const crudas = await entidadesDe(carpeta);
    if (!crudas.length) continue;
    dominioDe.set(carpeta, dominio);
    const payload = erDiagramPayload(crudas, { title: titulo });
    out.push({ archivo: `${carpeta}.json`, fuente: fuenteDe(carpeta, payload) });
    todas.push(...crudas);
  }
  // El general: todas las entidades, agrupadas por el dominio de su plugin.
  const grupos: DiagramGroup[] = [];
  for (const [i, [carpeta, dominio]] of [...dominioDe].entries()) {
    grupos.push({ id: `g_${carpeta.replace(/[^a-z0-9]+/gi, "_")}`, name: dominio, hue: (i * 47) % 360 });
  }
  const idGrupo = (nombre: string): string | undefined => {
    const plugin = nombre.split(".")[0] ?? "";
    return grupos.find((g) => g.id === `g_${plugin.replace(/[^a-z0-9]+/gi, "_")}`)?.id;
  };
  const general = erDiagramPayload(todas, {
    title: "DER · modelo de datos de los plugins",
    direction: "LR",
    groups: grupos,
    groupOf: (entidad) => idGrupo(entidad.name),
  });
  out.push({ archivo: "der.json", fuente: fuenteDe("der", general) });
  return out;
}

/** Escribe las fuentes JSON en `docs/999-Adjuntos/er/fuentes/` (o en la carpeta que se le pase). */
export async function escribirFuentes(destino?: string): Promise<string[]> {
  const dir = new URL(`${destino ?? `docs/${CARPETA_ER}/fuentes/`}`, RAIZ);
  mkdirSync(dir, { recursive: true });
  const escritos: string[] = [];
  for (const { archivo, fuente } of await fuentes()) {
    const ruta = new URL(archivo, dir);
    writeFileSync(ruta, `${JSON.stringify(fuente, null, 1)}\n`, "utf-8");
    escritos.push(`docs/${CARPETA_ER}/fuentes/${archivo}`);
  }
  return escritos;
}

/**
 * Pinta los SVG con la herramienta de lote del kit (`--kit` = checkout local; si no, el kit por CDN).
 * Con checkout local, los componentes piden el kit por CDN: se les pasa un import map a la copia local
 * (las fuentes canónicas no lo llevan: con el kit por CDN funcionan tal cual).
 */
export async function renderizar(kit?: string): Promise<number> {
  if (!kit) return await ejecutarRender(`docs/${CARPETA_ER}/fuentes`, HERRAMIENTA_CDN, []);
  // Las fuentes con import map van a una carpeta temporal FUERA de la de salida (la herramienta de lote
  // trabaja con la carpeta de fuentes y la de SVG; si coinciden, se pisan).
  const dir = new URL(".tmp/er-fuentes-local/", RAIZ);
  mkdirSync(dir, { recursive: true });
  try {
    for (const { archivo, fuente } of await fuentes()) {
      writeFileSync(new URL(archivo, dir), `${JSON.stringify({ ...fuente, importMap: importMapLocal() }, null, 1)}\n`, "utf-8");
    }
    const herramienta = new URL("dist/cdn/vendor-distributions/client/tools/render-lote.mjs", `file://${kit}/`).href;
    return await ejecutarRender(".tmp/er-fuentes-local/", herramienta, [`--kit=${kit}`]);
  } finally {
    for (const e of readdirSync(dir)) Deno.removeSync(new URL(e, dir), { recursive: true });
    Deno.removeSync(dir);
  }
}

/** Lanza la herramienta de lote del kit sobre una carpeta de fuentes. */
async function ejecutarRender(carpeta: string, herramienta: string, extra: string[]): Promise<number> {
  const args = [
    "run",
    "-A",
    "--no-check",
    "--sloppy-imports",
    herramienta,
    `--carpeta=${carpeta}`,
    `--svg=docs/${CARPETA_ER}`,
    "--sin-png",
    ...extra,
  ];
  const cmd = new Deno.Command(Deno.execPath(), { args, cwd: RAIZ, stdout: "inherit", stderr: "inherit" });
  const code = await cmd.output();
  return code.code;
}

/** Genera las fuentes y (opcionalmente) los SVG. */
export async function generar(opts: { kit?: string; render?: boolean } = {}): Promise<string[]> {
  const escritos = await escribirFuentes();
  if (opts.render !== false) {
    const code = await renderizar(opts.kit);
    if (code !== 0) throw new Error(`er-diagramas: la herramienta de lote salió con ${code}`);
  }
  return escritos;
}

if (import.meta.main) {
  const args = Deno.args;
  const kit = args.find((a) => a.startsWith("--kit="))?.slice("--kit=".length);
  const sinRender = args.includes("--sin-render");
  const escritos = await generar(kit ? { kit, render: !sinRender } : { render: !sinRender });
  console.log(`Diagramas ER: ${escritos.length} fuentes${sinRender ? " (sin renderizar)" : ` y SVG en docs/${CARPETA_ER}/`}.`);
}
