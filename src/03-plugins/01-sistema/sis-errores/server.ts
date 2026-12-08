/**
 * Plugin de errores (server). Es el CABLEADO: las rutas, los hooks, el middleware global y el MCP. La lógica vive en `lu/`.
 *
 * Lo externo llega por enlaces del consumidor. `services.enlaces` (quién es confiable, IP real, qué hacer al recibir un
 * reporte), `archivos` y `penalizaciones` (los otros plugins) y `llm` (controller de proveedor: decide qué pasa con cada
 * adjunto), más `ipDe` (IP real según el host). Cada uno se busca en `services` y luego en el singleton `servicios`.
 *
 * El MIDDLEWARE GLOBAL (`onFallo`): toda ruta que devuelva 5xx o lance una excepción deja su error en la tabla, con la
 * causa, el stack, la ruta, el método y la sesión; la `huella` deduplica y `repeticiones` cuenta.
 *
 * ```ts
 * const errores = createServer(erroresServer, { db, cfg: { secret: "env:JWT_SECRET", codigo: "env:ERRORES_CODIGO", app: "crm" }, services: { archivos, penalizaciones: multas, enlaces } });
 * ```
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/errores.md
 */
import { sql } from "kysely";
import { HttpError, Obj } from "@Jeff-Aporta/DER/src/00-common/base.ts";
import { sanea } from "@Jeff-Aporta/DER/src/00-common/saneo.ts";
import type { FalloMiddleware } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import type { ServerController } from "@Jeff-Aporta/DER/src/02-controllers/server/controller.ts";
import type { ExtraRouteInput, ServerCtx, ServerPlugin, ServerPluginDef } from "@Jeff-Aporta/DER/src/02-controllers/server/schemas.ts";
import { MEGA } from "@Jeff-Aporta/DER/src/03-plugins/04-datos/dat-archivos/schemas.ts";
import { leerBinario } from "@Jeff-Aporta/DER/src/03-plugins/04-datos/dat-archivos/server.ts";
import { selloAlta, selloCambio } from "@Jeff-Aporta/DER/src/03-plugins/00-common/auditoria.ts";
import { firmarHmac, verificarHmac } from "@Jeff-Aporta/DER/src/03-plugins/00-common/crypto.ts";
import type { ProveedorLlm } from "@Jeff-Aporta/DER/src/03-plugins/00-common/schemas.ts";
import { ipReal, servicioDe } from "@Jeff-Aporta/DER/src/03-plugins/00-common/servicios.ts";
import { ctrl, validado } from "@Jeff-Aporta/DER/src/03-plugins/00-common/tablas.ts";
import { erroresPlugin } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-errores/index.ts";
import { avisaA, avisaSolicitud, bitacora, clavesDe, conLinea, cambioApertura, cambioAsignacion, cambioAvance, cambioResolucion, controladorErrores, disparaUmbral, dispararTriggers, exigeFila, falloDeRuta, filtrosColaDe, huellaDeError, llaveDelDiaDe, llavesDe, llaveValida, purgarResueltos, puertaAnonima, registraFallo, registraReporte, resumenErroresDe, tituloDe, whereColaDe } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-errores/lu/index.ts";
import { type AdjuntoResultado, type ColaOperaciones, type CtxTrigger, type DatosReporte, type DetalleError, type EnlacesErrores, type ErrorReporte, type ErroresConfig, type EstadoAbuso, type EventoTrigger, type FalloRegistrable, type LineaAvance, type ReporteCreado, type ResumenErrores, type SeguimientoError, AMBITO_ERRORES, MAX_BITACORA, MAX_FILAS_COLA, MS_MINUTO, ZAsignarInput, ZAvanceInput, ZErroresConfig, ZReportarInput, ZTomarInput, ZTomarLoteInput } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-errores/schemas.ts";
import type { Veredicto } from "@Jeff-Aporta/DER/src/03-plugins/05-operacion-y-pagos/ops-penalizaciones/schemas.ts";

export * from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-errores/index.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-errores/lu/on-error.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-errores/lu/purga.ts";

