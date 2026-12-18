/**
 * cuturl-gateway.test.ts — el GATEWAY del acortador: `GET /x/<id>` responde 302 al destino y nada más.
 *
 * - El id es el autoincremental del motor en BASE 36 (la pk `b36`): `1`, `2`… `z`, `10`…
 * - El GATEWAY redirige (302, con `Location`) y su cuerpo va vacío: un navegador, un `<a>`, un QR o un `fetch` llegan
 *   directo al destino.
 * - Id inexistente o inválido: 404. Enlace anulado, usado (uno solo) o vencido: 410 con texto plano.
 * - Los ids se normalizan (mayúsculas y espacios) y los códigos LEGADOS (base 62) siguen redirigiendo.
 * - NO hay redirección abierta: el destino es el REGISTRADO (nunca un parámetro del request) y sólo `http(s)`.
 * - `/x/` es RESERVADO: otro plugin (o la app) que lo pise, falla al montar el router.
 */
import { assert, assertEquals, assertNotEquals } from "@std/assert";
import { createRouter, createServer } from "@Jeff-Aporta/DER/src/02-controllers/server/index.ts";
import { sqliteDatabase } from "@Jeff-Aporta/DER/src/02-controllers/server/sqlite.ts";
import { registry } from "@Jeff-Aporta/DER/src/01-objects/registry.ts";
import { cuturlPlugin, cuturlServer } from "@Jeff-Aporta/DER/src/03-plugins/04-data/dat-cuturl/index.ts";
import { createClient } from "@Jeff-Aporta/DER/src/02-controllers/client/index.ts";
import type { ServerPluginDef } from "@Jeff-Aporta/DER/src/02-controllers/server/schemas.ts";
import { call } from "@Jeff-Aporta/DER/tests/_util.ts";

/** API con el plugin del acortador (el GATEWAY cuelga del ORIGEN, fuera del `/api`). */
async function mount(basePublic = "https://miapp.com") {
  registry.secure(null);
  const db = sqliteDatabase();
  const cuturl = createServer(cuturlServer, { db, cfg: { basePublica: basePublic } });
  const router = createRouter([], { basePath: "/api", plugins: [cuturl] });
  await router.seed();
  const close = async () => {
    registry.secure(null);
    await db.destroy();
  };
  return { router, cuturl, cerrar: close };
}

/** Crea un enlace por HTTP (el `crear` de la API) y devuelve su cuerpo. */
async function create(router: { fetch(req: Request): Promise<Response> }, target: string, extra: Record<string, unknown> = {}): Promise<{ id: string; url: string; destino: string }> {
  const res = await router.fetch(new Request("http://t/api/url", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ destino: target, ...extra }),
  }));
  assertEquals(res.status, 200, "el alta del enlace debe salir 200");
  return await res.json() as { id: string; url: string; destino: string };
}

Deno.test("cuturl: el alta da el id en base 36 y la URL del GATEWAY", async () => {
  const { router, cerrar: close } = await mount();
  try {
    const uno = await create(router, "https://wompi.co/l/pago/1");
    const dos = await create(router, "https://wompi.co/l/pago/2");
    assertEquals([uno.id, dos.id], ["1", "2"], "el id es el contador en base 36");
    assertEquals(uno.url, "https://miapp.com/x/1", "la URL pública es la del GATEWAY");
    assertEquals(dos.url, "https://miapp.com/x/2");
  } finally {
    await close();
  }
});

Deno.test("cuturl: el GATEWAY responde 302 al destino y SIN cuerpo", async () => {
  const { router, cerrar: close } = await mount();
  try {
    const { id } = await create(router, "https://wompi.co/l/pago/1");
    const res = await router.fetch(new Request(`http://t/x/${id}`));
    assertEquals(res.status, 302, "el GATEWAY redirige de inmediato");
    assertEquals(res.headers.get("location"), "https://wompi.co/l/pago/1", "la cabecera Location lleva al destino");
    assertEquals(await res.text(), "", "el 302 no lleva cuerpo (tampoco JSON)");
  } finally {
    await close();
  }
});

