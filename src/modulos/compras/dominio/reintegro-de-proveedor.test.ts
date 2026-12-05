import { describe, expect, it } from "vitest";
import {
  claveDeLaImputacionDelReintegro,
  claveDelAsientoDelReintegro,
  claveDelEspejoDelReintegro,
  esCreditoReintegrable,
  huellaDeAnularReintegro,
  huellaDelReintegro,
  leerReintegro,
  origenDelLibroDelCredito,
  tipoDeCreditoDelOrigen,
  type ReintegroPedido,
} from "./reintegro-de-proveedor";

const AHORA = new Date("2026-12-05T15:00:00.000Z");
const PAGO = "11111111-1111-4111-8111-111111111111";
const NOTA = "22222222-2222-4222-8222-222222222222";
const PROVEEDOR = "33333333-3333-4333-8333-333333333333";

const bueno = {
  fecha: "2026-12-05",
  medios: [{ medio: "TRANSFERENCIA", importe: "30000.00" }],
  creditos: [{ tipo: "PAGO_A_CUENTA", id: PAGO, orden: 1, importe: "30000.00" }],
  motivo: "El proveedor devolvió el anticipo",
};

const leido = (valor: unknown): ReintegroPedido => {
  const r = leerReintegro(valor, AHORA);
  if (!r.ok) throw new Error(`se esperaba ok y vino ${r.error}`);
  return r.valor;
};
const error = (valor: unknown): string => {
  const r = leerReintegro(valor, AHORA);
  if (r.ok) throw new Error("se esperaba un error");
  return r.error;
};

describe("qué crédito se puede reintegrar (una sola regla, lista cerrada)", () => {
  it.each([
    ["compras.pago_a_proveedor", "CREDITO_A_FAVOR", true],
    ["compras.nota", "NOTA_DE_CREDITO_DE_COMPRA", true],
    // Lo que viene de una retención no es plata que devuelva el proveedor (decisión del dueño, 04/12/2026).
    ["compras.pago_a_proveedor", "RETENCION_PRACTICADA", false],
    // Lo que ya pagó facturas no es un saldo a favor.
    ["compras.pago_a_proveedor", "PAGO_A_PROVEEDOR", false],
    // Un ajuste manual a favor no es plata puesta por la empresa (SUPUESTO de Diseño, DEC-COM-112).
    ["compras.ajuste_de_saldo", "AJUSTE_DE_SALDO", false],
    ["compras.ajuste_de_saldo", "CREDITO_A_FAVOR", false],
    // El cruce raro y lo desconocido nacen cerrados.
    ["compras.nota", "CREDITO_A_FAVOR", false],
    ["compras.pago_a_proveedor", "NOTA_DE_CREDITO_DE_COMPRA", false],
    ["compras.reintegro", "REINTEGRO_DE_PROVEEDOR", false],
    ["", "", false],
    ["compras.factura", "CARGO_DE_FACTURA_DE_COMPRA", false],
  ])("%s / %s → %s", (origenTipo, clase, esperado) => {
    expect(esCreditoReintegrable({ origenTipo, clase })).toBe(esperado);
  });

  it("el tipo de crédito y su origen del libro son la misma tabla en los dos sentidos", () => {
    expect(origenDelLibroDelCredito("PAGO_A_CUENTA")).toBe("compras.pago_a_proveedor");
    expect(origenDelLibroDelCredito("NOTA_DE_CREDITO")).toBe("compras.nota");
    expect(tipoDeCreditoDelOrigen("compras.pago_a_proveedor")).toBe("PAGO_A_CUENTA");
    expect(tipoDeCreditoDelOrigen("compras.nota")).toBe("NOTA_DE_CREDITO");
    expect(tipoDeCreditoDelOrigen("compras.ajuste_de_saldo")).toBeNull();
    expect(tipoDeCreditoDelOrigen("")).toBeNull();
  });
});

