/**
 * Pruebas del REPARTO de las pasarelas (las funciones puras del plugin `pag-pagos`):
 *
 * - los PESOES de un metodo suman el 100 % (10000 puntos basicos): el efectivo no lleva peso y una sola pasarela en el
 *   metodo vale el 100 % sin preguntar;
 * - el descuadre dice lo que FALTA o lo que SOBRA (99,99 % y 100,01 % no valen);
 * - el ELECTOR elige la cuenta que mas lejos esta de lo que le toca (la de mayor `peso x (total + cobro) - recibido`),
 *   con empate al id menor, y no elige una cuenta inactiva ni una sin datos;
 * - PROPIEDAD: con 1000 cobros de montos distintos, con 50/50 y con 30/70, la diferencia entre lo recibido por cada
 *   cuenta y lo que le tocaba nunca pasa del cobro mas grande.
 */
import { assert, assertEquals } from "@std/assert";
import type { CandidatoCuenta } from "@Jeff-Aporta/DER/src/03-plugins/05-operacion-y-pagos/pag-pagos/index.ts";
import { elegiCuenta, faltaDeCuenta, pesosNormales, validaReparto } from "@Jeff-Aporta/DER/src/03-plugins/05-operacion-y-pagos/pag-pagos/index.ts";

/** Las candidatas de una prueba: las cuentas con su peso (en puntos basicos) y lo que han recibido. */
function candidatas(pesos: number[]): CandidatoCuenta[] {
  return pesos.map((peso_bp, i) => ({ id: `c${i + 1}`, peso_bp, recibido: 0, habilitada: true }));
}

/** Reparte los cobros con el elector y dice lo que recibio cada cuenta y el cobro mas grande. */
function reparte(pesos: number[], cobros: number[]): { recibido: number[]; maxCobro: number } {
  const cuentas = candidatas(pesos);
  let total = 0;
  let maxCobro = 0;
  for (const cobro of cobros) {
    const elegido = elegiCuenta(cuentas, total, cobro);
    assert(elegido, "siempre hay una cuenta a la que cobrar");
    elegido.recibido += cobro;
    total += cobro;
    if (cobro > maxCobro) maxCobro = cobro;
  }
  return { recibido: cuentas.map((c) => c.recibido), maxCobro };
}

/** Los 1000 cobros: montos distintos (el 7919 y el 100000 son coprimos). */
const COBROS: number[] = Array.from({ length: 1000 }, (_v, i) => ((i * 7919) % 100000) + 1);

Deno.test("reparto: los pesos de un metodo tienen que sumar el 100 %", () => {
  assertEquals(validaReparto([{ metodo: "transferencia", ipasarela: "a", peso_bp: 5000 }, { metodo: "transferencia", ipasarela: "b", peso_bp: 5000 }]), null);
  const falta = validaReparto([{ metodo: "transferencia", ipasarela: "a", peso_bp: 5000 }, { metodo: "transferencia", ipasarela: "b", peso_bp: 4999 }]);
  assertEquals(falta, { metodo: "transferencia", faltan: 1, sobran: 0 });
  const sobra = validaReparto([{ metodo: "transferencia", ipasarela: "a", peso_bp: 5001 }, { metodo: "transferencia", ipasarela: "b", peso_bp: 5000 }]);
  assertEquals(sobra, { metodo: "transferencia", faltan: 0, sobran: 1 });
});

Deno.test("reparto: el efectivo no lleva peso y una sola pasarela vale el 100 %", () => {
  const normalizados = pesosNormales([{ metodo: "efectivo", ipasarela: "e", peso_bp: 5000 }, { metodo: "transferencia", ipasarela: "t", peso_bp: 123 }]);
  assertEquals(normalizados[0]?.peso_bp, 0);
  assertEquals(normalizados[1]?.peso_bp, 10000);
  assertEquals(validaReparto(normalizados), null);
});

Deno.test("reparto: el elector elige la cuenta mas lejos de lo que le toca y en empate al id menor", () => {
  const cuentas = candidatas([5000, 5000]);
  const primero = elegiCuenta(cuentas, 0, 1000);
  assertEquals(primero?.id, "c1");
  const empatadas: CandidatoCuenta[] = [
    { id: "b", peso_bp: 5000, recibido: 0, habilitada: true },
    { id: "a", peso_bp: 5000, recibido: 0, habilitada: true },
  ];
  assertEquals(elegiCuenta(empatadas, 0, 1000)?.id, "a");
});

Deno.test("reparto: no se elige una cuenta inactiva ni una sin datos", () => {
  const cuentas: CandidatoCuenta[] = [
    { id: "a", peso_bp: 5000, recibido: 0, habilitada: false },
    { id: "b", peso_bp: 5000, recibido: 0, habilitada: true, con_datos: false },
    { id: "c", peso_bp: 5000, recibido: 0, habilitada: true },
  ];
  assertEquals(elegiCuenta(cuentas, 0, 1000)?.id, "c");
  const sinCuentras: CandidatoCuenta[] = [];
  assertEquals(elegiCuenta(sinCuentras, 0, 1000), null);
  assertEquals(faltaDeCuenta(sinCuentras)?.motivo, "sin_cuentras");
  assertEquals(faltaDeCuenta([{ id: "a", peso_bp: 5000, recibido: 0, habilitada: false }])?.motivo, "todas_inactivas");
  assertEquals(faltaDeCuenta([{ id: "a", peso_bp: 5000, recibido: 0, habilitada: true, con_datos: false }])?.motivo, "sin_llaves");
  assertEquals(faltaDeCuenta(cuentas), null);
});

Deno.test("reparto: PROPIEDAD con 1000 cobros, la diferencia nunca pasa del cobro mas grande", () => {
  for (const pesos of [[5000, 5000], [3000, 7000]]) {
    const { recibido, maxCobro } = reparte(pesos, COBROS);
    const total = COBROS.reduce((a, b) => a + b, 0);
    for (const [i, peso] of pesos.entries()) {
      const leToca = (peso / 10000) * total;
      const diferencia = Math.abs((recibido[i] ?? 0) - leToca);
      assert(diferencia <= maxCobro, `la diferencia (${diferencia}) pasa del cobro mas grande (${maxCobro}) con pesos ${pesos.join("/")}`);
    }
  }
});
