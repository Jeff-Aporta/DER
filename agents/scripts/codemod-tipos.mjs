#!/usr/bin/env node
// @ts-check
/**
 * Codemod de las REGLAS 2 y 3 del autor (11-dic-2026) para TIPOS:
 *   2. `un-type-por-linea` — cada tipo en UNA línea (no se reparte).
 *   3. `type-en-vez-de-interface` — `type`, nunca `interface`.
 *
 * Reescribe una declaración de tipo (`type X = …` o `interface X …`) como una única
 * línea `type X = …`, conservando el cuerpo y los comentarios (los comentarios que
 * estaban dentro pasan a `/* … *\/` en línea). No toca la lógica.
 *
 * Uso:
 *   node agents/scripts/codemod-tipos.mjs --repo <carpeta> [--aplicar]
 */

import { readFileSync, writeFileSync } from 'node:fs';
import { relative, sep } from 'node:path';
import { enmascararLineas } from './check-formato.mjs';

const RE_DECL = /(?:^|[;}])[ \t]*(export[ \t]+)?(declare[ \t]+)?(type|interface)[ \t]+([A-Za-z_$][\w$]*)/g;

/**
 * Agrupa los comentarios de varias líneas en uno solo.
 * @param {string[]} partes
 * @returns {string[]}
 */
function agruparComentarios(partes) {
  /** @type {string[]} */
  const out = [];
  let i = 0;
  while (i < partes.length) {
    const p = partes[i];
    if (p.startsWith('/*') && !p.includes('*/')) {
      const bloque = [p];
      let j = i + 1;
      while (j < partes.length && !bloque[bloque.length - 1].includes('*/')) {
        bloque.push(partes[j]);
        j++;
      }
      const txt = bloque.join('\n');
      const ini = txt.indexOf('/*');
      const fin = txt.lastIndexOf('*/');
      const cuerpo = txt.slice(ini + 2, fin).split('\n').map((l) => l.replace(/^\s*\*+\s?/, '').trim()).filter((l) => l).join(' ').replace(/\s+/g, ' ').trim();
      out.push('/*' + (cuerpo ? ' ' + cuerpo + ' ' : '') + '*/');
      i = j;
      continue;
    }
    out.push(p);
    i++;
  }
  return out;
}

/**
 * Parte una línea en código y comentario de línea (si lo hay FUERA de comillas).
 * @param {string} linea
 * @returns {{codigo: string, comentario: string}}
 */
function partirComentario(linea) {
  let cita = '';
  for (let i = 0; i < linea.length; i++) {
    const c = linea[i];
    if (cita) {
      if (c === cita) cita = '';
      continue;
    }
    if (c === '"' || c === "'" || c === '`') {
      cita = c;
      continue;
    }
    if (c === '/' && linea[i + 1] === '/' && linea[i - 1] !== ':' && linea[i - 1] !== '/') {
      return { codigo: linea.slice(0, i).trimEnd(), comentario: linea.slice(i + 2).trim() };
    }
  }
  return { codigo: linea, comentario: '' };
}

/**
 * @param {string} linea
 * @returns {string}
 */
function limpiarComentario(linea) {
  const { codigo, comentario } = partirComentario(linea);
  if (!comentario) return codigo.trim();
  if (!codigo.trim()) return '/*' + comentario + '*/';
  return codigo.trim() + ' /*' + comentario + '*/';
}

/**
 * Aplica el codemod a un texto.
 * @param {string} texto
 * @returns {{texto: string, cambios: number}}
 */