Deno.test("cuturl: un fetch que sigue la redirección llega al destino", async () => {
  const { router, cerrar: close } = await mount();
  const target = Deno.serve({ port: 0, onListen: () => {} }, () => new Response("el destino"));
  const api = Deno.serve({ port: 0, onListen: () => {} }, router.fetch);
  try {
    const puertoTarget = (target.addr as Deno.NetAddr).port;
    const puertoApi = (api.addr as Deno.NetAddr).port;
    const { id } = await create(router, `http://127.0.0.1:${puertoTarget}/destino`);
    const res = await fetch(`http://127.0.0.1:${puertoApi}/x/${id}`, { redirect: "follow" });
    assertEquals(res.status, 200, "siguiendo la redirección se llega al destino");
    assertEquals(await res.text(), "el destino");
    const withoutSeguir = await fetch(`http://127.0.0.1:${puertoApi}/x/${id}`, { redirect: "manual" });
    assertEquals(withoutSeguir.status, 302, "sin seguir, la respuesta es el 302 del GATEWAY");
  } finally {
    await api.shutdown();
    await target.shutdown();
    await close();
  }
});

Deno.test("cuturl: id inexistente o inválido → 404", async () => {
  const { router, cerrar: close } = await mount();
  try {
    const inexistente = await router.fetch(new Request("http://t/x/999"));
    assertEquals(inexistente.status, 404);
    const invalido = await router.fetch(new Request("http://t/x/no-es-un-id"));
    assertEquals(invalido.status, 404);
    assertEquals((await invalido.text()).includes("JSON"), false, "el 404 va en texto plano");
  } finally {
    await close();
  }
});

Deno.test("cuturl: los ids se normalizan (mayúsculas y espacios)", async () => {
  const { router, cerrar: close } = await mount();
  try {
    // 46 enlaces: el 46 tiene el id "1a" (base 36)
    for (let i = 0; i < 45; i++) await create(router, `https://ejemplo.com/${i}`);
    const { id } = await create(router, "https://ejemplo.com/46");
    assertEquals(id, "1a", "el id 46 en base 36");
    const mayus = await router.fetch(new Request("http://t/x/1A"));
    assertEquals(mayus.status, 302, "las MAYÚSCULAS se normalizan a minúsculas");
    assertEquals(mayus.headers.get("location"), "https://ejemplo.com/46");
  } finally {
    await close();
  }
});

Deno.test("cuturl: los códigos LEGADOS (base 62) siguen redirigiendo", async () => {
  const { router, cerrar: close } = await mount();
  try {
    for (let i = 0; i < 35; i++) await create(router, `https://ejemplo.com/${i}`);
    const { id } = await create(router, "https://ejemplo.com/36");
    assertEquals(id, "10", "el id 36 en base 36");
    const legado = await router.fetch(new Request("http://t/x/00000A"));
    assertEquals(legado.status, 302, "el código viejo (base 62) sigue redirigiendo");
    assertEquals(legado.headers.get("location"), "https://ejemplo.com/36");
  } finally {
    await close();
  }
});

Deno.test("cuturl: un enlace de un solo uso se consume al abrirlo", async () => {
  const { router, cerrar: close } = await mount();
  try {
    const { id } = await create(router, "https://ejemplo.com/un-solo-uso", { unSoloUso: true });
    const primera = await router.fetch(new Request(`http://t/x/${id}`));
    assertEquals(primera.status, 302);
    const segunda = await router.fetch(new Request(`http://t/x/${id}`));
    assertEquals(segunda.status, 410, "la segunda vez contesta 410");
    assertEquals((await segunda.text()).includes("usado"), true, "el 410 dice por qué");
  } finally {
    await close();
  }
});

Deno.test("cuturl: un enlace vencido o anulado → 410", async () => {
  const { router, cerrar: close } = await mount();
  try {
    const { id } = await create(router, "https://ejemplo.com/caducado", { expira: "2020-01-01T00:00:00.000Z" });
    const expired = await router.fetch(new Request(`http://t/x/${id}`));
    assertEquals(expired.status, 410, "un enlace vencido no redirige");
    const other = await create(router, "https://ejemplo.com/anulado");
    await router.fetch(new Request(`http://t/api/url/${other.id}/anular`, { method: "POST" }));
    const anulado = await router.fetch(new Request(`http://t/x/${other.id}`));
    assertEquals(anulado.status, 410, "un enlace anulado no redirige");
  } finally {
    await close();
  }
});

