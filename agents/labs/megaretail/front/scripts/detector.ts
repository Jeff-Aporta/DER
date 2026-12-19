/**
 * detector.ts — ejecuta el detector de DER pineado sobre el front (el mismo que usa el gate):
 *
 *   deno run -A --config deno.detector.json https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@<pin>/agents/scripts/codemods/detectar-vendor-controllers.ts --front . --contrato <manifiesto>
 *
 * El detector necesita el contrato (el manifiesto de `public-controllers`) para la regla de los `*.schemas.ts`: aquí
 * se prepara su forma de manifiesto desde el artefacto que versiona el API (`../api/public-controllers.gen.json`) y, si
 * no está, se pide al API en vivo. Se sale con el código del detector (1 si encuentra algo).
 */
import { RUTA_MANIFIESTO } from "../src/js/consts/schemas.ts";

/** El pin del detector (mismo SHA en toda la app). */
const PIN_DETECTOR = "ccefc107221667dfe3c3588281cfb81ca9b490cd";

/** La URL del detector pineado. */
const URL_DETECTOR = `https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@${PIN_DETECTOR}/tools/detectar-vendor-controllers.ts`;

/** El artefacto que versiona el API con el manifiesto de `public-controllers`. */
const ARTEFACTO = new URL("../../api/public-controllers.gen.json", import.meta.url);

/** El API del lab (por si el artefacto no está y el servidor está vivo). */
const API_LAB = "http://localhost:8787/api";

/** La raíz del front (para el `--config` y el `--front` aunque el proceso corra en otro directorio). */
const RAIZ = new URL("../", import.meta.url);

/** URL file: → ruta del sistema (en Windows sin la barra inicial y con `\`); sin node:url para no traer sus tipos al front. */
function rutaDe(u: URL): string {
  const p = decodeURIComponent(u.pathname);
  return Deno.build.os === "windows" ? p.replace(/^\//, "").replaceAll("/", "\\") : p;
}

/** El config que resuelve los imports del detector (el DER pineado y su zod). */
const CONFIG = new URL("deno.detector.json", RAIZ);

/** El manifiesto del contrato: del artefacto del API o, si el API está vivo, de su endpoint. */
async function manifiestoContrato(): Promise<Record<string, unknown>> {
  try {
    const artefacto = JSON.parse(await Deno.readTextFile(ARTEFACTO)) as { manifiesto?: Record<string, unknown> };
    if (artefacto?.manifiesto) return artefacto.manifiesto;
  } catch {
    /* sin artefacto: se intenta el API en vivo */
  }
  const res = await fetch(`${API_LAB}/${RUTA_MANIFIESTO}`);
  if (!res.ok) throw new Error(`No se pudo leer el contrato (ni el artefacto ni ${API_LAB})`);
  const cuerpo = await res.json();
  return cuerpo as Record<string, unknown>;
}

/**
 * Corre el detector sobre `front` y devuelve su código de salida (0 = limpio). El contrato se deja en un fichero
 * temporal que se borra al terminar.
 */
export async function detectar(front = "."): Promise<number> {
  const contrato = await manifiestoContrato();
  const temporal = await Deno.makeTempFile({ suffix: ".json" });
  await Deno.writeTextFile(temporal, JSON.stringify(contrato));
  const cmd = new Deno.Command(Deno.execPath(), {
    args: ["run", "-A", "--config", rutaDe(CONFIG), URL_DETECTOR, "--front", front, "--contrato", temporal],
    cwd: rutaDe(RAIZ),
    stdout: "inherit",
    stderr: "inherit",
  });
  const { code } = await cmd.output();
  await Deno.remove(temporal);
  return code;
}

if (import.meta.main) {
  const codigo = await detectar(Deno.args[0] ?? ".");
  if (codigo !== 0) Deno.exit(codigo);
}
