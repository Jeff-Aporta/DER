/**
 * fns.ts — la LOGICA del WebSocket de DER: la sala, las reglas del contrato y los limites anti-abuso.
 *
 * Aqui vive todo lo que decide: quien entra (el token manda), que se acepta (el Zod manda), cuanto se puede
 * mandar (los limites), a quien le llega cada aviso (el filtro) y el latido que sostiene la conexion.
 *
 * - El socket se autentica con el mismo token de sesion que la API (JWT HS256). Sin token valido, no entra.
 * - Lo que llega se valida con Zod: lo que no encaja en el contrato se rechaza.
 * - El socket solo recibe **avisos** y hace **consultas de solo lectura**. Nada que mute datos pasa por aqui:
 *   eso va por HTTP, con su token y su proteccion.
 * - Los limites (tamano, mensajes por minuto, silencio) cortan el abuso antes de que Santo Tomas entienda.
 *
 * El transporte se lo entrega el consumidor (Deno: `Deno.upgradeWebSocket`; Workers: `WebSocketPair`): el plugin
 * no sabe de Deno ni de Workers, solo de sockets. El pegamento esta en `server.ts`.
 *
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular: https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/plugins.md
 */
import { verifyJwtHs256 } from "@Jeff-Aporta/DER/src/03-plugins/00-common/index.ts";
import { FILTER_TODOS, INTERVAL_LATIDO_MS, MAX_BYTES, MAX_POR_MINUTE, PARA_TODOS, TIMEOUT_SILENCE_MS, WINDOW_LIMIT_MS, VERSION_PROTOCOL, ZNotice, ZRequest } from "../schemas.ts";
import type { AttachmentSocket, ConfigServer, Diffusion, Socket, WebSocketLike } from "../schemas.ts";

/** Monta la sala para el consumidor, con su configuracion (secreto, emisor, sesion y consultas). */
export function createWebSocketRoom(cfg: ConfigServer): RoomWebSocket { return new RoomWebSocket(cfg); }

/** Convierte el WebSocket del transporte (Deno o Workers) en el socket que la sala entiende. */
export function adaptWebSocket(ws: WebSocketLike): Socket {
  return {
    enviar: (text: string) => ws.send(text),
    cerrar: (code?: number, reason?: string) => ws.close(code, reason),
  };
}
/** @deprecated Renombrado a `adaptWebSocket` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const adaptarWebSocket = adaptWebSocket;


/** La sala: los sockets conectados, con su identidad y su filtro. */
export class RoomWebSocket {
  readonly #sockets = new Map<string, AttachmentSocket>();
  readonly #cfg: ConfigServer;
  #latido: ReturnType<typeof setInterval> | undefined;

  constructor(cfg: ConfigServer) {
    this.#cfg = cfg;
    this.#latido = setInterval(() => this.#vigilar(), INTERVAL_LATIDO_MS);
  }

  /** Cierra la sala (al apagar el servidor). */
  cerrar(): void {
    if (this.#latido) clearInterval(this.#latido);
    for (const s of this.#sockets.values()) s.socket.cerrar(1001, "el servidor se apaga");
    this.#sockets.clear();
  }

  /** Cuantos sockets hay conectados. */
  get cantidad(): number { return this.#sockets.size; }

  /**
   * Entra un socket. El token se verifica **antes**: si no vale, se cierra con 4401 y no entra en la sala.
   * Devuelve el socket si entro, o `null` si se rechazo.
   */
  async entrar(socket: Socket, token: string | null): Promise<AttachmentSocket | null> {
    if (!token) {
      socket.cerrar(4401, "falta el token");
      return null;
    }
    let claims: Record<string, unknown>;
    try {
      claims = await verifyJwtHs256(
        token,
        this.#cfg.secreto,
        this.#cfg.emisor ? { issuer: this.#cfg.emisor } : {},
      );
    } catch {
      socket.cerrar(4401, "token invalido");
      return null;
    }
    if (this.#cfg.sesionValida && !(await this.#cfg.sesionValida(claims))) {
      socket.cerrar(4403, "sesion no valida");
      return null;
    }
    const identity = this.#cfg.identidad?.(claims) ?? {
      sub: String(claims["sub"] ?? ""),
      rol: String(claims["rol"] ?? ""),
      ref: null,
    };
    if (!identity.sub) {
      socket.cerrar(4401, "token sin identidad");
      return null;
    }
    const attachment: AttachmentSocket = {
      id: crypto.randomUUID(),
      identidad: identity,
      filtro: FILTER_TODOS,
      desde: new Date().toISOString(),
      ultimoLatido: Date.now(),
      ventana: Date.now(),
      cuenta: 0,
      socket,
    };
    this.#sockets.set(attachment.id, attachment);
    this.#enviar(attachment, {
      tipo: "hola",
      ts: new Date().toISOString(),
      version: VERSION_PROTOCOL,
      para: [identity.sub],
      datos: { filtro: attachment.filtro },
    });
    return attachment;
  }

