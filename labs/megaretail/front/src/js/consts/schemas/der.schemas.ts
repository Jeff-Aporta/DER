/**
 * der.schemas.ts — tipos ESTRUCTURALES del DER que la UI lee: columnas, relaciones, schema, entidad, registro y el
 * cliente HTTP de los controllers. El front NO importa DER: el API sirve el núcleo (`public-controllers`) con el
 * registro de entidades, `Obj` y los clientes ya armados; aquí sólo se declara la forma que la UI consume.
 * Sin nombres de entidad del contrato (el detector los marcaría).
 */

/** Tipos de columna que el schema de una entidad puede traer. */
export const TIPOS_COLUMNA = [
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
type TipoColumna = (typeof TIPOS_COLUMNA)[number];

/** Definición de una columna (lo que la UI lee del schema). */
export type ColumnaDef = {
  type?: TipoColumna;
  pk?: boolean;
  nullable?: boolean;
  default?: unknown;
  autoincrement?: boolean;
  sequence?: { name: string; pattern?: string };
  virtual?: boolean;
  enum?: string[];
  length?: number;
  unique?: boolean;
  listar?: boolean;
  precision?: number;
  scale?: number;
};

/** Definición de una relación (`one` = pertenece a; `many` = tiene). */
type RelacionDef = { kind: "one" | "many"; target: string; on: Record<string, string> };

/** Schema de una entidad: sus columnas y sus relaciones. */
export type Schema = {
  columns: Record<string, ColumnaDef>;
  relations?: Record<string, RelacionDef>;
  primaryKey?: string[];
};

/** Metadatos de la entidad: las columnas y sus llaves primarias. */
type MetaEntidad = { columns: Record<string, ColumnaDef>; pks: string[] };

/** POJO de la entidad: su schema y sus metadatos. */
type PojoEntidad = { schema: Schema; meta: MetaEntidad };

/** Definición de la entidad (lo que el servidor publica de ella). */
export type DefEntidad = { exposed?: boolean; administrable?: boolean };

/** Entidad registrada: lo que la UI necesita de ella. */
export type Entidad = {
  name: string;
  pluralPath: string[];
  def: DefEntidad;
  meta: MetaEntidad;
  pojo: PojoEntidad;
};

/** Registro de entidades del núcleo (el que trae el módulo servido). */
export type Registro = {
  has(plural: string): boolean;
  entity(plural: string): Entidad | undefined;
  byName(name: string): Entidad | undefined;
  entities(): { key: string; entity: Entidad }[];
};

/** Utilidades `Obj` del núcleo (upsert profundo y consultas por valor). */
export type ObjUtil = {
  insert<T>(destino: T, cambios: Record<string, unknown>): T;
  getValue(datos: unknown, consulta: Record<string, unknown>): unknown;
};

/** Núcleo de DER servido por el API: el registro, `Obj` y el patrón de fecha ISO. */
export type Nucleo = {
  registry: Registro;
  Obj: ObjUtil;
  ISO_DATETIME: RegExp;
};

/** Fila (POJO) que devuelve un controller. */
type Fila = { toJSON(): Record<string, unknown> };

/** Controller de una entidad: sus operaciones REST. */
export type Controlador = {
  entity: Entidad;
  get(fila: Record<string, unknown>, opciones?: Record<string, unknown>): Promise<Fila | null>;
  post(fila: Record<string, unknown>): Promise<Fila>;
  put(fila: Record<string, unknown>): Promise<Fila | null>;
  delete(fila: Record<string, unknown>): Promise<Fila | null>;
  list(): Promise<Fila[]>;
  query(consulta?: Record<string, unknown>): Promise<Fila[]>;
};

/** Configuración de un cliente (la que acepta `crear`). */
export type ConfigCliente = {
  baseUrl: string;
  headers?: HeadersInit | (() => HeadersInit | Promise<HeadersInit>);
  token?: string | null;
  onToken?: (token: string | null) => void;
  onFail?: (fallo: { status: number; mensaje: string }) => void;
};

/** Cliente de un módulo de controllers. */
export type Cliente = {
  readonly name: string;
  readonly controllers: Record<string, Controlador>;
  readonly token: string | null;
  setToken(token: string | null): void;
  call<R = unknown>(path: string, body?: unknown, keys?: Record<string, string>): Promise<R>;
};

/** Cliente del módulo de permisos: además trae el perfil del usuario activo. */
export type ClientePermisos = Cliente & { misPermisos(): Promise<unknown> };

/** Módulo servido: su fábrica de clientes. */
export type Modulo = { crear(config: ConfigCliente): Cliente };

/** Módulo servido de permisos: su fábrica de clientes. */
export type ModuloPermisos = { crear(config: ConfigCliente): ClientePermisos };

/** Consulta de una grilla: sólo lo que la UI arma. */
export type QuerySpec = {
  select?: string[];
  where?: Record<string, unknown>;
  orderBy?: string | { field: string; dir?: "asc" | "desc" };
  page?: number;
  pageSize?: number;
  include?: Record<string, boolean>;
};
