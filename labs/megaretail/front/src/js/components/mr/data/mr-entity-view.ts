/**
 * <mr-entity-view> — catálogo de una entidad: título, barra de acciones (nuevo, editar, eliminar, recargar), el
 * `<mr-entity-grid>` y el `<mr-form>` generado en un `<iswc-dialog>`. Las escrituras respetan `administrable` de la
 * entidad y el permiso del JSON de UI (`permiso`), evaluado con el perfil del usuario activo. La validación de los
 * datos la hace el API (responde 400 con el mensaje y el front señala el campo).
 */
import { notify, createComponente, define, html, messageOf } from "../../../base/component.ts";
import type { DialogEl, EntityViewProps } from "../../../consts/schemas.ts";
import { controller } from "../../../core/der.ts";
import type { EntityResolved } from "../../../core/entities.ts";
import { resolveEntity } from "../../../core/entities.ts";
import { state, can } from "../../../core/state.ts";
import { applyUi, fieldOfError, modeloOfSchema } from "../../../core/form-model.ts";
import "./mr-entity-grid.ts";
import "../forms/mr-form.ts";

/** Pinta la vista ya con la entidad resuelta. */
function pintar(root: ShadowRoot, props: EntityViewProps, host: HTMLElement & { props: Partial<EntityViewProps> }, e: EntityResolved): void {
  const administrable = e.entity.def.administrable !== false;
  const permission = e.ui.permiso;
  const escribe = administrable && can(permission, "POST");
  const seleccion = props.seleccion;
  const abrir = (mode: "crear" | "editar") => { host.props = { modo: mode }; };
  const close = () => { host.props = { modo: "lista" }; };
  const recargar = () => { host.props = { version: props.version + 1, seleccion: null, modo: "lista" }; };
  const eliminar = async () => {
    if (!seleccion) return;
    const pk = Object.fromEntries(e.entity.meta.pks.map((k) => [k, seleccion[k]]));
    if (!confirm(`¿Eliminar ${e.etiqueta(seleccion)}?`)) return;
    try {
      await controller(e.plural).delete(pk);
      notify("Registro eliminado", "success");
      recargar();
    } catch (err) {
      notify(messageOf(err), "danger");
    }
  };
  const save = async (ev: Event) => {
    const body = (ev as CustomEvent<{ cuerpo: Record<string, unknown> }>).detail.cuerpo;
    const form = ev.target as HTMLElement & { props: unknown };
    form.props = { enviando: true, error: null };
    try {
      const ctrl = controller(e.plural);
      if (props.modo === "editar" && seleccion) {
        const pk = Object.fromEntries(e.entity.meta.pks.map((k) => [k, seleccion[k]]));
        await ctrl.put({ ...pk, ...body });
      } else await ctrl.post(body);
      notify(props.modo === "editar" ? "Cambios guardados" : "Registro creado", "success");
      recargar();
    } catch (err) {
      // el API valida (400 con el mensaje): se marca el campo que nombra el error
      const message = messageOf(err);
      const field = fieldOfError(modelo, message);
      form.props = { enviando: false, error: field ? null : message, errores: field ? { [field]: message } : {} };
    }
  };
  const alSeleccionar = (ev: Event) => {
    const rows = (ev as CustomEvent<{ filas: Record<string, unknown>[] }>).detail.filas;
    host.props = { seleccion: rows[0] ?? null };
  };
  const modeForm = props.modo === "editar" ? "editar" : "crear";
  const modelo = applyUi(modeloOfSchema(e.entity.pojo.schema, modeForm), e.ui);
  const abierto = props.modo !== "lista";
  root.append(html`
    <section class="vista" part="vista">
      <header class="cabecera" part="cabecera">
        <div class="titulo">
          ${e.ui.icon ? html`<iswc-icon icon=${e.ui.icon}></iswc-icon>` : ""}
          <h2>${e.titulo}</h2>
          <iswc-badge color="neutral" variant="soft">${e.plural}</iswc-badge>
          ${administrable ? "" : html`<iswc-badge color="warning" variant="soft">sólo lectura</iswc-badge>`}
        </div>
        <div class="acciones" part="acciones">
          <iswc-button variant="text" color="neutral" onclick=${recargar} title="Recargar"><iswc-icon icon="mdi:refresh"></iswc-icon></iswc-button>
          ${administrable ? html`
            <iswc-button variant="outlined" color="brand" ?disabled=${!escribe || !seleccion} onclick=${() => abrir("editar")}><iswc-icon slot="start" icon="mdi:pencil"></iswc-icon>Editar</iswc-button>
            <iswc-button variant="outlined" color="danger" ?disabled=${!escribe || !seleccion} onclick=${eliminar}><iswc-icon slot="start" icon="mdi:delete"></iswc-icon>Eliminar</iswc-button>
            <iswc-button color="brand" ?disabled=${!escribe} onclick=${() => abrir("crear")}><iswc-icon slot="start" icon="mdi:plus"></iswc-icon>Nuevo</iswc-button>` : ""}
        </div>
      </header>
      ${administrable && !escribe ? html`<iswc-callout color="warning" icon="mdi:lock">${state.usuario ? `El rol ${state.perfil?.irol ?? ""} no tiene el permiso «${permission ?? "escritura"}»: sólo lectura.` : "Sin usuario activo: elige uno en la barra superior."}</iswc-callout>` : ""}
      <mr-entity-grid onmr-select=${alSeleccionar}></mr-entity-grid>
      <iswc-dialog class="editor" label=${`${props.modo === "editar" ? "Editar" : "Nuevo"} · ${e.titulo}`} backdrop-variant="basic" ?open=${abierto} oniswc-after-hide=${() => {
        if (host.props.modo !== "lista") close();
      }}>
        ${abierto ? html`<mr-form onmr-submit=${save} onmr-cancel=${close}></mr-form>` : ""}
      </iswc-dialog>
    </section>
  `);
  const grid = root.querySelector<HTMLElement & { props: unknown }>("mr-entity-grid")!;
  grid.props = { entidad: e.plural, seleccion: "single", pageSize: e.ui.pageSize ?? 25, version: props.version };
  const form = root.querySelector<HTMLElement & { props: unknown }>("mr-form");
  if (form) form.props = { modelo, modo: modeForm, valor: props.modo === "editar" && seleccion ? { ...seleccion } : {}, validar: null, textoEnviar: props.modo === "editar" ? "Guardar cambios" : "Crear" };
}

