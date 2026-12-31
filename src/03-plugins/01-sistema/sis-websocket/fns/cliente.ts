/**
 * cliente.ts — el canal en vivo del NAVEGADOR: UN socket para todas las entidades.
 *
 * El socket es otro transporte, no otra API: lo que se pide por el canal entra al MISMO Router que una HTTP (misma
 * sesion, mismo permiso, mismo Zod y mismos ganchos). Lo que muta datos SIEMPRE va por HTTP.
 *
 * ```ts
 * const vivo = crearVivo({ url: "wss://api.peon.app/api/ws", pase: () => pedirPase() });
 * vivo.oir("cambio", (datos) => repintar());
 * vivo.entrar("tiquetes/123");
 * const datos = await vivo.pedir("tiquetes?q=...");
 * ```
 *
 * Lo que hace (y lo que NO hace):
 *
 * - **Un socket por pestana** para todas las entidades: los componentes no abren sockets ni temporizadores.
 * - **Las rafagas se juntan**: 50 cambios en 200 ms son UNA sola peticion, y dos pantallas que piden lo mismo
 *   comparten la respuesta.
 * - **Vuelve solo tras una caida**: espera creciente de 0,5 a 30 s, y AL INSTANTE si la red vuelve o la pestana se
 *   ve otra vez (`online`, `focus`, `pageshow` y `visibilitychange`). Mientras tanto avisa, en pequeno, de que esta
 *   sin conexion en vivo. No sondea.
 * - **La puesta al dia es UNICA**: si falta un numero de mensaje (`n`) o el canal vuelve, avisa una vez ("puesta") para
 *   que la app vuelva a pedir lo que tiene en pantalla. Nada mas.
 *
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/plugins.md
 */
import type { PeticionCanal, RespuestaCanal } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import {
  ESTADO_ABIERTO,
  ESTADO_CONECTANDO,
  ESPERA_MAX_MS,
  ESPERA_MIN_MS,
  MAX_BYTES,
  PARAM_PASE,
  PARAM_TOKEN,
  SILENCIO_CANAL_MS,
  VENTANA_RAFTA_MS,
  ZAviso,
  ZRespuesta,
} from "../schemas.ts";
import type { ClienteWebSocket, DiagnosticoVivo, EntornoVivo, EscuchaVivo, EstadoCanal, MotivoPuesta, OpcionesCliente, OpcionesVivo, SocketVivo, Vivo } from "../schemas.ts";

/**
 * El entorno del navegador: el reloj, el socket y los oyentes de la ventana. Lo que el navegador da (y lo que las
 * pruebas falsean).
 */
function entornoDeNavegador(): EntornoVivo {
  return {
    ahora: () => Date.now(),
    socket: (url: string): SocketVivo => socketDeNavegador(url),
    visible: () => visibleDeNavegador(),
    alEvento: (objetivo, tipo, fn) => {
      const escucha = escuchaDe(objetivo);
      if (!escucha) return () => {};
      escucha.addEventListener(tipo, fn);
      return () => { escucha.removeEventListener(tipo, fn); };
    },
  };
}

/** El `WebSocket` de la plataforma, con la misma forma que el socket que el canal entiende. */
function socketDeNavegador(url: string): SocketVivo {
  const ws = new WebSocket(url);
  return {
    send: (datos: string) => { ws.send(datos); },
    close: () => { ws.close(); },
    get readyState(): number { return ws.readyState; },
    alAbrir: (fn: () => void) => { ws.onopen = () => { fn(); }; },
    alMensaje: (fn: (texto: string) => void) => { ws.onmessage = (e) => { fn(String(e.data ?? "")); }; },
    alCerrar: (fn: () => void) => { ws.onclose = () => { fn(); }; },
    alError: (fn: () => void) => { ws.onerror = () => { fn(); }; },
  };
}

