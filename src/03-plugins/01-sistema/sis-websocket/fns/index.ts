/**
 * fns/index.ts — la LOGICA del WebSocket de DER: la sala, las reglas del contrato y los limites anti-abuso.
 *
 * Aqui vive todo lo que decide: quien entra (el pase manda), que se acepta (el Zod manda), cuanto se puede
 * mandar (los limites), a quien le llega cada aviso (el bus y la sala) y el latido que sostiene la conexion.
 *
 * - El socket se abre con un **pase** de un solo uso (o, si el consumidor lo pide, con el token de sesion: OBSOLETO).
 *   El pase lo pide el cliente por HTTP (con la sesion en la cabecera) y viaja en la direccion: la credencial de la
 *   sesion NO viaja en ella. Sin pase valido, no entra; y al entrar se vuelve a comprobar la sesion.
 * - Lo que llega se valida con Zod: lo que no encaja en el contrato se rechaza.
 * - El socket **lee** («pedir»): la peticion entra al MISMO Router que una HTTP (sesion, permiso, Zod y ganchos). Lo
 *   que muta datos SIEMPRE va por HTTP, con su token y su proteccion.
 * - El socket **entra** en una sala («entrar»): solo entra quien puede leer lo que la sala mira, y el permiso se
 *   vuelve a comprobar mientras esta dentro (revision en vivo: un rol que se quita, una sesion que se cierra o una
 *   persona que se da de baja, se nota sin sondeos).
 * - Los limites (tamano, mensajes por minuto, silencio) cortan el abuso antes de que Santo Tomas entienda.
 *
 * El transporte se lo entrega el consumidor (Deno: `Deno.upgradeWebSocket`; Workers: `WebSocketPair`): el plugin
 * no sabe de Deno ni de Workers, solo de sockets. El pegamento esta en `server.ts`.
 *
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/plugins.md
 */
import { servicios, verifyJwtHs256 } from "@Jeff-Aporta/DER/src/03-plugins/00-common/index.ts";
import { CABECERA_EMPRESA, FILTRO_TODOS, INTERVALO_LATIDO_MS, INTERVALO_REVISION_MS, MAX_BYTES, MAX_POR_MINUTO, NOMBRE_CAPACIDAD_PERMISOS, ORIGEN_CANAL, PARA_TODOS, TIMEOUT_SILENCIO_MS, VENTANA_LIMITE_MS, VERSION_PROTOCOLO, ZAviso, ZEntrada, ZPermisos, ZPresencia, ZRespuesta, ZSobre } from "../schemas.ts";
import type { AdjuntoSocket, Bus, ClaimsPase, ConfigServidor, ContextoCanal, Difusion, EventoBus, PeticionEntrar, PeticionPedir, PeticionSalir, Presencia, ProveedorPermisosVivo, SesionViva, Socket, WebSocketLike } from "../schemas.ts";
import { crearBusEnMemoria } from "./bus.ts";
import { puedeEntrarEnSala, leerPorElCanal, empresaDeLaPeticion, empresaDeLaSesion } from "./canal.ts";
import { Salas } from "./salas.ts";

/** Monta la sala para el consumidor, con su configuracion (secreto, emisor, sesion y consultas). */
export function crearSalaWebSocket(cfg: ConfigServidor): SalaWebSocket { return new SalaWebSocket(cfg); }

/** Convierte el WebSocket del transporte (Deno o Workers) en el socket que la sala entiende. */
export function adaptarWebSocket(ws: WebSocketLike): Socket {
  return {
    enviar: (texto: string) => ws.send(texto),
    cerrar: (codigo?: number, motivo?: string) => ws.close(codigo, motivo),
  };
}

/** El nombre de una sala valida (sin `..` ni ruta absoluta: la sala es un camino dentro del API). */
function esSalaValida(sala: string): boolean {
  if (!sala || sala.length > 200) return false;
  if (sala.startsWith("/")) return false;
  if (sala.includes("..")) return false;
  return true;
}

