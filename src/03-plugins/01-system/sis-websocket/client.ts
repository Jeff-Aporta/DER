/**
 * index.ts — el plugin del WebSocket de DER: el contrato que comparten el servidor y el cliente.
 *
 * A diferencia de los plugins de datos, este NO tiene entidades: no toca la base de datos. Es el transporte en
 * vivo (avisos y consultas de solo lectura) con el mismo contrato en los dos lados.
 *
 * ```ts
 * // servidor (Deno)
 * const sala = createWebSocketRoom({ secreto: env.JWT_SECRET, emisor: "peon" });
 * // en el manejador: Deno.upgradeWebSocket(req) -> sala.entrar(adaptarWebSocket(ws), token)
 *
 * // cliente (navegador)
 * const ws = createWebSocketClient({ url: "wss://api.peon.app/api/ws", token });
 * ```
 *
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular: https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/plugins.md
 */
export * from "./schemas.ts";
export * from "./server.ts";
export * from "./client.ts";
