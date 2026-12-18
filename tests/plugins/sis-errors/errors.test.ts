/**
 * Errores, archivos y penalizaciones juntos sobre el router real: reporte con código y penalización por vectores, sesión confiable,
 * adjuntos según el proveedor de LLM del consumidor, toma atómica entre agentes, bitácora y borrado en plural.
 */
import { assert, assertEquals, assertRejects, assertThrows } from "@std/assert";
import { createClient, errorsPlugin, identity } from "@Jeff-Aporta/DER/src/03-plugins/client.ts";
import { createRouter, createServer } from "@Jeff-Aporta/DER/src/02-controllers/server/index.ts";
import { sqliteDatabase } from "@Jeff-Aporta/DER/src/02-controllers/server/sqlite.ts";
import { registry } from "@Jeff-Aporta/DER/src/01-objects/registry.ts";
import type { StorageFiles } from "@Jeff-Aporta/DER/src/03-plugins/04-data/dat-files/index.ts";
import type { Verdict } from "@Jeff-Aporta/DER/src/03-plugins/05-operations-and-payments/ops-penalizaciones/index.ts";
import { filesServer } from "@Jeff-Aporta/DER/src/03-plugins/04-data/dat-files/index.ts";
import { COLUMNS_AUDIT, dataUrl, inputConImages, ownerOf, providerLlm, services } from "@Jeff-Aporta/DER/src/03-plugins/00-common/index.ts";
import { errorsServer } from "@Jeff-Aporta/DER/src/03-plugins/01-system/sis-errors/index.ts";
import { identityServer } from "@Jeff-Aporta/DER/src/03-plugins/02-identity/id-identity/index.ts";
import { minutesOf, penaltiesServer, vectorActivo, verdict, ZPenaltiesConfig } from "@Jeff-Aporta/DER/src/03-plugins/05-operations-and-payments/ops-penalizaciones/index.ts";
import { identityCfg, SECRET } from "@Jeff-Aporta/DER/tests/_util.ts";
import { sourcesModelo, sheetModelo } from "@Jeff-Aporta/DER/labs/examples/diagramas-plugins.ts";

const CODE = "codigo-de-prueba";
const CFG_MULTAS = ZPenaltiesConfig.parse({});

/** Almacén en memoria (en una API real lo implementa el consumidor). */
function storageMemory() {
  const objects = new Map<string, { bytes: Uint8Array; mime: string }>();
  const storage: StorageFiles = {
    subir(key, bytes, meta) {
      objects.set(key, { bytes, mime: meta.mime });
      return Promise.resolve();
    },
    bajar(key) {
      const o = objects.get(key);
      return Promise.resolve(o ? { cuerpo: o.bytes as unknown as BodyInit, mime: o.mime, bytes: o.bytes.length } : null);
    },
    borrar(key) {
      objects.delete(key);
      return Promise.resolve();
    },
  };
  return { almacen: storage, objetos: objects };
}

/** API con los cuatro plugins; `ip` simula la IP real que da el consumidor. */
async function mount(options: { confiable?: boolean } = {}) {
  registry.secure(null);
  services.limpiar();
  const db = sqliteDatabase();
  const { almacen: storage, objetos: objects } = storageMemory();
  const notices: string[] = [];
  const auth = createServer(identityServer, { db, cfg: identityCfg() });
  const multas = createServer(penaltiesServer, { db, cfg: {} });
  const files = createServer(filesServer, { db, cfg: { secret: SECRET }, services: { almacen: storage } });
  const llm = providerLlm({ acciones: { transcribir: () => Promise.resolve("dice que no guarda") }, reglas: [{ mime: "audio/*", accion: "transcribir", conservar: false }, { mime: "image/*", conservar: true }] });
  const enlaces = {
    alReportar: (e: { ierror: string }) => void notices.push(e.ierror),
    ...(options.confiable === false ? { reportanteConfiable: () => false } : {}),
  };
  const errors = createServer(errorsServer, { db, cfg: { secret: SECRET, codigo: CODE }, services: { archivos: files, penalizaciones: multas, llm, enlaces, ipDe: (r: Request) => r.headers.get("x-ip-prueba") } });
  const router = createRouter([], { basePath: "/api", plugins: [auth, multas, files, errors] });
  await router.seed();
  const close = async () => {
    registry.secure(null);
    services.limpiar();
    await db.destroy();
  };
  const client = (ip: string | null, base?: () => HeadersInit | Promise<HeadersInit>) => createClient(errorsPlugin, { baseUrl: "http://t/api", headers: async () => {
    const h = new Headers(base ? await base() : {});
    if (ip) h.set("x-ip-prueba", ip);
    return h;
  }, fetch: (input, init) => router.fetch(new Request(input, init)) });
  const session = createClient(identity, { baseUrl: "http://t/api", fetch: (input, init) => router.fetch(new Request(input, init)) });
  await session["login"]({ usuario: "admin", password: "admin-12345" });
  const atiende = client(null, session.headers);
  return { router, cliente: client, atiende, sesion: session, objetos: objects, avisos: notices, multas, cerrar: close };
}