describe("leer el pedido de un reintegro", () => {
  it("lee la fecha, los medios, los créditos y el motivo, todo en centavos", () => {
    expect(leido(bueno)).toEqual({
      fechaDeCobro: "2026-12-05",
      medios: [{ medio: "TRANSFERENCIA", importe: "30000.00" }],
      total: 3_000_000n,
      creditos: [{ tipo: "PAGO_A_CUENTA", id: PAGO, orden: 1, importe: 3_000_000n }],
      motivo: "El proveedor devolvió el anticipo",
    });
  });

  it("varios medios y varios créditos: las dos sumas son EXACTAMENTE lo reintegrado", () => {
    const p = leido({
      ...bueno,
      medios: [
        { medio: "QR", importe: "100.05" },
        { medio: "TRANSFERENCIA", importe: "199.95" },
      ],
      creditos: [
        { tipo: "NOTA_DE_CREDITO", id: NOTA, orden: 1, importe: "0.05" },
        { tipo: "PAGO_A_CUENTA", id: PAGO, orden: 2, importe: "299.95" },
      ],
    });
    expect(p.total).toBe(30_000n);
    // Ordenados por tipo: la huella no depende de cómo llegaron.
    expect(p.creditos.map((c) => c.tipo)).toEqual(["NOTA_DE_CREDITO", "PAGO_A_CUENTA"]);
    expect(p.medios.map((m) => m.medio)).toEqual(["TRANSFERENCIA", "QR"]);
  });

  it("el EFECTIVO no entra (espera a Caja, CP-4b), solo o junto a otros medios", () => {
    expect(error({ ...bueno, medios: [{ medio: "EFECTIVO", importe: "30000.00" }] })).toBe(
      "MEDIO_INVALIDO",
    );
    expect(
      error({
        ...bueno,
        medios: [
          { medio: "EFECTIVO", importe: "10000.00" },
          { medio: "TRANSFERENCIA", importe: "20000.00" },
        ],
      }),
    ).toBe("MEDIO_INVALIDO");
  });

  it("los medios: sin lista, con un solo `medio`, repetidos, vacíos, sin importe o con importe inválido", () => {
    const sinMedios: Record<string, unknown> = { ...bueno };
    delete sinMedios["medios"];
    expect(error(sinMedios)).toBe("MEDIO_INVALIDO");
    expect(error({ ...bueno, medio: "TRANSFERENCIA" })).toBe("MEDIO_INVALIDO");
    expect(error({ ...bueno, medios: [] })).toBe("MEDIO_INVALIDO");
    expect(
      error({
        ...bueno,
        medios: [
          { medio: "QR", importe: "1.00" },
          { medio: "QR", importe: "2.00" },
        ],
      }),
    ).toBe("MEDIO_INVALIDO");
    for (const importe of [undefined, null, "", "0", "0.00", "-1.00", "1,5", "1.005", 5, "1e3"]) {
      expect(error({ ...bueno, medios: [{ medio: "TRANSFERENCIA", importe }] })).toBe(
        "MEDIO_INVALIDO",
      );
    }
    expect(error({ ...bueno, medios: [{ medio: "CHEQUE", importe: "30000.00" }] })).toBe(
      "MEDIO_INVALIDO",
    );
  });

  it("el total cabe en un asiento del libro: 999.999.999,99 pasa y un centavo más no", () => {
    const grande = (importe: string) => ({
      ...bueno,
      medios: [{ medio: "TRANSFERENCIA", importe }],
      creditos: [{ tipo: "PAGO_A_CUENTA", id: PAGO, orden: 1, importe }],
    });
    expect(leido(grande("999999999.99")).total).toBe(99_999_999_999n);
    expect(error(grande("1000000000.00"))).toBe("MEDIO_INVALIDO");
  });

  it("la fecha es civil y no futura", () => {
    for (const fecha of [undefined, null, "", "2026-12-06", "2026-02-30", "05/12/2026", 20261205]) {
      expect(error({ ...bueno, fecha })).toBe("FECHA_INVALIDA");
    }
    expect(leido({ ...bueno, fecha: "2026-12-04" }).fechaDeCobro).toBe("2026-12-04");
  });

  it("los créditos: ninguno, de más, mal formados o repetidos son REINTEGRO_INVALIDO", () => {
    const credito = { tipo: "PAGO_A_CUENTA", id: PAGO, orden: 1, importe: "30000.00" };
    expect(error({ ...bueno, creditos: [] })).toBe("REINTEGRO_INVALIDO");
    expect(error({ ...bueno, creditos: undefined })).toBe("REINTEGRO_INVALIDO");
    expect(error({ ...bueno, creditos: "x" })).toBe("REINTEGRO_INVALIDO");
    for (const mal of [
      { ...credito, tipo: "AJUSTE" },
      { ...credito, tipo: undefined },
      { ...credito, id: "no-es-un-uuid" },
      { ...credito, id: 5 },
      { ...credito, orden: 0 },
      { ...credito, orden: 1001 },
      { ...credito, orden: 1.5 },
      { ...credito, orden: "1" },
      { ...credito, importe: "0.00" },
      { ...credito, importe: "-30000.00" },
      { ...credito, importe: 30000 },
      null,
      "texto",
    ]) {
      expect(error({ ...bueno, creditos: [mal] })).toBe("REINTEGRO_INVALIDO");
    }
    // El mismo crédito dos veces (aunque las sumas den) no se admite.
    expect(
      error({
        ...bueno,
        creditos: [
          { ...credito, importe: "10000.00" },
          { ...credito, importe: "20000.00" },
        ],
      }),
    ).toBe("REINTEGRO_INVALIDO");
    // El mismo origen con otro orden sí es otro crédito (anticipo y excedente de un mismo pago).
    expect(
      leido({
        ...bueno,
        creditos: [
          { ...credito, importe: "10000.00" },
          { ...credito, orden: 2, importe: "20000.00" },
        ],
      }).creditos,
    ).toHaveLength(2);
    // Más créditos que el máximo.
    const muchos = Array.from({ length: 21 }, (_, i) => ({
      tipo: "PAGO_A_CUENTA",
      id: PAGO,
      orden: i + 1,
      importe: "0.01",
    }));
    expect(error({ ...bueno, creditos: muchos })).toBe("REINTEGRO_INVALIDO");
  });

  it("la suma de los créditos es EXACTAMENTE lo que suman los medios: ni de más ni de menos", () => {
    const con = (importe: string) => ({
      ...bueno,
      creditos: [{ tipo: "PAGO_A_CUENTA", id: PAGO, orden: 1, importe }],
    });
    expect(error(con("30000.01"))).toBe("REINTEGRO_INVALIDO");
    expect(error(con("29999.99"))).toBe("REINTEGRO_INVALIDO");
    expect(leido(con("30000.00")).total).toBe(3_000_000n);
  });

  it("el motivo es obligatorio: vacío, en blanco, sin una letra o de otro tipo es MOTIVO_REQUERIDO", () => {
    for (const motivo of [undefined, null, "", "   ", "...", "123", 5, {}, "uno\ndos"]) {
      expect(error({ ...bueno, motivo })).toBe("MOTIVO_REQUERIDO");
    }
  });

  it("no pasa un pedido que no es un objeto", () => {
    for (const valor of [undefined, null, 5, "x", [], [bueno]]) {
      expect(leerReintegro(valor, AHORA).ok).toBe(false);
    }
  });
});

