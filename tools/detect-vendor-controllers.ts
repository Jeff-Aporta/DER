/**
 * Detector de controllers vendorizados en un front: con public-controllers el front importa los módulos que sirve su
 * API (`GET public-controllers`), así que NO debe quedar:
 *
 * - `vendor-der`: archivos bajo `vendor/der/**`;
 * - `vendor-cliente`: un archivo bajo `vendor/` que use `createClient` o `ClientController`;
 * - `import-der`: un import directo de `@Jeff-Aporta/DER` (o de su CDN) en el código del front;
 * - `schemas-duplicados`: un `*.schemas.ts` que redeclare entidades del contrato (`--contrato <archivo|url>` del manifiesto).
 *
 * ```sh
 * deno run -A https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@<pin>/tools/detect-vendor-controllers.ts --front ./front/src [--contrato http://localhost:8000/api/public-controllers]
 * ```
 *
 * Sale con código 1 si encuentra algo (para el gate del front).
 *
 * Skill particular: https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/public-controllers.md
 */
import type { FindingVendor } from "@Jeff-Aporta/DER/src/02-controllers/public-controllers/schemas.ts";
import { ZContractMin } from "@Jeff-Aporta/DER/src/02-controllers/public-controllers/schemas.ts";

/** Carpetas que no se recorren. */
const IGNORAR: ReadonlySet<string> = new Set(["node_modules", ".git", "dist", "build", ".wrangler"]);
/** Extensiones de código que se revisan. */
const CODE = /\.(ts|tsx|js|jsx|mjs|vue|svelte|html)$/;
/** Import directo de DER (el especificador o su CDN). */
const IMPORT_DER = /from\s+["'](@Jeff-Aporta\/DER\/|https:\/\/cdn\.jsdelivr\.net\/gh\/Jeff-Aporta\/DER@)/;

/** Los archivos de un directorio, recursivo, con su ruta relativa (con `/`). */
async function files(root: string, rel = ""): Promise<string[]> {
  const out: string[] = [];
  for await (const e of Deno.readDir(`${root}/${rel}`)) {
    if (IGNORAR.has(e.name)) continue;
    const r = rel ? `${rel}/${e.name}` : e.name;
    if (e.isDirectory) out.push(...await files(root, r));
    else if (e.isFile) out.push(r);
  }
  return out;
}

/** Los nombres de entidad del contrato (singular, plural y nombre) de un manifiesto, de archivo o URL. */
async function entitiesOf(contract: string): Promise<Set<string>> {
  const text = /^https?:/.test(contract) ? await (await fetch(contract)).text() : await Deno.readTextFile(contract);
  const m = ZContractMin.parse(JSON.parse(text));
  const out = new Set<string>();
  for (const e of m.entidades) {
    for (const n of [e.singular, e.plural]) {
      if (n) out.add(n);
    }
  }
  return out;
}

/** Lo que el detector encuentra en un front (vacío = limpio). */
export async function detectarVendor(front: string, contract: string | null = null): Promise<FindingVendor[]> {
  const entities = contract ? await entitiesOf(contract) : new Set<string>();
  const out: FindingVendor[] = [];
  for (const rel of await files(front)) {
    const enVendor = /(^|\/)vendor\//.test(rel);
    if (/(^|\/)vendor\/der\//.test(rel)) {
      out.push({ tipo: "vendor-der", archivo: rel, detalle: "copia de DER en vendor/der" });
      continue;
    }
    if (!CODE.test(rel)) continue;
    const text = await Deno.readTextFile(`${front}/${rel}`);
    if (enVendor && /\b(createClient|ClientController)\b/.test(text)) {
      out.push({ tipo: "vendor-cliente", archivo: rel, detalle: "cliente de DER vendorizado" });
    } else if (!enVendor && IMPORT_DER.test(text)) {
      out.push({ tipo: "import-der", archivo: rel, detalle: "import directo de DER: use los módulos de GET public-controllers" });
    }
    if (rel.endsWith(".schemas.ts") && entities.size) {
      const repetidas = [...entities].filter((n) => new RegExp(`["'\`]${n}["'\`]`).test(text));
      if (repetidas.length) out.push({ tipo: "schemas-duplicados", archivo: rel, detalle: `redeclara ${repetidas.join(", ")}` });
    }
  }
  return out;
}

/** El valor de una opción `--nombre valor` (o `--nombre=valor`). */
function option(name: string): string | null {
  const i = Deno.args.findIndex((a) => a === `--${name}` || a.startsWith(`--${name}=`));
  if (i < 0) return null;
  const a = Deno.args[i]!;
  return a.includes("=") ? a.slice(a.indexOf("=") + 1) : (Deno.args[i + 1] ?? null);
}

if (import.meta.main) {
  const front = option("front") ?? ".";
  const findings = await detectarVendor(front, option("contrato"));
  for (const h of findings) console.log(`${h.tipo}\t${h.archivo}\t${h.detalle}`);
  console.log(findings.length ? `detectar-vendor-controllers: ${findings.length} hallazgo(s)` : "detectar-vendor-controllers: limpio");
  if (findings.length) Deno.exit(1);
}
