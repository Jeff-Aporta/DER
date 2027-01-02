/**
 * Tipos y esquemas del ASISTENTE de una app (ver `controller.ts`).
 *
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/asistente.md
 */
import { z } from "zod";

// ===================================================================================== ACP (lo que habla dsh)

/** Zod de un mensaje ACP (Agent Client Protocol) que llega del asistente. */
export const ZAcpMensaje = z.object({
  id: z.union([z.string(), z.number()]).optional(), method: z.string().optional(), result: z.record(z.string(), z.unknown()).nullish(), error: z.object({ message: z.string() }).optional(),
  params: z.object({ sessionId: z.string().optional(), update: z.object({ sessionUpdate: z.string(), content: z.object({ text: z.string().optional() }).optional().catch(undefined) }).optional(), options: z.array(z.object({ optionId: z.string(), kind: z.string() })).optional() }).optional(),
});

/** Un mensaje ACP que llega del asistente. */
export type AcpMensaje = z.infer<typeof ZAcpMensaje>;

/** Zod de una sesion nueva del asistente, con los modelos que ofrece. */
export const ZAcpSesion = z.object({ sessionId: z.string(), configOptions: z.array(z.object({ id: z.string(), options: z.array(z.union([z.object({ value: z.string(), name: z.string() }), z.object({ options: z.array(z.object({ value: z.string(), name: z.string() })) })])).default([]) })).default([]) });

/** Un modelo que ofrece el asistente: el valor con el que se elige y su nombre. */
export type AcpModelo = { value: string; name: string };

/** Como se enciende dsh: su orden y las variables que necesita. */
export type DshCfg = { orden: string[]; env: Record<string, string> };

/** Un mensaje para dsh, en una sesion nueva: que MCP usa, cuanto se le espera (ms) y con que modelo. */
export type DshEncargo = { texto: string; mcp: { nombre: string; url: string; token: string }; ms: number; modelo: string };

/** Un dsh encendido. */
export type Dsh = { pide(e: DshEncargo): Promise<string>; modelos(): Promise<AcpModelo[]>; enciende(): void; apaga(): Promise<void> };

// ===================================================================================== el proveedor del modelo

/**
 * Un proveedor de modelos. Hoy solo `openRouter`; para sumar otro se declara uno igual y se pasa en `cfg.proveedor`.
 *
 * - `compat`: como piden los modelos de ese proveedor que no se razone.
 * - `modelos`: los modelos si la app no dice otros, en el orden en que se prueban.
 * - `permite`: si ese modelo se puede usar.
 * - `cupo`: las peticiones que le quedan hoy a esa llave; 0 si no sirve.
 */
export type ProveedorIA = { id: string; nombre: string; baseURL: string; compat: Record<string, unknown>; modelos: string[]; permite(modelo: string): boolean; cupo(llave: string, pide?: typeof fetch): Promise<number> };

/** Zod de lo que OpenRouter dice de una llave: las peticiones gratis que le quedan hoy. */
export const ZLlaveOpenRouter = z.object({ data: z.object({ free_model_daily_requests: z.object({ remaining: z.number() }) }) });

// ===================================================================================== el asistente

/** El MCP de la app: su URL, o el `fetch` del router de DER (misma maquina, sin red). */
export type McpDeApp = string | ((req: Request) => Promise<Response>);

/**
 * Lo que la app personaliza. Lo demas es igual en todas.
 *
 * - `nombre`: el nombre corto de la app (`[a-z0-9-]`).
 * - `instrucciones`: quien es y como trabaja en esta app.
 * - `mcp`: el MCP con el que lee y propone.
 * - `llaves`: TODAS las llaves del proveedor: en cada peticion se usa la que tenga mas cupo.
 * - `modelos`: los modelos, en el orden en que se prueban.
 * - `capacidades`: las herramientas del MCP que puede usar. Sin esto, todas las que el permiso de la persona deje.
 * - `ms`: cuanto se le espera a cada modelo (ms).
 * - `plazo`: cuanto se espera en total, entre todos los modelos (ms).
 * - `registra`: se llama al terminar cada intento, para dejarlo en el registro de la app.
 * - `maxTokens`: lo mas largo que puede contestar.
 * - `aLaVez`: cuantas peticiones atiende a la vez.
 * - `proveedor`: quien da los modelos.
 * - `carpeta`: donde guarda dsh lo suyo.
 * - `dsh`: la orden con la que se enciende dsh, si no es la de siempre.
 */
