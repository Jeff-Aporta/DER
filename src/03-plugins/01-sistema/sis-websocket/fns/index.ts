/**
 * fns.ts — la LOGICA del WebSocket de DER: la sala, las reglas del contrato y los limites anti-abuso.
 *
 * Aqui vive todo lo que decide: quien entra (el pase manda), que se acepta (el Zod manda), cuanto se puede
 * mandar (los limites), a quien le llega cada aviso (el filtro) y el latido que sostiene la conexion.
 *
 * - El socket se abre con un **pase** de un solo uso (o, si el consumidor lo pide, con el token de sesion: OBSOLETO).
 *   El pase lo pide el cliente por HTTP (con la sesion en la cabecera) y viaja en la direccion: la credencial de la
 *   sesion NO viaja en ella. Sin pase valido, no entra; y al entrar se vuelve a comprobar la sesion.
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
import { FILTRO_TODOS, INTERVALO_LATIDO_MS, MAX_BYTES, MAX_POR_MINUTO, PARA_TODOS, TIMEOUT_SILENCIO_MS, VENTANA_LIMITE_MS, VERSION_PROTOCOLO, ZAviso, ZPeticion } from "../schemas.ts";
import type { AdjuntoSocket, ClaimsPase, ConfigServidor, Difusion, Socket, WebSocketLike } from "../schemas.ts";

/** Monta la sala para el consumidor, con su configuracion (secreto, emisor, sesion y consultas). */
export function crearSalaWebSocket(cfg: ConfigServidor): SalaWebSocket { return new SalaWebSocket(cfg); }

/** Convierte el WebSocket del transporte (Deno o Workers) en el socket que la sala entiende. */
export function adaptarWebSocket(ws: WebSocketLike): Socket {
  return {
    enviar: (texto: string) => ws.send(texto),
    cerrar: (codigo?: number, motivo?: string) => ws.close(codigo, motivo),
  };
}

/** La sala: los sockets conectados, con su identidad y su filtro. */
export class SalaWebSocket {
  readonly #sockets = new Map<string, AdjuntoSocket>();
  readonly #cfg: ConfigServidor;
  #latido: ReturnType<typeof setInterval> | undefined;

