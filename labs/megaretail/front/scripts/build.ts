/**
 * build.ts — construye `dist/`: cada `.scss` de los componentes → `dist/<tag>.css` (sass), `src/styles/app.scss` →
 * `dist/app.css`, `src/js/boot.ts` → `dist/boot.js` y el bundle único `src/js/main.ts` → `dist/app.js`
 * (`deno bundle --platform browser`: empaqueta zod por npm y deja el import dinámico de los módulos de controllers
 * para el navegador). `--watch` reconstruye al cambiar `src/`.
 */
import * as sass from "sass";

const root = new URL("../", import.meta.url);
const dist = new URL("dist/", root);
const route = (u: URL) => decodeURIComponent(u.pathname.replace(/^\/([A-Za-z]:)/, "$1"));

async function list(dir: URL, ext: string): Promise<URL[]> {
  const out: URL[] = [];
  // Los componentes viven en subcarpetas por dominio: se recorren en profundidad.
  for await (const e of Deno.readDir(dir)) {
    if (e.isDirectory) {
      out.push(...await list(new URL(`${e.name}/`, dir), ext));
      continue;
    }
    if (e.isFile && e.name.endsWith(ext)) out.push(new URL(e.name, dir));
  }
  return out.sort((a, b) => a.href.localeCompare(b.href));
}

async function scss(): Promise<void> {
  const estilos = new URL("src/styles/", root);
  const componentes = new URL("src/js/components/mr/", root);
  const compilar = async (file: URL, salida: string) => {
    const r = sass.compile(route(file), { loadPaths: [route(estilos)], style: "compressed" });
    await Deno.writeTextFile(new URL(salida, dist), r.css);
  };
  await compilar(new URL("app.scss", estilos), "app.css");
  for (const f of await list(componentes, ".scss")) {
    const name = f.pathname.split("/").at(-1)!.replace(/\.scss$/, "");
    await compilar(f, `${name}.css`);
  }
}

async function bundle(input: string, salida: string): Promise<void> {
  const cmd = new Deno.Command(Deno.execPath(), { args: ["bundle", "--platform", "browser", "--minify", "-o", route(new URL(salida, dist)), route(new URL(input, root))], cwd: route(root), stdout: "inherit", stderr: "inherit" });
  const { success } = await cmd.output();
  if (!success) throw new Error(`deno bundle falló: ${input}`);
}

/** Construye todo una vez. */
async function build(): Promise<void> {
  await Deno.mkdir(dist, { recursive: true });
  await scss();
  await bundle("src/js/boot.ts", "boot.js");
  await bundle("src/js/main.ts", "app.js");
  const stamp = { build: new Date().toISOString() };
  await Deno.writeTextFile(new URL("build-stamp.json", dist), JSON.stringify(stamp, null, 2));
  console.log(`[build] dist listo (${stamp.build})`);
}

if (import.meta.main) {
  await build();
  if (Deno.args.includes("--watch")) {
    console.log("[build] vigilando src/ …");
    let pending: number | null = null;
    for await (const _ of Deno.watchFs(route(new URL("src/", root)))) {
      if (pending !== null) clearTimeout(pending);
      pending = setTimeout(() => void build().catch((e: unknown) => console.error(e)), 120);
    }
  }
}