/** El objeto que oye los eventos (la ventana o el documento), si el navegador lo tiene. */
function escuchaDe(objetivo: "ventana" | "documento"): EscuchaVivo | null {
  const clave = objetivo === "ventana" ? "window" : "document";
  const valor: unknown = Reflect.get(globalThis, clave);
  if (!valor || typeof valor !== "object") return null;
  const oye: unknown = Reflect.get(valor, "addEventListener");
  const calla: unknown = Reflect.get(valor, "removeEventListener");
  if (typeof oye !== "function" || typeof calla !== "function") return null;
  return {
    addEventListener: (tipo: string, fn: () => void) => { oye.call(valor, tipo, fn); },
    removeEventListener: (tipo: string, fn: () => void) => { calla.call(valor, tipo, fn); },
  };
}

/** Si la pestana se esta viendo (si no se puede saber, se supone que si). */
function visibleDeNavegador(): boolean {
  const valor: unknown = Reflect.get(globalThis, "document");
  if (!valor || typeof valor !== "object") return true;
  const estado: unknown = Reflect.get(valor, "visibilityState");
  if (typeof estado !== "string") return true;
  return estado !== "hidden";
}

/**
 * El canal en vivo del navegador: UN socket para todas las entidades.
 *
 * - `oir`: oye un tipo de aviso (`cambio`, `presencia`, `permisos`, `puesta`…).
 * - `entrar` / `salir`: la sala (solo entra quien puede mirar lo que la sala mira).
 * - `pedir`: la MISMA lectura que por HTTP (el Router la ve igual), con las rafagas juntadas y las respuestas
 *   iguales compartidas.
 * - `estado` / `abierto`: en que punto esta la conexion.
 * - `despertar`: vuelve al instante (la red vuelve o la pestana se ve otra vez).
 * - `cerrar`: no deja ni socket, ni temporizador, ni oyente.
 */
