/**
 * Renombra a INGLÉS las CLAVES de acción de los plugins (`paths` e `irregularPaths`): son el
 * contrato de la acción (la que llama el cliente) y el plan de idioma las migra en la Ola 1.
 *
 * La compatibilidad la pone el LOADER: `src/02-controllers/plugin.ts` declara
 * `ACCIONES_LEGACY` (nombre viejo -> nombre nuevo) y el loader acepta las dos (doble lectura).
 *
 * Solo se toca lo que NOMBRA la acción (la clave del JSON, la llamada, el método del cliente y
 * los catálogos del plugin); los alias `@deprecated` de los EXPORTS conservan su nombre viejo.
 *
 * Uso: `deno run -A agents/scripts/idioma-claves-plugin.mjs [--informar]`
 */
import { execSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";

/** Las claves de acción que se renombran (las del contrato del plan, más las que ya usa el código nuevo). */
export const CLAVES = {
  adjuntarError: "attachError",
  arbolArchivos: "fileTree",
  abrirError: "openError",
  consultaIntento: "queryIntent",
  crearAccion: "createAction",
  crearIntento: "createIntent",
  crearRol: "createRole",
  descargarArchivo: "downloadFile",
  listarPagos: "listPayments",
  moverArchivo: "moveFile",
  subirArchivo: "uploadFile",
  urlArchivo: "fileUrl",
};

const raiz = new URL("../../", import.meta.url);
const ruta = (p) => decodeURIComponent(new URL(p, raiz).pathname.replace(/^\/([A-Za-z]:)/, "$1"));
const soloInformar = Deno.args.includes("--informar");

const archivos = execSync("git ls-files", { encoding: "utf8" })
  .trim().split("\n").filter((f) => /\.(ts|mjs|js|md)$/.test(f) && !f.includes("public-controllers/core.js"));

/** Los patrones que nombran la acción (por clave). */
function patrones(viejo, nuevo) {
  const v = viejo.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const n = nuevo.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return [
    // la clave del JSON de la acción: `paths: { vieja: { … } }`
    [new RegExp(`(?<![\\w$])${v}(\\s*):(\\s*)\\{`, "g"), `${n}$1:$2{`],
    // el nombre de la función que implementa la acción
    [new RegExp(`(function\\s+)${v}\\b`, "g"), `$1${n}`],
    // la llamada del cliente: `this.call("vieja")`
    [new RegExp(`(call(?:<[^>]*>)?\\("${v}")`, "g"), `$1`],
    // el método del servidor: `this["vieja"]`
    [new RegExp(`(this\\["${v}"\\])`, "g"), `$1`],
    // el catálogo del plugin: `descripciones: { vieja: "…" }`
    [new RegExp(`(?<![\\w$])${v}: "`, "g"), `${n}: "`],
    // el catálogo del plugin: `procedimientos: ["vieja", …]`
    [new RegExp(`("${v}")`, "g"), `"${n}"`],
    // la llamada en la documentación: `archivos.vieja(…)`
    [new RegExp(`(\\.${v}\\()`, "g"), `.${n}(`],
  ];
}

let tocados = 0;
let cambios = 0;
for (const f of archivos) {
  const antes = readFileSync(ruta(f), "utf8");
  let despues = antes;
  for (const [viejo, nuevo] of Object.entries(CLAVES)) {
    for (const [re, to] of patrones(viejo, nuevo)) {
      despues = despues.replace(re, (_m, ...grupos) => (grupos.length ? to.replace(/\$(\d)/g, (_x, i) => grupos[Number(i) - 1]) : to));
    }
  }
  if (despues === antes) continue;
  tocados++;
  cambios += 1;
  if (!soloInformar) writeFileSync(ruta(f), despues);
}
console.log(`ficheros con claves de acción renombradas: ${tocados}`);
if (soloInformar) Deno.exit(0);
