import { describe, expect, it } from "vitest";
import {
  entradaDeCrearRubroDeGasto,
  entradaDeDesactivarRubroDeGasto,
} from "./entradas-de-rubros-de-gasto";

const ID = "0b0b0b0b-1111-4222-8333-444444444444";

describe("la frontera de «Rubros de gasto»", () => {
  it("crear: toma el id y el nombre; el contenido del nombre lo decide el dominio", () => {
    expect(entradaDeCrearRubroDeGasto({ id: ID, nombre: "Electricidad" })).toEqual({
      ok: true,
      valor: { id: ID, nombre: "Electricidad" },
    });
    expect(entradaDeCrearRubroDeGasto({ id: ID, nombre: "<b>" })).toMatchObject({ ok: true });
  });

  it("crear: rechaza lo que no es la forma (sin id, id que no es UUID, nombre que no es texto o enorme) y toda clave de más", () => {
    for (const malo of [
      {},
      { nombre: "Luz" },
      { id: "no-es-uuid", nombre: "Luz" },
      { id: ID, nombre: 5 },
      { id: ID, nombre: "a".repeat(1001) },
      { id: ID, nombre: "Luz", empresaId: ID },
      { id: ID, nombre: "Luz", creadoPor: ID },
      { id: ID, nombre: "Luz", activo: true },
      { id: ID, nombre: "Luz", codigoContable: "5.1" },
      null,
      "texto",
    ]) {
      expect(entradaDeCrearRubroDeGasto(malo), JSON.stringify(malo)).toMatchObject({ ok: false });
    }
  });

  it("desactivar: toma el rubro y la versión que se vio (número o texto de dígitos)", () => {
    expect(entradaDeDesactivarRubroDeGasto({ rubroId: ID, versionEsperada: 3 })).toEqual({
      ok: true,
      valor: { rubroId: ID, versionEsperada: 3 },
    });
    expect(entradaDeDesactivarRubroDeGasto({ rubroId: ID, versionEsperada: "3" })).toEqual({
      ok: true,
      valor: { rubroId: ID, versionEsperada: 3 },
    });
  });

  it("desactivar: rechaza versión inventada (negativa, decimal, notación) y toda clave de más", () => {
    for (const malo of [
      { rubroId: ID },
      { rubroId: ID, versionEsperada: "-1" },
      { rubroId: ID, versionEsperada: "3.5" },
      { rubroId: ID, versionEsperada: "1e3" },
      { rubroId: "x", versionEsperada: 1 },
      { rubroId: ID, versionEsperada: 1, activo: false },
      { rubroId: ID, versionEsperada: 1, empresaId: ID },
    ]) {
      expect(entradaDeDesactivarRubroDeGasto(malo), JSON.stringify(malo)).toMatchObject({
        ok: false,
      });
    }
  });
});
