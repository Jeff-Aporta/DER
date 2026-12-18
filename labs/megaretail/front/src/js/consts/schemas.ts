/**
 * schemas.ts — los tipos y los schemas del front del lab, en un solo fichero.
 *
 * Cuatro bloques: la forma estructural del DER que la UI lee, el Zod del JSON de UI, las props de los componentes
 * `mr-*` y el contrato del manifiesto de controllers. Aquí no hay lógica: sólo la forma que usan los módulos de al lado.
 */

import { z } from "zod";

/**
 * DER — tipos ESTRUCTURALES que la UI lee: columnas, relaciones, schema, entidad, registro y el cliente HTTP de los
 * controllers. El front NO importa DER: el API sirve el núcleo (`public-controllers`) con el registro de entidades,
 * `Obj` y los clientes ya armados; aquí sólo se declara la forma que la UI consume.
 * Sin nombres de entidad del contrato (el detector los marcaría).
 */

/** Tipos de columna que el schema de una entidad puede traer. */
const TIPOS_COLUMN = [
  "int",
  "bigint",
  "float",
  "decimal",
  "bool",
  "date",
  "datetime",
  "time",
  "text",
  "json",
  "string",
  "uuid",
] as const;

/** Tipo de una columna. */
type TipoColumn = (typeof TIPOS_COLUMN)[number];

/** Definición de una columna (lo que la UI lee del schema). */
export type ColumnDef = { type?: TipoColumn; pk?: boolean; nullable?: boolean; default?: unknown; autoincrement?: boolean; sequence?: { name: string; pattern?: string }; virtual?: boolean; enum?: string[]; length?: number; unique?: boolean; listar?: boolean; precision?: number; scale?: number; };

/** Definición de una relación (`one` = pertenece a; `many` = tiene). */
type RelationDef = { kind: "one" | "many"; target: string; on: Record<string, string> };

/** Schema de una entidad: sus columnas y sus relaciones. */
export type Schema = { columns: Record<string, ColumnDef>; relations?: Record<string, RelationDef>; primaryKey?: string[]; };

/** Metadatos de la entidad: las columnas y sus llaves primarias. */
type MetaEntity = { columns: Record<string, ColumnDef>; pks: string[] };

/** POJO de la entidad: su schema y sus metadatos. */
type PojoEntity = { schema: Schema; meta: MetaEntity };

/** Definición de la entidad (lo que el servidor publica de ella). */
export type DefEntity = { exposed?: boolean; administrable?: boolean };

/** Entidad registrada: lo que la UI necesita de ella. */
export type Entity = { name: string; pluralPath: string[]; def: DefEntity; meta: MetaEntity; pojo: PojoEntity; };

/** Registro de entidades del núcleo (el que trae el módulo servido). */
export type Registro = { has(plural: string): boolean; entity(plural: string): Entity | undefined; byName(name: string): Entity | undefined; entities(): { key: string; entity: Entity }[]; };

/** Utilidades `Obj` del núcleo (upsert profundo y consultas por valor). */
export type ObjUtil = { insert<T>(target: T, changes: Record<string, unknown>): T; getValue(data: unknown, consulta: Record<string, unknown>): unknown; };

/** Núcleo de DER servido por el API: el registro, `Obj` y el patrón de fecha ISO. */
export type Core = { registry: Registro; Obj: ObjUtil; ISO_DATETIME: RegExp };

/** Fila (POJO) que devuelve un controller. */
type Row = { toJSON(): Record<string, unknown> };

/** Controller de una entidad: sus operaciones REST. */
export type Controller = { entity: Entity; get(fila: Record<string, unknown>, options?: Record<string, unknown>): Promise<Row | null>; post(fila: Record<string, unknown>): Promise<Row>; put(fila: Record<string, unknown>): Promise<Row | null>; delete(fila: Record<string, unknown>): Promise<Row | null>; list(): Promise<Row[]>; query(consulta?: Record<string, unknown>): Promise<Row[]>; };

/** Configuración de un cliente (la que acepta `crear`). */
export type ConfigClient = { baseUrl: string; headers?: HeadersInit | (() => HeadersInit | Promise<HeadersInit>); token?: string | null; onToken?: (token: string | null) => void; onFail?: (failure: { status: number; mensaje: string }) => void; };