const MrEntityView = createComponente<EntityViewProps>(
  import.meta.url,
  "mr-entity-view",
  { entidad: "", seleccion: null, modo: "lista", version: 0 },
  (root, props, host) => {
    if (!props.entidad) return;
    root.append(html`<iswc-spinner class="cargando"></iswc-spinner>`);
    void resolveEntity(props.entidad).then((e) => {
      if (!host.isConnected || host.props.entidad !== props.entidad) return;
      root.replaceChildren();
      pintar(root, props, host, e);
    }).catch((err: unknown) => {
      root.replaceChildren(html`<iswc-callout color="danger" icon="mdi:alert">${messageOf(err)}</iswc-callout>`);
    });
  },
  (root, props, previos, host) => {
    // sólo la selección cambia: habilitar/deshabilitar botones sin repintar el grid
    if (props.entidad === previos.entidad && props.modo === previos.modo && props.version === previos.version) {
      const hay = !!props.seleccion;
      const e = root.querySelector<HTMLElement>(".vista");
      if (!e) return false;
      for (const b of root.querySelectorAll<HTMLElement>(".acciones iswc-button[color='brand'][variant='outlined'], .acciones iswc-button[color='danger']")) {
        const allowed = !b.hasAttribute("data-bloqueado");
        b.toggleAttribute("disabled", !hay || !allowed);
      }
      if (!hay) return true;
      void host;
      return true;
    }
    if (props.modo !== previos.modo || props.version !== previos.version) {
      const dlg = root.querySelector<DialogEl>("iswc-dialog.editor");
      if (dlg && props.modo === "lista" && previos.modo !== "lista" && props.version === previos.version) {
        dlg.open = false;
        return true;
      }
    }
    return false;
  },
);

define("mr-entity-view", MrEntityView);