export function aplicar(texto) {
  const eol = texto.includes('\r\n') ? '\r\n' : '\n';
  const lineas = texto.split(/\r?\n/);
  const codigo = enmascararLineas(lineas);
  /** @type {string[]} */
  const salida = [];
  let cambios = 0;
  let n = 0;
  while (n < lineas.length) {
    const linea = lineas[n];
    const cod = codigo[n];
    RE_DECL.lastIndex = 0;
    const m = RE_DECL.exec(cod);
    if (!m || m[3] === undefined || m[4] === undefined) {
      salida.push(linea);
      n++;
      continue;
    }
    const posTipo = m.index + m[0].length - m[4].length - 1 - m[3].length;
    const prefijo = (m[1] ? 'export ' : '') + (m[2] ? 'declare ' : '');
    let i = posTipo + m[3].length;
    while (i < cod.length && /[ \t]/.test(cod[i])) i++;
    i += m[4].length;
    while (i < cod.length && /[ \t]/.test(cod[i])) i++;
    let genericos = '';
    if (cod[i] === '<') {
      let nivel = 0;
      const ini = i;
      for (; i < cod.length; i++) {
        if (cod[i] === '<') nivel++;
        else if (cod[i] === '>') {
          nivel--;
          if (nivel === 0) {
            i++;
            break;
          }
        }
      }
      genericos = linea.slice(ini, i);
    }
    while (i < cod.length && /[ \t]/.test(cod[i])) i++;
    let extiende = '';
    if (cod.startsWith('extends', i)) {
      const ini = i;
      while (i < cod.length && cod[i] !== '{' && cod[i] !== ';') i++;
      extiende = linea.slice(ini, i).trim();
    } else if (cod[i] === '=') {
      i++;
      while (i < cod.length && /[ \t]/.test(cod[i])) i++;
    }
    const nombre = m[4];
    const esInterface = m[3] === 'interface';
    if (cod[i] === '{') {
      let nivel = 0;
      let j = n;
      let lineaCorte = -1;
      for (; j < lineas.length; j++) {
        const c = codigo[j];
        for (let k = 0; k < c.length; k++) {
          if (c[k] === '{') nivel++;
          else if (c[k] === '}') {
            nivel--;
            if (nivel === 0) {
              lineaCorte = k;
              break;
            }
          }
        }
        if (nivel === 0) break;
      }
      if (lineaCorte < 0) {
        salida.push(linea);
        n++;
        continue;
      }
      const soloUnaLinea = n === j;
      if (soloUnaLinea && !esInterface) {
        salida.push(linea);
        n++;
        continue;
      }
      const ini = i;
      /** @type {string[]} */
      const interior = [];
      if (soloUnaLinea) {
        const dentro = lineas[n].slice(ini + 1, lineaCorte).trim();
        if (dentro) interior.push(dentro);
      } else {
        for (let k = n; k <= j; k++) {
          let trozo;
          if (k === n) trozo = lineas[k].slice(ini + 1);
          else if (k === j) trozo = lineas[k].slice(0, lineaCorte);
          else trozo = lineas[k];
          const t = trozo.trim();
          if (!t) continue;
          if (k === j && t === ';') continue;
          interior.push(t);
        }
      }
      const agrupado = agruparComentarios(interior);
      const cuerpo = '{ ' + agrupado.map(limpiarComentario).join(' ') + ' }';
      const cola = lineas[j].slice(lineaCorte + 1).trim();
      const cierra = cola.startsWith(';') ? ';' : '';
      const partes = [];
      if (extiende) partes.push(extiende.replace(/^extends\s*/, '').trim());
      partes.push(cuerpo);
      salida.push(`${prefijo}type ${nombre}${genericos} = ${partes.join(' & ')}${cierra}`);
      cambios++;
      n = j + 1;
      continue;
    }
    // sin cuerpo: `type X = …` (unión o alias)
    let nivel = 0;
    let j = n;
    let corte = -1;
    for (; j < lineas.length; j++) {
      const c = codigo[j];
      for (let k = 0; k < c.length; k++) {
        if (c[k] === '(' || c[k] === '[' || c[k] === '{') nivel++;
        else if (c[k] === ')' || c[k] === ']' || c[k] === '}') nivel--;
        else if (c[k] === ';' && nivel === 0) {
          corte = k;
          break;
        }
      }
      if (corte >= 0) break;
    }
    if (corte < 0) {
      salida.push(linea);
      n++;
      continue;
    }
    if (n === j && !esInterface) {
      salida.push(linea);
      n++;
      continue;
    }
    const ini = i;
    const textoValor = lineas.slice(n, j + 1).map((l, k) => (k === 0 ? l.slice(ini) : l)).join(' ').replace(/\s+/g, ' ').replace(/,\s*\)/g, ')').trim();
    salida.push(`${prefijo}type ${nombre}${genericos} = ${textoValor}`);
    cambios++;
    n = j + 1;
  }
  return { texto: salida.join(eol), cambios };
}

if (process.argv[1] && process.argv[1].endsWith('codemod-tipos.mjs')) {
  const args = process.argv.slice(2);
  const opt = (/** @type {string} */ n, /** @type {string} */ d) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : d; };
  const REPO = opt('--repo', '');
  const APLICAR = args.includes('--aplicar');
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
  console.log(`\n${ficheros} ficheros, ${cambios} declaraciones${APLICAR ? ' (escrito)' : ' (dry-run)'}`);
}
