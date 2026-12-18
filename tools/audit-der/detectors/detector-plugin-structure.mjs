/**
 * Detector `estructura-plugin`: un plugin es `index.ts` (JSON+alias) · `schemas.ts` (tipos, zod y constantes) ·
 * `fns.ts` (el catálogo de funciones; o `fns/` si crece) · `server.ts` (cableado + el MCP del plugin) ·
 * `client.ts`. Cualquier otro fichero o carpeta dentro de la carpeta del plugin es un desvío.
 *
 * En `fns/` la entrada es `index.ts` (el catálogo: las reglas que comparten los ficheros de la carpeta) y no hay
 * subcarpetas.
 *
 * Además, un plugin NUNCA tiene un fichero suelto junto a su carpeta (`fns.ts` junto a `fns/`): la lógica se
 * consolida DENTRO de la carpeta y el fichero suelto desaparece (autor, 11-dic-2026).
 */
import { existsSync, readdirSync } from "node:fs";

export const name = "estructura-plugin";
export const title = "Estructura de la carpeta del plugin";

/** Ficheros permitidos en la raíz de la carpeta del plugin. */
export const FILES_PERMITIDOS = new Set(["index.ts", "schemas.ts", "server.ts", "client.ts", "fns.ts"]);

/** Carpetas permitidas en la carpeta del plugin. */
export const FOLDERS_PERMITIDAS = new Set(["fns"]);

/**
 * @param {{raiz: string, plugins: any[]}} ctx
 */
export function detectar(ctx) {
  const findings = [];
  for (const p of ctx.plugins ?? []) {
    let entradas = [];
    try {
      entradas = readdirSync(p.dir, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const e of entradas) {
      if (e.isDirectory()) {
        if (!FOLDERS_PERMITIDAS.has(e.name)) {
          findings.push({
            regla: name,
            fichero: `${p.rel}/${e.name}`,
            linea: 0,
            mensaje: `carpeta '${e.name}' no permitida: solo 'fns/' (el catalogo de funciones)`,
            detalle: e.name,
          });
          continue;
        }
        findings.push(...detectarSuelto(p, e.name));
        findings.push(...detectarFns(p, e.name));
        continue;
      }
      if (FILES_PERMITIDOS.has(e.name)) continue;
      findings.push({
        regla: name,
        fichero: `${p.rel}/${e.name}`,
        linea: 0,
        mensaje: `fichero '${e.name}' no permitido: solo index.ts, schemas.ts, fns.ts, server.ts y client.ts`,
        detalle: e.name,
      });
    }
  }
  return { hallazgos: findings };
}

/**
 * El interior de `fns/`: la entrada es `index.ts` (el catálogo que comparten los ficheros de la carpeta) y no hay
 * subcarpetas.
 *
 * @param {{nombre: string, dir: string, rel: string}} p
 * @param {string} carpeta
 */
function detectarFns(p, folder) {
  const findings = [];
  let entradas = [];
  try {
    entradas = readdirSync(`${p.dir}/${folder}`, { withFileTypes: true });
  } catch {
    return findings;
  }
  for (const e of entradas) {
    if (e.isDirectory()) {
      findings.push({
        regla: name,
        fichero: `${p.rel}/${folder}/${e.name}`,
        linea: 0,
        mensaje: `subcarpeta '${e.name}' en '${folder}/': el catálogo de funciones son archivos sueltos`,
        detalle: e.name,
      });
    }
  }
  return findings;
}

/**
 * Un fichero suelto junto a su carpeta (`fns.ts` junto a `fns/`): la lógica se consolida DENTRO de la carpeta
 * (la entrada es `fns/index.ts`) y el fichero suelto desaparece.
 *
 * @param {{nombre: string, dir: string, rel: string}} p
 * @param {string} carpeta
 */
function detectarSuelto(p, folder) {
  const findings = [];
  const suelto = `${p.dir}/${folder}.ts`;
  if (!existsSync(suelto)) return findings;
  findings.push({
    regla: name,
    fichero: `${p.rel}/${folder}.ts`,
    linea: 0,
    mensaje: `archivo suelto '${folder}.ts' junto a la carpeta '${folder}/': la lógica va dentro de la carpeta (la entrada es '${folder}/index.ts')`,
    detalle: `${folder}.ts`,
  });
  return findings;
}
