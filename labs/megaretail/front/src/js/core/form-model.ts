/**
 * form-model.ts — GENERADOR DE FORMULARIOS (sin DOM): del schema JSON de DER de una entidad (o de un flujo) sale un
 * `FormModel` base (tipo de columna → control; enum → select; fechas ISO; relaciones `one` → selector modal; pks
 * autoincrement y secuencias ocultas/sólo lectura), y encima se aplica el JSON de UI con `Obj.insert` (upsert profundo:
 * convierte un campo en radio, lo oculta, le pone un valor por defecto, agrega campos extra…).
 * También convierte valores formulario ↔ API (fechas locales ↔ ISO 8601 UTC, números). La validación la hace el
 * servidor (el front ya no valida con el Zod de la entidad: el API responde 400 con el mensaje).
 */
import type { ColumnDef, Schema, FieldOverride, FieldUi, Control, FormModel, Opcion } from "../consts/schemas.ts";
import { nucleo, obj } from "./der.ts";

/** `id_sede` → `Id sede`, `razon_social` → `Razon social`, `fecha_venta` → `Fecha venta`. */
export function labelOf(name: string): string {
  const clean = name.replace(/^id_/, "").replace(/_/g, " ").trim();
  return clean.charAt(0).toUpperCase() + clean.slice(1);
}

/** Control base según el tipo de columna DER. */
function controlOf(c: ColumnDef): Control {
  if (c.enum) return "select";
  switch (c.type) {
    case "int":
    case "bigint":
      return "entero";
    case "float":
    case "decimal":
      return "numero";
    case "bool":
      return "bool";
    case "date":
      return "fecha";
    case "datetime":
      return "fechahora";
    case "time":
      return "hora";
    case "text":
      return "textarea";
    case "json":
      return "json";
    default:
      return "texto";
  }
}

/** Opciones de un enum. */
function optionsOf(c: ColumnDef): Opcion[] | undefined {
  return c.enum?.map((v) => ({ value: String(v), label: String(v) }));
}

/**
 * Modelo base de un schema. `modo` cambia pks/secuencias: al crear se ocultan (las pone el server), al editar quedan
 * de sólo lectura. Las relaciones `one` con una sola columna local convierten esa columna en control `relacion`.
 */
export function modeloOfSchema(schema: Schema, mode: "crear" | "editar" = "crear"): FormModel {
  const pks = schema.primaryKey ? [...schema.primaryKey] : Object.entries(schema.columns).filter(([, c]) => c.pk).map(([k]) => k);
  const fields: Record<string, FieldUi> = {};
  const order: string[] = [];
  for (const [nombre, c] of Object.entries(schema.columns)) {
    const esPk = pks.includes(nombre);
    const generada = !!c.autoincrement || c.sequence !== undefined;
    const virtual = !!c.virtual;
    const campo: FieldUi = {
      nombre,
      label: labelOf(nombre),
      control: controlOf(c),
      requerido: !virtual && !generada && c.default === undefined && (esPk || c.nullable === false),
      soloLectura: (esPk && mode === "editar") || (generada && mode === "editar"),
      oculto: virtual || (generada && mode === "crear"),
      orden: order.length,
    };
    const options = optionsOf(c);
    if (options) campo.opciones = options;
    if (c.default !== undefined && c.default !== null && typeof c.default !== "object") campo.valor = c.default;
    if (c.type === "decimal" || c.type === "float") campo.paso = 0.01;
    if (c.length) campo.max = c.length;
    fields[nombre] = campo;
    order.push(nombre);
  }
  for (const [nombre, rel] of Object.entries(schema.relations ?? {})) {
    const target = typeof rel.target === "string" ? rel.target : "";
    const pares = Object.entries(rel.on);
    if (rel.kind === "one" && pares.length === 1 && pares[0] && fields[pares[0][0]] && !pks.includes(pares[0][0])) {
      const [local, remoto] = pares[0];
      const campo = fields[local]!;
      campo.control = "relacion";
      campo.label = labelOf(nombre);
      campo.relacion = { entidad: target, kind: "one", local, remoto };
      continue;
    }
    if (rel.kind === "one" && pares.length === 1 && pares[0] && pks.includes(pares[0][0])) {
      // pk que además es FK (tablas puente): selector modal, obligatorio al crear
      const [local, remoto] = pares[0];
      const campo = fields[local]!;
      campo.control = "relacion";
      campo.label = labelOf(nombre);
      campo.relacion = { entidad: target, kind: "one", local, remoto };
      continue;
    }
    if (rel.kind === "many" && pares.length === 1 && pares[0]) {
      const [local, remoto] = pares[0];
      fields[nombre] = { nombre, label: labelOf(nombre), control: "relacion", requerido: false, soloLectura: false, oculto: true, relacion: { entidad: target, kind: "many", local, remoto }, extra: true, orden: order.length };
      order.push(nombre);
    }
  }
  return { campos: fields, orden: order };
}

/**
 * Aplica el JSON de UI sobre el modelo derivado: `Obj.insert` por campo (upsert profundo, lo no mencionado se
 * conserva); un campo del JSON que no existe en el schema se agrega como `extra` (viaja igual en el cuerpo).
 * `orden` del JSON manda sobre el orden derivado; lo que no nombre va después.
 */
