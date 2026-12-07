import { describe, expect, it } from "vitest";
import {
  CLASES_DE_LA_ALTA_RAPIDA,
  leerElPedidoDeAltaRapida,
  leerLasFilasDeAltaRapida,
  MAXIMO_DE_FILAS_DE_LA_CARGA_RAPIDA,
} from "../../src/composicion/entradas-de-alta-rapida";

/**
 * La entrada del alta rápida (DEC-PRO-011): lista de permitidos de claves y de clases, la clave de creación es un identificador y nada más pasa.
 */
const CLAVE = "0b9f6a1e-2c3d-4e5f-8a7b-9c0d1e2f3a4b";
const pedido = (cambio: Record<string, unknown> = {}) => ({
  claveDeCreacion: CLAVE,
  claseDeUso: "MATERIA_PRIMA",
  unidadBaseId: "KILOGRAMO",
  nombre: "Harina",
  ...cambio,
});

describe("leerElPedidoDeAltaRapida", () => {
  it("acepta cada clase de la cocina y devuelve solo las cuatro claves", () => {
    for (const claseDeUso of CLASES_DE_LA_ALTA_RAPIDA) {
      expect(leerElPedidoDeAltaRapida(pedido({ claseDeUso }))).toEqual({
        ok: true,
        valor: pedido({ claseDeUso }),
      });
    }
  });

  it("descarta lo que no declara: la empresa, la persona o una alícuota no se pueden mandar", () => {
    const r = leerElPedidoDeAltaRapida(
      pedido({ empresaId: "x", personaId: "y", alicuota: "21", codigo: "ABC" }),
    );
    expect(r.ok && Object.keys(r.valor).sort()).toEqual([
      "claseDeUso",
      "claveDeCreacion",
      "nombre",
      "unidadBaseId",
    ]);
  });

  it("rechaza una clase que no es de la cocina (vendible, insumo, inexistente, vacía, en minúscula)", () => {
    for (const claseDeUso of ["VENDIBLE", "INSUMO", "OTRA", "", "materia_prima"]) {
      expect(leerElPedidoDeAltaRapida(pedido({ claseDeUso }))).toEqual({
        ok: false,
        error: "PEDIDO_INVALIDO",
      });
    }
  });

  it("rechaza una clave de creación que no es un identificador, o un pedido que no es un objeto o sin alguna clave", () => {
    for (const claveDeCreacion of ["", "1", "../x", `${CLAVE}x`]) {
      expect(leerElPedidoDeAltaRapida(pedido({ claveDeCreacion })).ok).toBe(false);
    }
    for (const crudo of [null, undefined, "x", 1, [], {}]) {
      expect(leerElPedidoDeAltaRapida(crudo).ok).toBe(false);
    }
    for (const falta of ["claveDeCreacion", "claseDeUso", "unidadBaseId", "nombre"]) {
      const resto = Object.fromEntries(Object.entries(pedido()).filter(([k]) => k !== falta));
      expect(leerElPedidoDeAltaRapida(resto).ok).toBe(false);
    }
  });

  it("no acepta un nombre que no sea texto ni uno enorme (el contenido lo decide el dominio)", () => {
    expect(leerElPedidoDeAltaRapida(pedido({ nombre: 5 })).ok).toBe(false);
    expect(leerElPedidoDeAltaRapida(pedido({ nombre: "a".repeat(1001) })).ok).toBe(false);
  });
});

describe("leerLasFilasDeAltaRapida", () => {
  it("acepta de 1 a el tope de filas y las devuelve sin validar (cada una se valida sola)", () => {
    expect(leerLasFilasDeAltaRapida([pedido()])).toEqual({ ok: true, valor: [pedido()] });
    const tope = Array.from({ length: MAXIMO_DE_FILAS_DE_LA_CARGA_RAPIDA }, () => pedido());
    expect(leerLasFilasDeAltaRapida(tope).ok).toBe(true);
    expect(leerLasFilasDeAltaRapida([{ cualquier: "cosa" }, 5, null]).ok).toBe(true);
  });

  it("rechaza lo que no es una lista, una lista vacía y una que pasa el tope", () => {
    for (const crudo of [undefined, null, "x", 1, {}, { length: 1 }, []]) {
      expect(leerLasFilasDeAltaRapida(crudo)).toEqual({ ok: false, error: "PEDIDO_INVALIDO" });
    }
    const pasada = Array.from({ length: MAXIMO_DE_FILAS_DE_LA_CARGA_RAPIDA + 1 }, () => pedido());
    expect(leerLasFilasDeAltaRapida(pasada).ok).toBe(false);
  });
});
