import { describe, expect, it } from "vitest";
import { importeATexto, importeDesdeTexto } from "../../../primitivas/dinero/importe";
import { ARS } from "../../../primitivas/dinero/moneda";
import { FORMA_DE_CLAVE } from "../../../primitivas/libro/clave";
import {
  CLASE_DE_LA_NOTA_DE_CREDITO_DE_VENTA,
  ORIGEN_DE_LA_NOTA_DE_CREDITO_DE_VENTA,
  claveDeLaImputacionDeLaNota,
  claveDeLaNotaImputada,
  claveDelExcedenteDeLaNota,
  asignableALaCuenta,
  asignableALaFactura,
  repartirLaNotaDeCredito,
} from "./nota-de-credito-de-venta";

const ars = (t: string) => importeDesdeTexto(ARS, t);
const reparto = (nota: string, pendiente: string) => {
  const r = repartirLaNotaDeCredito(ars(nota), ars(pendiente));
  if (!r.ok) return r.error;
  return [importeATexto(r.valor.imputado), importeATexto(r.valor.excedente)];
};

describe("repartirLaNotaDeCredito", () => {
  it("una nota menor que lo pendiente baja la deuda por su importe y no deja saldo a favor", () => {
    expect(reparto("300.00", "1000.00")).toEqual(["300.00", "0.00"]);
  });
  it("una nota igual a lo pendiente la salda justo", () => {
    expect(reparto("1000.00", "1000.00")).toEqual(["1000.00", "0.00"]);
  });
  it("una nota que supera lo pendiente: imputa lo pendiente y la diferencia queda a favor, al centavo", () => {
    expect(reparto("1000.01", "1000.00")).toEqual(["1000.00", "0.01"]);
    expect(reparto("500.00", "120.50")).toEqual(["120.50", "379.50"]);
  });
  it("un ticket ya cobrado (nada pendiente): toda la nota queda a favor, sin imputar", () => {
    expect(reparto("250.00", "0.00")).toEqual(["0.00", "250.00"]);
  });
  it("siempre imputado + excedente = nota", () => {
    for (const [n, p] of [
      ["0.01", "0.00"],
      ["99999.99", "1.23"],
      ["10.00", "10.00"],
    ] as const) {
      const r = repartirLaNotaDeCredito(ars(n), ars(p));
      if (!r.ok) throw new Error("no debía fallar");
      expect(r.valor.imputado.unidades + r.valor.excedente.unidades).toBe(ars(n).unidades);
    }
  });
  it("rechaza una nota no positiva, un pendiente negativo y monedas distintas", () => {
    expect(reparto("0.00", "10.00")).toBe("IMPORTE_INVALIDO");
    expect(reparto("-1.00", "10.00")).toBe("IMPORTE_INVALIDO");
    expect(reparto("10.00", "-0.01")).toBe("IMPORTE_INVALIDO");
    const usd = { ...ars("5.00"), moneda: "USD" } as never;
    expect(repartirLaNotaDeCredito(ars("10.00"), usd)).toEqual({
      ok: false,
      error: "IMPORTE_INVALIDO",
    });
  });
});

describe("claves de la nota de crédito", () => {
  const id = "11111111-1111-4111-8111-111111111111";
  it("son deterministas, distintas entre sí y con la forma de clave del libro", () => {
    const claves = [
      claveDeLaNotaImputada(id),
      claveDeLaImputacionDeLaNota(id),
      claveDelExcedenteDeLaNota(id),
    ];
    expect(new Set(claves).size).toBe(3);
    for (const c of claves) expect(c).toMatch(FORMA_DE_CLAVE);
    expect(claveDeLaNotaImputada(id)).toBe(claveDeLaNotaImputada(id));
    expect(claveDeLaNotaImputada(id)).not.toBe(
      claveDeLaNotaImputada("22222222-2222-4222-8222-222222222222"),
    );
  });
});

describe("asignableALaCuenta", () => {
  const asignable = (
    nota: string,
    cargo: string,
    yaAsignado: string,
    acreditado: string,
    devuelto: string,
  ) =>
    importeATexto(
      asignableALaCuenta({
        nota: ars(nota),
        importeDelCargo: ars(cargo),
        yaAsignadoDelTicket: ars(yaAsignado),
        acreditadoFirme: ars(acreditado),
        devueltoConRespaldo: ars(devuelto),
      }),
    );

  it("sin tope que lo achique, es toda la nota", () => {
    expect(asignable("300.00", "1000.00", "0.00", "300.00", "0.00")).toBe("300.00");
  });
  it("ticket mixto (1000 = 500 a cuenta + 500 en efectivo): una nota por 1000 asigna solo los 500 del cargo", () => {
    expect(asignable("1000.00", "500.00", "0.00", "1000.00", "0.00")).toBe("500.00");
  });
  it("ticket mixto con nota parcial de 100: los 100 van a la cuenta (el tope es por total del cargo, no proporcional)", () => {
    expect(asignable("100.00", "500.00", "0.00", "100.00", "0.00")).toBe("100.00");
  });
  it("lo que otras notas ya asignaron ocupa el cargo", () => {
    expect(asignable("300.00", "500.00", "400.00", "700.00", "0.00")).toBe("100.00");
    expect(asignable("300.00", "500.00", "500.00", "800.00", "0.00")).toBe("0.00");
  });
  it("doble uso: lo ya devuelto con respaldo no se usa otra vez (ticket 1000 = 500 cc + 500 efectivo, nota de 100 ya usada para devolver 100)", () => {
    expect(asignable("100.00", "500.00", "0.00", "100.00", "100.00")).toBe("0.00");
    expect(asignable("100.00", "500.00", "0.00", "150.00", "100.00")).toBe("50.00");
  });
  it("devuelto + asignado nunca pasa lo acreditado, aunque el cargo y la nota den más", () => {
    expect(asignable("500.00", "500.00", "200.00", "600.00", "300.00")).toBe("100.00");
  });
  it("nunca devuelve un importe negativo (datos que ya se pasaron)", () => {
    expect(asignable("100.00", "500.00", "0.00", "50.00", "80.00")).toBe("0.00");
    expect(asignable("100.00", "500.00", "600.00", "900.00", "0.00")).toBe("0.00");
  });
});

