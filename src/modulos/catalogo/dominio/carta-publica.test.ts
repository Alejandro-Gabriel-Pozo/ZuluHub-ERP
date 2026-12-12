import { describe, expect, it } from "vitest";
import { sucursalId } from "../../../primitivas/identificadores/marca";
import { fueraDeLaCartaPor, ocultoPor } from "./carta-publica";

const S1 = sucursalId("00000000-0000-4000-8000-000000000001");
const S2 = sucursalId("00000000-0000-4000-8000-000000000002");
const empresa = (oculto: boolean) => ({ sucursalId: null, oculto });
const local = (sucursal: typeof S1, oculto: boolean) => ({ sucursalId: sucursal, oculto });

describe("ocultoPor: la única regla de lectura del botón «Ocultar»", () => {
  it("sin filas está visible", () => {
    expect(ocultoPor([], S1)).toBeNull();
  });

  it("oculto en el local si el local lo oculta; visible si volvió a mostrarse", () => {
    expect(ocultoPor([local(S1, true)], S1)).toBe("SUCURSAL");
    expect(ocultoPor([local(S1, false)], S1)).toBeNull();
  });

  it("oculto en toda la empresa se ve en cualquier local, y un local no puede «mostrar» lo que la empresa oculta", () => {
    expect(ocultoPor([empresa(true)], S1)).toBe("EMPRESA");
    expect(ocultoPor([empresa(true), local(S1, false)], S1)).toBe("EMPRESA");
    expect(ocultoPor([empresa(true), local(S1, true)], S1)).toBe("EMPRESA");
    expect(ocultoPor([empresa(false), local(S1, true)], S1)).toBe("SUCURSAL");
  });

  it("la fila de otro local no cuenta, aunque llegue; la de la empresa vuelta a mostrar tampoco", () => {
    expect(ocultoPor([local(S2, true)], S1)).toBeNull();
    expect(ocultoPor([empresa(false), local(S2, true)], S1)).toBeNull();
    expect(ocultoPor([local(S2, true), local(S1, true)], S1)).toBe("SUCURSAL");
  });
});

describe("fueraDeLaCartaPor: la regla de lectura de la CARTA (oculto o «hoy no ofrecemos esto»)", () => {
  const fila = (donde: "E" | "S1" | "S2", oculto: boolean, fueraDeCarta: boolean) => ({
    sucursalId: donde === "E" ? null : donde === "S1" ? S1 : S2,
    oculto,
    fueraDeCarta,
  });

  it("sin filas, o con filas sin ninguna marca, sale en la carta", () => {
    expect(fueraDeLaCartaPor([], S1)).toBeNull();
    expect(fueraDeLaCartaPor([fila("S1", false, false)], S1)).toBeNull();
    expect(fueraDeLaCartaPor([fila("E", false, false), fila("S1", false, false)], S1)).toBeNull();
  });

  it("fuera de la carta en el local: no sale en ese local, y la fila de otro local no cuenta", () => {
    expect(fueraDeLaCartaPor([fila("S1", false, true)], S1)).toBe("SUCURSAL");
    expect(fueraDeLaCartaPor([fila("S2", false, true)], S1)).toBeNull();
    expect(fueraDeLaCartaPor([fila("S2", false, true), fila("S1", false, true)], S1)).toBe(
      "SUCURSAL",
    );
  });

  it("fuera de la carta en toda la empresa: no sale en ningún local, y un local no puede «volver a ofrecer» lo que la empresa saca", () => {
    expect(fueraDeLaCartaPor([fila("E", false, true)], S1)).toBe("EMPRESA");
    expect(fueraDeLaCartaPor([fila("E", false, true), fila("S1", false, false)], S1)).toBe(
      "EMPRESA",
    );
    expect(fueraDeLaCartaPor([fila("E", false, true), fila("S1", false, true)], S1)).toBe(
      "EMPRESA",
    );
    expect(fueraDeLaCartaPor([fila("E", false, false), fila("S1", false, true)], S1)).toBe(
      "SUCURSAL",
    );
  });

  it("«Ocultar» (0043) también saca el producto de la carta, igual que antes: es la misma regla de `ocultoPor`", () => {
    expect(fueraDeLaCartaPor([fila("S1", true, false)], S1)).toBe("SUCURSAL");
    expect(fueraDeLaCartaPor([fila("E", true, false)], S1)).toBe("EMPRESA");
    expect(fueraDeLaCartaPor([fila("S2", true, false)], S1)).toBeNull();
    expect(fueraDeLaCartaPor([fila("E", true, false), fila("S1", false, false)], S1)).toBe(
      "EMPRESA",
    );
  });

  it("las dos marcas son independientes: la misma fila con las dos, o filas distintas, sacan de la carta; gana la de la empresa sobre la del local", () => {
    expect(fueraDeLaCartaPor([fila("S1", true, true)], S1)).toBe("SUCURSAL");
    expect(fueraDeLaCartaPor([fila("E", true, true)], S1)).toBe("EMPRESA");
    // Oculto en el local y fuera de la carta en la empresa: el alcance que gana es la empresa.
    expect(fueraDeLaCartaPor([fila("S1", true, false), fila("E", false, true)], S1)).toBe(
      "EMPRESA",
    );
    // Oculto en la empresa y fuera de la carta en el local: gana la empresa.
    expect(fueraDeLaCartaPor([fila("E", true, false), fila("S1", false, true)], S1)).toBe(
      "EMPRESA",
    );
  });

  it("la marca de «fuera de la carta» NO cambia lo que lee `ocultoPor` (la venta, los conteos y las compras no se enteran)", () => {
    const filas = [fila("S1", false, true), fila("E", false, true)];
    expect(ocultoPor(filas, S1)).toBeNull();
    expect(ocultoPor(filas, S2)).toBeNull();
  });
});
