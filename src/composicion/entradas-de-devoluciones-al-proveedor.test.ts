import { describe, expect, it } from "vitest";
import {
  entradaDeAnularDevolucion,
  entradaDeComprasParaDevolver,
  entradaDeDevolverAlProveedor,
  entradaDeFichaDeDevolucion,
  entradaDeListarDevoluciones,
} from "./entradas-de-devoluciones-al-proveedor";

const ID = "11111111-1111-4111-8111-111111111111";
const OTRO = "22222222-2222-4222-8222-222222222222";
const TRES = "33333333-3333-4333-8333-333333333333";
const CUATRO = "44444444-4444-4444-8444-444444444444";
const devolver = (extra: Record<string, unknown> = {}) => ({
  clave: OTRO,
  proveedorId: ID,
  depositoId: TRES,
  motivoId: CUATRO,
  lineas: [{ productoId: ID, cantidad: "2.5" }],
  ...extra,
});

describe("entradaDeDevolverAlProveedor: lista de permitidos", () => {
  it("toma lo declarado; la confirmación de existencia negativa es falsa si no se manda", () => {
    expect(entradaDeDevolverAlProveedor(devolver())).toEqual({
      ok: true,
      valor: {
        clave: OTRO,
        proveedorId: ID,
        depositoId: TRES,
        motivoId: CUATRO,
        confirmoExistenciaNegativa: false,
        remito: null,
        lineas: [{ productoId: ID, cantidad: "2.5", origen: null }],
      },
    });
  });

  it("la línea puede decir de qué compra viene (compra y línea juntas); a medias, con una línea inválida o con un campo de más, se rechaza", () => {
    const linea = { productoId: ID, cantidad: "2.5" };
    expect(
      entradaDeDevolverAlProveedor(
        devolver({ lineas: [{ ...linea, recepcionId: TRES, lineaDeRecepcion: 2 }] }),
      ),
    ).toMatchObject({
      ok: true,
      valor: { lineas: [{ ...linea, origen: { recepcionId: TRES, lineaDeRecepcion: 2 } }] },
    });
    // «Sin elegir» puede viajar como null: es lo mismo que no decirlo.
    expect(
      entradaDeDevolverAlProveedor(
        devolver({ lineas: [{ ...linea, recepcionId: null, lineaDeRecepcion: null }] }),
      ),
    ).toMatchObject({ ok: true, valor: { lineas: [{ ...linea, origen: null }] } });
    for (const mala of [
      { recepcionId: TRES },
      { lineaDeRecepcion: 1 },
      { recepcionId: TRES, lineaDeRecepcion: 0 },
      { recepcionId: TRES, lineaDeRecepcion: 1.5 },
      { recepcionId: "no-es-un-id", lineaDeRecepcion: 1 },
      { recepcionId: TRES, lineaDeRecepcion: "1" },
      { recepcionId: TRES, lineaDeRecepcion: 1, empresaId: ID },
    ]) {
      expect(entradaDeDevolverAlProveedor(devolver({ lineas: [{ ...linea, ...mala }] })).ok).toBe(
        false,
      );
    }
  });

  it("el remito de devolución es opcional; si viene, completo y sin campos de más", () => {
    const remito = { numero: "R-0001", fecha: "2026-11-30" };
    expect(entradaDeDevolverAlProveedor(devolver({ remito }))).toMatchObject({
      ok: true,
      valor: { remito },
    });
    expect(entradaDeDevolverAlProveedor(devolver({ remito: null }))).toMatchObject({
      ok: true,
      valor: { remito: null },
    });
    expect(entradaDeDevolverAlProveedor(devolver({ remito: { numero: "R-1" } }))).toMatchObject({
      ok: false,
    });
    expect(
      entradaDeDevolverAlProveedor(devolver({ remito: { ...remito, otro: 1 } })),
    ).toMatchObject({ ok: false });
    expect(entradaDeDevolverAlProveedor(devolver({ remito: "R-1" }))).toMatchObject({ ok: false });
  });

  it("la confirmación solo vale con `true` exacto", () => {
    const v = (x: unknown) =>
      entradaDeDevolverAlProveedor(devolver({ confirmoExistenciaNegativa: x }));
    expect(v(true)).toMatchObject({ ok: true, valor: { confirmoExistenciaNegativa: true } });
    expect(v(false)).toMatchObject({ ok: true, valor: { confirmoExistenciaNegativa: false } });
    expect(v(null)).toMatchObject({ ok: true, valor: { confirmoExistenciaNegativa: false } });
    expect(v("true")).toMatchObject({ ok: false });
    expect(v(1)).toMatchObject({ ok: false });
  });

  it("un campo de más (empresa, sucursal, persona) es un pedido inválido, no se ignora", () => {
    for (const extra of [
      { empresaId: ID },
      { sucursalId: ID },
      { personaId: ID },
      { remito: {} },
    ]) {
      expect(entradaDeDevolverAlProveedor(devolver(extra))).toMatchObject({ ok: false });
    }
    expect(
      entradaDeDevolverAlProveedor(devolver({ lineas: [{ productoId: ID, cantidad: "1", x: 1 }] })),
    ).toMatchObject({ ok: false });
  });

  it("la cantidad es texto (nunca un número) y las líneas no pueden quedar vacías ni pasar del tope", () => {
    expect(
      entradaDeDevolverAlProveedor(devolver({ lineas: [{ productoId: ID, cantidad: 2 }] })),
    ).toMatchObject({ ok: false });
    expect(entradaDeDevolverAlProveedor(devolver({ lineas: [] }))).toMatchObject({ ok: false });
    const cien = Array.from({ length: 100 }, () => ({ productoId: ID, cantidad: "1" }));
    expect(entradaDeDevolverAlProveedor(devolver({ lineas: cien }))).toMatchObject({ ok: true });
    expect(entradaDeDevolverAlProveedor(devolver({ lineas: [...cien, cien[0]] }))).toMatchObject({
      ok: false,
    });
  });

  it("los ids tienen que ser UUID y todo es obligatorio", () => {
    for (const campo of ["clave", "proveedorId", "depositoId", "motivoId"]) {
      expect(entradaDeDevolverAlProveedor(devolver({ [campo]: "x" }))).toMatchObject({
        ok: false,
      });
      expect(entradaDeDevolverAlProveedor(devolver({ [campo]: undefined }))).toMatchObject({
        ok: false,
      });
    }
    expect(entradaDeDevolverAlProveedor(null)).toMatchObject({ ok: false });
    expect(entradaDeDevolverAlProveedor("texto")).toMatchObject({ ok: false });
  });
});

