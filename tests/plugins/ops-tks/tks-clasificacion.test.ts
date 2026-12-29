/**
 * Clasificación de reportes de ops-tks: un reporte del cliente es algo que resuelve una persona (tiquete) o un fallo del
 * sistema (error), y el mismo texto da siempre el mismo veredicto con su motivo y las señales que lo explican.
 * Se pide por la ruta `POST tks/s/clasificar` sin crear nada: se comprueba lo que responde, no cómo está escrito.
 */
import { assertEquals } from "@std/assert";
import { registry } from "@Jeff-Aporta/DER/src/01-objects/registry.ts";
import { createRouter, createServer } from "@Jeff-Aporta/DER/src/02-controllers/server/index.ts";
import { sqliteDatabase } from "@Jeff-Aporta/DER/src/02-controllers/server/sqlite.ts";
import { tksServer } from "@Jeff-Aporta/DER/src/03-plugins/05-operacion-y-pagos/ops-tks/index.ts";
import { call } from "@Jeff-Aporta/DER/tests/_util.ts";

type Veredicto = { destino: string; motivo: string; senales: string[]; reglas: string[]; tk: unknown; ierror: unknown };

/** Sesión sin JWT: la cabecera `x-usuario` dice quién es. */
function sesionDe(req: Request): { id: string; claims: Record<string, unknown> } | null {
  const usuario = req.headers.get("x-usuario");
  return usuario ? { id: usuario, claims: { roles: [], grupos: [] } } : null;
}

const MOTIVO = {
  http: (n: number) => `La telemetria trae HTTP ${n}: es un fallo del sistema.`,
  traza: "La telemetria trae una traza de error: es un fallo del sistema.",
  sistema: "Fallo tecnico sobre un componente del sistema: va a la cola de errores.",
  negocioFalla: "Fallo sobre un pedido, entrega o reserva: lo resuelve un humano.",
  negocio: "Peticion de negocio: la atiende un humano con un tiquete.",
  peticion: "Peticion de atencion humana: se abre un tiquete.",
  dudoso: "El reporte no alcanza a probar un fallo del sistema: un humano lo revisa.",
  nada: "Sin senales de fallo del sistema: se abre un tiquete para atencion humana.",
};

type Caso = { texto: string; contexto?: Record<string, unknown>; destino: string; motivo: string; senales: string[] };

const CASOS: Caso[] = [
  { texto: "Quiero reservar una mesa para cuatro personas el sábado", destino: "tiquete", motivo: MOTIVO.negocio, senales: ["reservar", "mesa"] },
  { texto: "   El   PEDIDO   no llegó,   el domicilio se demoró  ", destino: "tiquete", motivo: MOTIVO.negocio, senales: ["pedido", "domicilio"] },
  { texto: "La página no carga y se queda en blanco", destino: "error", motivo: MOTIVO.sistema, senales: ["no carga", "se queda en blanco", "pagina"] },
  { texto: "El login no funciona desde ayer", destino: "error", motivo: MOTIVO.sistema, senales: ["no funciona", "login"] },
  { texto: "Necesito información sobre los precios", destino: "tiquete", motivo: MOTIVO.peticion, senales: ["necesito", "informacion", "precios"] },
  { texto: "Hay un error raro", destino: "tiquete", motivo: MOTIVO.dudoso, senales: ["error"] },
  { texto: "Buenas tardes, feliz día", destino: "tiquete", motivo: MOTIVO.nada, senales: [] },
  { texto: "Quiero cotizar un servicio", destino: "tiquete", motivo: MOTIVO.negocio, senales: ["servicio"] },
  { texto: "Se cerró el bot y el carrito falla", destino: "error", motivo: MOTIVO.sistema, senales: ["se cerro", "falla", "bot", "carrito"] },
  { texto: "La factura del producto tiene un fallo", destino: "tiquete", motivo: MOTIVO.negocioFalla, senales: ["fallo", "factura", "producto"] },
  { texto: "Todo bien", contexto: { codigoHttp: 503 }, destino: "error", motivo: MOTIVO.http(503), senales: ["codigoHttp=503"] },
  { texto: "Quiero un plato", contexto: { codigoHttp: 404 }, destino: "tiquete", motivo: MOTIVO.negocio, senales: ["plato"] },
  { texto: "Gracias", contexto: { traza: "Error: algo salio mal\n  at x" }, destino: "error", motivo: MOTIVO.traza, senales: ["traza"] },
  { texto: "Gracias", contexto: { traza: "   " }, destino: "tiquete", motivo: MOTIVO.nada, senales: [] },
  { texto: "No sirve", contexto: { pantalla: "Inicio", ruta: "/inicio" }, destino: "error", motivo: MOTIVO.sistema, senales: ["no sirve", "pantalla=Inicio", "ruta=/inicio"] },
  { texto: "Quiero ayuda con mi reserva", contexto: { ruta: "/reservas" }, destino: "tiquete", motivo: MOTIVO.negocio, senales: ["reserva"] },
];

