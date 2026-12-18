/**
 * Renombra los identificadores del repo que tienen palabras en español (migración de idioma, 11-dic-2026).
 *
 * Usa el compilador de TypeScript para resolver SÍMBOLOS (no texto): una clave de objeto (`{ nombre: "x" }`)
 * no se toca y solo se renombran declaraciones y referencias.
 *
 * - símbolo PÚBLICO (alcanzable desde las entradas públicas): se le deja un ALIAS `@deprecated` con el nombre
 *   viejo, que es lo que consumen los otros repos por CDN.
 * - símbolo INTERNO: renombrado directo, sin alias.
 *
 * Uso: `deno run -A agents/scripts/idioma-renombrar.mjs --informar` (informe) · `--aplicar` (aplica).
 */
import ts from "typescript";
import { PALABRAS } from "./idioma-palabras.mjs";
import { readFileSync, writeFileSync, readdirSync, statSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";

/** La raíz del repo: la carpeta que tiene el `deno.json`. */
function buscarRaiz() {
  let dir = Deno.cwd();
  for (let i = 0; i < 8; i++) {
    if (existsSync(join(dir, "deno.json"))) return dir;
    dir = dirname(dir);
  }
  return Deno.cwd();
}

const raiz = buscarRaiz();
const LIB = "/root/.cache/deno/npm/registry.npmjs.org/typescript/5.6.3/lib";

/** Las carpetas con código del repo (las referencias viven en los tests y en las herramientas). */
const CARPETAS = ["src", "tests", "tools", "labs/examples", "labs/megaretail/api", "labs/megaretail/front"];

/** Las ENTRADAS PÚBLICAS: lo que un consumidor puede importar por CDN. */
const ENTRADAS = [
  "src/02-controllers/index.ts",
  "src/02-controllers/client/index.ts",
  "src/02-controllers/contracts/index.ts",
  "src/02-controllers/contracts/server.ts",
  "src/02-controllers/browser/index.ts",
  "src/02-controllers/public-controllers/index.ts",
  "src/02-controllers/public-controllers/server.ts",
  "src/03-plugins/index.ts",
  "src/03-plugins/client.ts",
];

/** La fecha de la migración (va en el aviso de los alias). */
const FECHA = "11-dic-2026";

function* ficheros(dir) {
  if (!existsSync(join(raiz, dir))) return;
  for (const e of readdirSync(join(raiz, dir))) {
    const p = join(dir, e);
    const s = statSync(join(raiz, p));
    if (s.isDirectory()) yield* ficheros(p);
    else if (p.endsWith(".ts")) yield p;
  }
}

/** Divide un identificador en palabras (camelCase, PascalCase, SCREAMING_SNAKE). */
export function palabras(nombre) {
  return nombre.split(/[^A-Za-z0-9]+/).filter(Boolean).flatMap((parte) =>
    parte.replace(/([A-Z]+)([A-Z][a-z])/g, "$1 $2").replace(/([a-z\d])([A-Z])/g, "$1 $2").split(" ")
      .filter(Boolean)
  );
}

/** Traduce una palabra del español al inglés (si está en el diccionario). */
function traducir(palabra) {
  const p = palabra.toLowerCase();
  if (Object.hasOwn(PALABRAS, p)) return { cambia: true, texto: PALABRAS[p] };
  // Los tipos de Zod llevan el prefijo `Z` pegado: `ZAccion` -> `ZAction`.
  if (/^Z[A-Z]/.test(palabra)) {
    const resto = palabra.slice(1).toLowerCase();
    if (Object.hasOwn(PALABRAS, resto)) return { cambia: true, texto: "Z" + PALABRAS[resto] };
  }
  return { cambia: false, texto: palabra };
}

/** Reconstruye el identificador con el mismo estilo de mayúsculas que tenía. */
function recomponer(originales, nuevas) {
  return nuevas.map((nueva, i) => {
    const original = originales[i];
    if (original === original.toUpperCase() && original.length > 1) return nueva.toUpperCase();
    if (original[0] === original[0].toUpperCase() && original.slice(1) === original.slice(1).toLowerCase()) {
      return nueva.charAt(0).toUpperCase() + nueva.slice(1);
    }
    return nueva.toLowerCase();
  }).join("");
}

/** El nombre nuevo de un identificador (o el mismo si no tiene palabras en español). */
export function nombreNuevo(nombre) {
  // El prefijo `_` (parametro sin usar) se conserva.
  if (nombre.startsWith("_")) return `_${nombreNuevo(nombre.slice(1))}`;
  // Los nombres con `_` (SCREAMING_SNAKE) conservan el separador.
  if (nombre.includes("_")) {
    const trozos = nombre.split("_").map((t) => nombreNuevo(t));
    const salida = trozos.join("_");
    return salida === nombre ? nombre : salida;
  }
  const ps = palabras(nombre);
  const nuevas = ps.map(traducir);
  if (!nuevas.some((n) => n.cambia)) return nombre;
  const texto = recomponer(ps, nuevas.map((n) => n.texto));
  return texto === nombre ? nombre : texto;
}

// ---------------------------------------------------------------------------------------------
// El programa de TypeScript
// ---------------------------------------------------------------------------------------------
const opciones = {
  // El alias interno del repo (`@Jeff-Aporta/DER/...`) apunta a la propia carpeta.
  baseUrl: raiz,
  paths: { "@Jeff-Aporta/DER/*": ["./*"], "@Jeff-Aporta/DER": ["./index.ts"] },
  target: ts.ScriptTarget.ES2022,
  module: ts.ModuleKind.ESNext,
  moduleResolution: ts.ModuleResolutionKind.Bundler,
  strict: true,
  allowJs: true,
  allowImportingTsExtensions: true,
  skipLibCheck: true,
  noEmit: true,
  exactOptionalPropertyTypes: true,
  noUncheckedIndexedAccess: true,
  noPropertyAccessFromIndexSignature: true,
  lib: ["lib.es2022.d.ts", "lib.dom.d.ts"],
};

const lista = [];
for (const c of CARPETAS) lista.push(...ficheros(c).map((f) => join(raiz, f)));

const host = ts.createCompilerHost(opciones, true);
host.getSourceFile = (fileName, languageVersion) => {
  if (fileName.startsWith(LIB)) {
    const texto = readFileSync(join(LIB, fileName.slice(LIB.length + 1)), "utf8");
    return ts.createSourceFile(fileName, texto, languageVersion, true);
  }
  if (!fileName.startsWith(raiz)) return undefined;
  try {
    return ts.createSourceFile(fileName, readFileSync(fileName, "utf8"), languageVersion, true);
  } catch {
    return undefined;
  }
};

const programa = ts.createProgram(lista, opciones, host);
const checker = programa.getTypeChecker();

/** El símbolo REAL (el de la declaración), resolviendo los alias de importación. */
function simboloReal(nodo) {
  const s = checker.getSymbolAtLocation(nodo);
  if (!s) return undefined;
  const decl = s.declarations?.[0];
  if (decl && ts.isParameter(decl) && decl.modifiers?.length) {
    // Es una PROPIEDAD de la clase (`constructor(readonly estado: number)`): el simbolo de la
    // propiedad es distinto del del parametro, y hay que renombrar los dos a la vez.
    const p = checker.getSymbolAtLocation(decl.name);
    if (p && p !== s) return p;
  }
  if (s.flags & ts.SymbolFlags.Alias) {
    // Un alias local (`import { X as Y }`) es un nombre local: no se renombra con el del modulo.
    const decl = s.declarations?.[0];
    if (decl && ts.isImportSpecifier(decl) && decl.propertyName !== undefined) return s;
    try {
      const real = checker.getAliasedSymbol(s);
      return real && real !== s ? real : s;
    } catch {
      return s;
    }
  }
  return s;
}

/** ¿La declaración se puede renombrar? (las propiedades de un tipo son contrato de datos: no). */
function renombrable(simbolo) {
  const d = simbolo.declarations?.[0];
  if (!d) return false;
  if (!d.getSourceFile().fileName.startsWith(raiz)) return false;
  if (ts.isPropertyDeclaration(d) || ts.isPropertySignature(d) || ts.isPropertyAssignment(d)) return false;
  if (ts.isShorthandPropertyAssignment(d)) return false;
  if (ts.isMethodSignature(d) || ts.isMethodDeclaration(d)) return false;
  // Los getters y setters hacen de contrato con el nombre de la COLUMNA: no se renombran.
  if (ts.isGetAccessor(d) || ts.isSetAccessor(d)) return false;
  if (ts.isImportSpecifier(d) || ts.isImportClause(d) || ts.isNamespaceImport(d)) return false;
  if (ts.isExportSpecifier(d)) return false;
  return true;
}

// ---------------------------------------------------------------------------------------------
// Los candidatos
// ---------------------------------------------------------------------------------------------
const candidatos = new Map();
const referencias = [];
for (const sf of programa.getSourceFiles()) {
  if (!sf.fileName.startsWith(raiz)) continue;
  const visitar = (nodo) => {
    if (!nodo) return;
    if (ts.isIdentifier(nodo)) {
      const padre = nodo.parent;
      // El alias local de una importacion (`import { X as Y }`): `Y` es un nombre local, no el del modulo.
      const esAliasLocal = ts.isImportSpecifier(padre) && padre.name === nodo && padre.propertyName !== undefined;
      // La forma corta (`{ foo }`): el simbolo es el de la VARIABLE (la propiedad conserva su nombre).
      const esFormaCorta = ts.isShorthandPropertyAssignment(padre) && padre.name === nodo;
      if (!esAliasLocal) {
        let simbolo = null;
        // La clave de una desestructuracion (`const { foo: bar } = x`): el simbolo es la PROPIEDAD del origen.
        const esClaveDePatron = ts.isBindingElement(padre) && padre.propertyName === nodo;
        if (esClaveDePatron) {
          const decl = padre.parent && padre.parent.parent;
          const origen = decl && decl.initializer ? checker.getTypeAtLocation(decl.initializer) : checker.getTypeAtLocation(padre.parent);
          simbolo = origen?.getProperty(nodo.text);
        } else if (esFormaCorta) {
          const valor = checker.getShorthandAssignmentValueSymbol(padre);
          if (valor && (valor.flags & ts.SymbolFlags.Alias)) {
            const decl = valor.declarations?.[0];
            const esAlias = decl && ts.isImportSpecifier(decl) && decl.propertyName !== undefined;
            simbolo = esAlias ? null : checker.getAliasedSymbol(valor);
          } else simbolo = valor;
        } else simbolo = simboloReal(nodo);
        if (simbolo && renombrable(simbolo)) {
          if (!candidatos.has(simbolo)) candidatos.set(simbolo, nombreNuevo(simbolo.name));
          referencias.push({ nodo, simbolo });
        }
      }
    }
    ts.forEachChild(nodo, visitar);
  };
  visitar(sf);
}

/** Las palabras reservadas: un identificador no puede llamarse así. */
const RESERVADAS = new Set([
  "await",
  "break",
  "case",
  "catch",
  "class",
  "const",
  "continue",
  "debugger",
  "default",
  "delete",
  "do",
  "else",
  "enum",
  "export",
  "extends",
  "false",
  "finally",
  "for",
  "from",
  "function",
  "if",
  "implements",
  "import",
  "in",
  "instanceof",
  "interface",
  "let",
  "new",
  "null",
  "package",
  "private",
  "protected",
  "public",
  "return",
  "static",
  "super",
  "switch",
  "this",
  "throw",
  "true",
  "try",
  "typeof",
  "var",
  "void",
  "while",
  "with",
  "yield",
  "arguments",
  // Los tipos y objetos del DOM y de TypeScript: un identificador con ese nombre los taparia.
  "AbortController",
  "AbortSignal",
  "Array",
  "ArrayBuffer",
  "ArrayLike",
  "Attr",
  "Audio",
  "Blob",
  "Boolean",
  "Cache",
  "Character",
  "Comment",
  "Console",
  "Cookie",
  "Crypto",
  "Custom",
  "DataView",
  "Date",
  "Document",
  "Element",
  "Error",
  "Event",
  "File",
  "Float32Array",
  "Float64Array",
  "FormData",
  "Function",
  "Headers",
  "History",
  "Image",
  "IntersectionObserver",
  "Intl",
  "JSON",
  "Location",
  "Map",
  "Math",
  "MutationObserver",
  "Navigator",
  "Node",
  "Notification",
  "Number",
  "Object",
  "Option",
  "Path",
  "Pattern",
  "Performance",
  "Promise",
  "Proxy",
  "Range",
  "Record",
  "Reflect",
  "RegExp",
  "Request",
  "Response",
  "Script",
  "Set",
  "ShadowRoot",
  "Slot",
  "Status",
  "Storage",
  "String",
  "Style",
  "Symbol",
  "Text",
  "TextDecoder",
  "TextEncoder",
  "Title",
  "URL",
  "URLSearchParams",
  "Uint8Array",
  "Uint16Array",
  "Uint32Array",
  "Video",
  "WeakMap",
  "WeakSet",
  "Window",
  "Worker",
]);

/** En la posición de un `type` o una `interface` hay tres palabras más que están prohibidas. */
const RESERVADAS_TIPO = new Set(["type", "interface", "enum"]);

/** ¿Ese nombre se puede usar como identificador en esa posición? */
function nombreProhibido(nuevo, d) {
  if (RESERVADAS.has(nuevo)) return true;
  const esTipo = ts.isTypeAliasDeclaration(d) || ts.isInterfaceDeclaration(d);
  if (esTipo && RESERVADAS_TIPO.has(nuevo)) return true;
  return false;
}

/** La clave del ambito donde vive un simbolo (funcion, clase o el propio modulo). */
function claveDeAmbito(declaracion) {
  let nodo = declaracion.parent;
  while (nodo) {
    const esAmbito = ts.isFunctionDeclaration(nodo) || ts.isFunctionExpression(nodo) || ts.isArrowFunction(nodo) ||
      ts.isMethodDeclaration(nodo) || ts.isConstructorDeclaration(nodo) || ts.isGetAccessor(nodo) ||
      ts.isSetAccessor(nodo) || ts.isClassDeclaration(nodo) || ts.isSourceFile(nodo);
    if (esAmbito) return `${nodo.kind}:${nodo.pos}`;
    nodo = nodo.parent;
  }
  return "0";
}

/** Los ambitos que contienen una declaracion, del mas interno al mas externo. */
function cadenaDeAmbitos(declaracion, fichero) {
  const cadena = [];
  let nodo = declaracion.parent;
  while (nodo) {
    const esAmbito = ts.isFunctionDeclaration(nodo) || ts.isFunctionExpression(nodo) || ts.isArrowFunction(nodo) ||
      ts.isMethodDeclaration(nodo) || ts.isConstructorDeclaration(nodo) || ts.isGetAccessor(nodo) ||
      ts.isSetAccessor(nodo) || ts.isClassDeclaration(nodo) || ts.isSourceFile(nodo);
    if (esAmbito) cadena.push(`${fichero}|${nodo.kind}:${nodo.pos}`);
    nodo = nodo.parent;
  }
  return cadena;
}

// ---------------------------------------------------------------------------------------------
// La SUPERFICIE PÚBLICA: lo que se puede importar por CDN
// ---------------------------------------------------------------------------------------------
function entradasDePlugins() {
  const salida = [];
  for (const dir of Deno.readDirSync(join(raiz, "src/03-plugins"))) {
    if (!dir.isDirectory || !/^\d\d-/.test(dir.name)) continue;
    for (const sub of Deno.readDirSync(join(raiz, "src/03-plugins", dir.name))) {
      if (!sub.isDirectory) continue;
      salida.push(`src/03-plugins/${dir.name}/${sub.name}/index.ts`);
    }
  }
  return salida;
}

const publicos = new Set();
{
  const visitados = new Set();
  const cola = [...ENTRADAS, ...entradasDePlugins()];
  while (cola.length) {
    const rel = cola.shift();
    const abs = join(raiz, rel);
    if (visitados.has(abs)) continue;
    visitados.add(abs);
    const sf = programa.getSourceFile(abs);
    if (!sf) continue;
    const visitar = (nodo) => {
      if (!nodo) return;
      // `export * from "./x"`: el modulo entra en la lista.
      if (ts.isExportDeclaration(nodo) && !nodo.exportClause && nodo.moduleSpecifier && ts.isStringLiteral(nodo.moduleSpecifier)) {
        const destino = nodo.moduleSpecifier.text;
        if (destino.startsWith(".")) {
          const resuelta = new URL(destino, `file://${sf.fileName}`).pathname;
          cola.push(resuelta.replace(raiz + "/", ""));
        }
        if (destino.startsWith("@Jeff-Aporta/DER/")) {
          cola.push(destino.slice("@Jeff-Aporta/DER/".length));
        }
      }
      // Todo lo que exporta el modulo (tambien lo que llega por `export *`).
      const simboloModulo = checker.getSymbolAtLocation(sf);
      if (simboloModulo) {
        for (const simbolo of checker.getExportsOfModule(simboloModulo)) {
          const real = simbolo.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(simbolo) : simbolo;
          publicos.add(real);
        }
      }
      // `export { a, b } from "./x"`: los simbolos exportados.
      if (ts.isExportSpecifier(nodo)) {
        const objetivo = nodo.propertyName ?? nodo.name;
        const simbolo = simboloReal(objetivo);
        if (simbolo) publicos.add(simbolo);
      }
      // `export const a = ...`: el simbolo declarado.
      if (nodo.modifiers) {
        const esExport = nodo.modifiers.some((m) => m.kind === ts.SyntaxKind.ExportKeyword);
        if (esExport && nodo.name && ts.isIdentifier(nodo.name)) {
          const simbolo = simboloReal(nodo.name);
          if (simbolo) publicos.add(simbolo);
        }
      }
      ts.forEachChild(nodo, visitar);
    };
    visitar(sf);
  }
}

/** ¿Es una declaracion (y por tanto un nombre que ocupa un ambito)? */
function esDeclaracion(nodo) {
  return ts.isVariableDeclaration(nodo) || ts.isFunctionDeclaration(nodo) || ts.isClassDeclaration(nodo) ||
    ts.isTypeAliasDeclaration(nodo) || ts.isInterfaceDeclaration(nodo) || ts.isEnumDeclaration(nodo) ||
    ts.isEnumMember(nodo) || ts.isParameter(nodo) || ts.isBindingElement(nodo) ||
    ts.isImportSpecifier(nodo) || ts.isImportClause(nodo) || ts.isNamespaceImport(nodo);
}

// El nombre objetivo de cada candidato (si no es una palabra reservada).
const objetivo = new Map();
const colisiones = [];
for (const [simbolo, nuevo] of candidatos) {
  if (nuevo === simbolo.name) continue;
  const d = simbolo.declarations[0];
  if (nombreProhibido(nuevo, d)) {
    colisiones.push(`${simbolo.name} -> ${nuevo} (palabra reservada)`);
    continue;
  }
  objetivo.set(simbolo, nuevo);
}

/** El nombre con el que QUEDARA una declaracion (un import sigue al simbolo de origen). */
function nombreFinalDe(simbolo, nombre) {
  if (simbolo.flags & ts.SymbolFlags.Alias) {
    try {
      const real = checker.getAliasedSymbol(simbolo);
      const nuevo = objetivo.get(real);
      if (nuevo) return nuevo;
    } catch {
      return nombre;
    }
  }
  const nuevo = objetivo.get(simbolo);
  return nuevo ?? nombre;
}

/** Las declaraciones de cada fichero, con la cadena de ambitos donde viven. */
const declaracionesPorFichero = new Map();
for (const sf of programa.getSourceFiles()) {
  if (!sf.fileName.startsWith(raiz)) continue;
  const lista = [];
  const visitar = (nodo) => {
    if (!nodo) return;
    if (esDeclaracion(nodo) && nodo.name && ts.isIdentifier(nodo.name)) {
      const simbolo = checker.getSymbolAtLocation(nodo.name);
      if (simbolo) lista.push({ simbolo, nombre: nombreFinalDe(simbolo, nodo.name.text), cadena: cadenaDeAmbitos(nodo, sf.fileName) });
    }
    ts.forEachChild(nodo, visitar);
  };
  visitar(sf);
  declaracionesPorFichero.set(sf.fileName, lista);
}

// Las declaraciones del repo, agrupadas por ambito: para saber si un nombre nuevo choca con uno que ya existe.
const porAmbito = new Map();
for (const sf of programa.getSourceFiles()) {
  if (!sf.fileName.startsWith(raiz)) continue;
  const visitar = (nodo) => {
    if (!nodo) return;
    if (esDeclaracion(nodo) && nodo.name && ts.isIdentifier(nodo.name)) {
      const simbolo = checker.getSymbolAtLocation(nodo.name);
      if (simbolo) {
        const clave = `${sf.fileName}|${claveDeAmbito(nodo)}`;
        if (!porAmbito.has(clave)) porAmbito.set(clave, []);
        porAmbito.get(clave).push({ simbolo, nombre: nombreFinalDe(simbolo, nodo.name.text) });
      }
    }
    ts.forEachChild(nodo, visitar);
  };
  visitar(sf);
}

// En la SUPERFICIE PUBLICA no puede haber dos simbolos con el MISMO nombre: el barrel los ambigua.
{
  const porNombrePublico = new Map();
  for (const [simbolo, nuevo] of objetivo) {
    if (!publicos.has(simbolo)) continue;
    if (!porNombrePublico.has(nuevo)) porNombrePublico.set(nuevo, []);
    porNombrePublico.get(nuevo).push(simbolo);
  }
  const aQuitar = [];
  for (const [, simbolos] of porNombrePublico) {
    const ficheros = new Set(simbolos.map((x) => x.declarations[0].getSourceFile().fileName));
    if (ficheros.size < 2) continue;
    for (let i = 1; i < simbolos.length; i++) aQuitar.push(simbolos[i]);
  }
  // Y tambien con un simbolo PUBLICO que ya se llama asi (el barrel los ambigua).
  const publicosPorNombre = new Map();
  for (const simbolo of publicos) {
    if (!publicosPorNombre.has(simbolo.name)) publicosPorNombre.set(simbolo.name, []);
    publicosPorNombre.get(simbolo.name).push(simbolo);
  }
  for (const [simbolo, nuevo] of objetivo) {
    if (!publicos.has(simbolo)) continue;
    const mio = simbolo.declarations[0].getSourceFile().fileName;
    for (const otro of publicosPorNombre.get(nuevo) ?? []) {
      if (otro === simbolo) continue;
      const suyo = otro.declarations?.[0]?.getSourceFile().fileName;
      if (suyo === mio) continue;
      aQuitar.push(simbolo);
      break;
    }
  }
  for (const simbolo of aQuitar) {
    colisiones.push(`${simbolo.name} -> ${objetivo.get(simbolo)} (choca con otro simbolo publico)`);
    objetivo.delete(simbolo);
  }
}

/** Los sitios donde se importa cada simbolo (para detectar quien lo tapa). */
const sitiosDeImport = new Map();
for (const sf of programa.getSourceFiles()) {
  if (!sf.fileName.startsWith(raiz)) continue;
  const visitar = (nodo) => {
    if (!nodo) return;
    if (ts.isImportSpecifier(nodo) && nodo.propertyName === undefined) {
      const real = simboloReal(nodo.name);
      if (real && real !== nodo.name) {
        if (!sitiosDeImport.has(real)) sitiosDeImport.set(real, []);
        sitiosDeImport.get(real).push(nodo);
      }
    }
    ts.forEachChild(nodo, visitar);
  };
  visitar(sf);
}

/** Un nombre libre en ese fichero (con sufijo numerico si hace falta). */
function nombreLibre(base, fichero) {
  const usados = new Set((declaracionesPorFichero.get(fichero) ?? []).map((x) => x.nombre));
  if (!usados.has(base)) return base;
  for (let i = 2; i < 50; i++) {
    const candidato = `${base}${i}`;
    if (!usados.has(candidato)) return candidato;
  }
  return base;
}

// Dos candidatos del mismo ambito con el MISMO nombre: solo puede quedar uno (gana el primero).
const renombres = new Map();
const porNombre = new Map();
for (const [simbolo, nuevo] of objetivo) {
  const d = simbolo.declarations[0];
  const ambito = `${d.getSourceFile().fileName}|${claveDeAmbito(d)}|${nuevo}`;
  if (!porNombre.has(ambito)) porNombre.set(ambito, []);
  porNombre.get(ambito).push(simbolo);
}
for (const [ambito, simbolos] of porNombre) {
  const nuevo = ambito.split("|")[2];
  for (let i = 0; i < simbolos.length; i++) {
    if (i === 0) {
      renombres.set(simbolos[i], nuevo);
      continue;
    }
    colisiones.push(`${simbolos[i].name} -> ${nuevo} (choca con otro simbolo del mismo ambito)`);
  }
}

// Un simbolo renombrado se importa en otros ficheros: su nombre local puede quedar TAPADO alli.
for (const [simbolo, nuevo] of [...renombres]) {
  for (const sitio of sitiosDeImport.get(simbolo) ?? []) {
    const fichero = sitio.getSourceFile().fileName;
    const cadena = cadenaDeAmbitos(sitio, fichero);
    const modulo = cadena[cadena.length - 1];
    for (const otra of declaracionesPorFichero.get(fichero) ?? []) {
      if (otra.nombre !== nuevo) continue;
      if (otra.cadena.length <= cadena.length) continue;
      if (otra.cadena[otra.cadena.length - 1] !== modulo) continue;
      if (objetivo.has(otra.simbolo)) continue;
      const libre = nombreLibre(`${nuevo}Local`, fichero);
      renombres.set(otra.simbolo, libre);
    }
  }
}

// El nombre nuevo ya existe en ese ambito (o en uno que lo contiene: un parametro taparia un import).
for (const [simbolo, nuevo] of [...renombres]) {
  const d = simbolo.declarations[0];
  const fichero = d.getSourceFile().fileName;
  let choca = false;
  for (const ambito of cadenaDeAmbitos(d, fichero)) {
    for (const otra of porAmbito.get(ambito) ?? []) {
      if (otra.simbolo === simbolo) continue;
      const final = objetivo.get(otra.simbolo);
      const nombreFinal = final !== undefined ? final : otra.nombre;
      if (nombreFinal !== nuevo) continue;
      choca = true;
      break;
    }
    if (choca) break;
  }
  if (!choca) {
    // El nombre nuevo puede quedar TAPADO por una declaracion de un ambito interior.
    const cadenaA = cadenaDeAmbitos(d, fichero);
    for (const otra of declaracionesPorFichero.get(fichero) ?? []) {
      if (otra.simbolo === simbolo) continue;
      if (otra.nombre !== nuevo) continue;
      if (objetivo.has(otra.simbolo) && objetivo.get(otra.simbolo) !== nuevo) continue;
      const dentro = otra.cadena.length > cadenaA.length &&
        cadenaA.every((k, i) => otra.cadena[otra.cadena.length - cadenaA.length + i] === k);
      if (!dentro) continue;
      // Si la que tapa NO se esta renombrando, se le da otro nombre (con sufijo) y sigue.
      if (!objetivo.has(otra.simbolo)) {
        const libre = nombreLibre(`${nuevo}Local`, fichero);
        renombres.set(otra.simbolo, libre);
        continue;
      }
      choca = true;
      break;
    }
  }
  if (choca) {
    colisiones.push(`${simbolo.name} -> ${nuevo} (el nombre ya existe en ese ambito)`);
    renombres.delete(simbolo);
  }
}

// ---------------------------------------------------------------------------------------------
// Informe
// ---------------------------------------------------------------------------------------------
const renombresPublicos = [...renombres].filter(([s]) => publicos.has(s));
console.log(`identificadores con palabras en español: ${candidatos.size}`);
console.log(`a renombrar: ${renombres.size} (de ellos, en la SUPERFICIE PÚBLICA: ${renombresPublicos.length})`);
console.log(`colisiones (el nombre nuevo ya existe): ${colisiones.length}`);
for (const c of colisiones) console.log(`  ${c}`);

if (!Deno.args.includes("--aplicar")) Deno.exit(0);

// ---------------------------------------------------------------------------------------------
// Aplicar
// ---------------------------------------------------------------------------------------------
/** Los cambios por fichero: posición -> texto nuevo. */
const cambios = new Map();
const aliasPorFichero = new Map();

function anadir(fichero, inicio, fin, texto) {
  if (!cambios.has(fichero)) cambios.set(fichero, []);
  cambios.get(fichero).push({ inicio, fin, texto });
}

/** El tipo del objeto del que sale la propiedad (literal o inicializador del patron). */
function tipoDeLaPropiedad(padre) {
  if (ts.isObjectLiteralExpression(padre.parent)) return checker.getContextualType(padre.parent);
  const decl = padre.parent && padre.parent.parent;
  if (decl && decl.initializer) return checker.getTypeAtLocation(decl.initializer);
  return undefined;
}

/** El simbolo de la PROPIEDAD (el miembro del tipo), no el del valor. */
function simboloDePropiedad(padre, nombre) {
  const tipo = tipoDeLaPropiedad(padre);
  if (!tipo) return undefined;
  return tipo.getProperty(nombre);
}

for (const { nodo, simbolo } of referencias) {
  const nuevo = renombres.get(simbolo);
  if (!nuevo) continue;
  const padre = nodo.parent;
  const sf = nodo.getSourceFile();
  // La forma corta de una propiedad: `{ foo }` -> `{ foo: nuevo }`. El nombre de la propiedad es CONTRATO
  // (los miembros de los tipos no se renombran), asi que se conserva el viejo.
  if (ts.isShorthandPropertyAssignment(padre) && padre.name === nodo) {
    const propiedad = simboloDePropiedad(padre, nodo.text);
    if (propiedad && renombres.has(propiedad)) anadir(sf.fileName, nodo.getStart(sf), nodo.getEnd(), nuevo);
    else anadir(sf.fileName, padre.getStart(sf), padre.getEnd(), `${nodo.text}: ${nuevo}`);
    continue;
  }
  // La forma corta de un patron: `const { foo } = x` -> `const { foo: nuevo } = x`.
  // En un patron de ARRAY la posicion es el nombre (`[foo]` -> `[nuevo]`), y el resto (`...foo`) tambien.
  if (ts.isBindingElement(padre) && padre.name === nodo && padre.propertyName === undefined) {
    const enArray = padre.parent && ts.isArrayBindingPattern(padre.parent);
    const esResto = padre.dotDotDotToken !== undefined;
    const propiedad = simboloDePropiedad(padre, nodo.text);
    if (enArray || esResto) anadir(sf.fileName, nodo.getStart(sf), nodo.getEnd(), nuevo);
    else if (propiedad && renombres.has(propiedad)) anadir(sf.fileName, nodo.getStart(sf), nodo.getEnd(), nuevo);
    else anadir(sf.fileName, nodo.getStart(sf), nodo.getEnd(), `${nodo.text}: ${nuevo}`);
    continue;
  }
  // Un `import { foo }`: el nombre importado es el del modulo de origen.
  if (ts.isImportSpecifier(padre)) {
    if (padre.propertyName === nodo) anadir(sf.fileName, nodo.getStart(sf), nodo.getEnd(), nuevo);
    else if (padre.name === nodo && padre.propertyName === undefined) {
      anadir(sf.fileName, nodo.getStart(sf), nodo.getEnd(), nuevo);
    }
    continue;
  }
  // Un `export { foo }`: el nombre exportado (el viejo se queda, con su alias).
  if (ts.isExportSpecifier(padre)) {
    if (padre.propertyName === nodo) anadir(sf.fileName, nodo.getStart(sf), nodo.getEnd(), nuevo);
    else if (padre.name === nodo && padre.propertyName === undefined) {
      // Con modulo: el modulo de origen exporta el nombre viejo (el alias), asi que se exportan los dos.
      // Sin modulo: el binding local viejo ya no existe (se renombro); lo repone el alias del propio fichero.
      const conModulo = padre.parent && ts.isExportDeclaration(padre.parent) && padre.parent.moduleSpecifier !== undefined;
      if (conModulo && publicos.has(simbolo)) anadir(sf.fileName, nodo.getStart(sf), nodo.getEnd(), `${nuevo}, ${nodo.text}`);
      else anadir(sf.fileName, nodo.getStart(sf), nodo.getEnd(), nuevo);
    }
    continue;
  }
  anadir(sf.fileName, nodo.getStart(sf), nodo.getEnd(), nuevo);
}

// Los alias `@deprecated` de la superficie pública: se anaden DESPUÉS de renombrar (las posiciones
// cambian), así que se guardan los pares (nombre nuevo, alias) y se insertan en una segunda pasada.
for (const [simbolo, nuevo] of renombres) {
  if (!publicos.has(simbolo)) continue;
  const d = simbolo.declarations[0];
  const sf = d.getSourceFile();
  const esTipo = ts.isTypeAliasDeclaration(d) || ts.isInterfaceDeclaration(d);
  const esClase = ts.isClassDeclaration(d);
  const esEnum = ts.isEnumDeclaration(d);
  const doc = `/** @deprecated Renombrado a \`${nuevo}\` (migracion de idioma, ${FECHA}). Se retira en la Ola 6 del plan de idioma. */\n`;
  let alias;
  if (esTipo) {
    const params = d.typeParameters?.length ? `<${d.typeParameters.map((t) => t.getText()).join(", ")}>` : "";
    const args = d.typeParameters?.length ? `<${d.typeParameters.map((t) => t.name.getText()).join(", ")}>` : "";
    alias = `${doc}export type ${simbolo.name}${params} = ${nuevo}${args};`;
  }
  else if (esClase) alias = `${doc}export { ${nuevo} as ${simbolo.name} };`;
  else if (esEnum) alias = `${doc}export { ${nuevo} as ${simbolo.name} };`;
  else alias = `${doc}export const ${simbolo.name} = ${nuevo};`;
  if (!aliasPorFichero.has(sf.fileName)) aliasPorFichero.set(sf.fileName, []);
  aliasPorFichero.get(sf.fileName).push({ nuevo, alias });
}

// Se escriben los cambios (de atras hacia delante, para no mover las posiciones).
let tocados = 0;
for (const [fichero, lista2] of cambios) {
  const texto = readFileSync(fichero, "utf8");
  const ordenados = lista2.sort((a, b) => b.inicio - a.inicio);
  let salida = texto;
  for (const c of ordenados) salida = salida.slice(0, c.inicio) + c.texto + salida.slice(c.fin);
  writeFileSync(fichero, salida);
  tocados++;
}
console.log(`ficheros con identificadores renombrados: ${tocados}`);

// Los alias, detras de la declaracion (se recalculan sobre el fichero ya renombrado).
let conAlias = 0;
let totalAlias = 0;
for (const [fichero, lista2] of aliasPorFichero) {
  const texto = readFileSync(fichero, "utf8");
  const sf = ts.createSourceFile(fichero, texto, ts.ScriptTarget.ES2022, true);
  const porPos = new Map();
  for (const a of lista2) {
    let fin = -1;
    const visitar = (nodo) => {
      if (!nodo) return;
      if (nodo.name && ts.isIdentifier(nodo.name) && nodo.name.text === a.nuevo) {
        const padre = nodo.parent;
        const deNivel = padre && ts.isSourceFile(padre);
        if (deNivel || fin < 0) fin = nodo.getEnd();
      }
      ts.forEachChild(nodo, visitar);
    };
    visitar(sf);
    if (fin < 0) continue;
    if (!porPos.has(fin)) porPos.set(fin, []);
    porPos.get(fin).push(`\n${a.alias}\n`);
  }
  const posiciones = [...porPos.keys()].sort((a, b) => b - a);
  let salida = texto;
  for (const pos of posiciones) salida = salida.slice(0, pos) + porPos.get(pos).join("") + salida.slice(pos);
  writeFileSync(fichero, salida);
  conAlias++;
  totalAlias += lista2.length;
}
console.log(`ficheros con alias @deprecated: ${conAlias} (${totalAlias} alias)`);
