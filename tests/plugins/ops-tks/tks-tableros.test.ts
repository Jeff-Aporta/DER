/**
 * Tiquetes (tks) como TABLERO por negocio: los flujos con sus columnas, condiciones, roles y acciones repetibles; el
 * tablero que los junta (con las columnas unidas y lo que puede hacer la sesion con cada tarjeta); el REGISTRO de
 * controllers (las piezas de DER y las que añade la app); y el CONFLICTO cuando dos personas mueven el mismo tiquete
 * a la vez (gana una y la otra recibe 409 con el estado de ahora).
 *
 * Dos negocios distintos, el MISMO código: `COCINA` (un pedido que se prepara) y `LIMPIEZA` (una habitacion que se
 * limpia). Los dos estan definidos solo como JSON.
 */
import { assert, assertEquals } from "@std/assert";
import { z } from "zod";
import { registry } from "@Jeff-Aporta/DER/src/01-objects/registry.ts";
import { createRouter, createServer } from "@Jeff-Aporta/DER/src/02-controllers/server/index.ts";
import { sqliteDatabase } from "@Jeff-Aporta/DER/src/02-controllers/server/sqlite.ts";
import { tksServer } from "@Jeff-Aporta/DER/src/03-plugins/05-operacion-y-pagos/ops-tks/index.ts";
import type { ControladorTiquete, FilaTablero, Tk, VistaTablero } from "@Jeff-Aporta/DER/src/03-plugins/05-operacion-y-pagos/ops-tks/index.ts";
import { call } from "@Jeff-Aporta/DER/tests/_util.ts";

/** Sesión sin JWT: la cabecera `x-usuario` dice quién es y `x-roles` con qué roles entra. */
function sesionDe(req: Request): { id: string; claims: Record<string, unknown> } | null {
  const usuario = req.headers.get("x-usuario");
  if (!usuario) return null;
  const roles = (req.headers.get("x-roles") ?? "").split(",").map((r) => r.trim()).filter(Boolean);
  return { id: usuario, claims: { roles, grupos: [] } };
}

/** API con el plugin de tiquetes sobre SQLite en memoria (los servicios son los que declara la app). */
async function montar(servicios: Record<string, unknown> = {}) {
  registry.secure(null);
  const db = sqliteDatabase();
  const tks = createServer(tksServer, { db, cfg: {}, services: servicios });
  const router = createRouter([], { basePath: "/api", plugins: [tks] });
  registry.secure({ extract: sesionDe });
  await router.seed();
  const cerrar = async () => {
    registry.secure(null);
    await db.destroy();
  };
  return { router, cerrar };
}

/** La cabecera de una sesion (usuario y roles). */
const como = (usuario: string, roles: string[] = []) => ({ "x-usuario": usuario, "x-roles": roles.join(",") });

/** El flujo de una cocina: por preparar, preparando y listo (con su icono, su tono, sus roles y sus acciones). */
const COCINA = {
  nombre: "Cocina",
  pasos: [
    {
      clave: "POR_PREPARAR",
      etiqueta: "Por preparar",
      icono: "mdi:pot-steam",
      tono: "neutral",
      slaMin: "estimado",
      mueven: ["cocinero"],
      ven: ["cocinero", "caja"],
      acciones: [{ clave: "empezar", etiqueta: "Empezar", icono: "mdi:play", cuando: "boton", controller: "tiquete.mover", datos: { paso: "PREPARANDO" }, roles: ["cocinero"] }],
    },
    {
      clave: "PREPARANDO",
      etiqueta: "Preparando",
      icono: "mdi:fire",
      tono: "warning",
      slaMin: 20,
      mueven: ["cocinero"],
      requiere: ["items"],
      acciones: [{ clave: "listo", etiqueta: "Listo", cuando: "boton", controller: "tiquete.mover", datos: { paso: "LISTO" }, roles: ["cocinero"] }],
    },
    { clave: "LISTO", etiqueta: "Listo", icono: "mdi:bell", tono: "success", final: true },
  ],
};

