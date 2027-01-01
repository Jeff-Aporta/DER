/**
 * El asistente de IA de las apps (`AsistenteController`), sin encender dsh ni llamar a ningun modelo.
 *
 * Lo que se comprueba (el QUÉ, no el CÓMO):
 *
 *   ASIS-01 solo admite modelos gratis
 *   ASIS-02 usa primero la llave con mas peticiones libres, y ninguna caducada o agotada
 *   ASIS-03 sin el permiso de la persona no hace nada
 *   ASIS-04 el MCP recibe el JWT de la persona, no el pase; sin pase, o ya cerrado, no se entra
 *   ASIS-05 solo ve y usa las capacidades de la app; los argumentos fijos mandan
 *   ASIS-06 la entrega se valida; una mala vuelve con su motivo
 *   ASIS-07 las llaves no quedan en el perfil que se escribe
 */
import { assert, assertEquals, assertRejects, assertThrows } from "@std/assert";
import { z } from "zod";
import { AsistenteController, openRouter } from "@Jeff-Aporta/DER/src/02-controllers/asistente/index.ts";
import { perfilDe } from "@Jeff-Aporta/DER/src/02-controllers/asistente/dsh.ts";
import { abrePuerta } from "@Jeff-Aporta/DER/src/02-controllers/asistente/puerta.ts";

const base = { nombre: "prueba", instrucciones: "Ayudas con las ventas.", mcp: () => Promise.resolve(new Response()), llaves: ["a", "b", "c", "mala"] };

Deno.test("ASIS-01 solo admite modelos gratis", () => {
  assertThrows(() => new AsistenteController({ ...base, modelos: ["x/y:free", "x/de-pago"] }), Error, "solo gratis");
  assert(new AsistenteController(base).modelos.every((m) => m.endsWith(":free")));
});

Deno.test("ASIS-02 primero la llave con mas peticiones libres", async () => {
  const quedan: Record<string, number> = { a: 10, b: 900, c: 0 };
  const pide = ((_u: string, o: RequestInit) => {
    const k = new Headers(o.headers).get("authorization")!.slice(7);
    return Promise.resolve(k in quedan ? Response.json({ data: { free_model_daily_requests: { remaining: quedan[k] } } }) : new Response("{}", { status: 401 }));
  }) as typeof fetch;
  assertEquals(await new AsistenteController(base).llaves(pide), [1, 0]);
});

Deno.test("ASIS-03 sin el permiso de la persona no hace nada", async () => {
  await assertRejects(() => new AsistenteController(base).pide({ mensaje: "hola", sesion: "" }), Error, "permiso");
});

Deno.test("ASIS-04, 05 y 06 la puerta: permiso de la persona, capacidades, argumentos fijos y entrega", async () => {
  const llego: { auth: string | null; args: unknown }[] = [];
  const mcp = async (req: Request): Promise<Response> => {
    const m = await req.json();
    llego.push({ auth: req.headers.get("authorization"), args: m.params?.arguments });
    const leer = { readOnlyHint: true };
    return Response.json({ jsonrpc: "2.0", id: m.id, result: m.method === "tools/list" ? { tools: [{ name: "ver", annotations: leer }, { name: "editar" }, { name: "borrar" }] } : { content: [], structuredContent: { id: "p1" } } });
  };
  const puerta = abrePuerta(mcp, ["ver", "editar"]);
  const entregado: unknown[] = [];
  const pase = puerta.abre({ mensaje: "x", sesion: "jwt-de-ana", fijos: { id: 7 }, entrega: { nombre: "entregar", descripcion: "d", entrada: z.object({ texto: z.string().max(5, "muy largo") }), recibe: (d) => void entregado.push(d) } });
  const con = async (token: string, method: string, params?: unknown) => {
    const r = await fetch(puerta.url, { method: "POST", headers: { authorization: `Bearer ${token}` }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) });
    return { status: r.status, d: await r.json() };
  };
  try {
    assertEquals((await con("jwt-de-ana", "tools/list")).status, 401);
    const lista = (await con(pase.token, "tools/list")).d;
    assertEquals(lista.result.tools.map((t: { name: string }) => t.name), ["ver", "editar", "entregar"]);
    assert((await con(pase.token, "tools/call", { name: "borrar", arguments: {} })).d.error);
    await con(pase.token, "tools/call", { name: "ver", arguments: { id: 99, otro: 1 } });
    assertEquals(llego.at(-1), { auth: "Bearer jwt-de-ana", args: { id: 7, otro: 1 } });
    assertEquals([pase.escribio, pase.propuestas], [false, []]);
    await con(pase.token, "tools/call", { name: "editar", arguments: {} });
    assertEquals([pase.escribio, pase.propuestas], [true, [{ id: "p1" }]]);
    assert(JSON.stringify((await con(pase.token, "tools/call", { name: "entregar", arguments: { texto: "demasiado" } })).d).includes("muy largo"));
    assertEquals([...pase.hechas], ["ver", "editar"]);
    await con(pase.token, "tools/call", { name: "entregar", arguments: { texto: "bien" } });
    assertEquals(entregado, [{ texto: "bien" }]);
    puerta.cierra(pase);
    assertEquals((await con(pase.token, "tools/list")).status, 401);
  } finally {
    await puerta.para();
  }
});

Deno.test("ASIS-07 las llaves no quedan en el perfil", () => {
  const texto = JSON.stringify(perfilDe({ ...base, llaves: ["secreta-1", "secreta-2"] }, openRouter, openRouter.modelos));
  assert(!texto.includes("secreta") && texto.includes("openrouter1") && texto.includes(base.instrucciones));
});