Deno.test("penalizaciones: escala 0, 0, 5, 10… con tope de 30 minutos", () => {
  assertEquals([1, 2, 3, 4, 5, 6, 7, 8, 9, 20].map((n) => minutesOf(n, CFG_MULTAS.escalaMin)), [0, 0, 5, 10, 15, 20, 25, 30, 30, 30]);
});

Deno.test("penalizaciones: decide la IP; sin IP o con 10 fallos en una hora decide el global", () => {
  const ahora = 10_000_000_000;
  const hace = (min: number) => ahora - min * 60_000;
  assertEquals(vectorActivo(null, [], CFG_MULTAS, ahora), "global");
  assertEquals(vectorActivo("1.1.1.1", Array(9).fill(hace(1)), CFG_MULTAS, ahora), "ip");
  assertEquals(vectorActivo("1.1.1.1", Array(10).fill(hace(1)), CFG_MULTAS, ahora), "global");
  assertEquals(vectorActivo("1.1.1.1", Array(10).fill(hace(61)), CFG_MULTAS, ahora), "ip");
  const v: Verdict = verdict("ip", [hace(2), hace(2), hace(2)], CFG_MULTAS, ahora);
  assertEquals([v.penalizado, v.restanteMs], [true, 3 * 60_000]);
  assertEquals(verdict("ip", [hace(6), hace(6), hace(6)], CFG_MULTAS, ahora).penalizado, false);
});

Deno.test("errores: sin sesión exige código; el tercer fallo penaliza por IP y otra IP sigue libre", async () => {
  const { cliente: client, multas, cerrar: close } = await mount();
  try {
    const a = client("1.1.1.1");
    await assertRejects(() => a["reportarError"]({ descripcion: "x", codigo: "malo-malo-1" }), Error, "incorrecto");
    await assertRejects(() => a["reportarError"]({ descripcion: "x", codigo: "malo-malo-2" }), Error, "incorrecto");
    await assertRejects(() => a["reportarError"]({ descripcion: "x", codigo: "malo-malo-3" }), Error, "incorrecto");
    // penalizado: ni con el código bueno pasa, y el rechazo no cuenta como fallo
    await assertRejects(() => a["reportarError"]({ descripcion: "x", codigo: CODE }), Error, "Demasiados intentos");
    assertEquals((await multas["verificar"]({ ambito: "errores", ip: "1.1.1.1" }) as Verdict).fallidos, 3);
    const b = await client("2.2.2.2")["reportarError"]({ descripcion: "No guarda\nsegunda línea", ruta: "/crm", codigo: CODE });
    assertEquals(b.estado, "abierto");
  } finally {
    await close();
  }
});

Deno.test("errores: 10 fallos entre varias IP activan el vector global para todos", async () => {
  const { cliente: client, multas, cerrar: close } = await mount();
  try {
    for (let n = 0; n < 10; n++) await multas["fallo"]({ ambito: "errores", ip: `9.9.9.${n}` });
    await assertRejects(() => client("3.3.3.3")["reportarError"]({ descripcion: "x", codigo: CODE }), Error, "Demasiados intentos");
  } finally {
    await close();
  }
});