describe("asignableALaFactura", () => {
  const asignableF = (nota: string, cargo: string, yaAsignado: string): string =>
    importeATexto(
      asignableALaFactura({
        nota: ars(nota),
        importeDelCargo: ars(cargo),
        yaAsignadoDeLaFactura: ars(yaAsignado),
      }),
    );
  it("una nota menor que lo que queda por asignar se asigna entera", () => {
    expect(asignableF("300.00", "1000.00", "0.00")).toBe("300.00");
    expect(asignableF("300.00", "1000.00", "500.00")).toBe("300.00");
  });
  it("nunca se asigna más que el total de la factura entre todas las notas", () => {
    expect(asignableF("300.00", "1000.00", "800.00")).toBe("200.00");
    expect(asignableF("300.00", "1000.00", "1000.00")).toBe("0.00");
  });
  it("nunca devuelve un importe negativo (datos que ya se pasaron)", () => {
    expect(asignableF("100.00", "500.00", "600.00")).toBe("0.00");
  });
});

describe("lo que la base y el libro esperan de la nota", () => {
  it("el origen y la clase son los de la base (0198) y los del libro, letra por letra", () => {
    expect(ORIGEN_DE_LA_NOTA_DE_CREDITO_DE_VENTA).toBe("fiscal.comprobante");
    expect(CLASE_DE_LA_NOTA_DE_CREDITO_DE_VENTA).toBe("NOTA_DE_CREDITO_DE_VENTA");
  });
  it("cada clave sale del comprobante: dos comprobantes dan claves distintas y el mismo da siempre la misma", () => {
    const uno = "11111111-1111-4111-8111-111111111111";
    const otro = "22222222-2222-4222-8222-222222222222";
    for (const clave of [
      claveDeLaNotaImputada,
      claveDeLaImputacionDeLaNota,
      claveDelExcedenteDeLaNota,
    ]) {
      expect(clave(uno)).toBe(clave(uno));
      expect(clave(uno)).not.toBe(clave(otro));
    }
  });
});

describe("topes de la nota: lo que el tope deja y lo que no", () => {
  const cuenta = (nota: string, cargo: string, acreditado: string) =>
    importeATexto(
      asignableALaCuenta({
        nota: ars(nota),
        importeDelCargo: ars(cargo),
        yaAsignadoDelTicket: ars("0.00"),
        acreditadoFirme: ars(acreditado),
        devueltoConRespaldo: ars("0.00"),
      }),
    );
  const factura = (nota: string, cargo: string, ya: string) =>
    importeATexto(
      asignableALaFactura({
        nota: ars(nota),
        importeDelCargo: ars(cargo),
        yaAsignadoDeLaFactura: ars(ya),
      }),
    );
  it("ticket: un tope holgado (cargo o acreditado mayores que la nota) no achica la nota", () => {
    expect(cuenta("100.00", "500.00", "1000.00")).toBe("100.00");
    expect(cuenta("100.00", "1000.00", "500.00")).toBe("100.00");
  });
  it("ticket: el tope más chico gana, sea el del cargo o el de lo acreditado", () => {
    expect(cuenta("800.00", "300.00", "500.00")).toBe("300.00");
    expect(cuenta("800.00", "500.00", "300.00")).toBe("300.00");
  });
  it("ticket: topes justo iguales a la nota la dejan entera, y una nota en cero da cero", () => {
    expect(cuenta("100.00", "100.00", "1000.00")).toBe("100.00");
    expect(cuenta("100.00", "1000.00", "100.00")).toBe("100.00");
    expect(cuenta("0.00", "500.00", "500.00")).toBe("0.00");
  });
  it("factura: un cargo holgado no achica la nota; el tope más chico gana; igual a la nota la deja entera", () => {
    expect(factura("100.00", "500.00", "0.00")).toBe("100.00");
    expect(factura("800.00", "300.00", "0.00")).toBe("300.00");
    expect(factura("100.00", "100.00", "0.00")).toBe("100.00");
    expect(factura("100.00", "300.00", "200.00")).toBe("100.00");
  });
  it("factura: sin nada por asignar da cero (justo en el límite y pasado el límite), y una nota en cero da cero", () => {
    expect(factura("100.00", "300.00", "300.00")).toBe("0.00");
    expect(factura("100.00", "300.00", "400.00")).toBe("0.00");
    expect(factura("0.00", "300.00", "0.00")).toBe("0.00");
  });
  it("reparto: la nota igual a lo pendiente se imputa entera y la que supera lo pendiente deja el resto a favor", () => {
    expect(reparto("100.00", "100.00")).toEqual(["100.00", "0.00"]);
    expect(reparto("100.00", "0.00")).toEqual(["0.00", "100.00"]);
    expect(reparto("100.00", "40.00")).toEqual(["40.00", "60.00"]);
  });
});
