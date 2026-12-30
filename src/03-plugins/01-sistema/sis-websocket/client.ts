/**
 * index.ts — el plugin del WebSocket de DER: el contrato que comparten el servidor y el cliente.
 *
 * A diferencia de los plugins de datos, este NO tiene entidades: no toca la base de datos. Es el transporte en
 * vivo (avisos y lecturas) con el mismo contrato en los dos lados.
 *
 * El socket es otro transporte, no otra API: lo que se pide por el canal entra al mismo Router que una HTTP (misma
 * sesion, mismo permiso, mismo Zod y mismos ganchos). Lo que muta datos va por HTTP.
 *
 * ```ts
 * // servidor (Deno)
 * const sala = crearSalaWebSocket({ secreto: env.JWT_SECRET, emisor: "peon", pases: new AlmacenPases(), soloPase: true, enrutador: router });
 * // en el manejador: Deno.upgradeWebSocket(req) -> sala.entrar(adaptarWebSocket(ws), pase)
 *
 * // cliente (navegador)
 * const ws = crearClienteWebSocket({ url: "wss://api.peon.app/api/ws", pase: () => pedirPase() });
 * ```
 *
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular: https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/plugins.md
 */
export * from "./schemas.ts";
export * from "./server.ts";
export * from "./client.ts";
