/**
 * E2E del MOTOR DE NAVEGADOR en un navegador headless (Edge o Chromium): una página de ejemplo crea registros (con el
 * consecutivo base 36), se recarga y comprueba que los datos persisten y que el consecutivo sigue.
 *
 * La página importa el BUNDLE del motor (el mismo que se sirve por CDN) y avisa al servidor de la prueba por HTTP
 * (con `fetch` a su propia origen). El navegador es el Edge o el Chromium del sistema en modo headless (sin ventanas).
 * Si no hay ninguno instalado, la prueba se omite.
 *
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular: https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/navegador.md
 */
import { assertEquals } from "@std/assert";

/** Los sitios donde puede estar el navegador: el de Windows y el del VPS (Edge, Chrome o Chromium). */
const RUTAS_NAVEGADOR = [
  "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
  "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
  "/usr/bin/microsoft-edge",
  "/usr/bin/microsoft-edge-stable",
  "/usr/bin/google-chrome",
  "/usr/bin/google-chrome-stable",
  "/usr/bin/chromium",
  "/usr/bin/chromium-browser",
  "/snap/bin/chromium",
];

/** El bundle del motor (el que se sirve por CDN): si no está, la prueba falla con el aviso de construirlo. */
const BUNDLE = new URL("../../src/02-controllers/navegador/navegador.js", import.meta.url);

/** Lo que la página avisa al servidor de la prueba. */
type Aviso = { fase: number; numeros: string[]; clientes: string[]; nuevo?: string; contador?: number };

/** La página de ejemplo: crea dos pedidos (fase 1), avisa y se recarga; tras recargar lista y crea otro (fase 2). */
const PAGINA = `<!doctype html>
<html lang="es"><head><meta charset="utf-8"><title>motor de navegador</title></head>
<body><pre id="salida">sin hacer</pre>
<script type="module">
import { crearMotorNavegador } from "/motor.js";

const pedidos = {
  plural: "pedidos",
  singular: "pedido",
  schema: {
    columns: {
      numero: { type: "string", pk: true, sequence: { base: 36, pattern: "P-{n:4}" } },
      cliente: { type: "string", nonNullable: true },
      total: { type: "decimal" },
    },
  },
};

const motor = crearMotorNavegador({ base: "e2e-edge", entidades: [pedidos] });

async function avisar(datos) {
  await fetch("/resultado", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(datos),
  });
}

await motor.abrir();
const fase = sessionStorage.getItem("fase") ?? "1";
if (fase === "1") {
  sessionStorage.setItem("fase", "2");
  const a = await motor.insertar("pedidos", { cliente: "Ana", total: 10 });
  const b = await motor.insertar("pedidos", { cliente: "Beto", total: 20 });
  await avisar({ fase: 1, numeros: [a.numero, b.numero], clientes: [a.cliente, b.cliente] });
  document.getElementById("salida").textContent = "creados";
  location.reload();
} else {
  const filas = await motor.listar("pedidos");
  const c = await motor.insertar("pedidos", { cliente: "Caro", total: 30 });
  await avisar({
    fase: 2,
    numeros: filas.map((f) => f.numero),
    clientes: filas.map((f) => f.cliente),
    nuevo: c.numero,
    contador: (await motor.contadores())["pedidos_numero_seq"],
  });
  document.getElementById("salida").textContent = "persistidos";
}
</script></body></html>`;

/** El navegador headless del sistema (Edge, Chrome o Chromium), o `null` si no está ninguno. */
function binarioHeadless(): string | null {
  const porDefecto = Deno.env.get("DER_NAVEGADOR");
  const candidatas = porDefecto ? [porDefecto, ...RUTAS_NAVEGADOR] : RUTAS_NAVEGADOR;
  for (const ruta of candidatas) {
    try {
      if (Deno.statSync(ruta).isFile) return ruta;
    } catch {
      // no está en este sitio
    }
  }
  return null;
}

/** Un puerto que tiene libre el sistema. */
function puertoLibre(): number {
  const listener = Deno.listen({ hostname: "127.0.0.1", port: 0 });
  const { port } = listener.addr as Deno.NetAddr;
  listener.close();
  return port;
}

Deno.test({
  name: "e2e: el motor en un navegador headless crea, recarga y el consecutivo base 36 sigue",
  ignore: binarioHeadless() === null,
  async fn() {
    const binario = binarioHeadless();
    if (!binario) return;
    const bundle = await Deno.readTextFile(BUNDLE);
    const puerto = puertoLibre();
    const avisos: Aviso[] = [];
    const servidor = Deno.serve({ hostname: "127.0.0.1", port: puerto, onListen: () => {} }, async (req) => {
      const url = new URL(req.url);
      if (url.pathname === "/motor.js") return new Response(bundle, { headers: { "content-type": "text/javascript" } });
      if (url.pathname === "/resultado" && req.method === "POST") {
        avisos.push(await req.json() as Aviso);
        return new Response("ok");
      }
      return new Response(PAGINA, { headers: { "content-type": "text/html; charset=utf-8" } });
    });
    const perfil = await Deno.makeTempDir({ prefix: "der-navegador-e2e-" });
    const navegador = new Deno.Command(binario, {
      args: [
        "--headless=new",
        "--disable-gpu",
        "--no-sandbox",
        "--no-first-run",
        "--no-default-browser-check",
        "--disable-extensions",
        "--no-proxy-server",
        `--user-data-dir=${perfil}`,
        `http://127.0.0.1:${puerto}/`,
      ],
      stdout: "null",
      stderr: "null",
    }).spawn();
    try {
      const limite = Date.now() + 60000;
      while (avisos.length < 2 && Date.now() < limite) {
        await new Promise((r) => setTimeout(r, 200));
      }
      assertEquals(avisos.length, 2, "la página no avisó de las dos fases");
      const [uno, dos] = avisos as [Aviso, Aviso];
      assertEquals(uno.fase, 1);
      assertEquals(uno.numeros, ["P-0001", "P-0002"]);
      assertEquals(uno.clientes, ["Ana", "Beto"]);
      // tras la recarga: los datos persisten y el consecutivo sigue
      assertEquals(dos.fase, 2);
      assertEquals(dos.numeros, ["P-0001", "P-0002"]);
      assertEquals(dos.clientes, ["Ana", "Beto"]);
      assertEquals(dos.nuevo, "P-0003");
      assertEquals(dos.contador, 3);
    } finally {
      try {
        navegador.kill();
      } catch {
        // el navegador ya no está
      }
      await navegador.status.catch(() => undefined);
      await servidor.shutdown();
      await Deno.remove(perfil, { recursive: true }).catch(() => undefined);
    }
  },
});