/** La sala: los sockets conectados, con su identidad, su filtro y sus salas. */
export class SalaWebSocket {
  readonly #sockets = new Map<string, AdjuntoSocket>();
  readonly #cfg: ConfigServidor;
  readonly #bus: Bus;
  readonly #salas: Salas;
  /** La ultima autorizacion de una persona en una sala (la revision en vivo la refresca). */
  readonly #permisos = new Map<string, { puede: boolean; cuando: number }>();
  #latido: ReturnType<typeof setInterval> | undefined;
  #revision: ReturnType<typeof setInterval> | undefined;
  #soltarBus: (() => void) | undefined;
  #soltarPermisos: (() => void) | undefined;
  #revisando = false;

  constructor(cfg: ConfigServidor) {
    this.#cfg = cfg;
    this.#bus = cfg.bus ?? crearBusEnMemoria();
    this.#salas = new Salas((id) => this.#sockets.get(id)?.identidad.sub ?? "");
    this.#latido = setInterval(() => this.#vigilar(), INTERVALO_LATIDO_MS);
    const revision = cfg.revisionMs ?? INTERVALO_REVISION_MS;
    if (revision > 0) this.#revision = setInterval(() => void this.#revisar(), revision);
    this.#soltarBus = this.#bus.suscribir((evento) => this.#recibir(evento));
    this.#soltarPermisos = this.#escucharPermisos();
  }