Deno.test("errores: la sesión confiable no pide código; el consumidor decide quién lo es", async () => {
  const conSession = await mount();
  try {
    const r = await conSession.atiende["reportarError"]({ descripcion: "desde el panel" });
    assertEquals(r.estado, "abierto");
    assertEquals(conSession.avisos, [r.ierror]);
  } finally {
    await conSession.cerrar();
  }
  const withoutConfianza = await mount({ confiable: false });
  try {
    await assertRejects(() => withoutConfianza.atiende["reportarError"]({ descripcion: "perfil de prueba" }), Error, "incorrecto");
  } finally {
    await withoutConfianza.cerrar();
  }
});

Deno.test("errores: el audio se transcribe y no se guarda; la imagen se guarda; borrar borra la fila y los objetos", async () => {
  const { cliente: client, atiende, objetos: objects, avisos: notices, router, cerrar: close } = await mount();
  try {
    const c = client("4.4.4.4");
    const { ierror, token, estado: state } = await c["reportarError"]({ descripcion: "", ruta: "/crm", html: "<p>hola</p>", contexto: { ancho: 390 }, apporigin: "demo", codigo: CODE, adjuntos: 2 });
    assertEquals(state, "abierto");
    const audio = await c["attachError"](ierror, token, new Blob([new Uint8Array([1, 2])], { type: "audio/webm" }), "nota.webm");
    assertEquals([audio.texto, audio.archivo], ["dice que no guarda", null]);
    assertEquals(objects.size, 0);
    const image = await c["attachError"](ierror, token, new Blob([new Uint8Array([3, 4, 5])], { type: "image/png" }), "captura.png");
    assertEquals(image.archivo?.mime, "image/png");
    assertEquals(objects.size, 1);
    const drop = await router.fetch(new Request(image.archivo!.url));
    assertEquals(new Uint8Array(await drop.arrayBuffer()), new Uint8Array([3, 4, 5]));
    await assertRejects(() => c["attachError"](ierror, "1.falso", new Blob(["x"], { type: "image/png" })), Error, "Token");
    assertEquals((await c["errorListo"](ierror, token)).estado, "abierto");
    assertEquals(notices, [ierror]);

    const queue = await atiende["colaErrores"]();
    assertEquals(queue.map((e: { ierror: string }) => e.ierror), [ierror]);
    assertEquals("html" in queue[0], false);
    const detail = await atiende["detalleError"](ierror);
    assertEquals([detail.html, detail.apporigin, detail.iporigin, detail.propietario_tipo, detail.propietario], ["<p>hola</p>", "demo", "4.4.4.4", "pagina", "/crm"]);
    assert(detail.transcripcion.includes("dice que no guarda"));
    assertEquals(detail.archivos.length, 1);

    // dos agentes: solo uno gana
    const [uno, dos] = await Promise.allSettled([atiende["tomarError"](ierror, { agente: "uno" }), atiende["tomarError"](ierror, { agente: "dos" })]);
    assertEquals([uno.status, dos.status].sort(), ["fulfilled", "rejected"]);
    const dueno = uno.status === "fulfilled" ? "uno" : "dos";
    assertEquals(await atiende["colaErrores"](), []);
    await assertRejects(() => atiende["avanceError"](ierror, { agente: "intruso", texto: "x" }), Error, "no está asignado");
    await atiende["avanceError"](ierror, { agente: dueno, texto: "Reproducido" });
    const seguimiento = await c["seguimientoError"](ierror, token);
    assertEquals([seguimiento.estado, seguimiento.avance.some((a: { texto: string }) => a.texto === "Reproducido")], ["asignado", true]);

    // atendido: DELETE en plural; se van fila y objetos
    await atiende.controllers["errores"]!.deleteList([{ ierror }]);
    assertEquals(objects.size, 0);
    assertEquals((await c["seguimientoError"](ierror, token)).estado, "resuelto");
  } finally {
    await close();
  }
});

Deno.test("errores: soltar devuelve a la cola (abierto) con la nota en la bitácora", async () => {
  const { atiende, cerrar: close } = await mount();
  try {
    const { ierror } = await atiende["reportarError"]({ descripcion: "no se pudo" });
    await atiende["tomarError"](ierror, { agente: "uno" });
    await atiende["soltarError"](ierror, { agente: "uno", texto: "falta contexto" });
    const [row] = await atiende["colaErrores"]();
    assertEquals(row.estado, "abierto");
    const detail = await atiende["detalleError"](ierror);
    assert(detail.avance.some((a: { texto: string }) => a.texto.includes("falta contexto")));
  } finally {
    await close();
  }
});

