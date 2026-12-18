/**
 * <mr-relation-field> — campo de formulario para una relación: muestra la(s) fila(s) elegida(s) como etiquetas y abre el
 * `<mr-relation-picker>` (modal con el grid de la otra entidad). `one` guarda la pk remota; `many` guarda la lista de pks.
 * Emite `mr-cambio` `{ nombre, valor, filas }`.
 */
import { createComponente, define, emitir, html } from "../../../base/component.ts";
import type { RelationFieldProps } from "../../../consts/schemas.ts";
import { controller } from "../../../core/der.ts";
import { resolvePorName } from "../../../core/entities.ts";
import "./mr-relation-picker.ts";

/** Etiqueta de la fila relacionada a partir de su pk (consulta `get`). */
async function labelsOf(target: string, remoto: string, values: unknown[]): Promise<string[]> {
  const e = await resolvePorName(target);
  if (!e) return values.map(String);
  const out: string[] = [];
  for (const v of values) {
    try {
      const row = await controller(e.plural).get({ [remoto]: v }, { include: {} });
      out.push(row ? e.etiqueta(row.toJSON()) : String(v));
    } catch {
      out.push(String(v));
    }
  }
  return out;
}

const MrRelationField = createComponente<RelationFieldProps>(
  import.meta.url,
  "mr-relation-field",
  { campo: null, valor: null, etiquetas: [], disabled: false, error: null },
  (root, props, host) => {
    const field = props.campo;
    if (!field?.relacion) return;
    const rel = field.relacion;
    const muchos = rel.kind === "many";
    const values = muchos ? (Array.isArray(props.valor) ? props.valor : []) : props.valor == null || props.valor === "" ? [] : [props.valor];
    const open = async () => {
      const e = await resolvePorName(rel.entidad);
      const picker = root.querySelector<HTMLElement & { props: unknown }>("mr-relation-picker")!;
      picker.props = { entidad: e?.plural ?? "", kind: rel.kind, abierto: true, titulo: `${field.label}: ${e?.titulo ?? rel.entidad}` };
    };
    const alElegir = (e: Event) => {
      const rows = (e as CustomEvent<{ filas: Record<string, unknown>[] }>).detail.filas;
      const pks = rows.map((f) => f[rel.remoto]);
      const value = muchos ? pks : pks[0] ?? null;
      void resolvePorName(rel.entidad).then((r) => {
        host.props = { valor: value, etiquetas: rows.map((f) => (r ? r.etiqueta(f) : String(f[rel.remoto]))), error: null };
        emitir(host, "mr-cambio", { nombre: field.nombre, valor: value, filas: rows });
      });
    };
    const clean = () => {
      host.props = { valor: muchos ? [] : null, etiquetas: [], error: null };
      emitir(host, "mr-cambio", { nombre: field.nombre, valor: muchos ? [] : null, filas: [] });
    };
    const labels = props.etiquetas.length === values.length ? props.etiquetas : values.map(String);
    root.append(html`
      <div class="campo" part="campo" ?data-error=${!!props.error}>
        <span class="label" part="label">${field.label}${field.requerido ? html`<span class="req" aria-hidden="true">*</span>` : ""}</span>
        <div class="valor" part="valor">
          ${labels.length ? labels.map((t) => html`<iswc-tag color="brand" variant="soft">${t}</iswc-tag>`) : html`<span class="vacio">${muchos ? "Sin elementos relacionados" : "Sin seleccionar"}</span>`}
          <span class="acciones">
            <iswc-button size="small" variant="outlined" color="brand" ?disabled=${props.disabled} onclick=${open}>
              <iswc-icon slot="start" icon=${muchos ? "mdi:format-list-checks" : "mdi:magnify"}></iswc-icon>${muchos ? "Elegir varios…" : "Elegir…"}
            </iswc-button>
            ${labels.length ? html`<iswc-button size="small" variant="text" color="neutral" ?disabled=${props.disabled} onclick=${clean} title="Quitar"><iswc-icon icon="mdi:close"></iswc-icon></iswc-button>` : ""}
          </span>
        </div>
        ${props.error ? html`<span class="error" part="error">${props.error}</span>` : field.hint ? html`<span class="hint" part="hint">${field.hint}</span>` : ""}
      </div>
      <mr-relation-picker onmr-pick=${alElegir}></mr-relation-picker>
    `);
    // etiquetas de un valor inicial (edición): se resuelven en diferido
    if (values.length && props.etiquetas.length !== values.length) {
      void labelsOf(rel.entidad, rel.remoto, values).then((et) => {
        if (host.isConnected) host.props = { etiquetas: et };
      });
    }
  },
);

define("mr-relation-field", MrRelationField);
