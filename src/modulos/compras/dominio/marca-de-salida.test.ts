import { describe, expect, it } from "vitest";
import {
  DIAS_DE_LA_VENTANA_DE_SALIDAS,
  fechaDentroDeLaVentana,
  huellaDeLaAnulacionDeLaMarca,
  huellaDeLaMarca,
  salidaCumpleParaElGasto,
  type GastoParaMarcar,
  type SalidaParaMarcar,
} from "./marca-de-salida";

const GASTO: GastoParaMarcar = {
  totalSegunFactura: "5000.00",
  fecha: "2026-12-10",
  sucursalIds: ["norte"],
};
const SALIDA: SalidaParaMarcar = {
  id: "s1",
  sucursalId: "norte",
  importe: "5000.00",
  fechaNegocio: "2026-12-10",
  categoria: "GASTO_MENOR",
  rubroId: "limpieza",
  motivo: "Limpieza",
  anulada: false,
};

describe("la ventana de fechas", () => {
  it("incluye los 15 días de cada lado y excluye el 16", () => {
    expect(DIAS_DE_LA_VENTANA_DE_SALIDAS).toBe(15);
    expect(fechaDentroDeLaVentana("2026-12-10", "2026-11-25")).toBe(true);
    expect(fechaDentroDeLaVentana("2026-12-10", "2026-11-24")).toBe(false);
    expect(fechaDentroDeLaVentana("2026-12-10", "2026-12-25")).toBe(true);
    expect(fechaDentroDeLaVentana("2026-12-10", "2026-12-26")).toBe(false);
  });
  it("cierra ante una fecha que no es una fecha", () => {
    expect(fechaDentroDeLaVentana("2026-12-10", "mañana")).toBe(false);
    expect(fechaDentroDeLaVentana("2026-13-40", "2026-12-10")).toBe(false);
    expect(fechaDentroDeLaVentana("", "")).toBe(false);
  });
});

describe("cuándo una salida cumple para un gasto", () => {
  it("cumple con importe exacto, sucursal del gasto, rubro, no anulada y dentro de la ventana", () => {
    expect(salidaCumpleParaElGasto(SALIDA, GASTO)).toBe(true);
    expect(salidaCumpleParaElGasto({ ...SALIDA, categoria: "OTRO" }, GASTO)).toBe(true);
  });
  it.each([
    ["otro importe (un centavo)", { importe: "5000.01" }],
    ["otra sucursal", { sucursalId: "sur" }],
    ["anulada", { anulada: true }],
    ["sin rubro", { rubroId: null }],
    ["una categoría sin rubro", { categoria: "RETIRO_DEL_DUENO" }],
    ["fuera de la ventana", { fechaNegocio: "2026-12-26" }],
  ] as const)("no cumple: %s", (_nombre, cambio) => {
    expect(salidaCumpleParaElGasto({ ...SALIDA, ...cambio }, GASTO)).toBe(false);
  });
  it("un gasto sin sucursales no tiene candidatas", () => {
    expect(salidaCumpleParaElGasto(SALIDA, { ...GASTO, sucursalIds: [] })).toBe(false);
  });
});

describe("las huellas", () => {
  it("son estables y cambian con cualquier parte del contenido", () => {
    const base = huellaDeLaMarca("s1", "g1", "motivo");
    expect(huellaDeLaMarca("s1", "g1", "motivo")).toBe(base);
    expect(huellaDeLaMarca("s2", "g1", "motivo")).not.toBe(base);
    expect(huellaDeLaMarca("s1", "g2", "motivo")).not.toBe(base);
    expect(huellaDeLaMarca("s1", "g1", "otro")).not.toBe(base);
    const anular = huellaDeLaAnulacionDeLaMarca("m1", "motivo");
    expect(huellaDeLaAnulacionDeLaMarca("m1", "motivo")).toBe(anular);
    expect(huellaDeLaAnulacionDeLaMarca("m2", "motivo")).not.toBe(anular);
    expect(huellaDeLaAnulacionDeLaMarca("m1", "otro")).not.toBe(anular);
    expect(anular).not.toBe(base);
  });
});
