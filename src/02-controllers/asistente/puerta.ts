/**
 * La PUERTA entre dsh y el MCP de la app. dsh nunca ve el JWT: recibe un pase que solo vale mientras dura esa peticion, y aqui se
 * cambia por el JWT de la persona. El MCP revisa ese permiso en cada herramienta, igual que si la persona usara la pantalla.
 *
 * Tambien recorta las herramientas a las de la app, pone los argumentos fijos, recibe la entrega y apunta lo que se hizo de verdad.
 * Solo escucha en esta maquina.
 *
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/asistente.md
 */
import { z } from "zod";
import { ZMcpPeticion, ZMcpRespuesta } from "@Jeff-Aporta/DER/src/02-controllers/asistente/schemas.ts";
import type { AsistenteEntrega, AsistentePeticion, McpDeApp, PaseAbierto, Puerta } from "@Jeff-Aporta/DER/src/02-controllers/asistente/schemas.ts";

/** Lo del protocolo que pasa tal cual (el saludo y los avisos). */
const DE_PASO = /^(initialize|ping|notifications\/.+)$/;

/** La entrega, como herramienta MCP. */
const herramientaDe = (e: AsistenteEntrega) => ({ name: e.nombre, description: e.descripcion, inputSchema: z.toJSONSchema(e.entrada, { io: "input" }) });

/** Recibe una entrega. Si no cumple, el modelo lee por que y la corrige. */
async function recibe(e: AsistenteEntrega, args: unknown): Promise<{ content: { type: "text"; text: string }[]; isError: boolean }> {
  const di = (text: string, isError: boolean) => ({ content: [{ type: "text" as const, text }], isError });
  const r = e.entrada.safeParse(args);
  if (!r.success) return di(`No se recibió. ${r.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join(". ")}`, true);
  try {
    await e.recibe(r.data);
    return di("Recibido", false);
  } catch (error) {
    return di(`No se recibió. ${error instanceof Error ? error.message : String(error)}`, true);
  }
}

/** Abre la puerta de una app en un puerto libre de esta maquina. */
export function abrePuerta(mcp: McpDeApp, deApp?: string[]): Puerta {
  const pases = new Map<string, { p: AsistentePeticion; abierto: PaseAbierto; lecturas: Set<string> }>();
  const destino = typeof mcp === "string" ? mcp : "http://app.local/mcp";
  const manda = typeof mcp === "string" ? (r: Request) => fetch(r) : mcp;

  const atiende = async (req: Request): Promise<Response> => {
    const pase = pases.get((req.headers.get("authorization") ?? "").replace(/^Bearer /, ""));
    if (!pase) return Response.json({ error: "Sin pase" }, { status: 401 });
    // Sin estado ni avisos del servidor: solo peticiones.
    if (req.method !== "POST") return new Response(null, { status: 405, headers: { allow: "POST" } });
    const { p, abierto, lecturas } = pase;
    const leida = ZMcpPeticion.safeParse(await req.json().catch(() => null));
    if (!leida.success) return Response.json({ jsonrpc: "2.0", id: null, error: { code: -32600, message: "Petición no válida" } }, { status: 400 });
    const m = leida.data;
    const puede = (nombre: string): boolean => (deApp?.includes(nombre) ?? true) && (p.capacidades?.includes(nombre) ?? true);
    const contesta = (cuerpo: Record<string, unknown>): Response => Response.json({ jsonrpc: "2.0", id: m.id ?? null, ...cuerpo });
    const no = (message: string): Response => contesta({ error: { code: -32601, message } });
    const sigue = async (cuerpo: unknown): Promise<Response> => {
      const headers = new Headers({ "content-type": "application/json", accept: "application/json, text/event-stream", ...p.cabeceras, authorization: `Bearer ${p.sesion}` });
      const version = req.headers.get("mcp-protocol-version");
      if (version) headers.set("mcp-protocol-version", version);
      const r = await manda(new Request(destino, { method: "POST", headers, body: JSON.stringify(cuerpo), redirect: "error" }));
      if (r.status !== 401 && r.status !== 403) return r;
      await r.body?.cancel();
      abierto.rechazado = true;
      return no("El MCP no aceptó el permiso de quien pide");
    };

    if (m.method === "tools/list") {
      const r = ZMcpRespuesta.parse(await (await sigue(m)).json());
      if (!r.result?.tools) return Response.json(r);
      for (const t of r.result.tools) if (t.annotations?.readOnlyHint) lecturas.add(t.name);
      const entrega = p.entrega && !m.params?.cursor ? [herramientaDe(p.entrega)] : [];
      return Response.json({ ...r, result: { ...r.result, tools: [...r.result.tools.filter((t) => puede(t.name)), ...entrega] } });
    }
    if (m.method === "tools/call") {
      const nombre = m.params?.name ?? "";
      if (p.entrega && nombre === p.entrega.nombre) {
        const result = await recibe(p.entrega, m.params?.arguments ?? {});
        if (!result.isError) abierto.hechas.add(nombre);
        return contesta({ result });
      }
      if (!puede(nombre)) return no("Esa herramienta no es de este asistente");
      // Aunque se pierda la respuesta: pudo hacerse, y no se repite.
      if (!lecturas.has(nombre)) abierto.escribio = true;
      const r = ZMcpRespuesta.parse(await (await sigue({ ...m, params: { ...m.params, arguments: { ...m.params?.arguments, ...p.fijos } } })).json());
      if (r.result && !r.result.isError) {
        abierto.hechas.add(nombre);
        if (!lecturas.has(nombre) && r.result.structuredContent) abierto.propuestas.push(r.result.structuredContent);
      }
      return Response.json(r);
    }
    return DE_PASO.test(m.method) ? sigue(m) : no("No disponible");
  };

  const servidor = Deno.serve({ port: 0, hostname: "127.0.0.1", onListen() {} }, (req) =>
    atiende(req).catch(() => Response.json({ jsonrpc: "2.0", id: null, error: { code: -32603, message: "El MCP de la app no contestó" } }, { status: 502 })));
  return {
    url: `http://127.0.0.1:${servidor.addr.port}/mcp`,
    abre(p) {
      const abierto: PaseAbierto = { token: crypto.randomUUID(), hechas: new Set(), propuestas: [], escribio: false, rechazado: false };
      pases.set(abierto.token, { p, abierto, lecturas: new Set() });
      return abierto;
    },
    cierra: (a) => void pases.delete(a.token),
    para: () => servidor.shutdown(),
  };
}
