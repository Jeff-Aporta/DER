/**
 * <mr-form> — formulario GENERADO desde un `FormModel` (schema DER + JSON de UI): cada campo elige su control del kit
 * (`iswc-input`, `iswc-select`/`iswc-radio-group` para enums, `iswc-date-field`/`iswc-date-time-field` con ISO 8601,
 * `iswc-switch`, `iswc-textarea`, `<mr-relation-field>` para relaciones y `<mr-form-lista>` para listas).
 * Al enviar arma el cuerpo (`cuerpoDe`), lo valida con `validar` (el Zod de DER) y emite `mr-submit` `{ cuerpo }`.
 * En modo `compacto` no tiene botones: emite `mr-cambio` `{ valores }` con cada cambio (filas de una lista).
 */
import { createComponente, define, emitir, html, messageOf } from "../../../base/component.ts";
import type { CheckedEl, FormProps, ValueEl, FieldUi } from "../../../consts/schemas.ts";
import { aControl, fieldOfError, fieldsVisible, bodyOf } from "../../../core/form-model.ts";
import "./mr-relation-field.ts";
import "./mr-form-lista.ts";

/** Control del kit para un campo. */
function control(field: FieldUi, value: unknown, alChange: (name: string, v: unknown) => void, error: string | undefined, mode: "crear" | "editar"): DocumentFragment {
  const v = aControl(field, value);
  const disabled = field.soloLectura;
  const comun = { label: field.label, name: field.nombre };
  const change = (e: Event) => alChange(field.nombre, (e.target as ValueEl).value);
  const err = error ?? "";
  switch (field.control) {
    case "select":
      return html`<iswc-select label=${comun.label} name=${comun.name} value=${String(v ?? "")} ?required=${field.requerido} ?disabled=${disabled} ?clearable=${!field.requerido} ?error=${!!err} error-text=${err} hint=${field.hint ?? ""} oniswc-change=${change}>
        ${(field.opciones ?? []).map((o) => html`<iswc-option value=${o.value}>${o.label}</iswc-option>`)}
      </iswc-select>`;
    case "radio":
      return html`<iswc-radio-group label=${comun.label} name=${comun.name} value=${String(v ?? "")} row ?required=${field.requerido} ?disabled=${disabled} ?error=${!!err} error-text=${err} hint=${field.hint ?? ""} oniswc-change=${change}>
        ${(field.opciones ?? []).map((o) => html`<iswc-radio value=${o.value}>${o.label}</iswc-radio>`)}
      </iswc-radio-group>`;
    case "fecha":
      return html`<iswc-date-field label=${comun.label} name=${comun.name} value=${String(v ?? "")} ?required=${field.requerido} ?disabled=${disabled} ?clearable=${!field.requerido} ?invalid=${!!err} hint=${err || field.hint || ""} oniswc-change=${change}></iswc-date-field>`;
    case "fechahora":
      return html`<iswc-date-time-field label=${comun.label} name=${comun.name} value=${String(v ?? "")} hour24 ?required=${field.requerido} ?disabled=${disabled} ?clearable=${!field.requerido} ?invalid=${!!err} hint=${err || field.hint || "Hora local; se guarda en UTC (ISO 8601)"} oniswc-change=${change}></iswc-date-time-field>`;
    case "hora":
      return html`<iswc-input type="time" step="1" label=${comun.label} name=${comun.name} value=${String(v ?? "")} ?required=${field.requerido} ?disabled=${disabled} ?error=${!!err} error-text=${err} oniswc-change=${change}></iswc-input>`;
    case "bool":
      return html`<iswc-switch name=${comun.name} ?checked=${!!v} ?disabled=${disabled} hint=${field.hint ?? ""} oniswc-change=${(e: Event) => alChange(field.nombre, (e.target as CheckedEl).checked)}>${comun.label}</iswc-switch>`;
    case "textarea":
    case "json":
      return html`<iswc-textarea label=${comun.label} name=${comun.name} value=${String(v ?? "")} rows=${field.control === "json" ? "5" : "3"} ?required=${field.requerido} ?disabled=${disabled} ?error=${!!err} error-text=${err} hint=${field.hint ?? (field.control === "json" ? "JSON" : "")} placeholder=${field.placeholder ?? ""} oniswc-change=${change}></iswc-textarea>`;
    case "relacion":
      return html`<mr-relation-field onmr-cambio=${(e: Event) => {
        e.stopPropagation();
        alChange(field.nombre, (e as CustomEvent<{ valor: unknown }>).detail.valor);
      }}></mr-relation-field>`;
    case "lista":
      return html`<mr-form-lista onmr-cambio=${(e: Event) => {
        e.stopPropagation();
        alChange(field.nombre, (e as CustomEvent<{ filas: unknown[] }>).detail.filas);
      }}></mr-form-lista>`;
    case "entero":
    case "numero":
      return html`<iswc-input type="number" step=${field.control === "entero" ? "1" : String(field.paso ?? "any")} min=${field.min !== undefined ? String(field.min) : ""} max=${field.max !== undefined ? String(field.max) : ""} label=${comun.label} name=${comun.name} value=${String(v ?? "")} ?required=${field.requerido} ?disabled=${disabled} ?error=${!!err} error-text=${err} hint=${field.hint ?? ""} placeholder=${field.placeholder ?? ""} oniswc-change=${change}></iswc-input>`;
    default:
      return html`<iswc-input type="text" label=${comun.label} name=${comun.name} value=${String(v ?? "")} maxlength=${field.max !== undefined ? String(field.max) : ""} ?required=${field.requerido} ?disabled=${disabled && mode === "editar"} ?readonly=${disabled} ?error=${!!err} error-text=${err} hint=${field.hint ?? ""} placeholder=${field.placeholder ?? ""} ?clearable=${!field.requerido && !disabled} oniswc-change=${change}></iswc-input>`;
  }
}

