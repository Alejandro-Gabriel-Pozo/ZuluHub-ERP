import { describe, expect, it } from "vitest";
import {
  huellaDelAjuste,
  leerAjuste,
  mismoReparto,
  repartoNormalizado,
} from "./ajuste-de-imputacion";

const GASTO = "5d5d5d5d-1111-4222-8333-444444444444";
const A = "00000000-0000-4000-8000-00000000000a";
const B = "00000000-0000-4000-8000-00000000000b";

const pedido = (extra: Record<string, unknown> = {}) => ({
  imputaciones: [
    { sucursalId: A, porcentaje: "60" },
    { sucursalId: B, porcentaje: "40" },
  ],
  motivo: "El medidor es compartido",
  sobreAjuste: 0,
  ...extra,
});

describe("leer el pedido de ajuste (lista de permitidos)", () => {
  it("un pedido completo se lee tal cual", () => {
    const r = leerAjuste(pedido());
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.valor.motivo).toBe("El medidor es compartido");
    expect(r.valor.sobreAjuste).toBe(0);
    expect(r.valor.imputaciones).toEqual([
      { sucursalId: A, porcentaje: "60" },
      { sucursalId: B, porcentaje: "40" },
    ]);
  });

  it("el motivo es obligatorio: vacío, en blanco, de varias líneas, sin letras o que no es un texto es MOTIVO_REQUERIDO", () => {
    for (const motivo of ["", "   ", "uno\ndos", "123", 5, null, undefined]) {
      expect(leerAjuste(pedido({ motivo })), String(motivo)).toEqual({
        ok: false,
        error: "MOTIVO_REQUERIDO",
      });
    }
  });

  it("el reparto tiene que sumar exacto 100 y ser de sucursales con forma de identificador, sin repetir y sin porcentajes en cero o de más", () => {
    const invalida = (imputaciones: unknown) =>
      expect(leerAjuste(pedido({ imputaciones })), JSON.stringify(imputaciones)).toEqual({
        ok: false,
        error: "IMPUTACION_INVALIDA",
      });
    invalida([]);
    invalida("no-es-una-lista");
    invalida(null);
    invalida([{ sucursalId: A, porcentaje: "99.99" }]);
    invalida([
      { sucursalId: A, porcentaje: "60" },
      { sucursalId: B, porcentaje: "40.01" },
    ]);
    invalida([
      { sucursalId: A, porcentaje: "50" },
      { sucursalId: A, porcentaje: "50" },
    ]);
    invalida([
      { sucursalId: null, porcentaje: "50" },
      { sucursalId: null, porcentaje: "50" },
    ]);
    invalida([{ sucursalId: "no-es-un-id", porcentaje: "100" }]);
    invalida([{ sucursalId: A, porcentaje: 100 }]);
    invalida([{ sucursalId: A, porcentaje: "0" }]);
    invalida([{ sucursalId: A, porcentaje: "100.01" }]);
    // «Sin sucursal» es una fila más y 100 solo en una sucursal alcanza.
    expect(leerAjuste(pedido({ imputaciones: [{ sucursalId: null, porcentaje: "100" }] })).ok).toBe(
      true,
    );
    expect(
      leerAjuste(
        pedido({
          imputaciones: [
            { sucursalId: A, porcentaje: "33.33" },
            { sucursalId: B, porcentaje: "33.33" },
            { sucursalId: null, porcentaje: "33.34" },
          ],
        }),
      ).ok,
    ).toBe(true);
  });

  it("el ajuste que se vio es un entero de 0 en adelante", () => {
    for (const sobreAjuste of [-1, 1.5, "1", null, undefined, Number.NaN, Number.MAX_VALUE]) {
      expect(leerAjuste(pedido({ sobreAjuste })), String(sobreAjuste)).toEqual({
        ok: false,
        error: "IMPUTACION_INVALIDA",
      });
    }
    const r = leerAjuste(pedido({ sobreAjuste: 3 }));
    expect(r.ok && r.valor.sobreAjuste).toBe(3);
  });

  it("lo que no es un objeto no se lee", () => {
    for (const crudo of [null, undefined, "x", 5, [], [pedido()]]) {
      expect(leerAjuste(crudo).ok).toBe(false);
    }
  });
});