/** Cliente de un módulo de controllers. */
export type Client = { readonly name: string; readonly controllers: Record<string, Controller>; readonly token: string | null; setToken(token: string | null): void; call<R = unknown>(path: string, body?: unknown, keys?: Record<string, string>): Promise<R>; };

/** Cliente del módulo de permisos: además trae el perfil del usuario activo. */
export type ClientPermissions = Client & { misPermisos(): Promise<unknown> };

/** Módulo servido: su fábrica de clientes. */
export type Module = { crear(config: ConfigClient): Client };

/** Módulo servido de permisos: su fábrica de clientes. */
export type ModulePermissions = { crear(config: ConfigClient): ClientPermissions };

/** Consulta de una grilla: sólo lo que la UI arma. */
export type QuerySpec = { select?: string[]; where?: Record<string, unknown>; orderBy?: string | { field: string; dir?: "asc" | "desc" }; page?: number; pageSize?: number; include?: Record<string, boolean>; };

/**
 * UI — Zod y tipos (uno por línea) de TODO el JSON de UI del lab: `ui/app.json`, `ui/entities/*.json`,
 * `ui/flujos.json` y `ui/reportes.json`. Todo lo que personaliza la app nace de estos JSON; el código es genérico.
 */

/** Una columna de schema (la que declaran los JSON de UI: flujos, listas y parámetros de reportes). */
const ZColumnJson = z.object({
  type: z.enum(TIPOS_COLUMN).optional(),
  pk: z.boolean().optional(),
  nullable: z.boolean().optional(),
  default: z.unknown().optional(),
  autoincrement: z.boolean().optional(),
  sequence: z.object({ name: z.string(), pattern: z.string().optional() }).optional(),
  virtual: z.boolean().optional(),
  enum: z.array(z.string()).optional(),
  length: z.number().optional(),
  unique: z.boolean().optional(),
  listar: z.boolean().optional(),
  precision: z.number().optional(),
  scale: z.number().optional(),
}).strict();
/** Una relación de schema (la que declaran los JSON de UI). */
const ZRelationJson = z.object({
  kind: z.enum(["one", "many"]),
  target: z.string(),
  on: z.record(z.string(), z.string()),
}).strict();
/** Un schema tipo DER declarado en un JSON de UI. */
const ZSchemaJson = z.object({
  columns: z.record(z.string(), ZColumnJson),
  relations: z.record(z.string(), ZRelationJson).optional(),
}).strict();
/** Controles que sabe pintar el generador de formularios. */
const CONTROLES = [
  "texto",
  "numero",
  "entero",
  "select",
  "radio",
  "fecha",
  "fechahora",
  "hora",
  "bool",
  "textarea",
  "json",
  "relacion",
  "lista",
  "oculto",
] as const;
export type Control = (typeof CONTROLES)[number];
/** Opción de un select/radio. */
export type Opcion = { value: string; label: string };
/** Cómo se pinta y de dónde elige una relación (modal con el grid de la otra entidad). */
type RelationUi = { entidad: string; kind: "one" | "many"; local: string; remoto: string };
/** Un campo del formulario ya resuelto (schema DER + JSON de UI). `extra` = no es columna del schema: viaja igual en el cuerpo. */
export type FieldUi = { nombre: string; label: string; control: Control; requerido: boolean; soloLectura: boolean; oculto: boolean; opciones?: Opcion[]; relacion?: RelationUi; valor?: unknown; hint?: string; paso?: number; min?: number; max?: number; placeholder?: string; ancho?: "medio" | "completo"; schema?: Schema; extra?: boolean; orden?: number; };
/** Formulario derivado: campos por nombre y el orden de pintado. */
export type FormModel = { campos: Record<string, FieldUi>; orden: string[] };
/** Lo que el JSON de UI puede cambiar de un campo (se aplica con `Obj.insert` sobre el derivado). */
const ZFieldOverride = z.object({
  label: z.string().optional(),
  control: z.enum(CONTROLES).optional(),
  requerido: z.boolean().optional(),
  soloLectura: z.boolean().optional(),
  oculto: z.boolean().optional(),
  opciones: z.array(z.object({ value: z.string(), label: z.string() })).optional(),
  valor: z.unknown().optional(),
  hint: z.string().optional(),
  paso: z.number().optional(),
  min: z.number().optional(),
  max: z.number().optional(),
  placeholder: z.string().optional(),
  ancho: z.enum(["medio", "completo"]).optional(),
  orden: z.number().optional(),
  extra: z.boolean().optional(),
  schema: ZSchemaJson.optional(),
  relacion: z.object({
    entidad: z.string(),
    kind: z.enum(["one", "many"]),
    local: z.string(),
    remoto: z.string(),
  }).optional(),
}).strict();
export type FieldOverride = z.infer<typeof ZFieldOverride>;
/** Columna del grid (subconjunto JSON de ag-grid). `field` admite ruta con puntos sobre relaciones incluidas. */
const ZColumnUi = z.object({
  field: z.string(),
  header: z.string().optional(),
  type: z.enum(["string", "number", "boolean", "date", "dateTime", "currency"]).optional(),
  width: z.number().optional(),
  flex: z.number().optional(),
  hide: z.boolean().optional(),
  align: z.enum(["left", "center", "right"]).optional(),
  filter: z.boolean().optional(),
  sortable: z.boolean().optional(),
  pinned: z.enum(["left", "right"]).optional(),
  cellClass: z.string().optional(),
  decimals: z.number().int().min(0).max(6).optional(),
  aggFunc: z.enum(["sum", "avg", "min", "max", "count"]).optional(),
}).strict();
export type ColumnUi = z.infer<typeof ZColumnUi>;
/** JSON de UI de una entidad (`ui/entities/<plural>.json`); todo opcional: lo que falta se deriva del schema DER. */
export const ZEntityUi = z.object({
  titulo: z.string().optional(),
  icon: z.string().optional(),
  etiqueta: z.string().optional(),
  permiso: z.string().optional(),
  pageSize: z.number().int().min(1).max(1000).optional(),
  orderBy: z.union([z.string(), z.array(z.string())]).optional(),
  grid: z.object({
    columnas: z.record(z.string(), ZColumnUi.partial()).optional(),
    ocultar: z.array(z.string()).optional(),
    orden: z.array(z.string()).optional(),
    include: z.record(z.string(), z.boolean()).optional(),
  }).strict().optional(),
  campos: z.record(z.string(), ZFieldOverride).optional(),
  orden: z.array(z.string()).optional(),
}).strict();
export type EntityUi = z.infer<typeof ZEntityUi>;
/** Sección de la navegación: pestañas secundarias con entidades, flujos o reportes. */
const ZSeccionUi = z.object({
  id: z.string(),
  label: z.string(),
  icon: z.string().optional(),
  entidades: z.array(z.string()).optional(),
  flujos: z.array(z.string()).optional(),
  reportes: z.array(z.string()).optional(),
}).strict();
/** `ui/app.json`: título, API y navegación. */
export const ZAppUi = z.object({
  titulo: z.string(),
  subtitulo: z.string().optional(),
  logo: z.string().optional(),
  api: z.string().default("/api"),
  usuarioInicial: z.string().default("admin"),
  nav: z.array(ZSeccionUi).min(1),
  entidades: z.record(z.string(), z.object({ titulo: z.string(), icon: z.string().optional() }).strict())
    .default({}),
}).strict();
export type AppUi = z.infer<typeof ZAppUi>;
/** Un flujo de negocio: formulario generado desde `schema` (JSON tipo DER) + `campos` de UI, que llama `path` del plugin. */
const ZFlujoUi = z.object({
  titulo: z.string(),
  icon: z.string().optional(),
  descripcion: z.string().optional(),
  path: z.string(),
  permiso: z.string().optional(),
  pks: z.record(z.string(), z.string()).optional(),
  schema: ZSchemaJson,
  campos: z.record(z.string(), ZFieldOverride).optional(),
  orden: z.array(z.string()).optional(),
  resultado: z.object({
    titulo: z.string().optional(),
    tipo: z.enum(["pojo", "lista", "json"]).optional(),
    entidad: z.string().optional(),
    columnas: z.array(ZColumnUi).optional(),
    filas: z.string().optional(),
  }).strict().optional(),
  confirmar: z.string().optional(),
}).strict();
export type FlujoUi = z.infer<typeof ZFlujoUi>;
/** Un indicador (`<iswc-stat>`) calculado del resultado con una consulta `Obj.getValue`. */
const ZStatUi = z.object({
  label: z.string(),
  consulta: z.record(z.string(), z.unknown()),
  formato: z.enum(["moneda", "entero", "porcentaje", "texto"]).optional(),
  icon: z.string().optional(),
  color: z.string().optional(),
}).strict();
export type StatUi = z.infer<typeof ZStatUi>;
/** Un reporte: `path` GET del plugin con parámetros (formulario generado) y la tabla de `filas`. */
const ZReportUi = z.object({
  titulo: z.string(),
  icon: z.string().optional(),
  descripcion: z.string().optional(),
  path: z.string(),
  permiso: z.string().optional(),
  params: z.object({ columns: z.record(z.string(), ZColumnJson) }).strict().optional(),
  campos: z.record(z.string(), ZFieldOverride).optional(),
  filas: z.string().optional(),
  columnas: z.array(ZColumnUi).min(1),
  stats: z.array(ZStatUi).optional(),
  resaltar: z.object({ campo: z.string(), clases: z.record(z.string(), z.string()) }).strict().optional(),
  groupBy: z.string().optional(),
  filtro: z.record(z.string(), z.unknown()).optional(),
}).strict();
export type ReportUi = z.infer<typeof ZReportUi>;
export const ZFlujosUi = z.record(z.string(), ZFlujoUi);
export const ZReportsUi = z.record(z.string(), ZReportUi);
/** Rol efectivo (o de un usuario) tal como lo entrega el módulo de permisos. */
const ZRole = z.object({
  irol: z.string(),
  clave: z.string(),
  nombre: z.string(),
  etiqueta: z.string(),
  nivel: z.number(),
  sistema: z.boolean().optional(),
});
type Role = z.infer<typeof ZRole>;
/** El perfil del usuario activo tal como lo entrega `GET permisos/s/mios`. */
export const ZProfileServed = z.object({
  iusuario: z.string().nullable(),
  iempresa: z.string().nullable().optional(),
  rol: ZRole.nullable().optional(),
  roles: z.array(ZRole).default([]),
  permisos: z.record(z.string(), z.boolean()).default({}),
  permitidas: z.array(z.string()).default([]),
});
/** Perfil del usuario activo, ya normalizado para la UI. */
export type Profile = { usuario: string | null; irol: string | null; etiqueta: string | null; roles: Role[]; permisos: Record<string, boolean>; permitidas: string[]; };
/** Usuario del selector (`GET lab/usuarios`). */
export const ZUsuarioLab = z.object({
  iusuario: z.string(),
  nombre: z.string().nullable(),
  bactivo: z.boolean(),
  roles: z.array(z.string()),
});
export type UsuarioLab = z.infer<typeof ZUsuarioLab>;

