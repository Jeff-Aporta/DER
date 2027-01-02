// @contexto AGENTS.md
/**
 * probar.ts — las PRUEBAS de DER, con cooldown por archivo. Es la única forma de correr la batería.
 *
 * Lo que pasó en verde con ESTE código y hace poco se pausa (duración × 1440, el factor del kit: 1 min → 24 h). Un rojo, un
 * archivo sin reporte, una medida PENDIENTE por la carga del equipo (`tests/_load.ts`) o un código distinto corren siempre. No hay opción, variable ni script que lo apague.
 *
 *   deno task test                 toda la batería
 *   deno task test tests/server    una carpeta o unos archivos
 */
import { createHash } from "node:crypto";
import { homedir } from "node:os";
import { basename, dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { Memory, Seen } from "./schemas.ts";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const FACTOR = 1440;
const CODE = /\.(ts|js|mjs|json|sql|ya?ml|html|css|scss|lock)$/;
/** Los proyectos con su propio `deno.json`: cada uno se corre desde su carpeta. */
const PROJECTS = ["agents/labs/megaretail/api", "agents/labs/megaretail/front"];
const slash = (p: string): string => p.replaceAll("\\", "/");

const unknown = Deno.args.filter((a) => a.startsWith("-"));
if (unknown.length || Deno.env.get("TEST_COOLDOWN") === "0") {
  console.error(`✖ El cooldown de las pruebas no se salta jamás y no hay opciones para hacerlo${unknown.length ? `: quita ${unknown.join(" ")}` : ": quita TEST_COOLDOWN=0"}.`);
  Deno.exit(2);
}

const listed = new TextDecoder().decode((await new Deno.Command("git", { args: ["-C", ROOT, "ls-files", "-co", "--exclude-standard"], stdout: "piped" }).output()).stdout).split("\n").filter(Boolean);
const digest = createHash("sha1");
for (const f of listed.filter((x) => CODE.test(x)).sort()) {
  try {
    digest.update(f).update(Deno.readFileSync(join(ROOT, f)));
  } catch { /* borrado sin commit: su nombre ya no cuenta */ }
}
const hash = digest.digest("hex");

const path = join(Deno.env.get("COOLDOWN_DIR") ?? join(homedir(), ".cooldown"), "DER.pruebas.json");
function load(): Memory {
  try {
    return JSON.parse(Deno.readTextFileSync(path)) as Memory;
  } catch {
    return {};
  }
}

const asked = Deno.args.map((a) => slash(relative(ROOT, resolve(a))));
const wanted = (f: string): boolean => !asked.length || asked.some((a) => a === "" || f === a || f.startsWith(`${a}/`));
const files = listed.filter((f) => /(^|[._/])test\.ts$/.test(f) && wanted(f) && (!f.startsWith("agents/labs/") || PROJECTS.some((p) => f.startsWith(`${p}/`))));
if (asked.length && !files.length) {
  console.error(`✖ Ninguna prueba en ${Deno.args.join(" ")}`);
  Deno.exit(2);
}
const memory = load();
const due = files.filter((f) => !memory[f] || memory[f].hash !== hash || memory[f].until <= Date.now());
console.log(`[cooldown] ${files.length - due.length} en pausa, corren ${due.length}`);

/** Lo que el informe dice de cada archivo; el que no aparece no cuenta como verde. */
function read(xml: string, cwd: string): Map<string, Seen> {
  const out = new Map<string, Seen>();
  for (const suite of xml.split("<testsuite ").slice(1)) {
    const name = slash(/name="([^"]*)"/.exec(suite)?.[1] ?? "");
    const at = name.startsWith("file:") ? fileURLToPath(name) : resolve(cwd, name);
    const ms = [...suite.matchAll(/<testcase [^>]*\btime="([\d.]+)"/g)].reduce((n, m) => n + Number(m[1]) * 1000, 0);
    out.set(slash(relative(ROOT, at)), { green: !/<(failure|error)\b/.test(suite), pending: /<testcase name="[^"]*PENDIENTE: /.test(suite), ms });
  }
  return out;
}

let code = 0;
for (const project of ["", ...PROJECTS]) {
  const batch = due.filter((f) => (project ? f.startsWith(`${project}/`) : !f.startsWith("agents/labs/")));
  if (!batch.length) continue;
  const cwd = join(ROOT, project);
  const report = await Deno.makeTempFile({ suffix: ".xml" });
  const run = await new Deno.Command(Deno.execPath(), { args: ["test", "-A", `--junit-path=${report}`, ...batch.map((f) => slash(relative(cwd, join(ROOT, f))))], cwd, stdout: "inherit", stderr: "inherit" }).output();
  const seen = read(await Deno.readTextFile(report), cwd);
  await Deno.remove(report);
  if (run.code) code = run.code;
  const changes: Memory = {};
  for (const f of batch) {
    const s = seen.get(f);
    const green = !!s?.green && !(run.code && batch.length === 1);
    changes[f] = { hash, until: green && !s.pending ? Date.now() + s.ms * FACTOR : 0 };
  }
  await Deno.mkdir(dirname(path), { recursive: true });
  const temp = `${path}.${Deno.pid}-${basename(report)}`;
  await Deno.writeTextFile(temp, JSON.stringify({ ...load(), ...changes }, null, 1));
  await Deno.rename(temp, path);
}
Deno.exit(code);