describe("entradaDeAnularDevolucion y entradaDeFichaDeDevolucion", () => {
  it("anular lleva la devolución y el motivo, y nada más", () => {
    expect(entradaDeAnularDevolucion({ devolucionId: ID, motivo: "Error" })).toEqual({
      ok: true,
      valor: { devolucionId: ID, motivo: "Error" },
    });
    expect(
      entradaDeAnularDevolucion({ devolucionId: ID, motivo: "Error", empresaId: OTRO }),
    ).toMatchObject({ ok: false });
    expect(entradaDeAnularDevolucion({ devolucionId: "x", motivo: "Error" })).toMatchObject({
      ok: false,
    });
    expect(entradaDeAnularDevolucion({ devolucionId: ID })).toMatchObject({ ok: false });
    expect(entradaDeAnularDevolucion({ devolucionId: ID, motivo: "a".repeat(1001) })).toMatchObject(
      { ok: false },
    );
  });

  it("la ficha lleva solo el id (un UUID)", () => {
    expect(entradaDeFichaDeDevolucion({ devolucionId: ID })).toEqual({
      ok: true,
      valor: { devolucionId: ID },
    });
    expect(entradaDeFichaDeDevolucion({ devolucionId: "x" })).toMatchObject({ ok: false });
    expect(entradaDeFichaDeDevolucion({ devolucionId: ID, otro: 1 })).toMatchObject({ ok: false });
  });
});

describe("entradaDeListarDevoluciones: solo el cursor", () => {
  const cursor = `2026-11-30 10:00:00.123456+00|${ID}`;
  it("sin cursor o vacío es la primera página; con uno bien formado, ese", () => {
    expect(entradaDeListarDevoluciones({})).toEqual({ ok: true, valor: { despuesDe: null } });
    expect(entradaDeListarDevoluciones({ despues: "" })).toEqual({
      ok: true,
      valor: { despuesDe: null },
    });
    expect(entradaDeListarDevoluciones({ despues: cursor })).toEqual({
      ok: true,
      valor: { despuesDe: cursor },
    });
  });

  it("un cursor mal formado se rechaza (no se adivina desde dónde seguir) y lo demás de la dirección se ignora", () => {
    expect(entradaDeListarDevoluciones({ despues: "cualquiera" })).toMatchObject({ ok: false });
    expect(entradaDeListarDevoluciones({ despues: `${cursor}; drop` })).toMatchObject({
      ok: false,
    });
    expect(entradaDeListarDevoluciones({ sucursalId: OTRO, proveedorId: OTRO })).toEqual({
      ok: true,
      valor: { despuesDe: null },
    });
    expect(entradaDeListarDevoluciones(null)).toEqual({ ok: true, valor: { despuesDe: null } });
  });
});

describe("entradaDeComprasParaDevolver", () => {
  it("toma solo el proveedor, un UUID: otro campo, vacío o un texto cualquiera se rechaza", () => {
    expect(entradaDeComprasParaDevolver({ proveedorId: ID })).toEqual({
      ok: true,
      valor: { proveedorId: ID },
    });
    for (const mala of [
      {},
      { proveedorId: "x" },
      { proveedorId: ID, sucursalId: TRES },
      null,
      "texto",
    ]) {
      expect(entradaDeComprasParaDevolver(mala).ok).toBe(false);
    }
  });
});