Deno.test("ops-tks clasificar: los mismos textos dan el mismo veredicto, con su motivo y sus senales", async () => {
  registry.secure(null);
  const db = sqliteDatabase();
  const router = createRouter([], { basePath: "/api", plugins: [createServer(tksServer, { db, cfg: {} })] });
  registry.secure({ extract: sesionDe });
  await router.seed();
  try {
    let reglas: string[] | null = null;
    for (const caso of CASOS) {
      for (let vuelta = 0; vuelta < 2; vuelta++) {
        const r = await call(router, "POST", "tks/s/clasificar", { body: { texto: caso.texto, crear: false, ...(caso.contexto ? { contexto: caso.contexto } : {}) }, headers: { "x-usuario": "ana" } });
        assertEquals(r.status, 200, JSON.stringify(r.data));
        const v = r.data as Veredicto;
        assertEquals({ destino: v.destino, motivo: v.motivo, senales: v.senales }, { destino: caso.destino, motivo: caso.motivo, senales: caso.senales }, caso.texto);
        assertEquals([v.tk, v.ierror], [null, null], "sin crear no se crea nada: " + caso.texto);
        reglas ??= v.reglas;
        assertEquals(v.reglas, reglas, "el criterio es siempre el mismo");
      }
    }
    assertEquals(reglas?.length, 5);
    assertEquals(reglas?.[0], "(1) Telemetria con HTTP >= 500 o traza: ERROR del sistema.");
  } finally {
    registry.secure(null);
    await db.destroy();
  }
});

Deno.test("ops-tks clasificar: lo que resuelve una persona deja un tiquete y un fallo del sistema no", async () => {
  registry.secure(null);
  const db = sqliteDatabase();
  const router = createRouter([], { basePath: "/api", plugins: [createServer(tksServer, { db, cfg: {} })] });
  registry.secure({ extract: sesionDe });
  await router.seed();
  try {
    // Lo que resuelve una persona nace como «solicitud»: la empresa tiene que tener ese tipo.
    const tipo = await call(router, "PUT", "tks/s/catalogo/SOLICITUD", { body: { nombre: "Solicitud", campos: [] }, headers: { "x-usuario": "ana" } });
    assertEquals(tipo.status, 200, JSON.stringify(tipo.data));
    const humano = await call(router, "POST", "tks/s/clasificar", { body: { texto: "Quiero reservar una mesa", ichat: "chat-clasif-1" }, headers: { "x-usuario": "ana" } });
    assertEquals(humano.status, 200, JSON.stringify(humano.data));
    const h = humano.data as Veredicto & { tk: { tipo: string; titulo: string } | null };
    assertEquals(h.destino, "tiquete");
    assertEquals(h.tk?.titulo, "Quiero reservar una mesa");
    assertEquals(h.ierror, null);
    const sistema = await call(router, "POST", "tks/s/clasificar", { body: { texto: "La app se cae al pagar" }, headers: { "x-usuario": "ana" } });
    const s = sistema.data as Veredicto;
    assertEquals(s.destino, "error");
    assertEquals(s.tk, null);
  } finally {
    registry.secure(null);
    await db.destroy();
  }
});