/** Plugin dueño del controller, para los hooks. */
const plugins = new WeakMap<object, ServerPlugin>();

/** JSON del server de errores: `erroresPlugin` + handlers + MCP. */
export const erroresServer: ServerPluginDef = Obj.insert(erroresPlugin, {
  cfg: ZErroresConfig,
  /** Lo que el plugin publica por MCP (sis-mcp lo lee como `def.mcp`): la cola de errores y sus rutas. */
  mcp: {
    entidades: ["errores"],
    acciones: ["listar", "ver", "crear", "editar", "borrar"],
    procedimientos: ["reportarError", "colaErrores", "vigilanteErrores", "detalleError", "tomarError", "tomarLoteErrores", "asignarError", "avanceError", "soltarError", "resolverError", "abrirError", "seguimientoError", "errorListo", "solicitarSolucion", "llaveReportes"],
  },
  entities: {
    errores: {
      hooks: {
        /** Un error borrado (resuelto) se lleva sus archivos. */
        async afterDelete(this: ServerController<any>, fila: ErrorReporte) {
          const p = plugins.get(this);
          if (!p) return;
          await p["olvidaArchivos"]([Number(fila.ierror)]);
        },
        /** Igual en el borrado en plural (`DELETE errores`), la forma normal de cerrar lo resuelto. */
        async afterDeleteList(this: ServerController<any>, filas: ErrorReporte[]) {
          const p = plugins.get(this);
          if (!p) return;
          await p["olvidaArchivos"](filas.map((f) => Number(f.ierror)));
        },
      },
      indexes: [{ columns: ["estado", "fhcre"], name: "ix_sis_errores_estado" }],
      paths: {
        reportarError: {
          /** Reporte de sesión confiable o con código válido (o la llave del día). El HTML se recorta al máximo configurado. */
          async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<ReporteCreado> {
            const input = validado(ZReportarInput, i.body);
            const cfg = this.cfg as ErroresConfig;
            const enlaces = (servicioDe<EnlacesErrores>(this, "enlaces") ?? {}) as EnlacesErrores;
            const confiable = enlaces.reportanteConfiable ? await enlaces.reportanteConfiable(ctx) : Boolean(ctx.session);
            if (!confiable) {
              // Anónimo: la llave pública del día (5 por minuto, bloqueo por abuso) o, como antes, el código con penalizaciones.
              const rechazo = input.llave !== undefined || !cfg.codigo ? await this["exigeAnonimo"](input.llave, i.request) : await this["exigeCodigo"](input.codigo, i.request);
              if (rechazo) return rechazo;
            }
            const tipo = input.tipo ?? "manual";
            const contexto = input.contexto ?? {};
            const stack = typeof contexto["stack"] === "string" ? contexto["stack"] : undefined;
            // Un fallo del sistema se deduplica por huella: si es el mismo, cuenta la repetición en vez de multiplicar filas.
            const huella = tipo === "sistema" ? await huellaDeError(String(contexto["controller"] ?? ""), `${input.ruta ?? ""}|${input.descripcion}`, stack) : null;
            const datos: DatosReporte = {
              titulo: tituloDe(input.titulo, input.descripcion, input.ruta),
              descripcion: input.descripcion || null,
              tipo,
              categoria: input.categoria ?? null,
              severidad: input.severidad ?? null,
              ruta: input.ruta ?? null,
              url: input.url ?? null,
              html: input.html?.slice(0, cfg.maxHtmlKb * 1024) ?? null,
              contexto: sanea(contexto) as Record<string, unknown>,
              huella,
              repeticiones: 1,
            };
            const sello = selloAlta(confiable ? ctx : { ...ctx, session: null }, { apporigin: input.apporigin, pagina: input.ruta, ip: ipReal(this, i.request) });
            const r = await registraReporte({
              tabla: this["tabla"],
              enVuelo: this.state["enVuelo"] as Map<string, Promise<ErrorReporte | null>>,
              cuentaRepeticion: (ierror) => this["cuentaRepeticion"](ierror),
              disparaTriggers: (evento, extra) => this["dispararTriggers"](evento, extra),
              disparaUmbral: () => this["disparaUmbral"](),
              datos,
              sello,
            });
            await avisaA(enlaces, r.fila, ctx);
            const ierror = Number(r.fila.ierror);
            return { ierror, estado: r.fila.estado, token: await this["firmaToken"](ierror) };
          },
        },
        adjuntarError: {
          /** Lo que indique el proveedor de LLM del consumidor (p. ej. audio → texto); lo que no se pueda procesar se conserva, nada se pierde. */
          async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<AdjuntoResultado> {
            await this["exigeToken"](i);
            const cfg = this.cfg as ErroresConfig;
            const ierror = Number(i.params["ierror"]);
            const fila = await exigeFila(this["tabla"], ierror, { ...ctx, include: {} });
            const archivos = servicioDe<ServerPlugin>(this, "archivos");
            const maxBytes = cfg.maxAdjuntoMb * MEGA;
            if (Number(i.request.headers.get("content-length") ?? 0) > maxBytes + 64 * 1024) throw new HttpError(413, `El adjunto supera ${cfg.maxAdjuntoMb} MB`);
            const cabecera = i.request.headers.get("x-archivo-nombre");
            const { bytes, nombre, mime } = await leerBinario(i.request, cabecera ? decodeURIComponent(cabecera) : undefined);
            const llm = servicioDe<ProveedorLlm>(this, "llm");
            const regla = llm?.planPara(mime) ?? null;
            let texto: string | null = null;
            if (llm && regla?.accion && llm.disponible(regla.accion)) {
              try {
                texto = await llm.ejecutar(regla.accion, { bytes, mime, nombre });
              } catch (err) {
                console.error("[errores] acción de adjunto", regla.accion, err instanceof Error ? err.message : String(err));
              }
            }
            if (texto) {
              const previa = fila.transcripcion ? `${fila.transcripcion}\n\n` : "";
              await this["tabla"].put({ ierror, transcripcion: `${previa}[${nombre}] ${texto}`, ...selloCambio() }, ctx);
              if (regla && !regla.conservar) return { texto, archivo: null };
            }
            if (!archivos) throw new HttpError(503, "Gestión de archivos no disponible");
            const previos = await archivos["archivosDe"](AMBITO_ERRORES, [ierror]) as unknown[];
            if (previos.length >= cfg.maxAdjuntos) throw new HttpError(413, `Máximo ${cfg.maxAdjuntos} adjuntos por reporte`);
            const guardado = await archivos["guardar"]({ bytes, nombre, mime, origin: AMBITO_ERRORES, idorigin: String(ierror), apporigin: fila.apporigin, pagina: fila.ruta, ip: fila.iporigin, maxBytes }, { ...ctx, session: fila.propietario_tipo === "usuario" ? ctx.session : null });
            return { texto, archivo: await archivos["publico"](guardado, ctx) };
          },
        },
        errorListo: {
          /** Todo subido: el reporte entra en la cola y se avisa al consumidor. */
          async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<ReporteCreado> {
            await this["exigeToken"](i);
            const ierror = Number(i.params["ierror"]);
            const tabla = this["tabla"];
            const fila = await exigeFila(tabla, ierror, { ...ctx, include: {} });
            await this["dispararTriggers"]("listo", { error: fila, app: fila.apporigin ?? undefined });
            await this["disparaUmbral"]();
            return { ierror, estado: fila.estado, token: i.request.headers.get("x-reporte-token") ?? "" };
          },
        },
        seguimientoError: {
          /** Estado y bitácora; sin fila, ya se resolvió. */
          async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<SeguimientoError> {
            await this["exigeToken"](i);
            const fila = await this["tabla"].get({ ierror: Number(i.params["ierror"]) }, { ...ctx, include: {} });
            return fila ? { estado: fila.estado, avance: bitacora(fila.avance) } : { estado: "resuelto", avance: [] };
          },
        },
        colaErrores: {
          /** Lo tomable: lo que está `abierto` (con filtros: `estado`, `tipo`, `categoria`, `severidad`, `asignado_a`). Con `?todos=1`: todo lo que sigue abierto. */
          async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<ErrorReporte[]> {
            const todos = i.query.get("todos") === "1";
            const filtros = filtrosColaDe(i.query);
            const crud = ctrl(this, "errores");
            const columnas = Object.keys(crud.entity.meta.columns).filter((c) => c !== "html");
            const where = todos ? { ...whereColaDe(filtros), estado: { ne: "resuelto" } } : whereColaDe({ ...filtros, estado: filtros.estado ?? "abierto" });
            return await this["tabla"].query({ select: columnas, where, orderBy: "fhcre", pageSize: MAX_FILAS_COLA }, { ...ctx, include: {} });
          },
        },
        vigilanteErrores: {
          /** Lo que mira el vigilante: el resumen con los contadores y la lista de lo que hay que atender. */
          async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<{ resumen: ResumenErrores; errores: ErrorReporte[] }> {
            const filtros = filtrosColaDe(i.query);
            const where = Object.keys(filtros).length ? whereColaDe(filtros) : { estado: { ne: "resuelto" } };
            const errores = await this["tabla"].query({ where, orderBy: "fhcre", pageSize: filtros.limite ?? MAX_FILAS_COLA }, { ...ctx, include: {} });
            return { resumen: resumenErroresDe(errores), errores };
          },
        },
        detalleError: {
          /** Fila completa y archivos con URL. */
          async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<DetalleError> {
            const ierror = Number(i.params["ierror"]);
            const fila = await exigeFila(this["tabla"], ierror, { ...ctx, include: {} });
            const archivos = servicioDe<ServerPlugin>(this, "archivos");
            const filas = archivos ? await archivos["archivosDe"](AMBITO_ERRORES, [ierror]) as Record<string, unknown>[] : [];
            return { ...fila, avance: bitacora(fila.avance), archivos: await Promise.all(filas.map((f) => archivos!["publico"](f, ctx))) };
          },
        },
        llaveReportes: {
          /** La llave pública del día (rota a medianoche UTC) que exigen los reportes anónimos. */
          handler(this: ServerPlugin) {
            return this["llaveDelDia"]();
          },
        },
        solicitarSolucion: {
          /** Solo el rol auditor (`enlaces.esAuditor`): deja constancia y avisa al consumidor, que lanza el agente. Nada se resuelve solo. */
          async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<ErrorReporte> {
            const enlaces = (servicioDe<EnlacesErrores>(this, "enlaces") ?? {}) as EnlacesErrores;
            if (!enlaces.esAuditor || !(await enlaces.esAuditor(ctx))) throw new HttpError(403, "Solo el rol auditor puede solicitar la solución");
            const ierror = Number(i.params["ierror"]);
            const fila = await exigeFila(this["tabla"], ierror, { ...ctx, include: {} });
            if (fila.estado === "resuelto") throw new HttpError(409, `El error ${ierror} ya está resuelto`);
            const nueva = await this["tabla"].put({ ierror, solicitud: new Date(), solicitado_por: String(ctx.session?.id ?? ""), ...selloCambio() }, ctx);
            await avisaSolicitud(enlaces, nueva, ctx);
            return nueva;
          },
        },
        asignarError: {
          /** Asigna el error a un humano o a un agente: pasa a `asignado` y lo deja en la bitácora. */
          async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<ErrorReporte> {
            const input = validado(ZAsignarInput, i.body);
            const ierror = Number(i.params["ierror"]);
            const fila = await exigeFila(this["tabla"], ierror, { ...ctx, include: {} });
            if (fila.estado === "resuelto") throw new HttpError(409, `El error ${ierror} ya está resuelto`);
            const cambio = cambioAsignacion(fila, input.asignado_a, input.tipo, input.texto, ctx.session?.id);
            return await this["tabla"].put({ ierror, ...cambio.cambios, ...selloCambio() }, ctx);
          },
        },
        tomarError: {
          /** UPDATE condicional: entre dos agentes sólo uno afecta la fila; una asignación vencida se puede retomar. */
          async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<ErrorReporte> {
            const { agente } = validado(ZTomarInput, i.body);
            const cfg = this.cfg as ErroresConfig;
            const crud = ctrl(this, "errores");
            const ierror = Number(i.params["ierror"]);
            const ahora = Date.now();
            const col = (f: string) => crud.col(null, f);
            const fecha = (campo: string, ms: number) => crud.toDb(campo, new Date(ms));
            const r = await sql`update ${sql.table(crud.table)} set ${col("estado")} = ${"asignado"}, ${col("asignado_a")} = ${agente}, ${col("asignado_tipo")} = ${"agente"}, ${col("fasignado")} = ${fecha("fasignado", ahora)}, ${col("fhmod")} = ${fecha("fhmod", ahora)} where ${col("ierror")} = ${ierror} and (${col("estado")} = ${"abierto"} or (${col("estado")} = ${"asignado"} and ${col("fasignado")} < ${fecha("fasignado", ahora - cfg.tomaMin * MS_MINUTO)}))`.execute(crud.db.kysely);
            if (Number(r.numAffectedRows ?? 0) === 0) {
              const fila = await exigeFila(this["tabla"], ierror, { ...ctx, include: {} });
              throw new HttpError(409, `El error ${ierror} ya lo atiende ${fila.asignado_a ?? "otro agente"}`);
            }
            const fila = await exigeFila(this["tabla"], ierror, { ...ctx, include: {} });
            const linea: LineaAvance = { fh: new Date().toISOString(), agente, texto: `Tomado por ${agente}` };
            return await this["tabla"].put({ ierror, avance: conLinea(fila, linea), ...selloCambio() }, ctx);
          },
        },
        tomarLoteErrores: {
          /** Toma ATÓMICA de un lote: de cada error sólo uno gana (UPDATE condicional por fila). */
          async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<ErrorReporte[]> {
            const { agente, tipos, limite } = validado(ZTomarLoteInput, i.body);
            const crud = ctrl(this, "errores");
            const ahora = Date.now();
            const where = { estado: "abierto", ...(tipos && tipos.length ? { tipo: { in: tipos } } : {}) };
            const candidatos = await this["tabla"].query({ where, orderBy: "fhcre", pageSize: limite ?? 100 }, { ...ctx, include: {} });
            const col = (f: string) => crud.col(null, f);
            const fecha = (campo: string, ms: number) => crud.toDb(campo, new Date(ms));
            const tomados: ErrorReporte[] = [];
            for (const c of candidatos) {
              const ierror = Number(c.ierror);
              const r = await sql`update ${sql.table(crud.table)} set ${col("estado")} = ${"asignado"}, ${col("asignado_a")} = ${agente}, ${col("asignado_tipo")} = ${"agente"}, ${col("fasignado")} = ${fecha("fasignado", ahora)}, ${col("fhmod")} = ${fecha("fhmod", ahora)} where ${col("ierror")} = ${ierror} and ${col("estado")} = ${"abierto"}`.execute(crud.db.kysely);
              if (Number(r.numAffectedRows ?? 0) > 0) tomados.push({ ...c, estado: "asignado", asignado_a: agente, asignado_tipo: "agente", fasignado: new Date(ahora) });
            }
            return tomados;
          },
        },
        avanceError: {
          /** Bitácora + latido: renueva la asignación. Sólo quien la tiene. */
          async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<ErrorReporte> {
            const { agente, texto } = validado(ZAvanceInput, i.body);
            const ierror = Number(i.params["ierror"]);
            const fila = await exigeFila(this["tabla"], ierror, { ...ctx, include: {} });
            if (fila.estado !== "asignado" || fila.asignado_a !== agente) throw new HttpError(409, `El error ${ierror} no está asignado a ${agente}`);
            const cambio = cambioAvance(fila, texto, agente);
            return await this["tabla"].put({ ierror, ...cambio.cambios, fasignado: new Date(), ...selloCambio() }, ctx);
          },
        },
        soltarError: {
          /** Vuelve a `abierto` con la nota. Sólo quien lo tiene. */
          async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<ErrorReporte> {
            const { agente, texto } = validado(ZAvanceInput, i.body);
            const ierror = Number(i.params["ierror"]);
            const fila = await exigeFila(this["tabla"], ierror, { ...ctx, include: {} });
            if (fila.estado !== "asignado" || fila.asignado_a !== agente) throw new HttpError(409, `El error ${ierror} no está asignado a ${agente}`);
            const cambio = cambioApertura(fila, `Soltado: ${texto}`, agente);
            return await this["tabla"].put({ ierror, ...cambio.cambios, ...selloCambio() }, ctx);
          },
        },
        resolverError: {
          /** Resuelve el error: pasa a `resuelto` y deja la nota en la bitácora. */
          async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<ErrorReporte> {
            const { agente, texto } = validado(ZAvanceInput, i.body);
            const ierror = Number(i.params["ierror"]);
            const fila = await exigeFila(this["tabla"], ierror, { ...ctx, include: {} });
            if (fila.estado === "resuelto") throw new HttpError(409, `El error ${ierror} ya está resuelto`);
            if (fila.estado === "asignado" && fila.asignado_a !== agente) throw new HttpError(409, `El error ${ierror} no está asignado a ${agente}`);
            const cambio = cambioResolucion(fila, texto, agente);
            return await this["tabla"].put({ ierror, ...cambio.cambios, ...selloCambio() }, ctx);
          },
        },
        abrirError: {
          /** Reabre el error: vuelve a `abierto` con la nota en la bitácora. */
          async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<ErrorReporte> {
            const { agente, texto } = validado(ZAvanceInput, i.body);
            const ierror = Number(i.params["ierror"]);
            const fila = await exigeFila(this["tabla"], ierror, { ...ctx, include: {} });
            const cambio = cambioApertura(fila, texto, agente);
            return await this["tabla"].put({ ierror, ...cambio.cambios, ...selloCambio() }, ctx);
          },
        },
      },
    },
  },
  setup(this: ServerPlugin) {
    const cfg = this.cfg as ErroresConfig;
    if (cfg.codigo !== undefined && cfg.codigo.length < 8) throw new Error("El código de reportes debe tener mínimo 8 caracteres");
    const crud = ctrl(this, "errores");
    const tabla = controladorErrores(crud);
    for (const c of this.list) plugins.set(c, this);
    this.state["abusoAnonimo"] = new Map<string, EstadoAbuso>();
    this.state["enVuelo"] = new Map<string, Promise<ErrorReporte | null>>();
    /** La tabla de errores, como la ve la lógica. */
    this["tabla"] = tabla;
    /** Token de un reporte: `<exp>.<firma>`. */
    this["firmaToken"] = async (ierror: number): Promise<string> => {
      const exp = Math.floor(Date.now() / 1000) + cfg.tokenSeg;
      return `${exp}.${await firmarHmac(cfg.secret, `reporte:${ierror}:${exp}`)}`;
    };
    /** Exige el token del reporte en `x-reporte-token`. */
    this["exigeToken"] = async (i: ExtraRouteInput): Promise<void> => {
      const [exp, sig] = (i.request.headers.get("x-reporte-token") ?? "").split(".");
      const vigente = Number(exp) >= Math.floor(Date.now() / 1000);
      if (!exp || !sig || !vigente || !(await verificarHmac(cfg.secret, `reporte:${Number(i.params["ierror"])}:${exp}`, sig))) throw new HttpError(401, "Token del reporte inválido o vencido");
    };
    /** Sin sesión confiable: la llave del día y el límite de abuso. Lanza o responde 429 si no pasa. */
    this["exigeAnonimo"] = async (llave: string | undefined, req: Request | undefined, ahora = Date.now()): Promise<Response | null> => {
      if (!llaveValida(llave, await llavesDe(cfg.secret, ahora))) throw new HttpError(403, "Llave pública del día inválida o vencida: pídela en errores/llave");
      const estados = this.state["abusoAnonimo"] as Map<string, EstadoAbuso>;
      const huella = req?.headers.get("x-huella") ?? null;
      const rechazo = puertaAnonima(estados, clavesDe(ipReal(this, req), huella), cfg, ahora);
      if (!rechazo) return null;
      return Response.json({ error: rechazo.motivo }, { status: 429, headers: { "retry-after": String(Math.ceil(rechazo.segundos)) } });
    };
    /** Sin sesión confiable: penalizaciones y código. Lanza o responde 429 si no pasa. */
    this["exigeCodigo"] = async (codigo: string | undefined, req: Request | undefined): Promise<Response | null> => {
      if (!cfg.codigo) throw new HttpError(401, "Reportar requiere iniciar sesión");
      const multas = servicioDe<ServerPlugin>(this, "penalizaciones");
      if (!multas) throw new HttpError(503, "Penalizaciones no disponibles");
      const intento = { ambito: AMBITO_ERRORES, ip: ipReal(this, req) };
      const v = await multas["verificar"](intento) as Veredicto;
      if (v.penalizado) {
        const seg = Math.ceil(v.restanteMs / 1000);
        return Response.json({ error: `Demasiados intentos: espera ${Math.ceil(seg / 60)} min`, vector: v.vector }, { status: 429, headers: { "retry-after": String(seg) } });
      }
      // se comparan firmas: el largo del código tampoco se filtra
      const dado = await firmarHmac(cfg.secret, codigo ?? "");
      if (!(await verificarHmac(cfg.secret, cfg.codigo, dado))) {
        await multas["fallo"](intento);
        throw new HttpError(403, "Código de reporte incorrecto");
      }
      await multas["acierto"](intento);
      return null;
    };
    /** Cuenta una repetición del mismo fallo (atómico: `repeticiones + 1`) y lo deja en la bitácora. */
    this["cuentaRepeticion"] = async (ierror: number): Promise<boolean> => {
      const ahora = Date.now();
      const col = (f: string) => crud.col(null, f);
      const fecha = (campo: string, ms: number) => crud.toDb(campo, new Date(ms));
      const r = await sql`update ${sql.table(crud.table)} set ${col("repeticiones")} = ${col("repeticiones")} + 1, ${col("fhmod")} = ${fecha("fhmod", ahora)} where ${col("ierror")} = ${ierror} and ${col("estado")} <> ${"resuelto"}`.execute(crud.db.kysely);
      if (!Number(r.numAffectedRows ?? 0)) return false;
      try {
        const fila = await tabla.get({ ierror });
        if (!fila) return true;
        const linea: LineaAvance = { fh: new Date().toISOString(), agente: "sistema", texto: `Repetición ${(fila.repeticiones ?? 0) + 1}` };
        await tabla.put({ ierror, avance: [...bitacora(fila.avance), linea].slice(-MAX_BITACORA), ...selloCambio() });
      } catch { /* el contador ya está: la bitácora es un extra */ }
      return true;
    };
    /** Las operaciones sobre la cola que necesitan los triggers (las da el server). */
    this["cola"] = (): ColaOperaciones => ({
      /** Los abiertos de los tipos indicados, los más viejos primero. */
      async pendientes(tipos: string[]): Promise<ErrorReporte[]> {
        const where = { estado: "abierto", ...(tipos.length ? { tipo: { in: tipos } } : {}) };
        return await tabla.query({ where, orderBy: "fhcre", pageSize: MAX_FILAS_COLA });
      },
      /** Toma ATÓMICA de un lote: de cada error sólo uno gana (UPDATE condicional). */
      async tomar({ agente, tipos, limite }): Promise<ErrorReporte[]> {
        const ahora = Date.now();
        const where = { estado: "abierto", ...(tipos.length ? { tipo: { in: tipos } } : {}) };
        const candidatos = await tabla.query({ where, orderBy: "fhcre", pageSize: limite });
        const col = (f: string) => crud.col(null, f);
        const fecha = (campo: string, ms: number) => crud.toDb(campo, new Date(ms));
        const tomados: ErrorReporte[] = [];
        for (const c of candidatos) {
          const ierror = Number(c.ierror);
          const r = await sql`update ${sql.table(crud.table)} set ${col("estado")} = ${"asignado"}, ${col("asignado_a")} = ${agente}, ${col("asignado_tipo")} = ${"agente"}, ${col("fasignado")} = ${fecha("fasignado", ahora)}, ${col("fhmod")} = ${fecha("fhmod", ahora)} where ${col("ierror")} = ${ierror} and ${col("estado")} = ${"abierto"}`.execute(crud.db.kysely);
          if (Number(r.numAffectedRows ?? 0) > 0) tomados.push({ ...c, estado: "asignado", asignado_a: agente, fasignado: new Date(ahora) });
        }
        return tomados;
      },
      /** Suelta el lote: vuelve a `abierto` con la nota en la bitácora. */
      async soltar({ agente, ids, nota }): Promise<void> {
        for (const ierror of ids) {
          const fila = await tabla.get({ ierror });
          if (!fila) continue;
          if (fila.estado !== "asignado" || fila.asignado_a !== agente) continue;
          const linea: LineaAvance = { fh: new Date().toISOString(), agente, texto: `Soltado: ${nota}` };
          await tabla.put({ ierror, estado: "abierto", asignado_a: null, asignado_tipo: null, fasignado: null, avance: [...bitacora(fila.avance), linea].slice(-MAX_BITACORA), ...selloCambio() });
        }
      },
    });
    /** Dispara los triggers del `cfg` para un evento (uno que falla nunca rompe el reporte). */
    this["dispararTriggers"] = async (evento: EventoTrigger, extra: Partial<CtxTrigger> = {}): Promise<number> => {
      return await dispararTriggers(cfg, this["cola"](), evento, extra);
    };
    /** Dispara el evento `umbral` si los pendientes de `sistema`/`manual` llegan al umbral del `cfg`. */
    this["disparaUmbral"] = async (): Promise<void> => {
      await disparaUmbral(cfg, this["cola"]());
    };
    /** La llave pública del día (rota a medianoche UTC) que exigen los reportes anónimos. */
    this["llaveDelDia"] = async (): Promise<{ llave: string; dia: string; expira: string }> => {
      return await llaveDelDiaDe(cfg.secret, Date.now());
    };
    /** Registra directo en la tabla un fallo del server (un endpoint que revienta). */
    this["registrarFallo"] = async (fallo: FalloRegistrable): Promise<ErrorReporte | null> => {
      return await registraFallo({
        tabla,
        enVuelo: this.state["enVuelo"] as Map<string, Promise<ErrorReporte | null>>,
        cuentaRepeticion: (ierror) => this["cuentaRepeticion"](ierror),
        disparaTriggers: (evento, extra) => this["dispararTriggers"](evento, extra),
        disparaUmbral: () => this["disparaUmbral"](),
        fallo,
      });
    };
    /** Borra los errores `resuelto` (y sus archivos); es lo que corre la tarea programada de medianoche. */
    this["purgaResueltos"] = async (): Promise<number> => {
      return await purgarResueltos(this);
    };
    /** Borra los archivos de los errores eliminados. */
    this["olvidaArchivos"] = async (ids: number[]): Promise<void> => {
      const archivos = servicioDe<ServerPlugin>(this, "archivos");
      if (archivos && ids.length) await archivos["olvidarDe"](AMBITO_ERRORES, ids);
    };
    this["tareas"] = () => [
      { nombre: "errores:purgar-resueltos", cron: cfg.purgaResueltosCron, handler: () => this["purgaResueltos"]() },
      { nombre: "errores:medianoche", cron: cfg.medianocheCron, handler: () => this["dispararTriggers"]("medianoche") },
    ];
  },
  /** El MIDDLEWARE GLOBAL: toda ruta que falle (5xx o excepción) deja su error en la tabla. */
  async onFallo(this: ServerPlugin, fallo: FalloMiddleware): Promise<void> {
    const cfg = this.cfg as ErroresConfig;
    const registrable = falloDeRuta(cfg, fallo);
    if (!registrable) return;
    await this["registrarFallo"](registrable);
  },
}) as ServerPluginDef;