/** El flujo de una limpieza de habitaciones: pendiente, en limpieza y revisada (otro negocio, el mismo codigo). */
const LIMPIEZA = {
  nombre: "Limpieza de habitaciones",
  pasos: [
    { clave: "PENDIENTE", etiqueta: "Pendiente", icono: "mdi:broom", tono: "neutral", acciones: [{ clave: "empezar", etiqueta: "Empezar", cuando: "boton", controller: "tiquete.mover", datos: { paso: "EN_LIMPIEZA" } }] },
    { clave: "EN_LIMPIEZA", etiqueta: "En limpieza", icono: "mdi:spray", tono: "info", acciones: [{ clave: "revisada", etiqueta: "Revisada", cuando: "boton", controller: "tiquete.mover", datos: { paso: "REVISADA" } }] },
    { clave: "REVISADA", etiqueta: "Revisada", icono: "mdi:check", tono: "success", final: true },
  ],
};

Deno.test("tks-tableros: el mismo código mueve un flujo de cocina y uno de limpieza, definidos solo como JSON", async () => {
  const { router, cerrar } = await montar();
  try {
    const cocina = await call(router, "PUT", "tks/s/flujos/COCINA", { body: COCINA, headers: como("ana") });
    assertEquals(cocina.status, 200, JSON.stringify(cocina.data));
    const limpieza = await call(router, "PUT", "tks/s/flujos/LIMPIEZA", { body: LIMPIEZA, headers: como("ana") });
    assertEquals(limpieza.status, 200, JSON.stringify(limpieza.data));

    const pedido = await call(router, "POST", "tk", { body: { titulo: "Pedido 42", flujo: "COCINA", datos: { estimado_min: 25 }, jtodo: [{ hecho: true, contenido: "Hamburguesa", jedit: null }] }, headers: como("ana") });
    assertEquals(pedido.status, 201, JSON.stringify(pedido.data));
    const habitacion = await call(router, "POST", "tk", { body: { titulo: "Habitacion 7", flujo: "LIMPIEZA" }, headers: como("ana") });
    assertEquals(habitacion.status, 201, JSON.stringify(habitacion.data));

    // el mismo camino (una transicion) para los dos negocios
    const saltaCocina = await call(router, "POST", `tk/${(pedido.data as Tk).id}/transicion`, { body: { paso: "PREPARANDO" }, headers: como("ana") });
    assertEquals(saltaCocina.status, 200, JSON.stringify(saltaCocina.data));
    assertEquals((saltaCocina.data as Tk).paso, "PREPARANDO");
    const saltaLimpieza = await call(router, "POST", `tk/${(habitacion.data as Tk).id}/transicion`, { body: { paso: "EN_LIMPIEZA" }, headers: como("ana") });
    assertEquals(saltaLimpieza.status, 200, JSON.stringify(saltaLimpieza.data));
    assertEquals((saltaLimpieza.data as Tk).paso, "EN_LIMPIEZA");

    // el SLA estimado sale del tiquete (los minutos que calculo la app)
    assert((saltaCocina.data as Tk).fhsla, "el paso con SLA estimado fija la fecha de vencimiento");

    // y hasta el final de cada flujo
    const finCocina = await call(router, "POST", `tk/${(pedido.data as Tk).id}/transicion`, { body: { paso: "LISTO" }, headers: como("ana") });
    assertEquals(finCocina.status, 200, JSON.stringify(finCocina.data));
    assertEquals((finCocina.data as Tk).bfinalizado, true);
    const finLimpieza = await call(router, "POST", `tk/${(habitacion.data as Tk).id}/transicion`, { body: { paso: "REVISADA" }, headers: como("ana") });
    assertEquals(finLimpieza.status, 200, JSON.stringify(finLimpieza.data));
    assertEquals((finLimpieza.data as Tk).bfinalizado, true);
  } finally {
    await cerrar();
  }
});