export function applyUi(base: FormModel, ui: { campos?: Record<string, FieldOverride> | undefined; orden?: string[]}): FormModel {
  const fields: Record<string, FieldUi> = {};
  for (const [nombre, field] of Object.entries(base.campos)) fields[nombre] = { ...field };
  for (const [nombre, changes] of Object.entries(ui.campos ?? {})) {
    const actual = fields[nombre] ?? { nombre, label: labelOf(nombre), control: "texto", requerido: false, soloLectura: false, oculto: false, extra: true, orden: Object.keys(fields).length };
    fields[nombre] = obj().insert(actual, changes);
    fields[nombre].nombre = nombre;
  }
  const nombrados = ui.orden ?? [];
  const rest = Object.values(fields).filter((c) => !nombrados.includes(c.nombre)).sort((a, b) => (a.orden ?? 0) - (b.orden ?? 0)).map((c) => c.nombre);
  const order = [...nombrados.filter((n) => fields[n]), ...rest];
  return { campos: fields, orden: order };
}

/** Campos visibles en el orden de pintado. */
export function fieldsVisible(m: FormModel): FieldUi[] {
  return m.orden.map((n) => m.campos[n]!).filter((c) => c && !c.oculto && c.control !== "oculto");
}

// ===================================================================================== valores

/** `2024-02-29T10:00:00.000Z` → `2024-02-29T05:00` (hora local del navegador) para `<iswc-date-time-field>`. */
export function isoALocal(iso: unknown): string {
  if (iso == null || iso === "") return "";
  const d = iso instanceof Date ? iso : new Date(String(iso));
  if (Number.isNaN(d.getTime())) return "";
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

/** `2024-02-29T05:00` (local) → ISO 8601 UTC; vacío → `null`. */
export function localAIso(local: unknown): string | null {
  if (local == null || local === "") return null;
  const s = String(local);
  if (nucleo().ISO_DATETIME.test(s) && /Z|[+-]\d{2}:?\d{2}$/i.test(s)) return new Date(s).toISOString();
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

/** Valor de la API → valor del control. */
export function aControl(field: FieldUi, v: unknown): unknown {
  if (field.control === "fechahora") return isoALocal(v);
  if (field.control === "fecha") return v == null ? "" : String(v).slice(0, 10);
  if (field.control === "json") return v == null ? "" : JSON.stringify(v, null, 2);
  if (field.control === "bool") return !!v;
  if (field.control === "relacion" && field.relacion?.kind === "many") return Array.isArray(v) ? v : [];
  return v ?? "";
}

/** Valor del control → valor para la API (vacío → `undefined` al crear, `null` al editar un campo no requerido). */
function aApi(field: FieldUi, v: unknown, mode: "crear" | "editar"): unknown {
  const empty = v === "" || v === undefined || v === null;
  if (field.control === "bool") return !!v;
  if (field.control === "relacion" && field.relacion?.kind === "many") return Array.isArray(v) ? v : [];
  if (field.control === "lista") return Array.isArray(v) ? v : [];
  if (empty) return mode === "editar" && !field.requerido ? null : undefined;
  if (field.control === "entero") return Number.parseInt(String(v), 10);
  if (field.control === "numero" || field.control === "relacion") {
    const n = Number(v);
    return Number.isNaN(n) ? v : n;
  }
  if (field.control === "fechahora") return localAIso(v);
  if (field.control === "json") {
    try {
      return JSON.parse(String(v));
    } catch {
      throw new Error(`"${field.label}" no es JSON válido`);
    }
  }
  return v;
}

/** Cuerpo para la API a partir de los valores de los controles (sólo campos visibles y editables + valores por defecto de los ocultos). */
export function bodyOf(m: FormModel, values: Record<string, unknown>, mode: "crear" | "editar"): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const name of m.orden) {
    const field = m.campos[name]!;
    if (field.oculto || field.control === "oculto") {
      if (field.valor !== undefined) out[name] = field.valor;
      else if (values[name] !== undefined && field.soloLectura) out[name] = values[name];
      continue;
    }
    const v = aApi(field, values[name] ?? field.valor, mode);
    if (v !== undefined) out[name] = v;
  }
  return out;
}

/** Campo al que apunta un mensaje de error de Zod/DER (`"precio_base" debe ser…` → `precio_base`), o `null`. */
export function fieldOfError(m: FormModel, message: string): string | null {
  const m1 = /"([A-Za-z_][A-Za-z0-9_]*)"/.exec(message);
  if (m1 && m.campos[m1[1]!]) return m1[1]!;
  const m2 = /^([A-Za-z_][A-Za-z0-9_]*)(?:\.|:)/.exec(message);
  if (m2 && m.campos[m2[1]!]) return m2[1]!;
  return null;
}

/** Texto de una fila según una plantilla `{sku} · {nombre}` (campos faltantes → vacío). */
export function template(text: string, row: Record<string, unknown>): string {
  return text.replace(/\{([A-Za-z_][A-Za-z0-9_.]*)\}/g, (_m, route: string) => {
    const v = route.split(".").reduce<unknown>((acc, k) => (acc != null && typeof acc === "object" ? (acc as Record<string, unknown>)[k] : undefined), row);
    return v == null ? "" : String(v);
  });
}