describe("la huella y las claves del reintegro", () => {
  it("la misma huella para el mismo pedido, aunque lleguen en otro orden", () => {
    const a = leido({
      ...bueno,
      medios: [
        { medio: "QR", importe: "100.05" },
        { medio: "TRANSFERENCIA", importe: "199.95" },
      ],
      creditos: [
        { tipo: "NOTA_DE_CREDITO", id: NOTA, orden: 1, importe: "0.05" },
        { tipo: "PAGO_A_CUENTA", id: PAGO, orden: 2, importe: "299.95" },
      ],
    });
    const b = leido({
      ...bueno,
      medios: [
        { medio: "TRANSFERENCIA", importe: "199.95" },
        { medio: "QR", importe: "100.05" },
      ],
      creditos: [
        { tipo: "PAGO_A_CUENTA", id: PAGO, orden: 2, importe: "299.95" },
        { tipo: "NOTA_DE_CREDITO", id: NOTA, orden: 1, importe: "0.05" },
      ],
    });
    expect(huellaDelReintegro(PROVEEDOR, a)).toBe(huellaDelReintegro(PROVEEDOR, b));
    expect(huellaDelReintegro(PROVEEDOR, a)).toMatch(/^[0-9a-f]{64}$/);
  });

  it("cualquier dato distinto da otra huella", () => {
    const base = huellaDelReintegro(PROVEEDOR, leido(bueno));
    const otros = [
      huellaDelReintegro(NOTA, leido(bueno)),
      huellaDelReintegro(PROVEEDOR, leido({ ...bueno, fecha: "2026-12-04" })),
      huellaDelReintegro(PROVEEDOR, leido({ ...bueno, motivo: "Otro motivo" })),
      huellaDelReintegro(
        PROVEEDOR,
        leido({ ...bueno, medios: [{ medio: "QR", importe: "30000.00" }] }),
      ),
      huellaDelReintegro(
        PROVEEDOR,
        leido({
          ...bueno,
          creditos: [{ tipo: "PAGO_A_CUENTA", id: PAGO, orden: 2, importe: "30000.00" }],
        }),
      ),
      huellaDelReintegro(
        PROVEEDOR,
        leido({
          ...bueno,
          creditos: [{ tipo: "NOTA_DE_CREDITO", id: PAGO, orden: 1, importe: "30000.00" }],
        }),
      ),
    ];
    for (const otra of otros) expect(otra).not.toBe(base);
    expect(new Set(otros).size).toBe(otros.length);
  });

  it("la huella de anular depende del reintegro y del motivo", () => {
    const base = huellaDeAnularReintegro(PAGO, "Se cargó mal");
    expect(huellaDeAnularReintegro(PAGO, "Se cargó mal")).toBe(base);
    expect(huellaDeAnularReintegro(NOTA, "Se cargó mal")).not.toBe(base);
    expect(huellaDeAnularReintegro(PAGO, "Otro")).not.toBe(base);
  });

  it("las claves del libro son deterministas, distintas entre sí y propias de cada reintegro", () => {
    expect(claveDelAsientoDelReintegro(PAGO)).toBe(claveDelAsientoDelReintegro(PAGO));
    expect(claveDelAsientoDelReintegro(PAGO)).not.toBe(claveDelAsientoDelReintegro(NOTA));
    expect(claveDelEspejoDelReintegro(PAGO)).not.toBe(claveDelAsientoDelReintegro(PAGO));
    expect(claveDeLaImputacionDelReintegro(PAGO, 1)).not.toBe(
      claveDeLaImputacionDelReintegro(PAGO, 2),
    );
    expect(claveDeLaImputacionDelReintegro(PAGO, 1)).not.toBe(
      claveDeLaImputacionDelReintegro(NOTA, 1),
    );
    expect(claveDeLaImputacionDelReintegro(PAGO, 1)).not.toBe(claveDelAsientoDelReintegro(PAGO));
  });
});