  constructor(cfg: ConfigServidor) {
    this.#cfg = cfg;
    this.#latido = setInterval(() => this.#vigilar(), INTERVALO_LATIDO_MS);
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
   * Entra un socket. La credencial se verifica **antes**: si no vale, se cierra con 4401 y no entra en la sala.
   *
   * La credencial es, en este orden: un **pase** del almacen (`cfg.pases`), o el token de sesion (OBSOLETO: solo si
   * el consumidor no declaro `soloPase`). Devuelve el socket si entro, o `null` si se rechazo.
   */
  async entrar(socket: Socket, credencial: string | null): Promise<AdjuntoSocket | null> {
    if (!credencial) {
      socket.cerrar(4401, "falta la credencial");
      return null;
    }
    const delPase = this.#cfg.pases?.gastar(credencial);
    if (delPase) return this.#entraConClaims(socket, delPase);
    if (this.#cfg.soloPase) {
      socket.cerrar(4401, "el canal se abre con un pase");
      return null;
    }
    let claims: Record<string, unknown>;
    try {
      claims = await verifyJwtHs256(
        credencial,
        this.#cfg.secreto,
        this.#cfg.emisor ? { issuer: this.#cfg.emisor } : {},
      );
    } catch {
      socket.cerrar(4401, "token invalido");
      return null;
    }
    return this.#entraConClaims(socket, claims);
  }

  /**
   * Entra con los claims (los del pase o los del token): se vuelve a comprobar la sesion (si se cerro entre la
   * peticion del pase y la conexion, no entra) y se deduce la identidad del servidor, nunca de lo que dice el cliente.
   */
  async #entraConClaims(socket: Socket, claims: ClaimsPase): Promise<AdjuntoSocket | null> {
    if (this.#cfg.sesionValida && !(await this.#cfg.sesionValida(claims))) {
      socket.cerrar(4403, "sesion no valida");
      return null;
    }
    const identidad = this.#cfg.identidad?.(claims) ?? {
      sub: String(claims["sub"] ?? ""),
      rol: String(claims["rol"] ?? ""),
      ref: null,
    };
    if (!identidad.sub) {
      socket.cerrar(4401, "token sin identidad");
      return null;
    }
    const adjunto: AdjuntoSocket = {
      id: crypto.randomUUID(),
      identidad,
      filtro: FILTRO_TODOS,
      desde: new Date().toISOString(),
      ultimoLatido: Date.now(),
      ventana: Date.now(),
      cuenta: 0,
      socket,
    };
    this.#sockets.set(adjunto.id, adjunto);
    this.#enviar(adjunto, {
      tipo: "hola",
      ts: new Date().toISOString(),
      version: VERSION_PROTOCOLO,
      para: [identidad.sub],
      datos: { filtro: adjunto.filtro },
    });
    return adjunto;
  }

  /** Sale un socket. */
  salir(id: string): void { this.#sockets.delete(id); }

  /**
   * Llega un mensaje del cliente. Se valida con Zod; si no encaja, se avisa y se sigue (no se cierra el socket:
   * un mensaje raro no es un ataque, y cerrarle al usuario por un error suyo seria peor).
   */
  async mensaje(id: string, texto: string): Promise<void> {
    const adjunto = this.#sockets.get(id);
    if (!adjunto) return;
    adjunto.ultimoLatido = Date.now();
    if (texto.length > MAX_BYTES) {
      adjunto.socket.cerrar(1009, "mensaje demasiado grande");
      this.#sockets.delete(id);
      return;
    }
    if (!this.#pasaElLimite(adjunto)) {
      this.#enviar(adjunto, {
        tipo: "error",
        ts: new Date().toISOString(),
        version: VERSION_PROTOCOLO,
        para: [adjunto.identidad.sub],
        datos: { motivo: "demasiados mensajes" },
      });
      return;
    }
    let crudo: unknown;
    try {
      crudo = JSON.parse(texto);
    } catch {
      return;
    }
    const peticion = ZPeticion.safeParse(crudo);
    if (!peticion.success) {
      this.#enviar(adjunto, {
        tipo: "error",
        ts: new Date().toISOString(),
        version: VERSION_PROTOCOLO,
        para: [adjunto.identidad.sub],
        datos: { motivo: "peticion invalida" },
      });
      return;
    }
    const p = peticion.data;
    if (p.tipo === "suscribir") {
      if (p.filtro) adjunto.filtro = p.filtro;
      this.#enviar(adjunto, {
        tipo: "hola",
        ts: new Date().toISOString(),
        version: VERSION_PROTOCOLO,
        para: [adjunto.identidad.sub],
        datos: { filtro: adjunto.filtro },
      });
      return;
    }
    // «consultar»: solo lectura. Si el consumidor no la define, se rechaza (nada de improvisar).
    if (!this.#cfg.consultar) {
      this.#enviar(adjunto, {
        tipo: "error",
        ts: new Date().toISOString(),
        version: VERSION_PROTOCOLO,
        para: [adjunto.identidad.sub],
        datos: { motivo: "la consulta no esta disponible" },
      });
      return;
    }
    try {
      const datos = await this.#cfg.consultar(p, adjunto.identidad);
      this.#enviar(adjunto, {
        tipo: "consulta",
        ts: new Date().toISOString(),
        version: VERSION_PROTOCOLO,
        para: [adjunto.identidad.sub],
        datos: { id: p.id, ...datos },
      });
    } catch (e) {
      this.#enviar(adjunto, {
        tipo: "error",
        ts: new Date().toISOString(),
        version: VERSION_PROTOCOLO,
        para: [adjunto.identidad.sub],
        datos: { motivo: e instanceof Error ? e.message : "error" },
      });
    }
  }

  /**
   * Publica un aviso. `para` = lista de destinatarios (cedulas) o «todos». Cada socket recibe lo que le toca segun
   * su filtro y su identidad.
   */
  publicar(d: Difusion): void {
    const aviso = {
      tipo: d.tipo,
      ts: new Date().toISOString(),
      version: VERSION_PROTOCOLO,
      para: d.para === PARA_TODOS ? [] : (d.para ?? []),
      datos: d.datos,
    };
    if (!ZAviso.safeParse(aviso).success) return;
    for (const s of this.#sockets.values()) {
      if (d.para === PARA_TODOS) {
        if (s.filtro !== FILTRO_TODOS) continue;
        this.#enviar(s, aviso);
        continue;
      }
      const para = d.para ?? [];
      if (!para.includes(s.identidad.sub)) continue;
      this.#enviar(s, aviso);
    }
  }

  /** El latido: avisa a todos y cierra los que llevan demasiado callados. */
  #vigilar(): void {
    const ahora = Date.now();
    for (const s of [...this.#sockets.values()]) {
      if (ahora - s.ultimoLatido > TIMEOUT_SILENCIO_MS) {
        s.socket.cerrar(1001, "silencio");
        this.#sockets.delete(s.id);
        continue;
      }
      this.#enviar(s, {
        tipo: "latido",
        ts: new Date().toISOString(),
        version: VERSION_PROTOCOLO,
        para: [s.identidad.sub],
        datos: {},
      });
    }
  }

  /** Envia un aviso (si el Zod no lo acepta, no se manda: el contrato manda). */
  #enviar(s: AdjuntoSocket, aviso: Record<string, unknown>): void {
    const bien = ZAviso.safeParse(aviso);
    if (!bien.success) return;
    try {
      s.socket.enviar(JSON.stringify(bien.data));
    } catch {
      this.#sockets.delete(s.id);
    }
  }

  /** El limite anti-abuso: mensajes por minuto y por socket. */
  #pasaElLimite(s: AdjuntoSocket): boolean {
    const ahora = Date.now();
    if (ahora - s.ventana > VENTANA_LIMITE_MS) {
      s.ventana = ahora;
      s.cuenta = 0;
    }
    s.cuenta += 1;
    return s.cuenta <= MAX_POR_MINUTO;
  }
}

/** El cliente del WebSocket (el que usa el navegador): con el mismo contrato que el servidor. */
export * from "./cliente.ts";

/** El almacen de pases: el pase de un solo uso con el que se abre el canal. */
export * from "./pases.ts";
