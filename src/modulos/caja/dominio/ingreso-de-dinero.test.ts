import { describe, expect, it } from "vitest";
import { importeDesdeTexto } from "../../../primitivas/dinero/importe";
import { ARS } from "../../../primitivas/dinero/moneda";
import {
  claveDeAnulacionDeCobroDeIngreso,
  decidirIngresoDeDinero,
  huellaDelIngresoDeDinero,
  MAXIMO_DE_COBROS_DE_UN_INGRESO,
} from "./ingreso-de-dinero";

const pesos = (monto: string) => ({ moneda: "ARS" as const, monto });
const cobro = (monto: string) => ({ importe: pesos(monto) });

describe("decidir un ingreso de dinero", () => {
  it("suma los cobros exactos (centavos, sin flotantes) y arma el nombre de quien pagó", () => {
    const r = decidirIngresoDeDinero({
      concepto: " Seña ",
      tercero: { nombre: "Pérez" },
      cobros: [cobro("0.10"), cobro("0.20"), cobro("1000.01")],
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.valor.total).toEqual(importeDesdeTexto(ARS, "1000.31"));
    expect(r.valor.importes).toHaveLength(3);
    expect(r.valor.tercero).toMatchObject({ tipo: "NOMBRE" });
    expect(r.valor.concepto).toBe("Seña");
  });

  it("sin tercero y sin concepto es válido (lo frena el control, no el dominio)", () => {
    const r = decidirIngresoDeDinero({ tercero: null, cobros: [cobro("5.00")] });
    expect(r.ok && r.valor.tercero).toBe(null);
    expect(r.ok && r.valor.concepto).toBe(null);
  });

  it("de 1 a 50 cobros, cada uno positivo y el total dentro del tope", () => {
    expect(decidirIngresoDeDinero({ tercero: null, cobros: [] })).toEqual({
      ok: false,
      error: "COBROS_INVALIDOS",
    });
    const muchos = Array.from({ length: MAXIMO_DE_COBROS_DE_UN_INGRESO + 1 }, () => cobro("1.00"));
    expect(decidirIngresoDeDinero({ tercero: null, cobros: muchos })).toEqual({
      ok: false,
      error: "COBROS_INVALIDOS",
    });
    for (const monto of ["0.00", "-1.00"]) {
      expect(decidirIngresoDeDinero({ tercero: null, cobros: [cobro(monto)] }).ok).toBe(false);
    }
    expect(
      decidirIngresoDeDinero({
        tercero: null,
        cobros: [cobro("999999999.99"), cobro("0.01")],
      }).ok,
    ).toBe(false);
  });

  it("un empleado no es quien paga un ingreso: solo un nombre", () => {
    const r = decidirIngresoDeDinero({
      tercero: { personaId: "0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d" },
      cobros: [cobro("5.00")],
    });
    expect(r).toEqual({ ok: false, error: "TERCERO_INVALIDO" });
  });
});

describe("la huella y las claves derivadas de un ingreso", () => {
  const base = {
    cajaId: "caja-1",
    concepto: "Seña",
    terceroNombre: "Pérez",
    cobros: [
      {
        medioDePagoId: "efectivo",
        cuentaDeCobroId: null,
        importe: importeDesdeTexto(ARS, "500.00"),
        datos: {},
      },
    ],
  };

  it("es la misma para el mismo contenido y cambia con la caja, el concepto, el nombre o cualquier cobro", () => {
    const h = huellaDelIngresoDeDinero(base);
    expect(huellaDelIngresoDeDinero({ ...base })).toBe(h);
    expect(huellaDelIngresoDeDinero({ ...base, cajaId: "caja-2" })).not.toBe(h);
    expect(huellaDelIngresoDeDinero({ ...base, concepto: "Otra" })).not.toBe(h);
    expect(huellaDelIngresoDeDinero({ ...base, terceroNombre: null })).not.toBe(h);
    const otroImporte = [{ ...base.cobros[0]!, importe: importeDesdeTexto(ARS, "500.01") }];
    expect(huellaDelIngresoDeDinero({ ...base, cobros: otroImporte })).not.toBe(h);
    const otroMedio = [{ ...base.cobros[0]!, medioDePagoId: "qr" }];
    expect(huellaDelIngresoDeDinero({ ...base, cobros: otroMedio })).not.toBe(h);
    expect(
      huellaDelIngresoDeDinero({ ...base, cobros: [...base.cobros, ...base.cobros] }),
    ).not.toBe(h);
  });

  it("la clave de anulación de cada cobro es determinística y distinta por cobro y por pedido", () => {
    const a1 = claveDeAnulacionDeCobroDeIngreso("pedido-1", 1);
    expect(claveDeAnulacionDeCobroDeIngreso("pedido-1", 1)).toBe(a1);
    expect(claveDeAnulacionDeCobroDeIngreso("pedido-1", 2)).not.toBe(a1);
    expect(claveDeAnulacionDeCobroDeIngreso("pedido-2", 1)).not.toBe(a1);
  });
});