  /** Sale un socket. */
  salir(id: string): void { this.#sockets.delete(id); }

  /**
   * Llega un mensaje del cliente. Se valida con Zod; si no encaja, se avisa y se sigue (no se cierra el socket:
   * un mensaje raro no es un ataque, y cerrarle al usuario por un error suyo seria peor).
   */
  async mensaje(id: string, text: string): Promise<void> {
    const attachment = this.#sockets.get(id);
    if (!attachment) return;
    attachment.ultimoLatido = Date.now();
    if (text.length > MAX_BYTES) {
      attachment.socket.cerrar(1009, "mensaje demasiado grande");
      this.#sockets.delete(id);
      return;
    }
    if (!this.#pasaElLimite(attachment)) {
      this.#enviar(attachment, {
        tipo: "error",
        ts: new Date().toISOString(),
        version: VERSION_PROTOCOL,
        para: [attachment.identidad.sub],
        datos: { motivo: "demasiados mensajes" },
      });
      return;
    }
    let crudo: unknown;
    try {
      crudo = JSON.parse(text);
    } catch {
      return;
    }
    const request = ZRequest.safeParse(crudo);
    if (!request.success) {
      this.#enviar(attachment, {
        tipo: "error",
        ts: new Date().toISOString(),
        version: VERSION_PROTOCOL,
        para: [attachment.identidad.sub],
        datos: { motivo: "peticion invalida" },
      });
      return;
    }
    const p = request.data;
    if (p.tipo === "suscribir") {
      if (p.filtro) attachment.filtro = p.filtro;
      this.#enviar(attachment, {
        tipo: "hola",
        ts: new Date().toISOString(),
        version: VERSION_PROTOCOL,
        para: [attachment.identidad.sub],
        datos: { filtro: attachment.filtro },
      });
      return;
    }
    // «consultar»: solo lectura. Si el consumidor no la define, se rechaza (nada de improvisar).
    if (!this.#cfg.consultar) {
      this.#enviar(attachment, {
        tipo: "error",
        ts: new Date().toISOString(),
        version: VERSION_PROTOCOL,
        para: [attachment.identidad.sub],
        datos: { motivo: "la consulta no esta disponible" },
      });
      return;
    }
    try {
      const data = await this.#cfg.consultar(p, attachment.identidad);
      this.#enviar(attachment, {
        tipo: "consulta",
        ts: new Date().toISOString(),
        version: VERSION_PROTOCOL,
        para: [attachment.identidad.sub],
        datos: { id: p.id, ...data },
      });
    } catch (e) {
      this.#enviar(attachment, {
        tipo: "error",
        ts: new Date().toISOString(),
        version: VERSION_PROTOCOL,
        para: [attachment.identidad.sub],
        datos: { motivo: e instanceof Error ? e.message : "error" },
      });
    }
  }

  /**
   * Publica un aviso. `para` = lista de destinatarios (cedulas) o «todos». Cada socket recibe lo que le toca segun
   * su filtro y su identidad.
   */
  publicar(d: Diffusion): void {
    const notice = {
      tipo: d.tipo,
      ts: new Date().toISOString(),
      version: VERSION_PROTOCOL,
      para: d.para === PARA_TODOS ? [] : (d.para ?? []),
      datos: d.datos,
    };
    if (!ZNotice.safeParse(notice).success) return;
    for (const s of this.#sockets.values()) {
      if (d.para === PARA_TODOS) {
        if (s.filtro !== FILTER_TODOS) continue;
        this.#enviar(s, notice);
        continue;
      }
      const para = d.para ?? [];
      if (!para.includes(s.identidad.sub)) continue;
      this.#enviar(s, notice);
    }
  }

  /** El latido: avisa a todos y cierra los que llevan demasiado callados. */
  #vigilar(): void {
    const ahora = Date.now();
    for (const s of [...this.#sockets.values()]) {
      if (ahora - s.ultimoLatido > TIMEOUT_SILENCE_MS) {
        s.socket.cerrar(1001, "silencio");
        this.#sockets.delete(s.id);
        continue;
      }
      this.#enviar(s, {
        tipo: "latido",
        ts: new Date().toISOString(),
        version: VERSION_PROTOCOL,
        para: [s.identidad.sub],
        datos: {},
      });
    }
  }

  /** Envia un aviso (si el Zod no lo acepta, no se manda: el contrato manda). */
  #enviar(s: AttachmentSocket, notice: Record<string, unknown>): void {
    const bien = ZNotice.safeParse(notice);
    if (!bien.success) return;
    try {
      s.socket.enviar(JSON.stringify(bien.data));
    } catch {
      this.#sockets.delete(s.id);
    }
  }

  /** El limite anti-abuso: mensajes por minuto y por socket. */
  #pasaElLimite(s: AttachmentSocket): boolean {
    const ahora = Date.now();
    if (ahora - s.ventana > WINDOW_LIMIT_MS) {
      s.ventana = ahora;
      s.cuenta = 0;
    }
    s.cuenta += 1;
    return s.cuenta <= MAX_POR_MINUTE;
  }
}
/** @deprecated Renombrado a `RoomWebSocket` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export { RoomWebSocket as SalaWebSocket };


/** El cliente del WebSocket (el que usa el navegador): con el mismo contrato que el servidor. */
export * from "./client.ts";

/* Alias de compatibilidad (migración de idioma, 11-dic-2026): el nombre viejo sigue funcionando para
   los consumidores que aún lo usan. Se retira en la Ola 6 del plan de idioma. */
/** @deprecated Renombrado a `createWebSocketRoom` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const createRoomWebSocket = createWebSocketRoom
/** @deprecated Renombrado a `createRoomWebSocket` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const crearSalaWebSocket = createRoomWebSocket;
;
