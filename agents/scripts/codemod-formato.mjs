#!/usr/bin/env node
// @ts-check
/**
 * Codemod de la REGLA 1 del autor (11-dic-2026): UNA SENTENCIA POR LÍNEA.
 *
 * Parte una línea que tiene varias sentencias (separadas por `;` a nivel de bloque) en una
 * línea por sentencia, con la MISMA indentación. No toca nada más: no renombra, no reordena,
 * no cambia la lógica.
 *
 * Uso:
 *   node herramientas/codemod-formato.mjs --repo <carpeta>            # informa (dry-run)
 *   node herramientas/codemod-formato.mjs --repo <carpeta> --aplicar  # escribe
 *   node herramientas/codemod-formato.mjs --fichero <fichero> --aplicar
 *
 * Lo que NO hace (a propósito): no arregla `interface` (eso es revisión manual: un `interface`
 * puede extender otro y cambiarlo a `type` no es automático) ni los tipos repartidos en varias
 * líneas (cada tipo en su línea exige decidir el formato del tipo).
 */

import { readFileSync, writeFileSync } from 'node:fs';
import { enmascararLineas } from './check-formato.mjs';
import { relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const ES_MODULO = !process.argv[1] || fileURLToPath(import.meta.url) !== process.argv[1];

/**
 * Enmascara comentarios y cadenas (misma longitud que la entrada) para que los detectores no
 * se-tripen con un `;` de un texto. El estado se mantiene entre líneas (comentario de bloque
 * o plantilla de texto que cruzan líneas).
 *
 * @param {string} linea
 * @param {{cadena: string|null, bloque: boolean}} estado
 * @returns {string}
 */
/**
 * Parte una línea en varias (una por sentencia). Devuelve la línea tal cual si no hay nada que partir.
 *
 * @param {string} linea - La línea original.
 * @param {string} codigo - La línea enmascarada (misma longitud).
 * @returns {string[]} Las líneas resultantes.
 */
export function partirLinea(linea, codigo) {
  let dentroParen = 0;
  let dentroLlave = 0;
  /** @type {number[]} */
  const cortes = [];
  for (let i = 0; i < codigo.length; i++) {
    const c = codigo[i];
    // Los contadores NUNCA bajan de cero: una línea puede empezar por el cierre de algo
    // que se abrió en la línea anterior (`})`, `};`, `),`). Sin este tope, el `}` de cierre
    // dejaba el contador de llaves en -1 y el `{` siguiente lo subía a 0: los `;` de un
    // objeto o de un predicado de tipo se tomaban como sentencias a separar (y se partía el tipo).
    if (c === '(' || c === '[') dentroParen++;
    else if (c === ')' || c === ']') dentroParen = Math.max(0, dentroParen - 1);
    else if (c === '{') dentroLlave++;
    else if (c === '}') dentroLlave = Math.max(0, dentroLlave - 1);
    else if (c === ';' && dentroParen === 0 && dentroLlave === 0) {
      const resto = codigo.slice(i + 1).trim();
      if (resto) cortes.push(i + 1);
    }
  }
  if (!cortes.length) return [linea];
  const ind = linea.match(/^[ \t]*/)?.[0] ?? '';
  /** @type {string[]} */
  const out = [];
  let desde = 0;
  for (const corte of cortes) {
    out.push(linea.slice(desde, corte).trimEnd());
    desde = corte;
  }
  out.push(linea.slice(desde).trimEnd());
  return out.map((l) => (l === '' ? l : ind + l));
}

/**
 * Aplica el codemod a un texto.
 *
 * @param {string} texto
 * @returns {{texto: string, cambios: number}}
 */
export function aplicar(texto) {
  const lineas = texto.split(/\r?\n/);
  const codigos = enmascararLineas(lineas);
  /** @type {string[]} */
  const out = [];
  let cambios = 0;
  for (let n = 0; n < lineas.length; n++) {
    const linea = lineas[n];
    const codigo = codigos[n];
    // DEFENSA: si el enmascarado no ha conservado la longitud de la línea, no se parte (nunca partir a ciegas).
    if (codigo.length !== linea.length) {
      out.push(linea);
      continue;
    }
    const partes = partirLinea(linea, codigo);
    if (partes.length > 1) cambios += partes.length - 1;
    out.push(...partes);
  }
  return { texto: out.join('\n'), cambios };
}

if (!ES_MODULO) {
  const args = process.argv.slice(2);
  const opt = (/** @type {string} */ n, /** @type {string} */ d) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : d; };
  const FICHERO = opt('--fichero', '');
  const REPO = opt('--repo', '');
  const APLICAR = args.includes('--aplicar');
  if (REPO) {
    const { ficherosCodigo } = await import('./check-formato.mjs');
    let ficheros = 0;
    let cambios = 0;
    for (const f of ficherosCodigo(REPO)) {
      const t = readFileSync(f, 'utf8');
      const r = aplicar(t);
      if (!r.cambios) continue;
      ficheros++;
      cambios += r.cambios;
      if (APLICAR) writeFileSync(f, r.texto, 'utf8');
      console.log(`${relative(REPO, f).split(sep).join('/')}: ${r.cambios}`);
    }
    console.log(`\n${ficheros} ficheros, ${cambios} líneas partidas${APLICAR ? ' (escrito)' : ' (dry-run)'}`);
  } else if (FICHERO) {
    const t = readFileSync(FICHERO, 'utf8');
    const r = aplicar(t);
    if (APLICAR && r.cambios) writeFileSync(FICHERO, r.texto, 'utf8');
    console.log(`${FICHERO}: ${r.cambios} líneas partidas${APLICAR ? ' (escrito)' : ''}`);
  } else {
    console.log('uso: node herramientas/codemod-formato.mjs --fichero <f> [--aplicar]');
  }
}