Deno.test("cuturl: cada visita suma al contador y la consulta JSON no consume", async () => {
  const { router, cerrar: close } = await mount();
  try {
    const { id } = await create(router, "https://ejemplo.com/contador", { unSoloUso: true });
    const query = await router.fetch(new Request(`http://t/api/url/${id}`));
    assertEquals(query.status, 200, "consultar el destino es JSON");
    const body = await query.json() as { id: string; destino: string; visitas: number };
    assertEquals([body.id, body.destino, body.visitas], [id, "https://ejemplo.com/contador", 0]);
    await router.fetch(new Request(`http://t/x/${id}`));
    const other = await router.fetch(new Request(`http://t/api/url/${id}`));
    const cuerpo2 = await other.json() as { visitas: number; estado: string };
    assertEquals(cuerpo2.visitas, 1, "la visita suma al contador");
    assertEquals(cuerpo2.estado, "usado", "consultar no consume el enlace (el GATEWAY sí)");
  } finally {
    await close();
  }
});

Deno.test("cuturl: no hay redirección abierta (el destino es el registrado)", async () => {
  const { router, cerrar: close } = await mount();
  try {
    const { id } = await create(router, "https://ejemplo.com/registrado");
    const conParameter = await router.fetch(new Request(`http://t/x/${id}?destino=https://atacante.example/robo`));
    assertEquals(conParameter.status, 302);
    assertEquals(conParameter.headers.get("location"), "https://ejemplo.com/registrado", "el destino es el de la tabla, no el del request");
    const conFragmento = await router.fetch(new Request(`http://t/x/${id}#https://atacante.example/robo`));
    assertEquals(conFragmento.headers.get("location"), "https://ejemplo.com/registrado");
  } finally {
    await close();
  }
});

Deno.test("cuturl: sólo se admiten destinos http(s)", async () => {
  const { router, cerrar: close } = await mount();
  try {
    for (const target of ["javascript:alert(1)", "data:text/html,<b>x</b>", "file:///etc/passwd"]) {
      const res = await router.fetch(new Request("http://t/api/url", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ destino: target }),
      }));
      assertEquals(res.status, 400, `el destino "${target}" no se admite`);
    }
  } finally {
    await close();
  }
});

Deno.test("cuturl: el prefijo /x/ está RESERVADO (otro plugin no lo pisa)", async () => {
  registry.secure(null);
  const db = sqliteDatabase();
  try {
    const cuturl = createServer(cuturlServer, { db, cfg: { basePublica: "https://miapp.com" } });
    const other = createServer({
      name: "otro",
      singular: "otro",
      plural: "otros",
      rootPaths: {
        gateway: {
          method: "GET",
          path: "x/otro",
          security: "public",
          handler: () => new Response("no"),
        },
      },
    } as unknown as ServerPluginDef, { db });
    let error = "";
    try {
      createRouter([], { basePath: "/api", plugins: [cuturl, other] });
    } catch (e) {
      error = e instanceof Error ? e.message : String(e);
    }
    assertNotEquals(error, "", "el router debe avisar de que el prefijo está reservado");
    assertEquals(error.includes("reservado"), true, `el aviso debe nombrar la reserva: ${error}`);
  } finally {
    registry.secure(null);
    await db.destroy();
  }
});

Deno.test("cuturl: el GATEWAY cuelga del ORIGEN (fuera del /api)", async () => {
  const { router, cerrar: close } = await mount();
  try {
    const { id } = await create(router, "https://ejemplo.com/origen");
    assert(router, "el router existe");
    const res = await router.fetch(new Request(`http://t/x/${id}`));
    assertEquals(res.status, 302);
  } finally {
    await close();
  }
});

