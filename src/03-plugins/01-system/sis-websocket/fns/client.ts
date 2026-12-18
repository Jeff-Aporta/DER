/**
 * client.ts — el cliente del WebSocket de DER para el navegador: conecta, reintenta y entrega los avisos.
 *
 * Valida lo que llega con el MISMO Zod del servidor, asi que si el contrato se rompe en un lado, el otro lo ve
 * al instante y no se rompe en silencio.
 *
 * ```ts
 * const ws = createWebSocketClient({ url: "wss://api.peon.app/api/ws", token: sesion.token });
 * ws.alRecibir("cambio", (datos) => refrescar());
 * ```
 *
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular: https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/plugins.md
 */
import { MAX_BYTES, ZNotice } from "../schemas.ts";
import type { Notice, ClientWebSocket, ClientOptions } from "../schemas.ts";

/** Conecta (y reconecta) al socket del servidor. */
export function createWebSocketClient(options: ClientOptions): ClientWebSocket {
  const oyentes = new Map<string, Set<(datos: Record<string, unknown>) => void>>();
  let socket: WebSocket | null = null;
  let cerrado = false;
  let intentos = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const avisa = (tipo: string, datos: Record<string, unknown>): void => {
    for (const fn of oyentes.get(tipo) ?? []) {
      try {
        fn(datos);
      } catch { /* un oyente que falla no tumba los demas */ }
    }
  };

  const conectar = (): void => {
    if (cerrado) return;
    const url = `${options.url}${options.url.includes("?") ? "&" : "?"}token=${
      encodeURIComponent(options.token)
    }`;
    try {
      socket = new WebSocket(url);
    } catch {
      reintentar();
      return;
    }
    socket.onopen = () => {
      intentos = 0;
      options.alAbrir?.();
    };
    socket.onmessage = (e) => {
      const text = String(e.data ?? "");
      if (text.length > MAX_BYTES) return;
      let crudo: unknown;
      try {
        crudo = JSON.parse(text);
      } catch {
        return;
      }
      const notice = ZNotice.safeParse(crudo);
      if (!notice.success) return;
      const a = notice.data as Notice;
      avisa(a.tipo, a.datos);
      if (a.tipo === "hola") avisa("*", a.datos);
    };
    socket.onclose = () => {
      socket = null;
      options.alCerrar?.();
      reintentar();
    };
    socket.onerror = () => {
      try {
        socket?.close();
      } catch { /* ya estaba cerrado */ }
    };
  };

  const reintentar = (): void => {
    if (cerrado || timer) return;
    intentos++;
    // Espera creciente hasta 30 s: si el servidor no esta, no se le martillea.
    const wait = Math.min(30000, 500 * 2 ** Math.min(intentos, 6));
    timer = setTimeout(() => {
      timer = undefined;
      conectar();
    }, wait);
  };

  conectar();

  return {
    alRecibir(tipo, fn) {
      const set = oyentes.get(tipo) ?? new Set();
      set.add(fn);
      oyentes.set(tipo, set);
      return () => set.delete(fn);
    },
    pedir(datos) {
      if (socket && socket.readyState === WebSocket.OPEN) {
        try {
          socket.send(JSON.stringify(datos));
        } catch { /* se reconecta solo */ }
      }
    },
    cerrar() {
      cerrado = true;
      if (timer) clearTimeout(timer);
      timer = undefined;
      try {
        socket?.close();
      } catch { /* ya estaba cerrado */ }
      socket = null;
    },
    get conectado() { return socket?.readyState === WebSocket.OPEN; },
  };
}

/* Alias de compatibilidad (migración de idioma, 11-dic-2026): el nombre viejo sigue funcionando para
   los consumidores que aún lo usan. Se retira en la Ola 6 del plan de idioma. */
/** @deprecated Renombrado a `createWebSocketClient` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const createClientWebSocket = createWebSocketClient
/** @deprecated Renombrado a `createClientWebSocket` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const crearClienteWebSocket = createClientWebSocket;
;