export type AsistenteCfg = { nombre: string; instrucciones: string; mcp: McpDeApp; llaves: string[]; modelos?: string[] | undefined; capacidades?: string[] | undefined; ms?: number | undefined; plazo?: number | undefined; registra?: ((i: AsistenteIntento) => void) | undefined; maxTokens?: number | undefined; aLaVez?: number | undefined; proveedor?: ProveedorIA | undefined; carpeta?: string | undefined; dsh?: string[] | undefined };

/** Un mensaje anterior de la conversacion. */
export type AsistenteMensaje = { de: "persona" | "asistente"; texto: string };

/** La entrega: la herramienta con la que devuelve datos con forma. Se valida con `entrada` y los guarda la app en `recibe`. */
export type AsistenteEntrega = { nombre: string; descripcion: string; entrada: z.ZodType; recibe(datos: unknown): Promise<void> | void };

/**
 * Lo que se le pide.
 *
 * - `sesion`: El JWT de la persona (o la clave de maquina de la app). El MCP lo revisa en cada herramienta: el asistente solo puede lo que pueda ese permiso.
 * - `capacidades`: herramientas de esta peticion, si son menos que las de la app.
 * - `fijos`: argumentos que pone la app y el modelo no puede cambiar.
 * - `vale`: mira la respuesta antes de darla por buena. Si devuelve un motivo, se descarta y prueba otro modelo.
 * - `cabeceras`: otras cabeceras para el MCP (la empresa, la app).
 */
export type AsistentePeticion = { mensaje: string; sesion: string; historial?: AsistenteMensaje[] | undefined; capacidades?: string[] | undefined; fijos?: Record<string, unknown> | undefined; entrega?: AsistenteEntrega | undefined; vale?: ((r: AsistenteRespuesta) => string | void) | undefined; cabeceras?: Record<string, string> | undefined };

/** Lo que contesto: el texto, con que modelo, que herramientas le funcionaron y lo que propuso (lo aprueba la persona). */
export type AsistenteRespuesta = { texto: string; modelo: string; herramientas: string[]; propuestas: unknown[] };

/** Un intento con un modelo: cual, con que llave (desde 1), cuanto tardo, que herramientas le funcionaron y por que no valio. */
export type AsistenteIntento = { modelo: string; llave: number; ms: number; herramientas: string[]; fallo: string };

/** Zod de la configuracion: lo que tiene que estar bien antes de encender nada. */
export const ZAsistenteCfg = z.object({
  nombre: z.string().regex(/^[a-z0-9][a-z0-9-]{0,39}$/, "el nombre va en minúsculas, números y guiones"),
  instrucciones: z.string().min(1, "faltan las instrucciones"),
  llaves: z.array(z.string()),
  modelos: z.array(z.string()).min(1).optional(),
});

/** Zod de la parte que se mira de una peticion MCP. */
export const ZMcpPeticion = z.looseObject({
  id: z.union([z.string(), z.number()]).nullish(),
  method: z.string(),
  params: z.looseObject({ name: z.string().optional(), cursor: z.string().optional(), arguments: z.record(z.string(), z.unknown()).optional() }).optional(),
});

/** Zod de la parte que se mira de una respuesta MCP. */
export const ZMcpRespuesta = z.looseObject({
  result: z.looseObject({
    tools: z.array(z.looseObject({ name: z.string(), annotations: z.looseObject({ readOnlyHint: z.boolean().optional() }).optional() })).optional(),
    isError: z.boolean().optional(),
    structuredContent: z.unknown().optional(),
  }).optional(),
});

/** Lo que va pasando en una peticion. `escribio`: uso algo que no es solo leer, asi que no se repite con otro modelo. `rechazado`: el MCP no acepto el permiso. */
export type PaseAbierto = { rechazado: boolean; token: string; hechas: Set<string>; propuestas: unknown[]; escribio: boolean };

/** La puerta entre dsh y el MCP de la app. */
export type Puerta = { url: string; abre(p: AsistentePeticion): PaseAbierto; cierra(p: PaseAbierto): void; para(): Promise<void> };
