/**
 * Tiquetes (tks) como MAQUINA DE ESTADOS GENERICA: los flujos que declara la app (los pasos, en orden), el paso en el
 * que esta cada tiquete, las transiciones validadas contra el flujo, el SLA por paso, la asignacion al entrar en un
 * paso y el historial (transicion, actor, fecha, nota y adjuntos).
 *
 * Dos flujos distintos: `DELIVERY` (inicio → preparando → llevando → entregando → fin) y `RECLAMACION` (recibido →
 * revision → resuelto, con saltos declarados).
 */
import { assert, assertEquals } from "@std/assert";
import { registry } from "@Jeff-Aporta/DER/src/01-objects/registry.ts";
import { createRouter, createServer } from "@Jeff-Aporta/DER/src/02-controllers/server/index.ts";
import { sqliteDatabase } from "@Jeff-Aporta/DER/src/02-controllers/server/sqlite.ts";
import { tksServer } from "@Jeff-Aporta/DER/src/03-plugins/05-operations-and-payments/ops-tks/index.ts";
import type { EventTk, FlujoRow, Tk, ExpiredTk } from "@Jeff-Aporta/DER/src/03-plugins/05-operations-and-payments/ops-tks/index.ts";
import { call } from "@Jeff-Aporta/DER/tests/_util.ts";

/** Sesión sin JWT: la cabecera `x-usuario` dice quién es. */
function sessionOf(req: Request): { id: string; claims: Record<string, unknown> } | null {
  const usuario = req.headers.get("x-usuario");
  if (!usuario) return null;
  return { id: usuario, claims: { roles: [], grupos: [] } };
}

/** API con el plugin de tiquetes sobre SQLite en memoria. */
async function mount() {
  registry.secure(null);
  const db = sqliteDatabase();
  const tks = createServer(tksServer, { db, cfg: {} });
  const router = createRouter([], { basePath: "/api", plugins: [tks] });
  registry.secure({ extract: sessionOf });
  await router.seed();
  const close = async () => {
    registry.secure(null);
    await db.destroy();
  };
  return { router, cerrar: close };
}

const like = (usuario: string) => ({ "x-usuario": usuario });

/** El flujo de un delivery: inicio, preparando, llevando, entregando y fin (con SLA y asignacion). */
const DELIVERY = {
  nombre: "Delivery",
  pasos: [
    { clave: "INICIO", etiqueta: "Pedido recibido" },
    { clave: "PREPARANDO", etiqueta: "Preparando el pedido", slaMin: 30, asignacion: "cocina" },
    { clave: "LLEVANDO", etiqueta: "En camino", slaMin: 60 },
    { clave: "ENTREGANDO", etiqueta: "Entregado" },
    { clave: "FIN", etiqueta: "Cerrado" },
  ],
};

/** Otro flujo, distinto: una reclamacion (con los saltos declarados). */
const RECLAMACION = {
  nombre: "Reclamacion",
  pasos: [
    { clave: "RECIBIDO", etiqueta: "Reclamacion recibida" },
    { clave: "REVISION", etiqueta: "En revision", slaMin: 120, asignacion: "soporte" },
    { clave: "RESUELTO", etiqueta: "Resuelta", final: true },
  ],
};

Deno.test("tks-flujos: la app declara sus flujos (los pasos, en orden) y el tiquete entra en el primero", async () => {
  const { router, cerrar: close } = await mount();
  try {
    const d = await call(router, "PUT", "tks/s/flujos/DELIVERY", { body: DELIVERY, headers: like("ana") });
    assertEquals(d.status, 200, JSON.stringify(d.data));
    assertEquals((d.data as FlujoRow).flujo, "DELIVERY");
    assertEquals((d.data as FlujoRow).pasos?.length, 5);

    const signup = await call(router, "POST", "tk", { body: { titulo: "Pedido 42", flujo: "delivery" }, headers: like("ana") });
    assertEquals(signup.status, 201, JSON.stringify(signup.data));
    const tk = signup.data as Tk;
    assertEquals(tk.flujo, "DELIVERY", "el flujo se normaliza");
    assertEquals(tk.paso, "INICIO", "el tiquete entra en el primer paso del flujo");
    assertEquals(tk.estado, "INICIO", "el estado del tablero es el paso del flujo");

    const fluidos = await call(router, "GET", "tks/s/flujos", { headers: like("ana") });
    assertEquals(((fluidos.data as FlujoRow[]).map((f) => f.flujo)), ["DELIVERY"]);
  } finally {
    await close();
  }
});

