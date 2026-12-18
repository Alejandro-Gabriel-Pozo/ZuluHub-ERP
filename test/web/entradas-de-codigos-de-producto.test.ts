import { describe, expect, it } from "vitest";
import { leerLasFilasDeCodigos } from "../../src/composicion/entradas-de-codigos-de-producto";
import { MAXIMO_DE_CODIGOS_POR_LOTE } from "../../src/modulos/catalogo/publico";

const fila = (i: number) => ({ productoId: `p${i}`, codigo: `C${i}` });

describe("leerLasFilasDeCodigos (lista de permitidos)", () => {
  it("una lista de 1 a MAXIMO pares productoId y codigo pasa tal cual", () => {
    expect(leerLasFilasDeCodigos([fila(1)])).toEqual({ ok: true, valor: [fila(1)] });
    const tope = Array.from({ length: MAXIMO_DE_CODIGOS_POR_LOTE }, (_, i) => fila(i));
    const r = leerLasFilasDeCodigos(tope);
    expect(r.ok && r.valor).toHaveLength(MAXIMO_DE_CODIGOS_POR_LOTE);
  });

  it("lo que no es una lista, una lista vacía o sobre el tope es PEDIDO_INVALIDO", () => {
    for (const malo of [undefined, null, "x", 3, {}, { 0: fila(1) }, []]) {
      expect(leerLasFilasDeCodigos(malo), JSON.stringify(malo)).toEqual({
        ok: false,
        error: "PEDIDO_INVALIDO",
      });
    }
    const demasiadas = Array.from({ length: MAXIMO_DE_CODIGOS_POR_LOTE + 1 }, (_, i) => fila(i));
    expect(leerLasFilasDeCodigos(demasiadas)).toEqual({ ok: false, error: "PEDIDO_INVALIDO" });
  });

  it("una fila con una clave de más (empresa, persona), de menos o con valores que no son texto invalida el pedido entero", () => {
    for (const mala of [
      { ...fila(1), empresaId: "otra" },
      { ...fila(1), personaId: "x" },
      { productoId: "p1" },
      { codigo: "C1" },
      { productoId: 1, codigo: "C1" },
      { productoId: "p1", codigo: null },
      { productoId: "p1", codigo: "x".repeat(1001) },
      null,
      "p1",
    ]) {
      expect(leerLasFilasDeCodigos([fila(1), mala]), JSON.stringify(mala)).toEqual({
        ok: false,
        error: "PEDIDO_INVALIDO",
      });
    }
  });
});
