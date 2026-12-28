/**
 * Plugin de historial: el JSON TRANSVERSAL. Guarda quién hizo cada cosa, desde dónde y qué cambió, para cualquier API. Los
 * eventos de seguridad de una cuenta (entradas, bloqueos) siguen en `id-identity`; aquí van las acciones de la app.
 *
 * ```ts
 * const historial = createClient(historialPlugin, { baseUrl: "/api", headers: auth.headers });
 * const { filas, siguiente } = await historial.historial({ persona: "u7", empresa: "gloria", desde: "2026-12-01" });
 * ```
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/historial.md
 */
import { nonNullable, pk } from "@Jeff-Aporta/DER/src/00-common/banderas.ts";
import type { ClientPlugin, PluginDef } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import type { ConsultaHistorial, PaginaHistorial } from "./schemas.ts";
import { PERMISO_VER_HISTORIAL } from "./schemas.ts";

export * from "./schemas.ts";
export * from "./fns/index.ts";

/** JSON transversal del historial: una tabla sin CRUD público y su ruta de lectura. */
export const historialPlugin: PluginDef = {
  name: "historial",
  description: "Guarda quién hizo cada cosa, desde dónde y qué cambió, sin secretos y para cualquier API. No se edita ni se borra por API: solo se lee, por páginas y con filtros.",
  singular: "historial",
  plural: "historiales",
  entities: {
    historial: {
      singular: "@singular",
      plural: "@plural",
      table: "sis_historial",
      description: "Una acción hecha por una persona o por una tarea automática, con lo que cambió.",
      exposed: false,
      administrable: false,
      schema: {
        description: "Tabla `sis_historial`: una fila por acción. Los datos de la persona se copian al guardar: cambiarle el nombre no cambia su historial.",
        columns: {
          ihistorial: { type: "string", pk, length: 64, description: "Identificador de la acción; se ordena por su llegada y sirve de cursor." },
          fecha: { type: "datetime", nonNullable, description: "Fecha y hora de la acción." },
          accion: { type: "string", length: 120, nonNullable, description: "Qué se hizo, con la clave de la app (por ejemplo `usuarios.editar`)." },
          iusuario: { type: "string", length: 120, description: "Persona que lo hizo; vacío si fue una tarea automática." },
          actor_nombre: { type: "string", length: 200, description: "Cómo se llamaba esa persona en ese momento." },
          actor_apodo: { type: "string", length: 120, description: "Su apodo en ese momento, si entraba con uno." },
          actor_telefono: { type: "string", length: 80, description: "Su teléfono o referencia de WhatsApp en ese momento." },
          iapp: { type: "string", length: 120, description: "App en la que ocurrió." },
          iempresa: { type: "string", length: 120, description: "Empresa en la que ocurrió." },
          entidad: { type: "string", length: 120, description: "Qué clase de registro se tocó." },
          entidad_id: { type: "string", length: 200, description: "Cuál registro se tocó." },
          ip: { type: "string", length: 64, description: "Dirección de red desde la que se hizo." },
          antes: { type: "json", description: "Los campos que cambiaron, como estaban." },
          despues: { type: "json", description: "Los campos que cambiaron, como quedaron." },
          omitidos: { type: "json", description: "Nombres de los campos que se tocaron y no se guardan por ser secretos." },
          detalle: { type: "json", description: "Datos de más que la app quiera dejar, también sin secretos." },
        },
      },
    },
  },
  irregularPaths: {
    historial: {
      method: "GET",
      path: "@singular",
      description: "Una página del historial, de lo más nuevo a lo más viejo. Filtros: `persona`, `empresa`, `app`, `entidad`, `entidadId`, `accion`, `desde`, `hasta`; se avanza con `cursor` y `limite`.",
      security: { action: PERMISO_VER_HISTORIAL },
      returns: "json",
      action: {
        /** Una página del historial; `siguiente` es el `cursor` de la próxima. */
        fn: function historial(this: ClientPlugin, filtros: ConsultaHistorial = {}): Promise<PaginaHistorial> {
          return this.call<PaginaHistorial>("historial", Object.fromEntries(Object.entries(filtros).filter(([, v]) => v !== undefined).map(([k, v]) => [k, String(v)])));
        },
      },
    },
  },
};
