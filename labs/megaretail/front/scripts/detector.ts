/**
 * detector.ts — ejecuta el detector de DER pineado sobre el front (el mismo que usa el gate):
 *
 *   deno run -A --config deno.detector.json ../../../tools/detect-vendor-controllers.ts --front . --contrato <manifiesto>
 *
 * El detector necesita el contrato (el manifiesto de `public-controllers`) para la regla de los `*.schemas.ts`: aquí
 * se prepara su forma de manifiesto desde el artefacto que versiona el API (`../api/public-controllers.gen.json`) y, si
 * no está, se pide al API en vivo. Se sale con el código del detector (1 si encuentra algo).
 */
import { ROUTE_MANIFIESTO } from "../src/js/consts/schemas.ts";

/**
 * El detector: el de ESTE repo (el lab vive dentro de DER, así que corre el código local, no el publicado).
 * Los consumidores de fuera sí lo pinnean por CDN.
 */
const URL_DETECTOR = new URL("../../../../tools/detect-vendor-controllers.ts", import.meta.url).href;

/** El artefacto que versiona el API con el manifiesto de `public-controllers`. */
const ARTIFACT = new URL("../../api/public-controllers.gen.json", import.meta.url);

/** El API del lab (por si el artefacto no está y el servidor está vivo). */
const API_LAB = "http://localhost:8787/api";

/** La raíz del front (para el `--config` y el `--front` aunque el proceso corra en otro directorio). */
const ROOT = new URL("../", import.meta.url);

/** URL file: → ruta del sistema (en Windows sin la barra inicial y con `\`); sin node:url para no traer sus tipos al front. */
function routeOf(u: URL): string {
  const p = decodeURIComponent(u.pathname);
  return Deno.build.os === "windows" ? p.replace(/^\//, "").replaceAll("/", "\\") : p;
}

/** El config que resuelve los imports del detector (el DER pineado y su zod). */
const CONFIG = new URL("deno.detector.json", ROOT);

/** El manifiesto del contrato: del artefacto del API o, si el API está vivo, de su endpoint. */
async function manifiestoContract(): Promise<Record<string, unknown>> {
  try {
    const artifact = JSON.parse(await Deno.readTextFile(ARTIFACT)) as { manifiesto?: Record<string, unknown> };
    if (artifact?.manifiesto) return artifact.manifiesto;
  } catch {
    /* sin artefacto: se intenta el API en vivo */
  }
  const res = await fetch(`${API_LAB}/${ROUTE_MANIFIESTO}`);
  if (!res.ok) throw new Error(`No se pudo leer el contrato (ni el artefacto ni ${API_LAB})`);
  const body = await res.json();
  return body as Record<string, unknown>;
}

/**
 * Corre el detector sobre `front` y devuelve su código de salida (0 = limpio). El contrato se deja en un fichero
 * temporal que se borra al terminar.
 */
export async function detectar(front = "."): Promise<number> {
  const contract = await manifiestoContract();
  const temporal = await Deno.makeTempFile({ suffix: ".json" });
  await Deno.writeTextFile(temporal, JSON.stringify(contract));
  const cmd = new Deno.Command(Deno.execPath(), {
    args: ["run", "-A", "--config", routeOf(CONFIG), URL_DETECTOR, "--front", front, "--contrato", temporal],
    cwd: routeOf(ROOT),
    stdout: "inherit",
    stderr: "inherit",
  });
  const { code: codeLocal } = await cmd.output();
  await Deno.remove(temporal);
  return codeLocal;
}

if (import.meta.main) {
  const code = await detectar(Deno.args[0] ?? ".");
  if (code !== 0) Deno.exit(code);
}
