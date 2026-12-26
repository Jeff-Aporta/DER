/**
 * server.ts — el CABLEADO del WebSocket de DER: lo que monta la sala para el consumidor.
 *
 * Aqui no hay logica: la sala y las reglas del contrato viven en `fns.ts`. Lo que queda es el pegamento:
 * la fabrica que levanta la sala con la configuracion del consumidor y el adaptador que convierte el WebSocket
 * del transporte (Deno o Workers) en el socket que la sala entiende.
 *
 * ```ts
 * // servidor (Deno)
 * const sala = crearSalaWebSocket({ secreto: env.JWT_SECRET, emisor: "peon", pases: new AlmacenPases(), soloPase: true });
 * // en el manejador: Deno.upgradeWebSocket(req) -> sala.entrar(adaptarWebSocket(ws), pase)
 * ```
 *
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular: https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/plugins.md
 */
export { AlmacenPases, SalaWebSocket, adaptarWebSocket, crearSalaWebSocket } from "./fns/index.ts";