Deno.test("tks-tableros: el tablero junta las columnas de sus flujos, filtra los tiquetes y dice qué puede hacer la sesión", async () => {
  const { router, cerrar } = await montar();
  try {
    await call(router, "PUT", "tks/s/flujos/COCINA", { body: COCINA, headers: como("ana") });
    await call(router, "PUT", "tks/s/flujos/LIMPIEZA", { body: LIMPIEZA, headers: como("ana") });
    const tablero = await call(router, "PUT", "tks/s/tableros/COCINA", {
      body: { nombre: "Cocina y entregas", icono: "mdi:chef-hat", flujos: ["COCINA", "LIMPIEZA"], tarjeta: { titulo: "titulo", subtitulo: "subtitulo", datos: ["mesa"], items: true, pago: true, reloj: true } },
      headers: como("ana"),
    });
    assertEquals(tablero.status, 200, JSON.stringify(tablero.data));
    assertEquals((tablero.data as FilaTablero).tablero, "COCINA");

    const alta = await call(router, "POST", "tk", { body: { titulo: "Pedido 42", flujo: "COCINA" }, headers: como("cocina", ["cocinero"]) });
    const id = (alta.data as Tk).id;

    const lista = await call(router, "GET", "tks/s/tableros", { headers: como("ana") });
    assertEquals(((lista.data as FilaTablero[]).map((t) => t.tablero)), ["COCINA"]);

    const vista = await call(router, "GET", "tks/s/tablero/COCINA", { headers: como("cocina", ["cocinero"]) });
    assertEquals(vista.status, 200, JSON.stringify(vista.data));
    const columnas = (vista.data as VistaTablero).columnas;
    assertEquals(columnas.map((c) => c.clave), ["POR_PREPARAR", "PREPARANDO", "LISTO", "PENDIENTE", "EN_LIMPIEZA", "REVISADA"]);
    const primera = columnas[0];
    assertEquals(primera?.icono, "mdi:pot-steam", "la columna trae el icono que declara el paso");
    assertEquals(primera?.tono, "neutral");
    assertEquals(primera?.slaMin, "estimado");
    assertEquals(primera?.mueven, ["cocinero"]);
    assertEquals(primera?.flujos, ["COCINA"]);

    const tarjetas = (vista.data as VistaTablero).tarjetas;
    assertEquals(tarjetas.length, 1, "el tiquete que creo la sesion esta en el tablero");
    assertEquals(tarjetas[0]?.id, id);
    assertEquals(tarjetas[0]?.puede.mover, true, "el rol que puede mover la columna puede mover el tiquete");
    assertEquals(tarjetas[0]?.acciones.map((a) => a.clave), ["empezar"], "la tarjeta trae las acciones de su columna");

    // un rol que no puede ver la columna no la ve (ni al tiquete que esta en ella)
    const otra = await call(router, "GET", "tks/s/tablero/COCINA", { headers: como("repartidor", ["repartidor"]) });
    assertEquals((otra.data as VistaTablero).columnas.map((c) => c.clave), ["PREPARANDO", "LISTO", "PENDIENTE", "EN_LIMPIEZA", "REVISADA"], "solo ve las columnas sin `ven`");
    assertEquals((otra.data as VistaTablero).tarjetas.length, 0, "y no ve los tiquetes de las columnas que no puede ver");
  } finally {
    await cerrar();
  }
});

Deno.test("tks-tableros: un controller que no existe se rechaza al guardar el flujo", async () => {
  const { router, cerrar } = await montar();
  try {
    const malo = await call(router, "PUT", "tks/s/flujos/COCINA", {
      body: { nombre: "Cocina", pasos: [{ clave: "A", etiqueta: "A", acciones: [{ clave: "x", etiqueta: "X", controller: "tiquete.inventado" }] }, { clave: "B", etiqueta: "B", final: true }] },
      headers: como("ana"),
    });
    assertEquals(malo.status, 400, JSON.stringify(malo.data));
    assert((String((malo.data as { error?: string }).error ?? "")).includes("tiquete.inventado"), "el error nombra el controller que no existe");
  } finally {
    await cerrar();
  }
});

