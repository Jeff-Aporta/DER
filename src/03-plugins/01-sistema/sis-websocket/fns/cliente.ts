/**
 * client.ts — el cliente del WebSocket de DER para el navegador: conecta, reintenta y entrega los avisos.
 *
 * Valida lo que llega con el MISMO Zod del servidor, asi que si el contrato se rompe en un lado, el otro lo ve
 * al instante y no se rompe en silencio.
 *
 * ```ts
 * const ws = crearClienteWebSocket({ url: "wss://api.peon.app/api/ws", pase: () => pedirPase() });
 * ws.alRecibir("cambio", (datos) => refrescar());
 * ```
 *
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular: https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/plugins.md
 */
import { MAX_BYTES, PARAM_PASE, PARAM_TOKEN, ZAviso } from "../schemas.ts";
import type { Aviso, ClienteWebSocket, OpcionesCliente } from "../schemas.ts";

/** Conecta (y reconecta) al socket del servidor. */
export function crearClienteWebSocket(opciones: OpcionesCliente): ClienteWebSocket {
  const oyentes = new Map<string, Set<(datos: Record<string, unknown>) => void>>();
  let socket: WebSocket | null = null;
  let cerrado = false;
  let intentos = 0;
  let conectando = false;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const avisa = (tipo: string, datos: Record<string, unknown>): void => {
    for (const fn of oyentes.get(tipo) ?? []) {
      try {
        fn(datos);
      } catch { /* un oyente que falla no tumba los demas */ }
    }
  };

  /**
   * La credencial de esta conexion: un pase nuevo (una llamada por conexion y por reconexion) o, si el consumidor
   * todavia usa la via vieja, el token (OBSOLETO). `null` = no se pudo pedir el pase: se reintenta.
   */
  const credencial = async (): Promise<string | null> => {
    if (opciones.pase) {
      try {
        const pase = await opciones.pase();
        return pase ? pase : null;
      } catch {
        return null;
      }
    }
    return opciones.token ?? "";
  };

  const conectar = (): void => {
    if (cerrado || conectando) return;
    conectando = true;
    void credencial().then((valor) => {
      conectando = false;
      if (cerrado) return;
      if (valor === null) {
        reintentar();
        return;
      }
      const param = opciones.pase ? PARAM_PASE : (valor ? PARAM_TOKEN : "");
      const sufijo = param ? `${param}=${encodeURIComponent(valor)}` : "";
      const url = sufijo ? `${opciones.url}${opciones.url.includes("?") ? "&" : "?"}${sufijo}` : opciones.url;
      abrir(url);
    });
  };

  /** Abre el socket en la direccion dada (la que ya lleva el pase). */
  const abrir = (url: string): void => {
    try {
      socket = new WebSocket(url);
    } catch {
      reintentar();
      return;
    }
    socket.onopen = () => {
      intentos = 0;
      opciones.alAbrir?.();
    };
    socket.onmessage = (e) => {
      const texto = String(e.data ?? "");
      if (texto.length > MAX_BYTES) return;
      let crudo: unknown;
      try {
        crudo = JSON.parse(texto);
      } catch {
        return;
      }
      const aviso = ZAviso.safeParse(crudo);
      if (!aviso.success) return;
      const a = aviso.data as Aviso;
      avisa(a.tipo, a.datos);
      if (a.tipo === "hola") avisa("*", a.datos);
    };
    socket.onclose = () => {
      socket = null;
      opciones.alCerrar?.();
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
    const espera = Math.min(30000, 500 * 2 ** Math.min(intentos, 6));
    timer = setTimeout(() => {
      timer = undefined;
      conectar();
    }, espera);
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
