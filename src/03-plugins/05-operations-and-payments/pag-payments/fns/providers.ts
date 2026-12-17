/**
 * fns/providers.ts (plugin `pagos`) — los ADAPTADORES de proveedor: el contrato `ProveedorPago` y los cuatro adaptadores
 * (simulado, wompi, stripe y mercadopago). Cada adapter verifica la FIRMA de su webhook; sin llave en la configuracion el
 * adaptador queda DESHABILITADO y lo dice (el plugin no lo usa y la ruta del webhook lo rechaza).
 *
 * - `simulado`: aprueba o rechaza segun la regla configurada (`aprueba`, `rechaza`, `monto` o `pendiente`) y su webhook
 *   se firma con HMAC-SHA256 en la cabecera `x-simulado-firma`.
 * - `wompi`: el checksum del webhook es SHA256 de los valores de `signature.properties` (en su orden) + `timestamp` + el
 *   secreto de eventos; el evento trae la referencia que el comercio mando en la transaccion. OJO: este adaptador es el
 *   LEGADO de la plataforma (crea una transaccion directa, no un payment link): la via soportada es el servicio BYOK del
 *   CRM, que usa la llave de cada empresa.
 * - `stripe`: la cabecera `stripe-signature` trae `t=<ts>,v1=<HMAC-SHA256>` de `<ts>.<cuerpo>`.
 * - `mercadopago`: la cabecera `x-signature` trae `ts=<ts>,v1=<HMAC-SHA256>` del manifiesto
 *   `id:<id>;request-id:<x-request-id>;ts:<ts>;` y el secreto es la parte alfanumerica de la llave en minusculas.
 *
 * Aqui hay RED (la del proveedor): el server es el que la usa, pero nada de esto alcanza al servidor de DER.
 *
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/plugins.md · https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/pagos.md
 */
import { HttpError } from "@Jeff-Aporta/DER/src/00-common/base.ts";
import type { AdaptadoresPagos, ConfigProveedor, EstadoPago, IntentoPago, PagosConfig, ProveedorPago, ResultadoCrearIntento, ResultadoVerificar, ResultadoWebhook } from "../schemas.ts";
import { HOSTS_WOMPI, SECRETO_SIMULADO, URL_MERCADOPAGO, URL_STRIPE, VENTANA_FIRMA_SEGUNDOS } from "../schemas.ts";
import { descriptionOf, stateOf, objectOf, textoDe } from "./policy.ts";

const enc = new TextEncoder();