Deno.test("tks-tableros: las acciones de entrar y de salir corren una vez por transición y, si una falla, el paso no cambia", async () => {
  const llamadas: string[] = [];
  const falla = { valor: false };
  const propio: ControladorTiquete = {
    clave: "tiquete.prueba",
    descripcion: "Una pieza de la app: cuenta las llamadas y puede fallar.",
    esquema: z.strictObject({ motivo: z.string().optional() }),
    ejecutar: (e) => {
      llamadas.push(String(e.datos["motivo"] ?? ""));
      if (falla.valor) return Promise.reject(new Error("la app no pudo"));
      return Promise.resolve(e.tk);
    },
  };
  const { router, cerrar } = await montar({ controladores: [propio] });
  try {
    const flujo = {
      nombre: "Con acciones",
      pasos: [
        {
          clave: "UNO",
          etiqueta: "Uno",
          siguientes: ["DOS"],
          acciones: [
            { clave: "salir", etiqueta: "Salir", cuando: "salir", controller: "tiquete.prueba", datos: { motivo: "salir" } },
            { clave: "entrar", etiqueta: "Entrar", cuando: "entrar", controller: "tiquete.prueba", datos: { motivo: "entrar" } },
          ],
        },
        { clave: "DOS", etiqueta: "Dos", siguientes: ["UNO"], acciones: [{ clave: "entrar", etiqueta: "Entrar", cuando: "entrar", controller: "tiquete.prueba", datos: { motivo: "entrar" } }] },
        { clave: "TRES", etiqueta: "Tres", final: true },
      ],
    };
    await call(router, "PUT", "tks/s/flujos/ACCIONES", { body: flujo, headers: como("ana") });
    const alta = await call(router, "POST", "tk", { body: { titulo: "Con acciones", flujo: "ACCIONES" }, headers: como("ana") });
    const id = (alta.data as Tk).id;

    const salto = await call(router, "POST", `tk/${id}/transicion`, { body: { paso: "DOS" }, headers: como("ana") });
    assertEquals(salto.status, 200, JSON.stringify(salto.data));
    assertEquals(llamadas, ["salir", "entrar"], "cada accion corrio una vez en la transicion");

    // una accion que falla: el paso NO cambia y el error dice cual fue
    falla.valor = true;
    const otra = await call(router, "POST", `tk/${id}/transicion`, { body: { paso: "UNO" }, headers: como("ana") });
    assertEquals(otra.status, 400, JSON.stringify(otra.data));
    assert((String((otra.data as { error?: string }).error ?? "")).includes("entrar"), "el error dice que accion fallo");
    const sigue = await call(router, "GET", `tk/${id}`, { headers: como("ana") });
    assertEquals((sigue.data as Tk).paso, "DOS", "el tiquete se queda en el paso que estaba");
  } finally {
    await cerrar();
  }
});

Deno.test("tks-tableros: las condiciones del paso se comprueban y las que no son del tiquete las responde la app", async () => {
  const preguntas: string[] = [];
  const serviciosDe = { condiciones: (condicion: string) => { preguntas.push(condicion); return { ok: condicion !== "pago" }; } };
  const { router, cerrar } = await montar(serviciosDe);
  try {
    const flujo = {
      nombre: "Con condiciones",
      pasos: [
        { clave: "UNO", etiqueta: "Uno", requiere: ["items", "pago"] },
        { clave: "DOS", etiqueta: "Dos", final: true },
      ],
    };
    await call(router, "PUT", "tks/s/flujos/CONDICIONES", { body: flujo, headers: como("ana") });
    const alta = await call(router, "POST", "tk", { body: { titulo: "Con condiciones", flujo: "CONDICIONES" }, headers: como("ana") });
    const id = (alta.data as Tk).id;

    const sinItems = await call(router, "POST", `tk/${id}/transicion`, { body: { paso: "DOS" }, headers: como("ana") });
    assertEquals(sinItems.status, 400, JSON.stringify(sinItems.data));
    assert((String((sinItems.data as { error?: string }).error ?? "")).includes("items"), "faltan los items");

    await call(router, "PUT", `tk/${id}`, { body: { jtodo: [{ hecho: true, contenido: "Hamburguesa", jedit: null }] }, headers: como("ana") });
    const sinPago = await call(router, "POST", `tk/${id}/transicion`, { body: { paso: "DOS" }, headers: como("ana") });
    assertEquals(sinPago.status, 400, JSON.stringify(sinPago.data));
    assert(preguntas.includes("pago"), "la app responde por la condicion que no es del tiquete");

    const sigue = await call(router, "GET", `tk/${id}`, { headers: como("ana") });
    assertEquals((sigue.data as Tk).paso, "UNO", "sin la condicion cumplida el tiquete no se mueve");
  } finally {
    await cerrar();
  }
});

