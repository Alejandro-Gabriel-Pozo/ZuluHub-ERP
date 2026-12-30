import { describe, expect, it } from "vitest";
import { CLASE_DE_LA_SENA, CLASES_DE_ASIENTO, SENTIDOS, claseDe } from "./clases";

describe("las clases de asiento", () => {
  it("no repiten (sentido, clase) y todas tienen un sentido y un signo conocidos", () => {
    const claves = CLASES_DE_ASIENTO.map((c) => `${c.sentido}/${c.clase}`);
    expect(new Set(claves).size).toBe(claves.length);
    for (const c of CLASES_DE_ASIENTO) {
      expect(SENTIDOS).toContain(c.sentido);
      expect(["+", "-", "±"]).toContain(c.signo);
      expect(c.clase).toMatch(/^[A-Z][A-Z0-9_]{2,59}$/);
    }
  });

  it("el signo libre (±) exige detalle", () => {
    for (const c of CLASES_DE_ASIENTO.filter((x) => x.signo === "±"))
      expect(c.exigeDetalle).toBe(true);
  });

  it("las clases de A_COBRAR son las tres de v1 (+ cargo, − cobranza, ± ajuste con detalle) y las dos de 0182 (crédito a favor que admite vencimiento y seña que no); y la de la nota de crédito de venta, que abre 0198 (C1: baja la deuda, no vence); y la devolución de una seña, que abre 0310", () => {
    expect(CLASES_DE_ASIENTO.filter((c) => c.sentido === "A_COBRAR")).toEqual([
      {
        sentido: "A_COBRAR",
        clase: "CARGO_DE_VENTA_A_CUENTA",
        signo: "+",
        exigeDetalle: false,
        admiteVencimiento: true,
      },
      {
        sentido: "A_COBRAR",
        clase: "COBRANZA",
        signo: "-",
        exigeDetalle: false,
        admiteVencimiento: false,
      },
      {
        sentido: "A_COBRAR",
        clase: "AJUSTE_DE_SALDO",
        signo: "±",
        exigeDetalle: true,
        admiteVencimiento: false,
      },
      {
        sentido: "A_COBRAR",
        clase: "CREDITO_A_FAVOR",
        signo: "-",
        exigeDetalle: false,
        admiteVencimiento: true,
      },
      {
        sentido: "A_COBRAR",
        clase: "SENA",
        signo: "-",
        exigeDetalle: false,
        admiteVencimiento: false,
      },
      {
        sentido: "A_COBRAR",
        clase: "DEVOLUCION_DE_SENA",
        signo: "+",
        exigeDetalle: false,
        admiteVencimiento: false,
      },
      {
        sentido: "A_COBRAR",
        clase: "PENALIDAD_DE_RESERVA",
        signo: "+",
        exigeDetalle: false,
        admiteVencimiento: false,
      },
      {
        sentido: "A_COBRAR",
        clase: "NOTA_DE_CREDITO_DE_VENTA",
        signo: "-",
        exigeDetalle: false,
        admiteVencimiento: false,
      },
      {
        sentido: "A_COBRAR",
        clase: "CARGO_DE_FACTURA_A_CUENTA",
        signo: "+",
        exigeDetalle: false,
        admiteVencimiento: true,
      },
      // C (0211): la compensación entre las dos cuentas de una parte, en los dos sentidos.
      {
        sentido: "A_COBRAR",
        clase: "COMPENSACION",
        signo: "-",
        exigeDetalle: false,
        admiteVencimiento: false,
      },
      // 0277: lo que el cliente ya debía al empezar.
      {
        sentido: "A_COBRAR",
        clase: "SALDO_INICIAL",
        signo: "+",
        exigeDetalle: false,
        admiteVencimiento: true,
      },
    ]);
    expect(claseDe("A_PAGAR", "COMPENSACION")).toEqual({
      sentido: "A_PAGAR",
      clase: "COMPENSACION",
      signo: "-",
      exigeDetalle: false,
      admiteVencimiento: false,
    });
    expect(claseDe("A_PAGAR", "NOTA_DE_CREDITO_DE_VENTA")).toBeNull();
  });

  it("las clases de A_PAGAR, con su signo: solo el cargo de factura admite vencimiento y solo el ajuste exige detalle", () => {
    expect(
      CLASES_DE_ASIENTO.filter((c) => c.sentido === "A_PAGAR").map((c) => [
        c.clase,
        c.signo,
        c.exigeDetalle,
        c.admiteVencimiento,
      ]),
    ).toEqual([
      ["CARGO_DE_FACTURA_DE_COMPRA", "+", false, true],
      ["NOTA_DE_CREDITO_DE_COMPRA", "-", false, false],
      ["PAGO_A_PROVEEDOR", "-", false, false],
      ["REINTEGRO_DE_PROVEEDOR", "+", false, false],
      ["NOTA_DE_DEBITO_DE_COMPRA", "+", false, false],
      ["CREDITO_A_FAVOR", "-", false, false],
      ["RETENCION_PRACTICADA", "-", false, false],
      ["AJUSTE_DE_SALDO", "±", true, false],
      ["COMPENSACION", "-", false, false],
    ]);
  });

  it("la clase de la seña es la de A_COBRAR que se llama así", () => {
    expect(CLASE_DE_LA_SENA).toBe("SENA");
    expect(claseDe("A_COBRAR", CLASE_DE_LA_SENA)?.signo).toBe("-");
  });

  it("claseDe distingue por sentido: una clase de otro sentido o inventada no existe", () => {
    expect(claseDe("A_PAGAR", "PAGO_A_PROVEEDOR")?.signo).toBe("-");
    expect(claseDe("A_COBRAR", "PAGO_A_PROVEEDOR")).toBeNull();
    expect(claseDe("A_PAGAR", "INVENTADA")).toBeNull();
    expect(claseDe("A_PAGAR", "constructor")).toBeNull();
  });
});
