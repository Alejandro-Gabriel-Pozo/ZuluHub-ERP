import { describe, expect, it } from "vitest";
import {
  cubrirConUnaDevolucion,
  importeComparable,
  importeQueCubreUnComprobante,
  topeDeLaDiferencia,
} from "./cobertura-de-diferencias";

const nota = { netoGravado: "1000.00", noGravado: "50.00", exento: "30.00", iva: "210.00" };

describe("importeComparable", () => {
  it("con la base NETO suma neto, no gravado y exento, y NO el IVA", () => {
    expect(importeComparable(nota, "NETO")).toBe(108000n);
  });

  it("con la base TOTAL suma también el IVA (para quien no toma crédito fiscal el IVA es costo)", () => {
    expect(importeComparable(nota, "TOTAL")).toBe(129000n);
  });

  it("ejemplos del dueño: neto $ 1.000 con IVA $ 210 cubre $ 1.000 con crédito fiscal y $ 1.210 sin él", () => {
    const simple = { netoGravado: "1000.00", noGravado: "0.00", exento: "0.00", iva: "210.00" };
    expect(importeComparable(simple, "NETO")).toBe(100000n);
    expect(importeComparable(simple, "TOTAL")).toBe(121000n);
  });

  it("una factura con IVA cero compara igual con las dos bases (nada que distinguir)", () => {
    const sinIva = { netoGravado: "1000.00", noGravado: "0.00", exento: "0.00", iva: "0.00" };
    expect(importeComparable(sinIva, "NETO")).toBe(importeComparable(sinIva, "TOTAL"));
  });

  it("un importe que no es un decimal válido no se interpreta: devuelve null, campo por campo", () => {
    for (const campo of ["netoGravado", "noGravado", "exento", "iva"] as const) {
      expect(importeComparable({ ...nota, [campo]: "x" }, "TOTAL")).toBeNull();
      expect(importeComparable({ ...nota, [campo]: "1.005" }, "TOTAL")).toBeNull();
    }
  });

  it("el IVA inválido no importa con la base NETO solo si es válido: igual se rechaza (no se inventa)", () => {
    expect(importeComparable({ ...nota, iva: "x" }, "NETO")).toBeNull();
  });
});

describe("topeDeLaDiferencia", () => {
  it("es el valor absoluto del importe en centavos: de más y de menos valen igual", () => {
    expect(topeDeLaDiferencia("500.00")).toBe(50000n);
    expect(topeDeLaDiferencia("-500.00")).toBe(50000n);
    expect(topeDeLaDiferencia("0.01")).toBe(1n);
    expect(topeDeLaDiferencia("-0.01")).toBe(1n);
  });

  it("sin importe o en cero es 0 (no hay con qué comparar)", () => {
    expect(topeDeLaDiferencia(null)).toBe(0n);
    expect(topeDeLaDiferencia("0.00")).toBe(0n);
  });

  it("un importe que no es un decimal válido es null", () => {
    expect(topeDeLaDiferencia("x")).toBeNull();
    expect(topeDeLaDiferencia("1.234")).toBeNull();
  });
});

