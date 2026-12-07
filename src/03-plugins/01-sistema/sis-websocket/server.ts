/**
 * server.ts — el CABLEADO del WebSocket de DER: lo que monta la sala para el consumidor.
 *
 * Aqui no hay logica: la sala y las reglas del contrato viven en `lu.ts`. Lo que queda es el pegamento:
 * la fabrica que levanta la sala con la configuracion del consumidor y el adaptador que convierte el WebSocket
 * del transporte (Deno o Workers) en el socket que la sala entiende.
 *
 * ```ts
 * // servidor (Deno)
 * const sala = crearSalaWebSocket({ secreto: env.JWT_SECRET, emisor: "peon" });
 * // en el manejador: Deno.upgradeWebSocket(req) -> sala.entrar(adaptarWebSocket(ws), token)
 * ```
 *
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular: https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/plugins.md
 */
import { SalaWebSocket } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-websocket/lu.ts";
import type { ConfigServidor, Socket, WebSocketLike } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-websocket/schemas.ts";

/** La clase de la sala (la logica vive en `lu.ts`; aqui solo se cablea). */
export { SalaWebSocket };

/** Monta la sala para el consumidor, con su configuracion (secreto, emisor, sesion y consultas). */
export function crearSalaWebSocket(cfg: ConfigServidor): SalaWebSocket {
  return new SalaWebSocket(cfg);
}

/** Convierte el WebSocket del transporte (Deno o Workers) en el socket que la sala entiende. */
export function adaptarWebSocket(ws: WebSocketLike): Socket {
  return {
    enviar: (texto: string) => ws.send(texto),
    cerrar: (codigo?: number, motivo?: string) => ws.close(codigo, motivo),
  };
}
