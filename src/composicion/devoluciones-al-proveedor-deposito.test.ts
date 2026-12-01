import { describe, expect, it } from "vitest";
import { seOfreceParaDevolver } from "./devoluciones-al-proveedor-web";

const S = "10000000-0000-4000-8000-000000000001";
const OTRA = "10000000-0000-4000-8000-000000000002";
const deposito = (extra: Partial<{ activo: boolean; uso: string; sucursalId: string }> = {}) => ({
  activo: true,
  uso: "RECHAZO",
  sucursalId: S,
  ...extra,
});

describe("seOfreceParaDevolver: qué depósitos ofrece la hoja", () => {
  it("rechazo y cuarentena activos de la sucursal de trabajo se ofrecen", () => {
    expect(seOfreceParaDevolver(deposito({ uso: "RECHAZO" }), S)).toBe(true);
    expect(seOfreceParaDevolver(deposito({ uso: "CUARENTENA" }), S)).toBe(true);
  });
  it("un depósito normal no se ofrece (hasta que el dueño decida otra cosa)", () => {
    expect(seOfreceParaDevolver(deposito({ uso: "NORMAL" }), S)).toBe(false);
  });
  it("uno inactivo o de otra sucursal no se ofrece, tampoco un uso desconocido", () => {
    expect(seOfreceParaDevolver(deposito({ activo: false }), S)).toBe(false);
    expect(seOfreceParaDevolver(deposito({ sucursalId: OTRA }), S)).toBe(false);
    expect(seOfreceParaDevolver(deposito({ uso: "OTRO" }), S)).toBe(false);
  });
});