/** Bytes en hexadecimal en minusculas. */
function aHex(bytes: Uint8Array): string {
  return [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** HMAC-SHA256 en hexadecimal (las firmas de Stripe y de MercadoPago). */
async function hmacHex(secreto: string, texto: string): Promise<string> {
  const clave = await crypto.subtle.importKey("raw", enc.encode(secreto), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return aHex(new Uint8Array(await crypto.subtle.sign("HMAC", clave, enc.encode(texto))));
}

/** SHA-256 en hexadecimal (el checksum de Wompi). */
async function sha256Hex(texto: string): Promise<string> {
  return aHex(new Uint8Array(await crypto.subtle.digest("SHA-256", enc.encode(texto))));
}

/** Compara dos firmas en tiempo constante (no filtra por tiempos). */
function mismaFirma(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/** Parsea un cuerpo JSON (vacio si no es JSON). */
function parsea(cuerpo: string): Record<string, unknown> {
  try {
    return objectOf(JSON.parse(cuerpo));
  } catch {
    return {};
  }
}

/** Las partes de una cabecera de firma (`t=1,v1=abc`): cada clave con sus valores. */
function partesDe(cabecera: string): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const parte of cabecera.split(",")) {
    const trozos = parte.split("=");
    const clave = trozos[0]?.trim() ?? "";
    const valor = trozos.slice(1).join("=").trim();
    if (!clave || !valor) continue;
    out[clave] = [...(out[clave] ?? []), valor];
  }
  return out;
}

/** El valor que hay en una ruta con puntos (`data.transaction.id`), texto vacio si no esta. */
function valorEnRuta(raiz: unknown, ruta: string): string {
  let actual: unknown = raiz;
  for (const parte of ruta.split(".")) {
    if (actual == null) return "";
    actual = objectOf(actual)[parte];
  }
  return actual == null ? "" : textoDe(actual);
}

/** El primer texto no vacio de una lista de candidatos (el primero que exista gana). */
function primeroDe(...candidatos: unknown[]): string {
  for (const c of candidatos) {
    const t = textoDe(c);
    if (t) return t;
  }
  return "";
}

/** La transaccion de un evento o de una respuesta de Wompi (la forma real y las anidas). */
function transaccionDe(datos: Record<string, unknown>): Record<string, unknown> {
  const data = objectOf(datos["data"]);
  const directa = objectOf(data["transaction"]);
  if (Object.keys(directa).length) return directa;
  const anidada = objectOf(objectOf(data["data"])["transaction"]);
  if (Object.keys(anidada).length) return anidada;
  const lista = Array.isArray(data["data"]) ? data["data"] : Array.isArray(datos["data"]) ? datos["data"] : null;
  if (lista && lista.length) return objectOf(lista[0]);
  return data;
}

/** Adaptador de pruebas: aprueba o rechaza segun la regla configurada y deja forzar el resultado. */
export function adaptadorSimulado(cfg: ConfigProveedor): ProveedorPago {
  const secreto = cfg.llave ?? SECRETO_SIMULADO;
  const regla = cfg.regla ?? "pendiente";
  const tope = cfg.montoMaximo ?? 0;
  const memoria = new Map<string, { monto: number; estado: EstadoPago }>();
  return {
    nombre: "simulado",
    habilitado: true,
    createIntent(intento: IntentoPago): Promise<ResultadoCrearIntento> {
      memoria.set(intento.referencia, { monto: intento.monto, estado: "pendiente" });
      return Promise.resolve({ referencia: intento.referencia, url_pago: `https://simulado.local/pago/${intento.referencia}`, instrucciones: `Paga ${intento.monto} ${intento.moneda} en el enlace de prueba` });
    },
    verificar(referencia: string): Promise<EstadoPago> {
      const e = memoria.get(referencia);
      if (!e) return Promise.resolve("pendiente");
      if (regla === "aprueba") return Promise.resolve("aprobado");
      if (regla === "rechaza") return Promise.resolve("rechazado");
      if (regla === "monto") return Promise.resolve(e.monto <= tope ? "aprobado" : "rechazado");
      return Promise.resolve(e.estado);
    },
    async webhook(request: Request): Promise<ResultadoWebhook | null> {
      const cuerpo = await request.text();
      const firma = request.headers.get("x-simulado-firma") ?? "";
      if (!mismaFirma(await hmacHex(secreto, cuerpo), firma)) return null;
      const datos = parsea(cuerpo);
      const referencia = textoDe(datos["referencia"]);
      const estado = stateOf(textoDe(datos["estado"]));
      if (!referencia || !estado) return null;
      const previo = memoria.get(referencia);
      memoria.set(referencia, { monto: previo?.monto ?? 0, estado });
      return { referencia, estado };
    },
    simular(referencia: string, estado: EstadoPago): boolean {
      const previo = memoria.get(referencia);
      memoria.set(referencia, { monto: previo?.monto ?? 0, estado });
      return true;
    },
  };
}

/**
 * Adaptador de Wompi (Colombia) — LEGADO de la plataforma.
 *
 * - El monto viaja en CENTAVOS (`amount_in_cents`): el monto del intento es en pesos, salvo que la configuracion diga
 *   `centavos: true` (el monto ya viene en centavos).
 * - El host sale de `cfg.entorno` (`produccion` o `sandbox`); `cfg.url` manda sobre el.
 * - El checksum del evento es `SHA256(valores de signature.properties en su orden + timestamp + secreto)`: `properties`
 *   llega como OBJETO (la forma real) o como arreglo de rutas (la forma antigua: se resuelven contra `data`).
 * - `verificar` pregunta por el id de transaccion si lo hay y, si no, por `?reference=`.
 *
 * La via SOPORTADA de Wompi en el ecosistema es el servicio BYOK del CRM (la llave de cada empresa): este adaptador sirve
 * para pruebas y para avisos, no para el cobro real (crea una transaccion directa, no un payment link).
 */
export function adaptadorWompi(cfg: ConfigProveedor): ProveedorPago {
  const secreto = cfg.llave ?? "";
  const publica = cfg.publica ?? "";
  const entorno = cfg.entorno === "sandbox" ? "sandbox" : "produccion";
  const base = (cfg.url ?? `${HOSTS_WOMPI[entorno]}/v1`).replace(/\/+$/, "");
  const enCentavos = cfg.centavos === true;
  /** La consulta a Wompi: por id de transaccion si se conoce, si no por referencia. */
  const consulta = async (referencia: string, txn_id?: string | null): Promise<Record<string, unknown> | null> => {
    const url = txn_id ? `${base}/transactions/${encodeURIComponent(txn_id)}` : `${base}/transactions?reference=${encodeURIComponent(referencia)}`;
    const r = await fetch(url, { headers: { authorization: `Bearer ${secreto}` } });
    if (!r.ok) return null;
    return transaccionDe(objectOf(await r.json()));
  };
  return {
    nombre: "wompi",
    habilitado: secreto !== "" && cfg.habilitado !== false,
    async createIntent(intento: IntentoPago): Promise<ResultadoCrearIntento> {
      const cuerpo = { amount_in_cents: enCentavos ? intento.monto : Math.round(intento.monto * 100), currency: intento.moneda, reference: intento.referencia, description: descriptionOf(intento), public_key: publica };
      const r = await fetch(`${base}/transactions`, { method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${secreto}` }, body: JSON.stringify(cuerpo) });
      if (!r.ok) throw new HttpError(502, `Wompi respondio ${r.status}: no se pudo crear la transaccion`);
      const datos = objectOf(await r.json());
      const id = textoDe(objectOf(datos["data"])["id"]);
      const enlace = textoDe(objectOf(datos["data"])["permalink"]) || textoDe(objectOf(datos["data"])["payment_link_id"]);
      // las props opcionales sin valor NO se escriben (con `exactOptionalPropertyTypes` no admiten `undefined`).
      const url = enlace || undefined;
      const txn = id || undefined;
      return { referencia: intento.referencia, ...(url === undefined ? {} : { url_pago: url }), ...(txn === undefined ? {} : { txn_id: txn }) };
    },
    async verificar(referencia: string, txn_id?: string | null): Promise<EstadoPago> {
      try {
        const t = await consulta(referencia, txn_id);
        if (!t) return "pendiente";
        return stateOf(textoDe(t["status"])) ?? "pendiente";
      } catch {
        return "pendiente";
      }
    },
    async detalle(referencia: string, txn_id?: string | null): Promise<ResultadoVerificar> {
      try {
        const t = await consulta(referencia, txn_id);
        if (!t) return { estado: "pendiente" };
        const estado = stateOf(textoDe(t["status"])) ?? "pendiente";
        // las props opcionales sin valor NO se escriben (con `exactOptionalPropertyTypes` no admiten `undefined`).
        const txn = primeroDe(t["id"], txn_id) || undefined;
        const medio = primeroDe(t["payment_method"]) || undefined;
        const fh = primeroDe(t["created_at"], t["processed_at"]) || undefined;
        const motivo = primeroDe(t["status_detail"], t["error_message"], t["failure_reason"]) || undefined;
        return { estado, ...(txn === undefined ? {} : { txn_id: txn }), ...(medio === undefined ? {} : { medio }), ...(fh === undefined ? {} : { fh_pago: fh }), ...(motivo === undefined ? {} : { motivo }) };
      } catch {
        return { estado: "pendiente" };
      }
    },
    async webhook(request: Request): Promise<ResultadoWebhook | null> {
      const cuerpo = await request.text();
      const datos = parsea(cuerpo);
      const firma = objectOf(datos["signature"]);
      const timestamp = textoDe(firma["timestamp"]) || textoDe(datos["timestamp"]) || (request.headers.get("x-wompi-timestamp") ?? "");
      const checksum = textoDe(firma["checksum"]) || (request.headers.get("x-wompi-checksum") ?? "");
      if (!timestamp || !checksum) return null;
      // Ventana anti-replay (5 minutos, como Stripe): rechazar eventos con timestamp muy viejo o futuro
      const tsSegundos = Number(timestamp);
      if (!Number.isFinite(tsSegundos) || Math.abs(Math.floor(Date.now() / 1000) - tsSegundos) > VENTANA_FIRMA_SEGUNDOS) return null;
      // Firma real de Wompi: SHA256(valores de signature.properties tomados de `data` + timestamp + secreto de eventos).
      // `properties` llega como OBJETO (valores en su orden) o como arreglo de rutas (se resuelven contra `data`).
      const raiz = objectOf(datos["data"]);
      const properties = firma["properties"];
      const valores = Array.isArray(properties)
        ? properties.map((ruta) => valorEnRuta(raiz, textoDe(ruta))).join("")
        : Object.values(objectOf(properties)).map((v) => textoDe(v)).join("");
      if (!mismaFirma(await sha256Hex(valores + timestamp + secreto), checksum.trim().toLowerCase())) return null;
      // El evento real trae `data.transaction` (o `data.data.transaction`): la transaccion manda.
      const transaccion = transaccionDe(datos);
      const referencia = textoDe(transaccion["reference"]);
      const estado = stateOf(textoDe(transaccion["status"]) || textoDe(objectOf(datos["data"])["status"]));
      if (!referencia || !estado) return null;
      // las props opcionales sin valor NO se escriben (con `exactOptionalPropertyTypes` no admiten `undefined`).
      const txn = primeroDe(transaccion["id"]) || undefined;
      const medio = primeroDe(transaccion["payment_method"]) || undefined;
      const fh = primeroDe(transaccion["created_at"], transaccion["processed_at"]) || undefined;
      const motivo = primeroDe(transaccion["status_detail"], transaccion["error_message"], transaccion["failure_reason"]) || undefined;
      return { referencia, estado, ...(txn === undefined ? {} : { txn_id: txn }), ...(medio === undefined ? {} : { medio }), ...(fh === undefined ? {} : { fh_pago: fh }), ...(motivo === undefined ? {} : { motivo }) };
    },
  };
}

/** Adaptador de Stripe: la firma viaja en `stripe-signature` (`t=<ts>,v1=<HMAC-SHA256>` de `<ts>.<cuerpo>`). */
export function adaptadorStripe(cfg: ConfigProveedor): ProveedorPago {
  const secreto = cfg.llave ?? "";
  const url = cfg.url ?? URL_STRIPE;
  return {
    nombre: "stripe",
    habilitado: secreto !== "",
    async createIntent(intento: IntentoPago): Promise<ResultadoCrearIntento> {
      const cuerpo = new URLSearchParams({
        mode: "payment",
        client_reference_id: intento.referencia,
        "line_items[0][quantity]": "1",
        "line_items[0][price_data][currency]": intento.moneda.toLowerCase(),
        "line_items[0][price_data][unit_amount]": String(intento.monto),
        "line_items[0][price_data][product_data][name]": descriptionOf(intento),
      });
      const r = await fetch(url, { method: "POST", headers: { authorization: `Bearer ${secreto}`, "content-type": "application/x-www-form-urlencoded" }, body: cuerpo });
      if (!r.ok) throw new HttpError(502, `Stripe respondio ${r.status}: no se pudo crear la sesion de pago`);
      const datos = objectOf(await r.json());
      // las props opcionales sin valor NO se escriben (con `exactOptionalPropertyTypes` no admiten `undefined`).
      const urlPago = textoDe(datos["url"]) || undefined;
      return { referencia: intento.referencia, ...(urlPago === undefined ? {} : { url_pago: urlPago }) };
    },
    async verificar(referencia: string): Promise<EstadoPago> {
      try {
        const r = await fetch(`https://api.stripe.com/v1/checkout/sessions/${encodeURIComponent(referencia)}`, { headers: { authorization: `Bearer ${secreto}` } });
        if (!r.ok) return "pendiente";
        const datos = objectOf(await r.json());
        return stateOf(textoDe(datos["payment_status"])) ?? "pendiente";
      } catch {
        return "pendiente";
      }
    },
    async webhook(request: Request): Promise<ResultadoWebhook | null> {
      const cuerpo = await request.text();
      const partes = partesDe(request.headers.get("stripe-signature") ?? "");
      const timestamp = partes["t"]?.[0] ?? "";
      const firmas = partes["v1"] ?? [];
      if (!timestamp || !firmas.length) return null;
      const laSegundos = Number(timestamp);
      if (!Number.isFinite(laSegundos) || Math.abs(Math.floor(Date.now() / 1000) - laSegundos) > VENTANA_FIRMA_SEGUNDOS) return null;
      const esperado = await hmacHex(secreto, `${timestamp}.${cuerpo}`);
      if (!firmas.some((f) => mismaFirma(esperado, f))) return null;
      const evento = parsea(cuerpo);
      const objeto = objectOf(objectOf(evento["data"])["object"]);
      const referencia = textoDe(objeto["client_reference_id"]) || textoDe(objectOf(objeto["metadata"])["referencia"]);
      const estado = stateOf(textoDe(objeto["payment_status"]));
      if (!referencia || !estado) return null;
      return { referencia, estado };
    },
  };
}

/** Adaptador de MercadoPago: la firma viaja en `x-signature` (`ts=<ts>,v1=<HMAC-SHA256>` del manifiesto). */
export function mercadopagoAdapter(cfg: ConfigProveedor): ProveedorPago {
  const llave = cfg.llave ?? "";
  const url = cfg.url ?? URL_MERCADOPAGO;
  const secreto = secretoMercadopago(llave);
  return {
    nombre: "mercadopago",
    habilitado: secreto !== "",
    async createIntent(intento: IntentoPago): Promise<ResultadoCrearIntento> {
      const cuerpo = { items: [{ title: descriptionOf(intento), quantity: 1, unit_price: intento.monto, currency_id: intento.moneda }], external_reference: intento.referencia, back_urls: { success: "", failure: "", pending: "" } };
      const r = await fetch(url, { method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${llave}`, "x-idempotency-key": intento.referencia }, body: JSON.stringify(cuerpo) });
      if (!r.ok) throw new HttpError(502, `MercadoPago respondio ${r.status}: no se pudo crear la preferencia de pago`);
      const datos = objectOf(await r.json());
      // las props opcionales sin valor NO se escriben (con `exactOptionalPropertyTypes` no admiten `undefined`).
      const urlPago = textoDe(datos["init_point"]) || textoDe(datos["sandbox_init_point"]) || undefined;
      return { referencia: intento.referencia, ...(urlPago === undefined ? {} : { url_pago: urlPago }) };
    },
    async verificar(referencia: string): Promise<EstadoPago> {
      try {
        const r = await fetch(`https://api.mercadopago.com/v1/payments/${encodeURIComponent(referencia)}`, { headers: { authorization: `Bearer ${llave}` } });
        if (!r.ok) return "pendiente";
        const datos = objectOf(await r.json());
        return stateOf(textoDe(datos["status"])) ?? "pendiente";
      } catch {
        return "pendiente";
      }
    },
    async webhook(request: Request): Promise<ResultadoWebhook | null> {
      const cuerpo = await request.text();
      const partes = partesDe(request.headers.get("x-signature") ?? "");
      const timestamp = partes["ts"]?.[0] ?? "";
      const firmas = partes["v1"] ?? [];
      if (!timestamp || !firmas.length) return null;
      const datos = parsea(cuerpo);
      const data = objectOf(datos["data"]);
      const id = textoDe(data["id"]);
      const requestId = request.headers.get("x-request-id") ?? "";
      const manifiesto = `id:${id};request-id:${requestId};ts:${timestamp};`;
      const esperado = await hmacHex(secreto, manifiesto);
      if (!firmas.some((f) => mismaFirma(esperado, f))) return null;
      const referencia = textoDe(data["external_reference"]);
      const estado = stateOf(textoDe(data["status"]));
      if (!referencia || !estado) return null;
      return { referencia, estado };
    },
  };
}

/** El secreto de la firma de MercadoPago: la parte alfanumerica de la llave, en minusculas. */
function secretoMercadopago(llave: string): string {
  const guion = llave.indexOf("-");
  const parte = guion >= 0 ? llave.slice(guion + 1) : llave;
  return parte.toLowerCase().replace(/[^a-z0-9]/g, "");
}

/** Los adaptadores del plugin (uno por proveedor), segun la configuracion del consumidor. */
export function adaptadoresDe(cfg: PagosConfig): AdaptadoresPagos {
  const proveedores = cfg.proveedores ?? {};
  return {
    simulado: adaptadorSimulado(proveedores["simulado"] ?? {}),
    wompi: adaptadorWompi(proveedores["wompi"] ?? {}),
    stripe: adaptadorStripe(proveedores["stripe"] ?? {}),
    mercadopago: mercadopagoAdapter(proveedores["mercadopago"] ?? {}),
  };
}

/* Alias de compatibilidad (migración de idioma, 11-dic-2026): el nombre viejo sigue funcionando para
   los consumidores que aún lo usan. Se retira en la Ola 6 del plan de idioma. */
/** @deprecated Renombrado a `mercadopagoAdapter` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const adaptadorMercadopago = mercadopagoAdapter;
