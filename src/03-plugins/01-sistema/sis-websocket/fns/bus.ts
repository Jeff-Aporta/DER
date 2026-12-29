/**
 * bus.ts — el BUS del canal: por donde viajan los avisos.
 *
 * Hoy el bus vive en memoria (un solo proceso): lo publica la sala y lo recibe la sala. La INTERFAZ es la misma que
 * tendra el bus de manana (otro proceso, una cola, un Durable Object): asi, cambiar de implementacion no toca el
 * canal, que solo publica y se suscribe.
 *
 * - `publicar`: deja el evento para quien este suscrito.
 * - `suscribir`: se queda escuchando; devuelve la funcion para soltarse.
 *
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/plugins.md
 */
import type { Bus, EventoBus } from "../schemas.ts";

/** El bus en memoria: los avisos salen en el mismo proceso (el de ahora). */
export function crearBusEnMemoria(): Bus {
  const oyentes = new Set<(evento: EventoBus) => void>();
  return {
    publicar(evento: EventoBus): void {
      for (const fn of [...oyentes]) {
        try {
          fn(evento);
        } catch {
          /* un oyente que falla no tapa a los demas */
        }
      }
    },
    suscribir(fn: (evento: EventoBus) => void): () => void {
      oyentes.add(fn);
      return () => void oyentes.delete(fn);
    },
  };
}
