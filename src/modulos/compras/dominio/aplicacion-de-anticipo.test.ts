import { describe, expect, it } from "vitest";
import {
  claveDeLaAplicacion,
  claveDeLaDesaplicacion,
  repartirLaAplicacion,
  repartirLoDeshecho,
} from "./aplicacion-de-anticipo";

const A = [
  { orden: 1, disponible: 500n },
  { orden: 11, disponible: 300n },
  { orden: 12, disponible: 0n },
  { orden: 13, disponible: 100n },
];

describe("repartirLaAplicacion", () => {
  it("toma de los asientos abiertos en orden y salta los que no tienen nada", () => {
    expect(repartirLaAplicacion({ importe: 650n, asientos: A, pendienteDelCargo: 1000n })).toEqual({
      ok: true,
      valor: [
        { orden: 1, importe: 500n },
        { orden: 11, importe: 150n },
      ],
    });
    expect(repartirLaAplicacion({ importe: 900n, asientos: A, pendienteDelCargo: 900n })).toEqual({
      ok: true,
      valor: [
        { orden: 1, importe: 500n },
        { orden: 11, importe: 300n },
        { orden: 13, importe: 100n },
      ],
    });
    expect(repartirLaAplicacion({ importe: 1n, asientos: A, pendienteDelCargo: 1n })).toEqual({
      ok: true,
      valor: [{ orden: 1, importe: 1n }],
    });
  });

  it("no pasa de lo disponible ni de lo pendiente del cargo, y el importe es positivo", () => {
    expect(repartirLaAplicacion({ importe: 901n, asientos: A, pendienteDelCargo: 5000n })).toEqual({
      ok: false,
      error: "APLICACION_EXCEDE_LO_DISPONIBLE",
    });
    expect(repartirLaAplicacion({ importe: 600n, asientos: A, pendienteDelCargo: 599n })).toEqual({
      ok: false,
      error: "APLICACION_EXCEDE_LO_DISPONIBLE",
    });
    for (const importe of [0n, -1n]) {
      expect(repartirLaAplicacion({ importe, asientos: A, pendienteDelCargo: 10n })).toEqual({
        ok: false,
        error: "IMPORTE_DE_APLICACION_INVALIDO",
      });
    }
    expect(repartirLaAplicacion({ importe: 1n, asientos: [], pendienteDelCargo: 10n })).toEqual({
      ok: false,
      error: "APLICACION_EXCEDE_LO_DISPONIBLE",
    });
  });

  it("lo repartido suma exactamente lo pedido", () => {
    for (const importe of [1n, 499n, 500n, 501n, 799n, 800n, 899n, 900n]) {
      const r = repartirLaAplicacion({ importe, asientos: A, pendienteDelCargo: 900n });
      expect(r.ok && r.valor.reduce((s, t) => s + t.importe, 0n)).toBe(importe);
    }
  });
});

describe("repartirLoDeshecho", () => {
  it("sin importe deshace todo lo aplicado; con importe, de a uno en orden; más de lo aplicado es error", () => {
    expect(repartirLoDeshecho({ importe: null, aplicados: A })).toEqual({
      ok: true,
      valor: [
        { orden: 1, importe: 500n },
        { orden: 11, importe: 300n },
        { orden: 13, importe: 100n },
      ],
    });
    expect(repartirLoDeshecho({ importe: 520n, aplicados: A })).toEqual({
      ok: true,
      valor: [
        { orden: 1, importe: 500n },
        { orden: 11, importe: 20n },
      ],
    });
    expect(repartirLoDeshecho({ importe: 901n, aplicados: A })).toEqual({
      ok: false,
      error: "APLICACION_EXCEDE_LO_DISPONIBLE",
    });
    for (const importe of [0n, -5n]) {
      expect(repartirLoDeshecho({ importe, aplicados: A })).toEqual({
        ok: false,
        error: "IMPORTE_DE_APLICACION_INVALIDO",
      });
    }
    expect(repartirLoDeshecho({ importe: null, aplicados: [] })).toEqual({
      ok: false,
      error: "IMPORTE_DE_APLICACION_INVALIDO",
    });
  });
});

describe("claves", () => {
  it("salen de la clave del pedido y el orden, estables y distintas entre aplicar y deshacer", () => {
    const k = "11111111-1111-4111-8111-111111111111";
    const claves = [
      claveDeLaAplicacion(k, 1),
      claveDeLaAplicacion(k, 11),
      claveDeLaDesaplicacion(k, 1),
      claveDeLaAplicacion("22222222-2222-4222-8222-222222222222", 1),
    ];
    expect(new Set(claves).size).toBe(4);
    expect(claveDeLaAplicacion(k, 1)).toBe(claves[0]);
    for (const c of claves) expect(c).toMatch(/^[A-Za-z0-9_-]{16,128}$/);
  });
});