/**
 * COMPONENTES — props de cada componente `mr-*` y tipos estructurales de los elementos del kit que la app toca
 * (uno por línea). Los elementos del kit se tipan por lo que se usa de ellos: nada de `as any`.
 */

export type ValueEl = HTMLElement & { value: string };
export type CheckedEl = HTMLElement & { checked: boolean };
export type DialogEl = HTMLElement & { open: boolean; show(): void; hide(): void };
export type SelectEl = HTMLElement & { value: string; values: string[] };
export type NavEl = HTMLElement & { rows: NavRow[]; getValue(rowId?: string): string };
type GridApi = { getSelectedRows(): Record<string, unknown>[]; clearSelection(): void; selectAll(): void; setRows(rows: Record<string, unknown>[]): void; setColumns(defs: ColumnUi[]): void; };
export type GridEl = HTMLElement & { readonly rows: Record<string, unknown>[]; readonly columns: ColumnUi[]; api: GridApi; };
type NavTab = { id: string; label: string; icon?: string };
export type NavRow = { id: string; value?: string; parent?: string; tabs: NavTab[] };
/** Vista activa: sección + pestaña (entidad, flujo o reporte). */
export type View = { seccion: string; tab: string };
export type AppProps = { vista: View | null; listo: boolean; error: string | null };
export type SessionProps = { usuarios: { iusuario: string; nombre: string | null; bactivo: boolean; roles: string[] }[]; usuario: string | null; irol: string | null; etiqueta: string | null; roles: Role[]; permisos: Record<string, boolean>; cargando: boolean; };
export type EntityViewProps = { entidad: string; seleccion: Record<string, unknown> | null; modo: "lista" | "crear" | "editar"; version: number; };
export type EntityGridProps = { entidad: string; seleccion: "none" | "single" | "multiple"; pageSize: number; page: number; where: QuerySpec["where"] | undefined; version: number; alto: string; seleccionados: unknown[]; };
export type PagerProps = { page: number; pageSize: number; cantidad: number; opciones: number[] };
export type FormProps = { modelo: FormModel | null; valor: Record<string, unknown>; modo: "crear" | "editar"; validar: ((value: Record<string, unknown>) => string | null) | null; enviando: boolean; error: string | null; errores: Record<string, string>; textoEnviar: string; textoCancelar: string | null; compacto: boolean; };
export type FormListProps = { campo: FieldUi | null; filas: Record<string, unknown>[] };
export type RelationFieldProps = { campo: FieldUi | null; valor: unknown; etiquetas: string[]; disabled: boolean; error: string | null; };
export type RelationPickerProps = { entidad: string; kind: "one" | "many"; abierto: boolean; valor: unknown[]; titulo: string; };
export type FlowProps = { id: string; flujo: FlujoUi | null; resultado: unknown; error: string | null; permitido: boolean; version: number; };
export type ReportProps = { id: string; reporte: ReportUi | null; datos: unknown; filas: Record<string, unknown>[]; error: string | null; cargando: boolean; permitido: boolean; };
export type StatsProps = { stats: StatUi[]; datos: unknown };