Deno.test("tks-flujos: la transicion la valida el flujo (no se salta un paso) y deja el historial con actor, nota y adjuntos", async () => {
  const { router, cerrar: close } = await mount();
  try {
    await call(router, "PUT", "tks/s/flujos/DELIVERY", { body: DELIVERY, headers: like("ana") });
    const signup = await call(router, "POST", "tk", { body: { titulo: "Pedido 42", flujo: "DELIVERY" }, headers: like("ana") });
    const id = (signup.data as Tk).id;

    const salto = await call(router, "POST", `tk/${id}/transicion`, { body: { paso: "LLEVANDO" }, headers: like("ana") });
    assertEquals(salto.status, 400, "no se puede saltar de INICIO a LLEVANDO");
    const antes = await call(router, "GET", `tk/${id}`, { headers: like("ana") });
    assertEquals((antes.data as Tk).paso, "INICIO", "el tiquete sigue en su paso");

    const ok = await call(router, "POST", `tk/${id}/transicion`, { body: { paso: "PREPARANDO", comentario: "Ya estamos", adjuntos: ["archivo-1"] }, headers: like("beto") });
    assertEquals(ok.status, 200, JSON.stringify(ok.data));
    assertEquals((ok.data as Tk).paso, "PREPARANDO");
    assertEquals((ok.data as Tk).estado, "PREPARANDO");
    assertEquals((ok.data as Tk).iusuarioAsignado, "cocina", "el paso asigna a quien lo tiene");
    assert((ok.data as Tk).fhsla, "el paso con SLA fija cuando vence");

    const hist = await call(router, "GET", `tk/${id}/historial`, { headers: like("ana") });
    const events = (hist.data as { eventos: EventTk[] }).eventos;
    const transition = events.find((e) => e.clase === "estado");
    assert(transition, "la transicion queda en el historial");
    assertEquals(transition?.estadoAnterior, "INICIO");
    assertEquals(transition?.estado, "PREPARANDO");
    assertEquals(transition?.iusuario, "beto", "quien transiciona queda anotado");
    assertEquals(transition?.texto, "Ya estamos");
    assertEquals(transition?.adjuntos, ["archivo-1"]);
    assert(transition?.fhcre, "el evento lleva su fecha");
  } finally {
    await close();
  }
});

Deno.test("tks-flujos: el SLA del paso vence y el tiquete aparece entre los vencidos", async () => {
  const { router, cerrar: close } = await mount();
  try {
    await call(router, "PUT", "tks/s/flujos/RECLAMACION", { body: RECLAMACION, headers: like("ana") });
    const signup = await call(router, "POST", "tk", { body: { titulo: "Pedido sin llegar", flujo: "RECLAMACION" }, headers: like("ana") });
    const id = (signup.data as Tk).id;
    const salto = await call(router, "POST", `tk/${id}/transicion`, { body: { paso: "REVISION" }, headers: like("ana") });
    assertEquals(salto.status, 200, JSON.stringify(salto.data));
    assertEquals((salto.data as Tk).iusuarioAsignado, "soporte");

    const ninguno = await call(router, "GET", "tks/s/vencidos", { headers: like("ana") });
    assertEquals(((ninguno.data as ExpiredTk[]).length), 0, "todavia no vence");

    const vencido = await call(router, "PUT", `tk/${id}`, { body: { fhsla: new Date(Date.now() - 3600_000).toISOString() }, headers: like("ana") });
    assertEquals(vencido.status, 200, JSON.stringify(vencido.data));
    const list = await call(router, "GET", "tks/s/vencidos", { headers: like("ana") });
    const vencidos = list.data as ExpiredTk[];
    assertEquals(vencidos.length, 1, "el tiquete vencido aparece");
    assertEquals(vencidos[0]?.paso, "REVISION");
    assertEquals(vencidos[0]?.flujo, "RECLAMACION");
  } finally {
    await close();
  }
});

Deno.test("tks-flujos: el fin del flujo cierra el tiquete y no admite mas transiciones", async () => {
  const { router, cerrar: close } = await mount();
  try {
    await call(router, "PUT", "tks/s/flujos/RECLAMACION", { body: RECLAMACION, headers: like("ana") });
    const signup = await call(router, "POST", "tk", { body: { titulo: "Reclamacion 7", flujo: "RECLAMACION" }, headers: like("ana") });
    const id = (signup.data as Tk).id;
    await call(router, "POST", `tk/${id}/transicion`, { body: { paso: "REVISION" }, headers: like("ana") });
    const end = await call(router, "POST", `tk/${id}/transicion`, { body: { paso: "RESUELTO" }, headers: like("ana") });
    assertEquals(end.status, 200, JSON.stringify(end.data));
    assertEquals((end.data as Tk).bfinalizado, true, "el paso final cierra el tiquete");
    const despues = await call(router, "POST", `tk/${id}/transicion`, { body: { paso: "RECIBIDO" }, headers: like("ana") });
    assertEquals(despues.status, 400, "un tiquete en el fin no se mueve");
  } finally {
    await close();
  }
});

Deno.test("tks-flujos: los flujos se declaran tambien en la configuracion del plugin", async () => {
  registry.secure(null);
  const db = sqliteDatabase();
  try {
    const tks = createServer(tksServer, {
      db,
      cfg: { flujos: [{ iempresa: "*", flujo: "DELIVERY", ...DELIVERY }] },
    });
    const router = createRouter([], { basePath: "/api", plugins: [tks] });
    registry.secure({ extract: sessionOf });
    await router.seed();
    const fluidos = await call(router, "GET", "tks/s/flujos", { headers: like("ana") });
    assertEquals(((fluidos.data as FlujoRow[]).map((f) => f.flujo)), ["DELIVERY"]);
    const signup = await call(router, "POST", "tk", { body: { titulo: "Pedido 9", flujo: "DELIVERY" }, headers: like("ana") });
    assertEquals((signup.data as Tk).paso, "INICIO");
  } finally {
    registry.secure(null);
    await db.destroy();
  }
});
