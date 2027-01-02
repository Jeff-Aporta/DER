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
 *   ASIS-08 si la respuesta no vale, contesta otro modelo; si se acaba el plazo o nadie puede, lanza con los motivos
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
  const cerrada = abrePuerta(() => Promise.resolve(Response.json({ error: "no" }, { status: 401 })));
  const sin = cerrada.abre({ mensaje: "x", sesion: "falsa" });
  const dice = await (await fetch(cerrada.url, { method: "POST", headers: { authorization: `Bearer ${sin.token}` }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize" }) })).json();
  await cerrada.para();
  assert(dice.error && dice.id === 1 && sin.rechazado, "un permiso que el MCP no acepta se dice como error del protocolo");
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
    assertEquals(pase.rechazado, false);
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

/** Un dsh de mentira por ACP: el modelo «malo» contesta «no se», «roto» falla y los demas, «bien». */
const DOBLE = `
const chosen = {};
const say = (m) => console.log(JSON.stringify({ jsonrpc: "2.0", ...m }));
let rest = "";
for await (const c of Deno.stdin.readable.pipeThrough(new TextDecoderStream())) {
  const lines = (rest + c).split("\\n"); rest = lines.pop();
  for (const l of lines.filter(Boolean)) {
    const { id, method, params } = JSON.parse(l);
    if (method === "session/new") say({ id, result: { sessionId: crypto.randomUUID(), configOptions: [] } });
    else if (method === "session/set_config_option") { chosen[params.sessionId] = params.value; say({ id, result: {} }); }
    else if (method === "session/prompt") {
      const m = chosen[params.sessionId];
      if (m.includes("roto")) { say({ id, error: { code: 1, message: "429" } }); continue; }
      say({ method: "session/update", params: { sessionId: params.sessionId, update: { sessionUpdate: "agent_message_chunk", content: { type: "text", text: m.includes("malo") ? "no se" : "bien" } } } });
      say({ id, result: {} });
    } else if (id !== undefined) say({ id, result: {} });
  }
}`;

Deno.test("ASIS-08 si la respuesta no vale contesta otro modelo, y si nadie puede lanza con los motivos", async () => {
  const carpeta = await Deno.makeTempDir();
  await Deno.writeTextFile(`${carpeta}/doble.js`, DOBLE);
  const intentos: string[] = [];
  const proveedor = { ...openRouter, cupo: () => Promise.resolve(5) };
  const crea = (modelos: string[], plazo?: number) => new AsistenteController({ ...base, llaves: ["a", "b"], modelos, ...(plazo === undefined ? {} : { plazo }), proveedor, carpeta, dsh: [Deno.execPath(), "run", "-A", `${carpeta}/doble.js`], registra: (i) => void intentos.push(`${i.modelo} ${i.llave} ${i.fallo}`.trim()) });
  const vale = (r: { texto: string }) => r.texto === "bien" ? "" : "no sirve";
  const uno = crea(["roto:free", "malo:free", "bueno:free"]);
  const otro = crea(["malo:free"]);
  const tarde = crea(["bueno:free"], 10);
  try {
    assertEquals((await uno.pide({ mensaje: "x", sesion: "s", vale })).modelo, "bueno:free");
    assertEquals(intentos, ["roto:free 1 429", "roto:free 2 429", "malo:free 1 no sirve", "bueno:free 1"]);
    await assertRejects(() => otro.pide({ mensaje: "x", sesion: "s", vale }), Error, "no sirve");
    await assertRejects(() => tarde.pide({ mensaje: "x", sesion: "s" }), Error, "tiempo");
  } finally {
    await Promise.all([uno.apaga(), otro.apaga(), tarde.apaga()]);
    await Deno.remove(carpeta, { recursive: true }).catch(() => {});
  }
});