/**
 * CONTROLLERS — el contrato del manifiesto de controllers que sirve el API (`GET {api}/public-controllers`):
 * su versión, el módulo del núcleo y los módulos de plugins, con el Zod que los valida al llegar.
 */

/** Ruta del API que publica el manifiesto y los módulos. */
export const ROUTE_MANIFIESTO = "public-controllers";

/** Una ruta (método + path) de un módulo. */
const ZRoute = z.object({ metodo: z.string(), path: z.string(), publica: z.boolean().optional() });

/** Una operación (op) de un módulo. */
const ZOp = z.object({ nombre: z.string(), path: z.string().optional(), emitido: z.boolean().optional() });

/** Un módulo de plugins publicado por el API. */
const ZModule = z.object({
  nombre: z.string(),
  url: z.string(),
  tipos: z.string().optional(),
  etag: z.string().optional(),
  bytes: z.number().optional(),
  entidades: z.array(z.string()).optional(),
  rutas: z.array(ZRoute).optional(),
  acciones: z.array(ZOp).optional(),
});

/** El módulo del núcleo (el lado cliente de DER con su zod). */
const ZCore = z.object({
  url: z.string(),
  etag: z.string().optional(),
  bytes: z.number().optional(),
  der: z.string().optional(),
  zod: z.string().optional(),
});

/** El manifiesto completo. */
export const ZManifiesto = z.object({
  version: z.string(),
  generado: z.string().optional(),
  basePath: z.string().optional(),
  core: ZCore,
  modulos: z.array(ZModule),
});

/** El manifiesto que devuelve el API. */
export type Manifiesto = z.infer<typeof ZManifiesto>;

/** Lo que devuelve el cargador: el núcleo y los clientes ya armados. */
export type Cargadores = { nucleo: Core; dominio: Client; identity: Client; permisos: ClientPermissions };

/** Opciones del cargador de controllers. */
export type OptionsCarga = { headers?: HeadersInit | (() => HeadersInit | Promise<HeadersInit>); modulos?: string[]; };