describe("importeQueCubreUnComprobante", () => {
  it("cubre lo que falta de la diferencia si el documento alcanza", () => {
    expect(
      importeQueCubreUnComprobante({
        tope: 100000n,
        falta: 60000n,
        capacidad: 500000n,
        cubierto: 0n,
      }),
    ).toEqual({ ok: true, valor: 60000n });
  });

  it("cubre lo que le queda al documento si es menos que lo que falta: una nota de $ 400 contra una diferencia de $ 1.000", () => {
    expect(
      importeQueCubreUnComprobante({
        tope: 100000n,
        falta: 100000n,
        capacidad: 40000n,
        cubierto: 0n,
      }),
    ).toEqual({ ok: true, valor: 40000n });
    expect(
      importeQueCubreUnComprobante({
        tope: 100000n,
        falta: 100000n,
        capacidad: 100000n,
        cubierto: 70000n,
      }),
    ).toEqual({ ok: true, valor: 30000n });
  });

  it("una nota de $ 5.000 contra una diferencia de $ 1.000 cubre solo $ 1.000 y le quedan $ 4.000", () => {
    const cubre = importeQueCubreUnComprobante({
      tope: 100000n,
      falta: 100000n,
      capacidad: 500000n,
      cubierto: 0n,
    });
    expect(cubre).toEqual({ ok: true, valor: 100000n });
  });

  it("cuando lo que falta y lo que queda coinciden, cubre exacto (el último centavo)", () => {
    expect(
      importeQueCubreUnComprobante({ tope: 10001n, falta: 3334n, capacidad: 3334n, cubierto: 0n }),
    ).toEqual({ ok: true, valor: 3334n });
  });

  it("un documento sin saldo (agotado) no cubre: DOCUMENTO_SIN_SALDO", () => {
    expect(
      importeQueCubreUnComprobante({
        tope: 100000n,
        falta: 100000n,
        capacidad: 40000n,
        cubierto: 40000n,
      }),
    ).toEqual({ ok: false, error: "DOCUMENTO_SIN_SALDO" });
    expect(
      importeQueCubreUnComprobante({
        tope: 100000n,
        falta: 100000n,
        capacidad: 40000n,
        cubierto: 50000n,
      }),
    ).toEqual({ ok: false, error: "DOCUMENTO_SIN_SALDO" });
  });

  it("una diferencia sin importe NO se cubre con documentos (se acepta o la corrige el proveedor), aunque el documento tenga saldo", () => {
    expect(
      importeQueCubreUnComprobante({ tope: 0n, falta: 0n, capacidad: 100000n, cubierto: 0n }),
    ).toEqual({ ok: false, error: "DIFERENCIA_SIN_IMPORTE" });
    expect(
      importeQueCubreUnComprobante({ tope: 0n, falta: 0n, capacidad: 0n, cubierto: 0n }),
    ).toEqual({ ok: false, error: "DIFERENCIA_SIN_IMPORTE" });
  });

  it("lo que cubre un comprobante es siempre mayor que cero", () => {
    for (const [falta, capacidad, cubierto] of [
      [1n, 1n, 0n],
      [50000n, 99999n, 0n],
      [50000n, 100000n, 99999n],
    ] as const) {
      const r = importeQueCubreUnComprobante({ tope: 50000n, falta, capacidad, cubierto });
      expect(r.ok && r.valor > 0n).toBe(true);
    }
  });
});