const MrForm = createComponente<FormProps>(
  import.meta.url,
  "mr-form",
  { modelo: null, valor: {}, modo: "crear", validar: null, enviando: false, error: null, errores: {}, textoEnviar: "Guardar", textoCancelar: "Cancelar", compacto: false },
  (root, props, host) => {
    const modelo = props.modelo;
    if (!modelo) return;
    const values: Record<string, unknown> = { ...props.valor };
    const alChange = (name: string, v: unknown) => {
      values[name] = v;
      if (!props.compacto) return;
      // compacto (fila de una lista): se emiten los valores ya convertidos para la API (números, fechas ISO)
      try {
        emitir(host, "mr-cambio", { valores: bodyOf(modelo, values, props.modo) });
      } catch {
        emitir(host, "mr-cambio", { valores: { ...values } });
      }
    };
    const send = (e: Event) => {
      e.preventDefault();
      try {
        const body = bodyOf(modelo, values, props.modo);
        const message = props.validar ? props.validar(body) : null;
        if (message) {
          const campo = fieldOfError(modelo, message);
          host.props = { valor: { ...values }, error: campo ? null : message, errores: campo ? { [campo]: message } : {} };
          return;
        }
        host.props = { valor: { ...values }, error: null, errores: {} };
        emitir(host, "mr-submit", { cuerpo: body });
      } catch (err) {
        host.props = { valor: { ...values }, error: messageOf(err), errores: {} };
      }
    };
    const cancelar = () => emitir(host, "mr-cancel");
    const visible = fieldsVisible(modelo);
    const form = html`
      <form class="form" part="form" ?data-compacto=${props.compacto} novalidate onsubmit=${send}>
        ${props.error ? html`<iswc-callout color="danger" icon="mdi:alert-circle">${props.error}</iswc-callout>` : ""}
        <div class="campos" part="campos">
          ${visible.map((campo) => html`<div class="campo" data-nombre=${campo.nombre} ?data-completo=${campo.ancho === "completo" || campo.control === "lista" || campo.control === "textarea" || campo.control === "json"}>${control(campo, values[campo.nombre] ?? campo.valor, alChange, props.errores[campo.nombre], props.modo)}</div>`)}
        </div>
        ${props.compacto ? "" : html`
          <div class="acciones" part="acciones">
            ${props.textoCancelar ? html`<iswc-button type="button" variant="text" color="neutral" onclick=${cancelar}>${props.textoCancelar}</iswc-button>` : ""}
            <iswc-button type="button" color="brand" ?loading=${props.enviando} ?disabled=${props.enviando} onclick=${send}><iswc-icon slot="start" icon="mdi:content-save-outline"></iswc-icon>${props.textoEnviar}</iswc-button>
          </div>`}
      </form>
    `;
    root.append(form);
    // los campos compuestos reciben sus props después de montarse (no se pueden pasar por atributo)
    for (const campo of visible) {
      const caja = root.querySelector(`.campo[data-nombre="${campo.nombre}"]`);
      const rel = caja?.querySelector<HTMLElement & { props: unknown }>("mr-relation-field");
      if (rel) rel.props = { campo, valor: values[campo.nombre] ?? campo.valor ?? null, disabled: campo.soloLectura, error: props.errores[campo.nombre] ?? null };
      const list = caja?.querySelector<HTMLElement & { props: unknown }>("mr-form-lista");
      if (list) list.props = { campo, filas: Array.isArray(values[campo.nombre]) ? values[campo.nombre] : [] };
    }
  },
);

define("mr-form", MrForm);
