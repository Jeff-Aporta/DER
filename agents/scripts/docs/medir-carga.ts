/**
 * `agents/scripts/docs/medir-carga.ts` — mide con Playwright cuánto tarda el visor de `docs/` en mostrar una hoja.
 *
 * ```bash
 * deno run -A agents/scripts/docs/medir-carga.ts [--hojas=050-Plugins/a.md,050-Plugins/b.md] [--veces=3]
 * ```
 *
 * Por cada hoja abre `docs/index.html?s=<hoja>` (servido desde esta carpeta) y anota, en ms desde la navegación:
 * `texto` (aparece el primer encabezado de la hoja) y `diagramas` (todos los diagramas pintados: figuras con su
 * imagen cargada (la sonda quita el `loading=lazy` para cargarlas todas, el peor caso), o componentes iswd-* con su SVG). Sin `--hojas` usa las tres hojas más pesadas de `docs/050-Plugins/`.
 * Imprime una línea JSON por hoja con la mediana de las repeticiones. Necesita red hacia jsDelivr (el kit).
 */
import { chromium } from "playwright";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { extname, join } from "node:path";

const RAIZ = new URL("../../../", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1");
const TIPOS: Record<string, string> = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json", ".md": "text/markdown; charset=utf-8", ".svg": "image/svg+xml", ".png": "image/png" };

function pesadas(n: number): string[] {
  const dir = join(RAIZ, "docs", "050-Plugins");
  return readdirSync(dir)
    .filter((f) => f.endsWith(".md"))
    .map((f) => ({ f, peso: statSync(join(dir, f)).size }))
    .sort((a, b) => b.peso - a.peso)
    .slice(0, n)
    .map((x) => `050-Plugins/${x.f}`);
}

const mediana = (xs: number[]): number => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)] ?? 0;
const arg = (nombre: string): string | undefined => Deno.args.find((a) => a.startsWith(`--${nombre}=`))?.split("=")[1];

const hojas = arg("hojas")?.split(",") ?? pesadas(3);
const veces = Number(arg("veces") ?? 3);
/** `--modo=todos` (por defecto) fuerza la carga de todas las figuras (peor caso); `--modo=primero` mide hasta el primer diagrama pintado con la carga perezosa real. */
const todas = (arg("modo") ?? "todos") !== "primero";
const servidor = Deno.serve({ port: 0, hostname: "127.0.0.1", onListen: () => {} }, (req) => {
  const ruta = decodeURIComponent(new URL(req.url).pathname);
  try {
    return new Response(readFileSync(join(RAIZ, ruta)), { headers: { "content-type": TIPOS[extname(ruta)] ?? "application/octet-stream" } });
  } catch {
    return new Response("no encontrado", { status: 404 });
  }
});
const base = `http://127.0.0.1:${(servidor.addr as Deno.NetAddr).port}`;
const b64 = (o: unknown): string => btoa(JSON.stringify(o)).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");

const SONDA = (todas: boolean) => `(() => {
  const TODAS = ${todas};
  const hallar = (n, sel, salida) => {
    for (const e of n.querySelectorAll(sel)) salida.push(e);
    for (const e of n.querySelectorAll('*')) if (e.shadowRoot) hallar(e.shadowRoot, sel, salida);
    return salida;
  };
  const texto = hallar(document, 'h1, h2', []).length > 0;
  const figuras = hallar(document, 'figure.iswc-figura img', []);
  if (TODAS) for (const i of figuras) i.loading = 'eager';
  const vivos = hallar(document, 'iswd-flowchart, iswd-sequence-diagram, iswd-er-diagram, iswd-component-diagram, iswd-class-diagram', []);
  const total = figuras.length + vivos.length;
  const listos = figuras.filter((i) => i.complete && i.naturalWidth > 0).length + vivos.filter((v) => (v.shadowRoot ?? v).querySelector('svg')).length;
  return { texto, total, listos };
})()`;

type Medida = { texto: number; diagramas: number; total: number; consola: string[] };

/** Una medición con un navegador propio; si el navegador muere a media carga (pasa en máquinas cargadas) lanza para repetirla. */
async function medirUna(hoja: string): Promise<Medida> {
  const browser = await chromium.launch({ headless: true, channel: "msedge" });
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    const consola: string[] = [];
    page.on("console", (m) => m.type() === "error" && consola.push(m.text()));
    page.on("response", (r) => r.status() >= 400 && consola.push(`${r.status()} ${r.url()}`));
    const inicio = Date.now();
    await page.goto(`${base}/docs/index.html?s=${b64({ p: hoja })}`, { waitUntil: "commit" });
    let texto = 0;
    let total = 0;
    while (Date.now() - inicio < 180_000) {
      if (page.isClosed() || !browser.isConnected()) throw new Error("el navegador se cerró a media medición");
      const r = await page.evaluate(SONDA(todas)).catch(() => null) as { texto: boolean; total: number; listos: number } | null;
      if (r) {
        if (r.texto && !texto) texto = Date.now() - inicio;
        total = r.total;
        if (r.texto && r.total > 0 && (todas ? r.listos === r.total : r.listos > 0)) return { texto, diagramas: Date.now() - inicio, total, consola };
      }
      await new Promise((f) => setTimeout(f, 50));
    }
    return { texto, diagramas: 0, total, consola };
  } finally {
    await browser.close().catch(() => {});
  }
}

try {
  for (const hoja of hojas) {
    const t: { texto: number[]; diagramas: number[] } = { texto: [], diagramas: [] };
    let total = 0;
    const consola = new Set<string>();
    for (let i = 0; i < veces; i++) {
      let m: Medida | undefined;
      for (let intento = 0; intento < 5 && !m; intento++) m = await medirUna(hoja).catch((e) => { console.error("[reintento]", String(e).slice(0, 200)); return undefined; });
      if (!m) throw new Error(`no se pudo medir ${hoja}: el navegador se cierra siempre`);
      t.texto.push(m.texto);
      t.diagramas.push(m.diagramas);
      total = m.total;
      for (const c of m.consola) consola.add(c);
    }
    if (consola.size) console.error(`[consola] ${hoja}: ${[...consola].join(" | ")}`);
    console.log(JSON.stringify({ hoja, diagramas: total, textoMs: mediana(t.texto), diagramasMs: mediana(t.diagramas), corridas: t }));
  }
} finally {
  await servidor.shutdown();
}