describe("normalizar y comparar el reparto", () => {
  it("el reparto sale con dos decimales y en el orden fijo (sucursales por id, «sin sucursal» al final)", () => {
    expect(
      repartoNormalizado([
        { sucursalId: null, porcentaje: "10" },
        { sucursalId: B, porcentaje: "30.5" },
        { sucursalId: A, porcentaje: "59.5" },
      ]),
    ).toEqual([
      { sucursalId: A, porcentaje: "59.50" },
      { sucursalId: B, porcentaje: "30.50" },
      { sucursalId: null, porcentaje: "10.00" },
    ]);
  });

  it("un reparto que no se validó antes no se normaliza en silencio", () => {
    expect(() => repartoNormalizado([{ sucursalId: A, porcentaje: "99" }])).toThrow(RangeError);
    expect(() => repartoNormalizado([{ sucursalId: A, porcentaje: "99" }])).toThrow(
      "la imputación ya se había validado al leer el pedido",
    );
  });

  it("el mismo reparto es el de las mismas sucursales con los mismos porcentajes, sin importar el orden", () => {
    const x = [
      { sucursalId: A, porcentaje: "60.00" },
      { sucursalId: B, porcentaje: "40.00" },
    ];
    expect(mismoReparto(x, [...x].reverse())).toBe(true);
    expect(mismoReparto([...x].reverse(), x)).toBe(true);
    expect(mismoReparto(x, x)).toBe(true);
    // Dos sucursales distintas con el mismo porcentaje no son el mismo reparto.
    expect(
      mismoReparto(
        [
          { sucursalId: A, porcentaje: "50.00" },
          { sucursalId: null, porcentaje: "50.00" },
        ],
        [
          { sucursalId: B, porcentaje: "50.00" },
          { sucursalId: null, porcentaje: "50.00" },
        ],
      ),
    ).toBe(false);
    expect(mismoReparto(x, [{ sucursalId: A, porcentaje: "100.00" }])).toBe(false);
    expect(
      mismoReparto(x, [
        { sucursalId: A, porcentaje: "60.00" },
        { sucursalId: null, porcentaje: "40.00" },
      ]),
    ).toBe(false);
    expect(
      mismoReparto(x, [
        { sucursalId: A, porcentaje: "61.00" },
        { sucursalId: B, porcentaje: "39.00" },
      ]),
    ).toBe(false);
    expect(mismoReparto([], [])).toBe(true);
    expect(mismoReparto(x, [])).toBe(false);
    // Una lista que es el comienzo de la otra no es el mismo reparto.
    expect(mismoReparto([x[0] as (typeof x)[number]], x)).toBe(false);
    expect(mismoReparto(x, [x[0] as (typeof x)[number]])).toBe(false);
  });
});

describe("la huella del pedido", () => {
  const leer = (extra: Record<string, unknown> = {}) => {
    const r = leerAjuste(pedido(extra));
    if (!r.ok) throw new Error("tenía que leerse");
    return r.valor;
  };

  it("es la misma con el mismo contenido (aunque cambie el orden de las filas o se escriba con otros decimales) y cambia con cualquier parte del pedido", () => {
    const base = huellaDelAjuste(GASTO, leer());
    expect(base).toMatch(/^[0-9a-f]{64}$/);
    // La huella es un contrato de idempotencia: un reintento con la misma clave la compara con la guardada, así que no cambia sin migrar lo guardado.
    expect(base).toBe("076e906a75cadd44d89c189daa3a8c8f0b4a9b615200d18ffdc55218bcae6371");
    expect(huellaDelAjuste(GASTO, leer())).toBe(base);
    expect(
      huellaDelAjuste(
        GASTO,
        leer({
          imputaciones: [
            { sucursalId: B, porcentaje: "40.00" },
            { sucursalId: A, porcentaje: "60.0" },
          ],
        }),
      ),
    ).toBe(base);
    expect(huellaDelAjuste("6e6e6e6e-1111-4222-8333-444444444444", leer())).not.toBe(base);
    expect(huellaDelAjuste(GASTO, leer({ motivo: "Otro motivo" }))).not.toBe(base);
    expect(huellaDelAjuste(GASTO, leer({ sobreAjuste: 1 }))).not.toBe(base);
    expect(
      huellaDelAjuste(
        GASTO,
        leer({
          imputaciones: [
            { sucursalId: A, porcentaje: "61" },
            { sucursalId: B, porcentaje: "39" },
          ],
        }),
      ),
    ).not.toBe(base);
  });
});