  /** Cierra la sala (al apagar el servidor). */
  cerrar(): void {
    if (this.#latido) clearInterval(this.#latido);
    if (this.#revision) clearInterval(this.#revision);
    this.#soltarBus?.();
    this.#soltarPermisos?.();
    for (const s of this.#sockets.values()) {
      this.#salas.salirDe(s.id);
      s.socket.cerrar(1001, "el servidor se apaga");
    }
    this.#sockets.clear();
    this.#permisos.clear();
  }

  /** Cuantos sockets hay conectados. */
  get cantidad(): number { return this.#sockets.size; }

  /** Quien esta en una sala (una vez por persona, no por pestana). */
  presencia(sala: string): Presencia { return this.#salas.presencia(sala); }

  /** Las salas en las que esta un socket. */
  salasDe(id: string): string[] { return this.#salas.salasDe(id); }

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
      claims: { ...claims },
      filtro: FILTRO_TODOS,
      desde: new Date().toISOString(),
      ultimoLatido: Date.now(),
      ventana: Date.now(),
      cuenta: 0,
      n: 0,
      salas: [],
      socket,
    };
    this.#sockets.set(adjunto.id, adjunto);
    this.#manda(adjunto, "hola", { filtro: adjunto.filtro });
    return adjunto;
  }

  /** Sale un socket (y de todas sus salas). */
  salir(id: string): void {
    const adjunto = this.#sockets.get(id);
    if (!adjunto) return;
    for (const sala of this.#salas.salirDe(id)) this.#avisaPresencia(sala);
    this.#sockets.delete(id);
  }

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
      this.#manda(adjunto, "error", { motivo: "demasiados mensajes" });
      return;
    }
    let crudo: unknown;
    try {
      crudo = JSON.parse(texto);
    } catch {
      return;
    }
    const entrada = ZEntrada.safeParse(crudo);
    if (!entrada.success) {
      this.#manda(adjunto, "error", { motivo: "peticion invalida" });
      return;
    }
    const p = entrada.data;
    if (p.tipo === "pedir") {
      await this.#pedir(adjunto, p);
      return;
    }
    if (p.tipo === "entrar") {
      await this.#entrarEnSala(adjunto, p);
      return;
    }
    if (p.tipo === "salir") {
      this.#salirDeSala(adjunto, p);
      this.#responde(adjunto, p.id, 200, null);
      return;
    }
    // «suscribir» (version 1): cambia el filtro de lo que le llega.
    if (p.tipo === "suscribir") {
      if (p.filtro) adjunto.filtro = p.filtro;
      this.#manda(adjunto, "hola", { filtro: adjunto.filtro });
      return;
    }
    // «consultar» (version 1): solo lectura. Si el consumidor no la define, se rechaza (nada de improvisar).
    if (!this.#cfg.consultar) {
      this.#manda(adjunto, "error", { motivo: "la consulta no esta disponible" });
      return;
    }
    try {
      const datos = await this.#cfg.consultar(p, adjunto.identidad);
      this.#manda(adjunto, "consulta", { id: p.id, ...datos });
    } catch (e) {
      this.#manda(adjunto, "error", { motivo: e instanceof Error ? e.message : "error" });
    }
  }

  /**
   * Publica un aviso. `para` = lista de destinatarios (cedulas) o «todos». Cada socket recibe lo que le toca segun
   * su filtro y su identidad.
   */
  publicar(d: Difusion): void {
    const sobre = {
      tipo: d.tipo,
      ts: new Date().toISOString(),
      version: VERSION_PROTOCOLO,
      para: d.para === PARA_TODOS ? [] : (d.para ?? []),
      datos: d.datos,
    };
    if (!ZSobre.safeParse(sobre).success) return;
    const evento: EventoBus = d.para === PARA_TODOS ? { destino: "todos", mensaje: sobre } : { destino: "personas", personas: d.para ?? [], mensaje: sobre };
    this.#bus.publicar(evento);
  }

  /**
   * Publica en una SALA: solo llega a quien sigue pudiendo mirar lo que la sala mira (el permiso se comprueba al
   * enviar, no solo al entrar).
   */
  publicarEnSala(sala: string, aviso: { tipo: string; datos: Record<string, unknown> }): void {
    const sobre = { tipo: aviso.tipo, ts: new Date().toISOString(), version: VERSION_PROTOCOLO, para: [], datos: aviso.datos };
    if (!ZSobre.safeParse(sobre).success) return;
    this.#bus.publicar({ destino: "sala", sala, mensaje: sobre });
  }

  // ================================================================ el canal (pedir y salas)

  /** La peticion «pedir»: la lectura entra al MISMO Router que una HTTP. */
  async #pedir(adjunto: AdjuntoSocket, p: PeticionPedir): Promise<void> {
    const enrutador = this.#cfg.enrutador;
    if (!enrutador) {
      this.#responde(adjunto, p.id, 503, { error: "el canal no tiene enrutador" });
      return;
    }
    const sesion = this.#sesionDe(adjunto);
    const empresa = empresaDeLaPeticion(sesion, p.empresa);
    if (empresa.error) {
      this.#responde(adjunto, p.id, 403, { error: empresa.error });
      return;
    }
    const ctx = this.#contextoDe(adjunto, empresa.valor);
    const lectura = await leerPorElCanal(ctx, p);
    this.#responde(adjunto, p.id, lectura.estado, lectura.datos);
  }

  /** La peticion «entrar»: solo entra quien puede leer lo que la sala mira. */
  async #entrarEnSala(adjunto: AdjuntoSocket, p: PeticionEntrar): Promise<void> {
    const enrutador = this.#cfg.enrutador;
    if (!enrutador) {
      this.#responde(adjunto, p.id, 503, { error: "el canal no tiene enrutador" });
      return;
    }
    if (!esSalaValida(p.sala)) {
      this.#responde(adjunto, p.id, 400, { error: "sala no valida" });
      return;
    }
    const sesion = this.#sesionDe(adjunto);
    const empresa = empresaDeLaSesion(sesion) || null;
    const puede = await puedeEntrarEnSala(this.#contextoDe(adjunto, empresa), p.sala);
    if (!puede) {
      this.#responde(adjunto, p.id, 403, { error: "no puedes entrar en esa sala" });
      return;
    }
    this.#salas.entrar(p.sala, adjunto.id);
    if (!adjunto.salas.includes(p.sala)) adjunto.salas.push(p.sala);
    this.#permisos.set(`${adjunto.identidad.sub}|${p.sala}`, { puede: true, cuando: Date.now() });
    this.#responde(adjunto, p.id, 200, null);
    this.#avisaPresencia(p.sala);
  }

  /** La peticion «salir»: se sale de la sala (y se avisa de la presencia). */
  #salirDeSala(adjunto: AdjuntoSocket, p: PeticionSalir): void {
    this.#salas.salir(p.sala, adjunto.id);
    adjunto.salas = adjunto.salas.filter((s) => s !== p.sala);
    this.#permisos.delete(`${adjunto.identidad.sub}|${p.sala}`);
    this.#avisaPresencia(p.sala);
  }