Deno.test("tks-tableros: cincuenta movimientos a la vez sobre un tiquete dan una transición y cuarenta y nueve rechazos limpios", async () => {
  const { router, cerrar } = await montar();
  try {
    await call(router, "PUT", "tks/s/flujos/COCINA", { body: COCINA, headers: como("ana") });
    const alta = await call(router, "POST", "tk", { body: { titulo: "Pedido 42", flujo: "COCINA" }, headers: como("ana") });
    const tk = alta.data as Tk;

    const peticiones = Array.from({ length: 50 }, () => call(router, "POST", `tk/${tk.id}/transicion`, { body: { paso: "PREPARANDO", revision: tk.nrevision }, headers: como("cocina", ["cocinero"]) }));
    const rs = await Promise.all(peticiones);
    const ok = rs.filter((r) => r.status === 200);
    const conflictos = rs.filter((r) => r.status === 409);
    assertEquals(ok.length, 1, "una sola transicion se ejecuta");
    assertEquals(conflictos.length, 49, "las otras cuarenta y nueve reciben 409");
    for (const r of conflictos) {
      const cuerpo = r.data as { error?: string; estado?: string; paso?: string; revision?: number };
      assert(cuerpo?.error, "el conflicto dice que paso");
      assert(cuerpo?.paso, "el conflicto trae el estado del tiquete");
      assert(cuerpo?.revision, "el conflicto trae la revision del tiquete");
    }

    const despues = await call(router, "GET", `tk/${tk.id}`, { headers: como("ana") });
    assertEquals((despues.data as Tk).paso, "PREPARANDO", "el tiquete quedo en el paso al que se movio");
  } finally {
    await cerrar();
  }
});

Deno.test("tks-tableros: quien mueve con la revisión vieja recibe 409 con el estado de ahora", async () => {
  const { router, cerrar } = await montar();
  try {
    await call(router, "PUT", "tks/s/flujos/COCINA", { body: COCINA, headers: como("ana") });
    const alta = await call(router, "POST", "tk", { body: { titulo: "Pedido 42", flujo: "COCINA" }, headers: como("ana") });
    const tk = alta.data as Tk;

    const uno = await call(router, "POST", `tk/${tk.id}/transicion`, { body: { paso: "PREPARANDO", revision: tk.nrevision }, headers: como("cocina", ["cocinero"]) });
    assertEquals(uno.status, 200, JSON.stringify(uno.data));

    // la otra persona llega con la revision vieja: 409 con el estado de ahora
    const otro = await call(router, "POST", `tk/${tk.id}/transicion`, { body: { paso: "PREPARANDO", revision: tk.nrevision }, headers: como("cocina", ["cocinero"]) });
    assertEquals(otro.status, 409, JSON.stringify(otro.data));
    const cuerpo = otro.data as { error?: string; estado?: string; paso?: string; revision?: number };
    assertEquals(cuerpo.paso, "PREPARANDO", "el 409 trae el estado de ahora");
    assertEquals(cuerpo.estado, "PREPARANDO");
    assert((cuerpo.revision ?? 0) > tk.nrevision, "el 409 trae la revision de ahora");
  } finally {
    await cerrar();
  }
});

