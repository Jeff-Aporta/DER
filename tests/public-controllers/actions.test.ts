/**
 * Pruebas del análisis de las acciones: qué código de una acción se puede emitir tal cual en un módulo (lo que se basta con
 * `this`, los globales y lo que exporta el núcleo) y qué no (lo que usa auxiliares del propio plugin).
 */
import { assertEquals } from "@std/assert";
import { analizarAccion } from "@Jeff-Aporta/DER/src/02-controllers/public-controllers/server.ts";

Deno.test("public-controllers: una acción que se basta sola se puede emitir (y el módulo importa lo que usa del núcleo)", () => {
  const analisis = analizarAccion(`async login (input) {
    const result = await this.call("login", input);
    this.setToken(result.token);
    registry.session = { id: result.usuario.iusuario, nombre: result.usuario.nombre, expira: result.expira };
    return result;
  }`);
  assertEquals(analisis.libres, []);
  assertEquals(analisis.nucleo, ["registry"]);
});

Deno.test("public-controllers: una acción que usa un auxiliar del plugin NO se puede emitir", () => {
  assertEquals(
    analizarAccion(
      'async logout () { try { if (this.token) await this.call("logout"); } finally { cerrarSesion(this); } }',
    ).libres,
    ["cerrarSesion"],
  );
  assertEquals(
    analizarAccion('listarPagos (filtros) { return this.call("listarPagos", limpio(filtros)); }').libres,
    ["limpio"],
  );
  assertEquals(analizarAccion('op (a = porDefecto()) { return this.call("op", a); }').libres, ["porDefecto"]);
  assertEquals(analizarAccion("op () { if (ayudante) return 1; return 2; }").libres, ["ayudante"]);
  assertEquals(analizarAccion('op () { for (const x of recorrido()) this.call("op", x); }').libres, [
    "recorrido",
  ]);
  assertEquals(analizarAccion('op () { const { a } = envuelve(); return this.call("op", a); }').libres, [
    "envuelve",
  ]);
});

Deno.test("public-controllers: lo local (parámetros, desestructuración, callbacks, plantillas, ternarios) no cuenta como auxiliar", () => {
  const analisis = analizarAccion(`listar (filtros = {}) {
    const { a, b: c } = filtros;
    const mapa = Object.fromEntries(Object.entries(a ?? {}).filter(([k, v]) => v !== undefined).map(([k, v]) => [k, String(v)]));
    const texto = \`total \${Object.keys(mapa).length}\`;
    const lista = [];
    for (const [k, v] of Object.entries(mapa)) if (v) lista.push({ k, v });
    const x = lista.length ? { ok: true, n: lista.length } : { ok: false, n: 0 };
    const re = /\\d+/g;
    return this.call("listar", { mapa, texto, x, c, re, hoy: new Date().toISOString() });
  }`);
  assertEquals(analisis.libres, []);
});

Deno.test("public-controllers: una acción que no es una función (nativa, ligada o con forma rara) no se emite", () => {
  assertEquals(analizarAccion("function () { [native code] }").libres, ["<sintaxis>"]);
  assertEquals(analizarAccion("get foo () { return 1; }").libres, ["<sintaxis>"]);
  assertEquals(analizarAccion("noEsUnaFuncion").libres, ["<sintaxis>"]);
});

Deno.test("public-controllers: lo que sale del núcleo se reconoce como importable", () => {
  assertEquals(analizarAccion('op (q) { return this.call("op", encodeQuery(q)); }'), {
    libres: [],
    nucleo: ["encodeQuery"],
  });
  assertEquals(analizarAccion("op (v) { throw new ValidationError(zodMessage(v)); }"), {
    libres: [],
    nucleo: ["ValidationError", "zodMessage"],
  });
});