  /** El contexto de lectura de un socket (la sesion, su empresa y el enrutador). */
  #contextoDe(adjunto: AdjuntoSocket, empresa: string | null): ContextoCanal {
    return {
      enrutador: this.#cfg.enrutador!,
      sesion: this.#sesionDe(adjunto),
      empresa,
      cabeceraEmpresa: this.#cfg.cabeceraEmpresa ?? CABECERA_EMPRESA,
      origen: this.#cfg.origen ?? ORIGEN_CANAL,
    };
  }

  /** Avisa de que cambio lo que puedes hacer: el navegador vuelve a pedir lo que tiene en pantalla. */
  #avisaPermisos(adjunto: AdjuntoSocket): void {
    this.#manda(adjunto, "permisos", { ...ZPermisos.parse({}) });
  }

  /** La sesion del socket (la del pase: la misma que lleva por HTTP). */
  #sesionDe(adjunto: AdjuntoSocket): SesionViva {
    return { id: adjunto.identidad.sub, claims: adjunto.claims };
  }

  /** Avisa a la sala de quien hay dentro (una vez por persona). */
  #avisaPresencia(sala: string): void {
    const presencia = this.#salas.presencia(sala);
    if (!ZPresencia.safeParse(presencia).success) return;
    for (const id of this.#salas.miembros(sala)) {
      const adjunto = this.#sockets.get(id);
      if (adjunto) this.#manda(adjunto, "presencia", { ...presencia });
    }
  }

  // ================================================================ revision en vivo

  /**
   * Escucha los sucesos de permisos (la capacidad `permisos.quienes`): cuando cambia lo que se puede hacer, se
   * revisa en vez de esperar al reloj (sin sondeos y sin retraso).
   */
  #escucharPermisos(): (() => void) | undefined {
    const proveedor = servicios.servicio<ProveedorPermisosVivo>(NOMBRE_CAPACIDAD_PERMISOS);
    if (!proveedor) return undefined;
    return proveedor.alCambiar(() => void this.#revisar(true));
  }

  /**
   * La revision en vivo: comprueba la sesion de quien esta conectado y vuelve a comprobar el permiso de cada sala.
   * - Una sesion que se cerro (en otra pestana): el socket se cierra.
   * - Un rol que se quito, o una persona que se dio de baja: se sale de la sala y se avisa («permisos»).
   */
  async #revisar(forzar = false): Promise<void> {
    if (this.#revisando) return;
    this.#revisando = true;
    try {
      const ttl = this.#cfg.revisionMs ?? INTERVALO_REVISION_MS;
      const ahora = Date.now();
      for (const adjunto of [...this.#sockets.values()]) {
        if (this.#cfg.sesionValida && !(await this.#cfg.sesionValida(adjunto.claims))) {
          this.#cierra(adjunto, 4403, "sesion no valida");
          continue;
        }
        for (const sala of this.#salas.salasDe(adjunto.id)) {
          const clave = `${adjunto.identidad.sub}|${sala}`;
          const previa = this.#permisos.get(clave);
          const vigente = previa !== undefined && ahora - previa.cuando < ttl;
          if (!forzar && vigente) continue;
          const puede = await this.#puedeEntrar(adjunto, sala);
          this.#permisos.set(clave, { puede, cuando: Date.now() });
          if (puede) continue;
          this.#salas.salir(sala, adjunto.id);
          adjunto.salas = adjunto.salas.filter((s) => s !== sala);
          this.#avisaPermisos(adjunto);
          this.#avisaPresencia(sala);
        }
      }
    } finally {
      this.#revisando = false;
    }
  }

  /** Si el socket puede seguir en la sala (la misma lectura que por HTTP). */
  async #puedeEntrar(adjunto: AdjuntoSocket, sala: string): Promise<boolean> {
    const enrutador = this.#cfg.enrutador;
    if (!enrutador) return false;
    const empresa = empresaDeLaSesion(this.#sesionDe(adjunto)) || null;
    return await puedeEntrarEnSala(this.#contextoDe(adjunto, empresa), sala);
  }

  // ================================================================ el bus y los envios

  /** Llega un evento del bus: se reparte a los sockets que lo tocan. */
  #recibir(evento: EventoBus): void {
    if (evento.destino === "todos") {
      for (const s of this.#sockets.values()) {
        if (s.filtro !== FILTRO_TODOS) continue;
        this.#mandaEvento(s, evento.mensaje);
      }
      return;
    }
    if (evento.destino === "personas") {
      const personas = evento.personas ?? [];
      for (const s of this.#sockets.values()) {
        if (!personas.includes(s.identidad.sub)) continue;
        this.#mandaEvento(s, evento.mensaje);
      }
      return;
    }
    const sala = evento.sala ?? "";
    for (const id of this.#salas.miembros(sala)) {
      const s = this.#sockets.get(id);
      if (!s) continue;
      if (!this.#permisos.get(`${s.identidad.sub}|${sala}`)?.puede) continue;
      this.#mandaEvento(s, evento.mensaje);
    }
  }

  /** Envia un mensaje del protocolo (el numero de mensaje crece por conexion). */
  #manda(s: AdjuntoSocket, tipo: string, datos: Record<string, unknown>): void {
    s.n += 1;
    const sobre = { tipo, ts: new Date().toISOString(), version: VERSION_PROTOCOLO, para: [s.identidad.sub], datos: { ...datos, n: s.n } };
    if (!ZAviso.safeParse(sobre).success) return;
    this.#envia(s, sobre);
  }

  /** Envia un aviso de la APP (el que publica el consumidor: su `tipo` es el de su app). */
  #mandaEvento(s: AdjuntoSocket, evento: { tipo: string; ts: string; version: string; para: string[]; datos: Record<string, unknown> }): void {
    s.n += 1;
    const sobre = { ...evento, datos: { ...evento.datos, n: s.n } };
    if (!ZSobre.safeParse(sobre).success) return;
    this.#envia(s, sobre);
  }

  /** Manda el sobre al socket (si el envio falla, el socket se aparta). */
  #envia(s: AdjuntoSocket, sobre: { tipo: string; ts: string; version: string; para: string[]; datos: Record<string, unknown> }): void {
    try {
      s.socket.enviar(JSON.stringify(sobre));
    } catch {
      this.#sockets.delete(s.id);
    }
  }

  /** La respuesta a una peticion del socket (lo mismo que contestaria la HTTP). */
  #responde(s: AdjuntoSocket, id: string, estado: number, datos: unknown): void {
    const contenido = { id, estado, datos };
    if (!ZRespuesta.safeParse(contenido).success) return;
    this.#manda(s, "respuesta", { ...contenido });
  }

  /** Cierra un socket (y lo saca de sus salas). */
  #cierra(s: AdjuntoSocket, codigo: number, motivo: string): void {
    for (const sala of this.#salas.salirDe(s.id)) this.#avisaPresencia(sala);
    this.#sockets.delete(s.id);
    try {
      s.socket.cerrar(codigo, motivo);
    } catch {
      /* el socket ya estaba cerrado */
    }
  }

  /** El latido: avisa a todos y cierra los que llevan demasiado callados. */
  #vigilar(): void {
    const ahora = Date.now();
    for (const s of [...this.#sockets.values()]) {
      if (ahora - s.ultimoLatido > TIMEOUT_SILENCIO_MS) {
        this.#cierra(s, 1001, "silencio");
        continue;
      }
      this.#manda(s, "latido", {});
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

/** El bus del canal (el de ahora, en memoria). */
export * from "./bus.ts";

/** Las salas del canal (quien esta en cada una). */
export * from "./salas.ts";

/** La lectura por el canal (la peticion que entra al Router). */
export * from "./canal.ts";