Deno.test("comunes: auditoría, singleton de credenciales y helpers de entrada para modelos", () => {
  assertEquals(ownerOf({ id: "ana" }), { propietario_tipo: "usuario", propietario: "ana" });
  assertEquals(ownerOf(null, "/crm"), { propietario_tipo: "pagina", propietario: "/crm" });
  assertEquals(ownerOf(null), { propietario_tipo: "ninguno", propietario: null });
  assert("fhcre" in COLUMNS_AUDIT && "iporigin" in COLUMNS_AUDIT);
  services.configurar({ credenciales: { llm: { apiKey: "env:CLAVE_X", url: "https://x" }, otro: { apiKey: "env:NO_EXISTE" } } }, { CLAVE_X: "secreta" });
  assertEquals(services.credencial("llm"), { apiKey: "secreta", url: "https://x" });
  assertEquals(services.credencial("otro"), {});
  assertEquals(services.credencial("nada"), null);
  services.limpiar();
  const llm = providerLlm({ credencial: "llm", acciones: { t: () => Promise.resolve("") }, reglas: [{ mime: "audio/*", accion: "t", conservar: false }] });
  assertEquals(llm.planPara("audio/webm;codecs=opus")?.accion, "t");
  assertEquals(llm.planPara("image/png"), null);
  assertEquals(llm.disponible("t"), false); // sin credencial no se llama
  assertEquals(dataUrl(new Uint8Array([104, 105]), "image/png"), "data:image/png;base64,aGk=");
  assertEquals(inputConImages("mira", [{ url: "u" }])[0]!.content.map((c) => c.type), ["input_text", "input_image"]);
});

Deno.test("docs: el modelo de datos y sus fuentes están al día con las entidades", async () => {
  registry.secure(null);
  const sheet = await Deno.readTextFile(new URL("../../../docs/050-Plugins/060-Modelo-de-datos.md", import.meta.url));
  assertEquals(sheet, sheetModelo());
  for (const [slug, text] of Object.entries(await sourcesModelo())) {
    assertEquals(await Deno.readTextFile(new URL(`../../../docs/999-Adjuntos/010-Diagramas/fuentes/${slug}.json`, import.meta.url)), text, slug);
  }
});

Deno.test("docs: cada fuente tiene su SVG y cada imagen enlazada existe", async () => {
  const folder = new URL("../../../docs/999-Adjuntos/010-Diagramas/", import.meta.url);
  for await (const f of Deno.readDir(new URL("fuentes/", folder))) {
    if (f.name.endsWith(".json") && !f.name.includes(".cache.")) await Deno.stat(new URL(f.name.replace(/\.json$/, ".svg"), folder));
  }
  // Todas las hojas del libro: cada SVG que enlaza una hoja tiene que existir.
  const hojas: URL[] = [];
  const recorrer = async (dir: URL): Promise<void> => {
    for await (const e of Deno.readDir(dir)) {
      if (e.isDirectory && e.name !== "999-Adjuntos") await recorrer(new URL(`${e.name}/`, dir));
      else if (e.name.endsWith(".md")) hojas.push(new URL(e.name, dir));
    }
  };
  await recorrer(new URL("../../../docs/", import.meta.url));
  assert(hojas.length > 0);
  for (const url of hojas) {
    const text = await Deno.readTextFile(url);
    const enlaces = [...text.matchAll(/\]\(([^)]+\.svg)\)/g)];
    for (const m of enlaces) await Deno.stat(new URL(m[1]!, url));
  }
});

Deno.test("errores: acepta el secreto y el código por env: y exige 8 caracteres ya resueltos", async () => {
  const db = sqliteDatabase();
  try {
    createServer(errorsServer, { db, cfg: { secret: "env:S", codigo: "env:C" }, env: { S: SECRET, C: CODE } });
    assertThrows(() => createServer(errorsServer, { db, cfg: { secret: "env:S", codigo: "env:C" }, env: { S: SECRET, C: "corto" } }), Error, "mínimo 8");
  } finally {
    await db.destroy();
  }
});