export function crearVivo(opciones: OpcionesVivo): Vivo {
  const entorno = opciones.entorno ?? entornoDeNavegador();
  const ventanaRafta = opciones.ventanaRafta ?? VENTANA_RAFTA_MS;
  const esperaMin = opciones.esperaMin ?? ESPERA_MIN_MS;
  const esperaMax = opciones.esperaMax ?? ESPERA_MAX_MS;
  const oyentes = new Map<string, Set<(datos: Record<string, unknown>) => void>>();
  const esperas = new Map<string, (respuesta: RespuestaCanal | null) => void>();
  const vivas = new Map<string, { promesa: Promise<RespuestaCanal | null>; expira: number }>();
  const salas = new Set<string>();
  const escuchas: (() => void)[] = [];
  let socket: SocketVivo | null = null;
  let estado: EstadoCanal = "desconectado";
  let intentos = 0;
  let temporizador: ReturnType<typeof setTimeout> | undefined;
  let ultimoN = 0;
  let pendientePuesta = false;
  let huboConexion = false;
  let oido = 0;
  let cerrado = false;
  let deseado = true;
  let secuencia = 0;

  /** El reloj del entorno. */
  const ahora = (): number => entorno.ahora();
  /** La marca de tiempo de un mensaje (la que lleva el contrato). */
  const ts = (): string => new Date(entorno.ahora()).toISOString();
  /** Un id de peticion (el que empareja la respuesta con lo que se pidio). */
  const idNuevo = (): string => {
    secuencia += 1;
    return `${entorno.ahora().toString(36)}-${secuencia.toString(36)}`;
  };

  /** Reparte un aviso a quien lo espera (un oyente que falla no tumba a los demas). */
  const avisa = (tipo: string, datos: Record<string, unknown>): void => {
    for (const fn of oyentes.get(tipo) ?? []) {
      try {
        fn(datos);
      } catch { /* un oyente que falla no tumba los demas */ }
    }
  };

  /** Cambia el estado del canal (y avisa a quien lo mira). */
  const cambiaEstado = (nuevo: EstadoCanal): void => {
    if (nuevo === estado) return;
    estado = nuevo;
    opciones.alEstado?.(nuevo);
  };

  /** Suelta las peticiones en vuelo (el que las espera cae a HTTP). */
  const sueltaPendientes = (): void => {
    for (const resuelve of esperas.values()) resuelve(null);
    esperas.clear();
    vivas.clear();
  };

  /**
   * La puesta al dia: UNA vez por episodio. Si falta un numero de mensaje o el canal vuelve, se avisa una sola vez
   * para que la app vuelva a pedir lo que tiene en pantalla. Nada mas.
   */
  const poneAlDia = (motivo: MotivoPuesta): void => {
    if (cerrado || !pendientePuesta) return;
    pendientePuesta = false;
    avisa("puesta", { motivo });
  };

  /** Envia un mensaje del contrato (si el canal esta abierto). */
  const envia = (mensaje: Record<string, unknown>): boolean => {
    const s = socket;
    if (!s || s.readyState !== ESTADO_ABIERTO) return false;
    try {
      s.send(JSON.stringify(mensaje));
      return true;
    } catch {
      return false;
    }
  };

  /** Prepara una espera: la promesa que se resuelve con la respuesta del servidor. */
  const esperaRespuesta = (id: string): Promise<RespuestaCanal | null> => {
    let resuelve!: (respuesta: RespuestaCanal | null) => void;
    const promesa = new Promise<RespuestaCanal | null>((r) => { resuelve = r; });
    esperas.set(id, resuelve);
    return promesa;
  };

  /** La credencial de esta conexion: un pase nuevo (una llamada por conexion) o, si el consumidor todavia usa la via vieja, el token (OBSOLETO). `null` = no se pudo pedir el pase: se reintenta. */
  const credencialDe = async (): Promise<string | null> => {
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

  /** Conecta (o reconecta): si ya esta abierto, no hace nada. */
  const conectar = (): void => {
    if (cerrado || !deseado) return;
    if (socket && (socket.readyState === ESTADO_ABIERTO || socket.readyState === ESTADO_CONECTANDO)) return;
    if (temporizador) {
      clearTimeout(temporizador);
      temporizador = undefined;
    }
    cambiaEstado(intentos > 0 ? "reintentando" : "conectando");
    void abrir();
  };

  /** Pide la credencial y abre el socket con ella. */
  const abrir = async (): Promise<void> => {
    const credencial = await credencialDe();
    if (cerrado || !deseado) return;
    if (credencial === null) {
      reintenta();
      return;
    }
    const param = opciones.pase ? PARAM_PASE : (credencial ? PARAM_TOKEN : "");
    const sufijo = param ? `${param}=${encodeURIComponent(credencial)}` : "";
    const url = sufijo ? `${opciones.url}${opciones.url.includes("?") ? "&" : "?"}${sufijo}` : opciones.url;
    const s = entorno.socket(url);
    socket = s;
    s.alAbrir(() => {
      intentos = 0;
      ultimoN = 0;
      cambiaEstado("conectado");
      opciones.alAbrir?.();
      // la conexion nueva no tiene las salas: se vuelven a entrar (una por sala).
      for (const sala of salas) envia({ tipo: "entrar", id: idNuevo(), ts: ts(), sala });
      // el canal VOLVIO tras una caida: se pone al dia UNA vez.
      if (huboConexion) {
        pendientePuesta = true;
        poneAlDia("reconexion");
      }
      huboConexion = true;
    });
    s.alMensaje((texto: string) => { recibe(texto); });
    s.alCerrar(() => {
      if (socket !== s) return;
      socket = null;
      cambiaEstado(deseado ? "reintentando" : "desconectado");
      opciones.alCerrar?.();
      sueltaPendientes();
      if (deseado) reintenta();
    });
    s.alError(() => {
      try {
        s.close();
      } catch { /* ya estaba cerrado */ }
    });
  };

  /** Reintenta con espera creciente (de 0,5 a 30 s): si el servidor no esta, no se le martillea. */
  const reintenta = (): void => {
    if (cerrado || !deseado || temporizador) return;
    intentos += 1;
    cambiaEstado("reintentando");
    const espera = Math.min(esperaMax, esperaMin * 2 ** Math.min(intentos, 6));
    temporizador = setTimeout(() => {
      temporizador = undefined;
      conectar();
    }, espera);
  };

  /** El canal parece abierto y ya no lleva nada: se suelta y se abre otro, al instante. */
  const rota = (): void => {
    const s = socket;
    socket = null;
    if (s) {
      try {
        s.close();
      } catch { /* ya estaba cerrado */ }
    }
    sueltaPendientes();
    intentos = 0;
    cambiaEstado("reintentando");
    conectar();
  };

  /** Llega un mensaje del servidor: se valida con el MISMO Zod y se reparte. */
  const recibe = (texto: string): void => {
    if (!texto || texto.length > MAX_BYTES) return;
    oido = ahora();
    let crudo: unknown;
    try {
      crudo = JSON.parse(texto);
    } catch {
      return;
    }
    const aviso = ZAviso.safeParse(crudo);
    if (!aviso.success) return;
    const a = aviso.data;
    const n = a.datos["n"];
    if (typeof n === "number") {
      // falta un numero: algo se perdio en el camino (se pone al dia UNA vez).
      if (ultimoN > 0 && n > ultimoN + 1) {
        pendientePuesta = true;
        poneAlDia("numero");
      }
      if (n > ultimoN) ultimoN = n;
    }
    if (a.tipo === "respuesta") {
      // el numero `n` viaja dentro de los datos: se separa para validar el contrato de la respuesta.
      const respuesta = ZRespuesta.safeParse({
        id: String(a.datos["id"] ?? ""),
        estado: Number(a.datos["estado"] ?? 0),
        datos: a.datos["datos"] ?? null,
      });
      if (respuesta.success) {
        const resuelve = esperas.get(respuesta.data.id);
        if (resuelve) {
          esperas.delete(respuesta.data.id);
          resuelve({ estado: respuesta.data.estado, datos: respuesta.data.datos });
        }
      }
    }
    avisa(a.tipo, a.datos);
    if (a.tipo === "hola") avisa("*", a.datos);
  };

  /** Una lectura por el canal: la MISMA que por HTTP. Las iguales se comparten y las rafagas se juntan. */
  const pedir = (ruta: string, peticion?: PeticionCanal): Promise<RespuestaCanal | null> => {
    const metodo = peticion?.metodo ?? "GET";
    const empresa = peticion?.empresa ?? opciones.empresa;
    const clave = `${metodo} ${ruta} ${empresa ?? ""}`;
    const momento = ahora();
    const viva = vivas.get(clave);
    // la misma lectura en vuelo (o en la ventana de la rafaga): se comparte la respuesta.
    if (viva && viva.expira > momento) return viva.promesa;
    const s = socket;
    if (!s || s.readyState !== ESTADO_ABIERTO) return Promise.resolve(null);
    const id = idNuevo();
    const promesa = esperaRespuesta(id);
    vivas.set(clave, { promesa, expira: momento + ventanaRafta });
    const mensaje: Record<string, unknown> = { tipo: "pedir", id, ts: ts(), accion: metodo, ruta };
    if (empresa) mensaje["empresa"] = empresa;
    try {
      s.send(JSON.stringify(mensaje));
    } catch {
      esperas.delete(id);
      vivas.delete(clave);
      return Promise.resolve(null);
    }
    return promesa;
  };

  /** Entra en una sala (solo entra quien puede mirar lo que la sala mira). */
  const entrar = async (sala: string): Promise<boolean> => {
    const id = idNuevo();
    const promesa = esperaRespuesta(id);
    const enviado = envia({ tipo: "entrar", id, ts: ts(), sala });
    if (!enviado) {
      esperas.delete(id);
      return false;
    }
    const respuesta = await promesa;
    if (respuesta && respuesta.estado === 200) salas.add(sala);
    return respuesta !== null && respuesta.estado === 200;
  };

  /** Sale de una sala. */
  const salir = async (sala: string): Promise<boolean> => {
    const id = idNuevo();
    const promesa = esperaRespuesta(id);
    const enviado = envia({ tipo: "salir", id, ts: ts(), sala });
    if (!enviado) {
      esperas.delete(id);
      return false;
    }
    const respuesta = await promesa;
    salas.delete(sala);
    return respuesta !== null && respuesta.estado === 200;
  };

  /** Oye un tipo de aviso (devuelve lo que hay que hacer para dejar de oir). */
  const oir = (tipo: string, fn: (datos: Record<string, unknown>) => void): (() => void) => {
    const set = oyentes.get(tipo) ?? new Set<(datos: Record<string, unknown>) => void>();
    set.add(fn);
    oyentes.set(tipo, set);
    return () => { set.delete(fn); };
  };

  /** Vuelve AL INSTANTE: la red vuelve o la pestana se ve otra vez (no espera al turno del reintento). */
  const despertar = (): void => {
    if (cerrado || !deseado) return;
    if (!socket || socket.readyState !== ESTADO_ABIERTO) {
      if (temporizador) {
        clearTimeout(temporizador);
        temporizador = undefined;
      }
      intentos = 0;
      conectar();
      return;
    }
    if (ahora() - oido > SILENCIO_CANAL_MS) rota();
  };

  /** Lo que queda vivo del canal (para comprobar que al cerrar no queda nada). */
  const diagnostico = (): DiagnosticoVivo => {
    let numero = 0;
    for (const set of oyentes.values()) numero += set.size;
    return { sockets: socket ? 1 : 0, temporizadores: temporizador ? 1 : 0, oyentes: numero, salas: salas.size };
  };

  /** Cierra el canal: no deja ni socket, ni temporizador, ni oyente. */
  const cerrar = (): void => {
    cerrado = true;
    deseado = false;
    if (temporizador) {
      clearTimeout(temporizador);
      temporizador = undefined;
    }
    for (const suelta of escuchas) suelta();
    escuchas.length = 0;
    const s = socket;
    socket = null;
    if (s) {
      try {
        s.close();
      } catch { /* ya estaba cerrado */ }
    }
    sueltaPendientes();
    oyentes.clear();
    salas.clear();
    cambiaEstado("desconectado");
  };

  // Los oyentes del navegador: al volver la red o al verse la pestana, el canal vuelve AL INSTANTE.
  const registra = (objetivo: "ventana" | "documento", tipo: string): void => {
    escuchas.push(entorno.alEvento(objetivo, tipo, () => {
      if (objetivo === "documento" && !entorno.visible()) return;
      despertar();
    }));
  };
  registra("ventana", "online");
  registra("ventana", "focus");
  registra("ventana", "pageshow");
  registra("documento", "visibilitychange");

  conectar();

  return {
    oir,
    alPonerAlDia: (fn: (motivo: string) => void) => oir("puesta", (datos) => { fn(String(datos["motivo"] ?? "")); }),
    entrar,
    salir,
    pedir,
    enviar: envia,
    get abierto(): boolean { return socket !== null && socket.readyState === ESTADO_ABIERTO; },
    get estado(): EstadoCanal { return estado; },
    despertar,
    diagnostico,
    cerrar,
  };
}

/**
 * Conecta (y reconecta) al socket del servidor.
 *
 * Valida lo que llega con el MISMO Zod del servidor, asi que si el contrato se rompe en un lado, el otro lo ve
 * al instante y no se rompe en silencio.
 *
 * ```ts
 * const ws = crearClienteWebSocket({ url: "wss://api.peon.app/api/ws", pase: () => pedirPase() });
 * ws.alRecibir("cambio", (datos) => refrescar());
 * ```
 *
 * Es el canal de siempre (un socket, avisos y reconexion). El canal COMPLETO del navegador (con salas, lecturas y
 * puesta al dia) es `crearVivo`.
 *
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/plugins.md
 */
export function crearClienteWebSocket(opciones: OpcionesCliente): ClienteWebSocket {
  const vivo = crearVivo({
    url: opciones.url,
    ...(opciones.token === undefined ? {} : { token: opciones.token }),
    ...(opciones.pase === undefined ? {} : { pase: opciones.pase }),
    ...(opciones.alAbrir === undefined ? {} : { alAbrir: opciones.alAbrir }),
    ...(opciones.alCerrar === undefined ? {} : { alCerrar: opciones.alCerrar }),
  });
  return {
    alRecibir(tipo, fn) { return vivo.oir(tipo, fn); },
    pedir(datos) { vivo.enviar(datos); },
    cerrar() { vivo.cerrar(); },
    get conectado() { return vivo.abierto; },
  };
}
