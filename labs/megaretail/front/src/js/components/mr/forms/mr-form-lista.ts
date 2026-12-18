/**
 * <mr-form-lista> — campo de lista (carrito, ítems): cada fila es un `<mr-form compacto>` generado del `schema` del
 * campo (JSON tipo DER), con botones agregar/quitar. Emite `mr-cambio` `{ filas }`.
 */
import { createComponente, define, emitir, html } from "../../../base/component.ts";
import type { FormListProps } from "../../../consts/schemas.ts";
import { applyUi, modeloOfSchema } from "../../../core/form-model.ts";

const MrFormList = createComponente<FormListProps>(import.meta.url, "mr-form-lista", { campo: null, filas: [] }, (root, props, host) => {
  const field = props.campo;
  if (!field?.schema) return;
  const modelo = applyUi(modeloOfSchema(field.schema, "crear"), {});
  const rows = props.filas.map((f) => ({ ...f }));
  const notify = () => emitir(host, "mr-cambio", { filas: rows.map((f) => ({ ...f })) });
  const agregar = () => {
    host.props = { filas: [...rows, {}] };
    emitir(host, "mr-cambio", { filas: [...rows, {}] });
  };
  const remove = (i: number) => {
    const restantes = rows.filter((_, j) => j !== i);
    host.props = { filas: restantes };
    emitir(host, "mr-cambio", { filas: restantes });
  };
  root.append(html`
    <fieldset class="lista" part="lista">
      <legend class="label" part="label">${field.label}${field.hint ? html`<span class="hint">${field.hint}</span>` : ""}</legend>
      ${rows.length ? "" : html`<p class="vacio">Sin ítems. Agrega el primero.</p>`}
      <ol class="filas" part="filas">
        ${rows.map((row, i) => html`
          <li class="fila" part="fila">
            <span class="n">${i + 1}</span>
            <mr-form data-i=${String(i)} onmr-cambio=${(e: Event) => {
              // los cambios de los campos de la fila ya los resumió su mr-form (compacto): sólo esos cuentan
              e.stopPropagation();
              const values = (e as CustomEvent<{ valores?: Record<string, unknown> }>).detail.valores;
              if (!values) return;
              rows[i] = { ...row, ...values };
              notify();
            }}></mr-form>
            <iswc-button variant="text" color="danger" size="small" title="Quitar" onclick=${() => remove(i)}><iswc-icon icon="mdi:delete-outline"></iswc-icon></iswc-button>
          </li>`)}
      </ol>
      <iswc-button variant="outlined" color="brand" size="small" onclick=${agregar}><iswc-icon slot="start" icon="mdi:plus"></iswc-icon>Agregar ítem</iswc-button>
    </fieldset>
  `);
  for (const f of root.querySelectorAll<HTMLElement & { props: unknown }>("mr-form")) {
    const i = Number(f.dataset["i"]);
    f.props = { modelo, valor: rows[i] ?? {}, modo: "crear", compacto: true };
  }
});

define("mr-form-lista", MrFormList);
