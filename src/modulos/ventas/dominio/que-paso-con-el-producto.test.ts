import { describe, expect, it } from "vitest";
import { quePasoConElProducto } from "./que-paso-con-el-producto";

describe("qué pasó con el producto anulado", () => {
  it.each([
    ["VOLVIO_O_NO_SE_PREPARO", true, "VOLVIO_O_NO_SE_PREPARO"],
    ["SE_PERDIO", true, "SE_PERDIO"],
    ["NO_APLICA", true, null],
    [null, false, null],
    [null, true, "SIN_DATO"],
  ] as const)("destino %s, enviada %s → %s", (destino, enviada, esperado) => {
    expect(quePasoConElProducto({ destino, enviada })).toBe(esperado);
  });
});