Deno.test("tks-tableros: las piezas de boton del registro mueven, marcan items, comentan y cancelan", async () => {
  const { router, cerrar } = await montar();
  try {
    const flujo = {
      nombre: "Con piezas",
      pasos: [
        { clave: "UNO", etiqueta: "Uno", acciones: [{ clave: "avanzar", etiqueta: "Avanzar", cuando: "boton", controller: "tiquete.mover", datos: { paso: "DOS" } }, { clave: "comentar", etiqueta: "Comentar", cuando: "boton", controller: "tiquete.comentar" }, { clave: "cancelar", etiqueta: "Cancelar", cuando: "boton", controller: "tiquete.cancelar" }] },
        { clave: "DOS", etiqueta: "Dos", final: true },
      ],
    };
    await call(router, "PUT", "tks/s/flujos/PIEZAS", { body: flujo, headers: como("ana") });
    const alta = await call(router, "POST", "tk", { body: { titulo: "Con piezas", flujo: "PIEZAS", jtodo: [{ hecho: false, contenido: "Hamburguesa", jedit: null }] }, headers: como("ana") });
    const id = (alta.data as Tk).id;

    const comenta = await call(router, "POST", `tk/${id}/accion`, { body: { clave: "comentar", datos: { texto: "Va en camino" } }, headers: como("ana") });
    assertEquals(comenta.status, 200, JSON.stringify(comenta.data));
    const historial = await call(router, "GET", `tk/${id}/historial`, { headers: como("ana") });
    assert((JSON.stringify(historial.data)).includes("Va en camino"), "la nota queda en el historial");

    const cancela = await call(router, "POST", `tk/${id}/accion`, { body: { clave: "cancelar", datos: { motivo: "El cliente se fue" } }, headers: como("ana") });
    assertEquals(cancela.status, 200, JSON.stringify(cancela.data));
    assertEquals((cancela.data as Tk).estado, "CANCELADO", "la pieza «tiquete.cancelar» cancelo el tiquete");
    assertEquals((cancela.data as Tk).bfinalizado, true);

    // la pieza «tiquete.mover» mueve el tiquete (en otro tiquete, que el cancelado ya no se mueve)
    const otro = await call(router, "POST", "tk", { body: { titulo: "Otro", flujo: "PIEZAS" }, headers: como("ana") });
    const avanza = await call(router, "POST", `tk/${(otro.data as Tk).id}/accion`, { body: { clave: "avanzar" }, headers: como("ana") });
    assertEquals(avanza.status, 200, JSON.stringify(avanza.data));
    assertEquals((avanza.data as Tk).paso, "DOS", "la pieza «tiquete.mover» movio el tiquete");
  } finally {
    await cerrar();
  }
});

Deno.test("tks-tableros: un flujo guardado sin las columnas nuevas sigue valiendo (no hay que migrarlo)", async () => {
  const { router, cerrar } = await montar();
  try {
    const viejo = { nombre: "Viejo", pasos: [{ clave: "INICIO", etiqueta: "Inicio" }, { clave: "FIN", etiqueta: "Fin", final: true }] };
    const definir = await call(router, "PUT", "tks/s/flujos/VIEJO", { body: viejo, headers: como("ana") });
    assertEquals(definir.status, 200, JSON.stringify(definir.data));
    const alta = await call(router, "POST", "tk", { body: { titulo: "Viejo", flujo: "VIEJO" }, headers: como("ana") });
    const salto = await call(router, "POST", `tk/${(alta.data as Tk).id}/transicion`, { body: { paso: "FIN" }, headers: como("ana") });
    assertEquals(salto.status, 200, JSON.stringify(salto.data));
    assertEquals((salto.data as Tk).paso, "FIN");
  } finally {
    await cerrar();
  }
});