Deno.test("cuturl: anular un enlace (y los de un origen menos el vigente)", async () => {
  const { router, cerrar: close } = await mount();
  try {
    const { id } = await create(router, "https://wompi.co/l/pago/1", { origin: "pago", idorigin: "p1", iempresa: "acme" });
    const anulado = await call(router, "POST", `url/${id}/anular`);
    assertEquals(anulado.status, 200);
    assertEquals((anulado.data as { estado: string }).estado, "anulado");
    const despues = await router.fetch(new Request(`http://t/x/${id}`));
    assertEquals(despues.status, 410, "un enlace anulado no redirige");
  } finally {
    await close();
  }
});

Deno.test("cuturl: anular todos los enlaces de un origen menos el vigente (evita pagos dobles)", async () => {
  const { router, cerrar: close } = await mount();
  try {
    const ids: string[] = [];
    for (let i = 0; i < 3; i++) {
      const creada = await create(router, `https://wompi.co/l/pago/${i}`, { origin: "pago", idorigin: "p1", iempresa: "acme" });
      ids.push(creada.id);
    }
    const r = await call(router, "POST", "urls/anular", { body: { origin: "pago", idorigin: "p1", conservar: ids[2], iempresa: "acme" } });
    assertEquals(r.status, 200);
    assertEquals((r.data as { anulados: string[] }).anulados.sort(), ids.slice(0, 2).sort(), "anula los anteriores y deja el vigente");
    const current = await router.fetch(new Request(`http://t/x/${ids[2]}`));
    assertEquals(current.status, 302, "el vigente sigue redirigiendo");
  } finally {
    await close();
  }
});

Deno.test("cuturl: el enlace caduca con el TTL pedido (15 minutos) y avisa de cuándo", async () => {
  const { router, cerrar: close } = await mount();
  try {
    const creada = await call(router, "POST", "url", { body: { destino: "https://miapp.com/entrar", tipo: "login", ttlMinutos: 15 } });
    assertEquals(creada.status, 200);
    const expires = (creada.data as { expira: string | null }).expira;
    assert(expires, "el enlace dice cuándo caduca");
    const minutes = (Date.parse(expires) - Date.now()) / 60000;
    assert(minutes > 14 && minutes <= 15, `caduca en 15 minutos (faltan ${minutes})`);
    const malo = await call(router, "POST", "url", { body: { destino: "https://miapp.com/entrar", ttlMinutos: 0 } });
    assertEquals(malo.status, 400);
  } finally {
    await close();
  }
});

Deno.test("cuturl: el listado se aísla por empresa", async () => {
  const { router, cerrar: close } = await mount();
  try {
    const c1 = await create(router, "https://x.com/1", { iempresa: "acme" });
    const c2 = await create(router, "https://x.com/2", { iempresa: "zeta" });
    const ofAcme = (await call(router, "GET", "urls?iempresa=acme")).data as { id: string }[];
    const ofZeta = (await call(router, "GET", "urls?iempresa=zeta")).data as { id: string }[];
    assert(ofAcme.some((u) => u.id === c1.id), "acme ve su enlace");
    assert(!ofAcme.some((u) => u.id === c2.id), "acme no ve el de zeta");
    assert(ofZeta.some((u) => u.id === c2.id), "zeta ve su enlace");
  } finally {
    await close();
  }
});

Deno.test("cuturl: el cliente crea el enlace, consulta el destino y arma la URL del GATEWAY", async () => {
  const { router, cerrar: close } = await mount("https://miapp.com");
  const api = Deno.serve({ port: 0, onListen: () => {} }, router.fetch);
  try {
    const puerto = (api.addr as Deno.NetAddr).port;
    const urls = createClient(cuturlPlugin, { baseUrl: `http://127.0.0.1:${puerto}/api`, cfg: { basePublica: "https://miapp.com" } });
    const creada = await urls["crear"]({ destino: "https://wompi.co/l/pago/1", tipo: "pago" });
    assertEquals(creada.id, "1", "el alta devuelve el id en base 36");
    assertEquals(creada.url, "https://miapp.com/x/1", "y la URL del GATEWAY");
    assertEquals(urls["enlace"](creada.id), "https://miapp.com/x/1", "el cliente arma el enlace corto");
    const query = await urls["resolver"](creada.id);
    assertEquals(query.destino, "https://wompi.co/l/pago/1", "la consulta en JSON da el destino");
    assertEquals(query.estado, "activo");
  } finally {
    await api.shutdown();
    await close();
  }
});
