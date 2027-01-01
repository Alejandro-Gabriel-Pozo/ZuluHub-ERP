import { describe, expect, it } from "vitest";
import {
  armarLaCuenta,
  type CuentaLeida,
} from "../../apps/web/ui/plantillas/reservas/modelo-de-la-cuenta";

/** Las noches sin precio en «Cuenta de la estadía» (DEC-RES-122). Previene: un saldo que parece completo cuando le faltan noches, un «$ 0,00» donde no hay precio y un enlace a una ficha que no deja cargarlo. */
const NOCHE = { concepto: "Alojamiento", importe: "100.00", desde: "2027-01-12" };
const CUENTA: CuentaLeida = {
  habitacion: "101",
  titular: "Ana Pérez",
  entrada: "2027-01-10",
  salida: "2027-01-13",
  parteId: "c-1",
  delCliente: null,
  abierta: true,
  entro: true,
  admitePrecio: true,
  nochesSinPrecio: [],
  opcionesDePrecio: null,
  saldo: "100.00",
  cargos: [],
  noches: [{ renglonId: "r", noche: "2027-01-10", ...NOCHE }],
  paraPasar: [],
};
const A_MANO = { faltaParaLasTarifas: null, tarifas: [], hayConcepto: true } as const;
const OFERTA = { permitida: true, motivo: null };
const PUEDE = { vincular: OFERTA, entrada: OFERTA, ajustarPrecio: OFERTA };
const armar = (c: Partial<CuentaLeida>) => armarLaCuenta({ ...CUENTA, ...c }, "res", PUEDE);
const UNA = { nochesSinPrecio: ["2027-01-11"], opcionesDePrecio: A_MANO };

describe("modelo de la cuenta: noches sin precio", () => {
  it("con todas con precio no hay aviso; una noche en $ 0 (cortesía) no cuenta", () => {
    expect(armar({}).sinPrecio).toBeNull();
    const cortesia = armar({
      noches: [{ renglonId: "r", noche: "2027-01-10", ...NOCHE, importe: "0.00" }],
    });
    expect(cortesia.sinPrecio).toBeNull();
  });

  it("dice cuántas faltan, en singular y en plural", () => {
    expect(armar(UNA).sinPrecio?.texto).toBe("El saldo no incluye 1 noche sin precio.");
    expect(armar({ ...UNA, nochesSinPrecio: ["2027-01-11", "2027-01-12"] }).sinPrecio?.texto).toBe(
      "El saldo no incluye 2 noches sin precio.",
    );
  });

  it("la noche sin precio figura en su fecha como «Sin precio», nunca como $ 0,00 ni con «Se puede pasar desde»", () => {
    const filas = armar(UNA).noches.despues;
    expect(filas.map((f) => [f.fecha, f.importe, f.desde])).toEqual([
      ["10/01/2027", "$ 100,00", "Se puede pasar desde el 12/01/2027."],
      ["11/01/2027", "Sin precio", null],
    ]);
  });

  it("el saldo dice «Sin precio» solo si ninguna noche tiene precio y no hay cargos", () => {
    const nada = { ...UNA, noches: [], saldo: "0.00" };
    expect(armar(nada).saldo.importe).toBe("Sin precio");
    expect(armar(UNA).saldo.importe).toBe("$ 100,00");
  });

  it("«Poner precio» lleva a la ficha a quien puede; a quien no, le dice por qué; con la estadía cerrada no va", () => {
    expect(armar(UNA).sinPrecio?.poner).toEqual({
      texto: "Poner precio",
      href: "/reservas/reserva?id=res",
      motivo: null,
    });
    const no = armarLaCuenta(
      { ...CUENTA, ...UNA, opcionesDePrecio: { ...A_MANO, faltaParaLasTarifas: "tarifas.ver" } },
      "res",
      { ...PUEDE, ajustarPrecio: { permitida: false, motivo: "x" } },
    ).sinPrecio?.poner;
    expect(no?.href).toBeNull();
    expect(no?.motivo).toContain("No tenés permiso");
    expect(armar({ ...UNA, admitePrecio: false }).sinPrecio?.poner).toBeNull();
  });

  it("sin una tarifa que sirva: quien puede crearla va a «Tarifas»; a quien no, se le dice a quién pedirlo", () => {
    const sinTarifa = {
      ...CUENTA,
      ...UNA,
      opcionesDePrecio: { faltaParaLasTarifas: null, tarifas: [], hayConcepto: false } as const,
    };
    const puede = armarLaCuenta(sinTarifa, "res", { ...PUEDE, crearTarifa: true }).sinPrecio?.poner;
    expect(puede).toEqual({
      texto: "Tarifas",
      href: "/reservas/tarifas",
      motivo: "No hay una tarifa que sirva para estas noches.",
    });
    const no = armarLaCuenta(sinTarifa, "res", PUEDE).sinPrecio?.poner;
    expect(no?.href).toBeNull();
    expect(no?.motivo).toContain("Pedile a alguien con el permiso «");
  });
});

describe("modelo de la cuenta: cobros", () => {
  const cobro = { fecha: "2027-01-10", importe: "100.00" };

  it("con parte devuelta dice cuánto; anulado dice solo «Anulado»; «Devolver» va solo donde lo dice el servidor", () => {
    const { cobros } = armar({
      cobros: [
        { ...cobro, id: "parte", devuelto: "40.00", sePuedeDevolver: true },
        { ...cobro, id: "entero", devuelto: "0.00", sePuedeDevolver: false },
        { ...cobro, id: "anulado", anulado: true, devuelto: "0.00" },
      ],
    });
    expect(cobros?.renglones.map((r) => r.descripcion.replace(/\s/g, " "))).toEqual([
      "Devuelto $ 40,00",
      "",
      "Anulado",
    ]);
    expect(cobros?.devolvibles).toEqual(["parte"]);
  });
});
