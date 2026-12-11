import { describe, expect, it } from "vitest";
import {
  leerElPedidoDeLosInterruptores,
  leerElPedidoDelNombreEnLaFamilia,
  leerElPedidoDeUnMiembro,
  leerLaBusquedaDeCandidatosDeFamilia,
} from "./entradas-de-miembros-de-familia";

const F = "0b9f6a1e-2c3d-4e5f-8a7b-9c0d1e2f3a4b";
const P = "1c0a7b2f-3d4e-4f60-9b8c-0d1e2f3a4b5c";

describe("leerElPedidoDeLosInterruptores", () => {
  it.each([
    [true, false],
    [false, true],
  ])("acepta los dos estados (carta=%s, pos=%s)", (agruparEnCarta, agruparEnPos) => {
    const pedido = { familiaId: F, versionEsperada: 4, agruparEnCarta, agruparEnPos };
    expect(leerElPedidoDeLosInterruptores(pedido)).toEqual({ ok: true, valor: pedido });
  });

  it.each(["DESCRIPCION", "TABLA", "EN_FILA"])("acepta la forma elegida %s", (formaEnLaCarta) => {
    const pedido = {
      familiaId: F,
      versionEsperada: 4,
      agruparEnCarta: true,
      agruparEnPos: false,
      formaEnLaCarta,
    };
    expect(leerElPedidoDeLosInterruptores(pedido)).toEqual({ ok: true, valor: pedido });
  });

  it.each(["AUTOMATICO", "tabla", "", null, 3])(
    "rechaza la forma %j (lista de permitidos: solo las tres que existen)",
    (formaEnLaCarta) => {
      expect(
        leerElPedidoDeLosInterruptores({
          familiaId: F,
          versionEsperada: 4,
          agruparEnCarta: true,
          agruparEnPos: false,
          formaEnLaCarta,
        }),
      ).toEqual({ ok: false, error: "PEDIDO_INVALIDO" });
    },
  );

  it.each([
    [
      "sin un interruptor (no se alterna)",
      { familiaId: F, versionEsperada: 4, agruparEnCarta: true },
    ],
    [
      "interruptor como texto",
      { familiaId: F, versionEsperada: 4, agruparEnCarta: "on", agruparEnPos: false },
    ],
    ["sin versión", { familiaId: F, agruparEnCarta: true, agruparEnPos: false }],
    [
      "familia que no es un id",
      { familiaId: "x", versionEsperada: 4, agruparEnCarta: true, agruparEnPos: false },
    ],
    [
      "una clave de más (la empresa no viaja)",
      { familiaId: F, versionEsperada: 4, agruparEnCarta: true, agruparEnPos: false, empresaId: F },
    ],
    ["nulo", null],
  ])("rechaza: %s", (_caso, crudo) => {
    expect(leerElPedidoDeLosInterruptores(crudo)).toEqual({ ok: false, error: "PEDIDO_INVALIDO" });
  });
});

describe("leerElPedidoDeUnMiembro", () => {
  it("acepta la familia, el producto y la versión que se vio", () => {
    const pedido = { familiaId: F, productoId: P, versionEsperada: 2 };
    expect(leerElPedidoDeUnMiembro(pedido)).toEqual({ ok: true, valor: pedido });
  });

  it.each([
    ["sin producto", { familiaId: F, versionEsperada: 2 }],
    ["producto que no es un id", { familiaId: F, productoId: "x", versionEsperada: 2 }],
    ["versión negativa", { familiaId: F, productoId: P, versionEsperada: -1 }],
    ["una clave de más", { familiaId: F, productoId: P, versionEsperada: 2, sucursalId: F }],
  ])("rechaza: %s", (_caso, crudo) => {
    expect(leerElPedidoDeUnMiembro(crudo)).toEqual({ ok: false, error: "PEDIDO_INVALIDO" });
  });
});

describe("leerElPedidoDelNombreEnLaFamilia", () => {
  it("acepta el nombre escrito o `null` (volver al nombre completo)", () => {
    for (const nombreEnLaFamilia of ["Zero", null]) {
      const pedido = { familiaId: F, productoId: P, versionEsperada: 2, nombreEnLaFamilia };
      expect(leerElPedidoDelNombreEnLaFamilia(pedido)).toEqual({ ok: true, valor: pedido });
    }
  });

  it.each([
    ["sin el nombre", { familiaId: F, productoId: P, versionEsperada: 2 }],
    [
      "nombre que no es texto",
      { familiaId: F, productoId: P, versionEsperada: 2, nombreEnLaFamilia: 5 },
    ],
    [
      "producto que no es un id",
      { familiaId: F, productoId: "x", versionEsperada: 2, nombreEnLaFamilia: null },
    ],
    [
      "una clave de más",
      { familiaId: F, productoId: P, versionEsperada: 2, nombreEnLaFamilia: null, empresaId: F },
    ],
  ])("rechaza: %s", (_caso, crudo) => {
    expect(leerElPedidoDelNombreEnLaFamilia(crudo)).toEqual({
      ok: false,
      error: "PEDIDO_INVALIDO",
    });
  });
});

describe("leerLaBusquedaDeCandidatosDeFamilia", () => {
  it("sin texto es la primera página sin filtro", () => {
    expect(leerLaBusquedaDeCandidatosDeFamilia({ familiaId: F, texto: "", despues: "" })).toEqual({
      ok: true,
      valor: { familiaId: F, consulta: { texto: undefined, despues: "" } },
    });
  });

  it("con texto válido lo trae y con una clave de página la pasa", () => {
    const r = leerLaBusquedaDeCandidatosDeFamilia({ familiaId: F, texto: "café", despues: "abc" });
    expect(r).toMatchObject({ ok: true, valor: { consulta: { despues: "abc" } } });
  });

  it("rechaza una forma inválida y una clave de más", () => {
    expect(leerLaBusquedaDeCandidatosDeFamilia({ familiaId: "x", texto: "", despues: "" })).toEqual(
      {
        ok: false,
        error: "PEDIDO_INVALIDO",
      },
    );
    expect(
      leerLaBusquedaDeCandidatosDeFamilia({ familiaId: F, texto: "", despues: "", empresaId: F }),
    ).toEqual({ ok: false, error: "PEDIDO_INVALIDO" });
  });
});