describe("cubrirConUnaDevolucion", () => {
  const diferencia = { importeDeLaDiferencia: "500.00", cantidadDeLaDiferencia: "400.0000" };

  it("cubre por cantidad al precio unitario de la diferencia: 100 de 400 g de una diferencia de $ 500 son $ 125", () => {
    expect(
      cubrirConUnaDevolucion({ ...diferencia, falta: 50000n, cantidadQueQueda: 1000000n }),
    ).toEqual({ ok: true, valor: { cantidad: 1000000n, importe: 12500n } });
  });

  it("devolver todo lo de la diferencia (o más) cubre justo lo que falta y la línea conserva el resto", () => {
    expect(
      cubrirConUnaDevolucion({ ...diferencia, falta: 50000n, cantidadQueQueda: 5000000n }),
    ).toEqual({ ok: true, valor: { cantidad: 4000000n, importe: 50000n } });
  });

  it("la mitad de un centavo se aleja del cero (media arriba): 0,1 g de una diferencia de $ 500 por 400 g son $ 0,13", () => {
    expect(
      cubrirConUnaDevolucion({ ...diferencia, falta: 50000n, cantidadQueQueda: 1000n }),
    ).toEqual({ ok: true, valor: { cantidad: 1000n, importe: 13n } });
  });

  it("una diferencia de $ 100,01 sobre 3 kg repartida en dos devoluciones suma exactamente $ 100,01: el último toma el resto", () => {
    const d = { importeDeLaDiferencia: "100.01", cantidadDeLaDiferencia: "3.0000" };
    expect(cubrirConUnaDevolucion({ ...d, falta: 10001n, cantidadQueQueda: 10000n })).toEqual({
      ok: true,
      valor: { cantidad: 10000n, importe: 3334n },
    });
    expect(cubrirConUnaDevolucion({ ...d, falta: 6667n, cantidadQueQueda: 20000n })).toEqual({
      ok: true,
      valor: { cantidad: 20000n, importe: 6667n },
    });
  });

  it("toma solo la cantidad que hace falta para cubrir lo que falta, aunque la línea tenga más", () => {
    const d = { importeDeLaDiferencia: "100.00", cantidadDeLaDiferencia: "10.0000" };
    expect(cubrirConUnaDevolucion({ ...d, falta: 5000n, cantidadQueQueda: 1000000n })).toEqual({
      ok: true,
      valor: { cantidad: 50000n, importe: 5000n },
    });
  });

  it("una diferencia de menos (importe negativo) se valoriza igual: el signo lo valida la base", () => {
    expect(
      cubrirConUnaDevolucion({
        importeDeLaDiferencia: "-100.00",
        cantidadDeLaDiferencia: "10.0000",
        falta: 10000n,
        cantidadQueQueda: 100000n,
      }),
    ).toEqual({ ok: true, valor: { cantidad: 100000n, importe: 10000n } });
  });

  it("sin cantidad en la diferencia (o en cero, o inválida) no hay con qué valorizar", () => {
    for (const cantidadDeLaDiferencia of [null, "0.0000", "x"]) {
      expect(
        cubrirConUnaDevolucion({
          importeDeLaDiferencia: "100.00",
          cantidadDeLaDiferencia,
          falta: 10000n,
          cantidadQueQueda: 100000n,
        }),
      ).toEqual({ ok: false, error: "DOCUMENTO_DE_OTRA_CLASE" });
    }
    expect(
      cubrirConUnaDevolucion({
        importeDeLaDiferencia: "x",
        cantidadDeLaDiferencia: "1.0000",
        falta: 1n,
        cantidadQueQueda: 1n,
      }),
    ).toEqual({ ok: false, error: "DOCUMENTO_DE_OTRA_CLASE" });
  });

  it("una línea sin cantidad que cubrir está agotada: DOCUMENTO_SIN_SALDO", () => {
    expect(cubrirConUnaDevolucion({ ...diferencia, falta: 50000n, cantidadQueQueda: 0n })).toEqual({
      ok: false,
      error: "DOCUMENTO_SIN_SALDO",
    });
  });

  it("una cantidad tan chica que vale menos de un centavo no cubre nada: DOCUMENTO_SIN_SALDO", () => {
    expect(
      cubrirConUnaDevolucion({
        importeDeLaDiferencia: "0.01",
        cantidadDeLaDiferencia: "100.0000",
        falta: 1n,
        cantidadQueQueda: 1n,
      }),
    ).toEqual({ ok: false, error: "DOCUMENTO_SIN_SALDO" });
  });

  it("el redondeo nunca hace que el vínculo cubra más de lo que falta: 1 centavo que falta, valor redondeado a 2 centavos, cubre 1", () => {
    expect(
      cubrirConUnaDevolucion({
        importeDeLaDiferencia: "0.03",
        cantidadDeLaDiferencia: "0.0002",
        falta: 1n,
        cantidadQueQueda: 5n,
      }),
    ).toEqual({ ok: true, valor: { cantidad: 1n, importe: 1n } });
  });

  it("una diferencia sin importe NO se cubre con una devolución, haya o no cantidad que cubrir", () => {
    for (const cantidadQueQueda of [0n, 20000n, 90000n]) {
      expect(
        cubrirConUnaDevolucion({
          importeDeLaDiferencia: null,
          cantidadDeLaDiferencia: "5.0000",
          falta: 0n,
          cantidadQueQueda,
        }),
      ).toEqual({ ok: false, error: "DIFERENCIA_SIN_IMPORTE" });
    }
    expect(
      cubrirConUnaDevolucion({
        importeDeLaDiferencia: "0.00",
        cantidadDeLaDiferencia: "5.0000",
        falta: 0n,
        cantidadQueQueda: 20000n,
      }),
    ).toEqual({ ok: false, error: "DIFERENCIA_SIN_IMPORTE" });
  });
});
