import { describe, expect, it } from "vitest";
import {
  armarLaSucursalDeLaBarra,
  type SucursalParaLaBarra,
} from "./modelo-de-sucursal-de-la-barra";

const HOSTERIA: SucursalParaLaBarra = { id: "s1", nombre: "Hostería", activa: true };
const CENTRO: SucursalParaLaBarra = { id: "s2", nombre: "Centro", activa: true };
const CERRADA: SucursalParaLaBarra = { id: "s3", nombre: "Varvarco", activa: false };

describe("armarLaSucursalDeLaBarra", () => {
  it("sin sucursales que mostrar no hay nada (todo nace cerrado)", () => {
    expect(armarLaSucursalDeLaBarra([], "")).toBeNull();
    expect(armarLaSucursalDeLaBarra([], "s1")).toBeNull();
  });

  it("una sola sucursal elegida: solo el nombre, siempre a la vista", () => {
    expect(armarLaSucursalDeLaBarra([HOSTERIA], "s1")).toMatchObject({
      modo: "una",
      rotulo: "Sucursal",
      actual: "Hostería",
    });
  });

  it("varias: el nombre de la actual y una opción por sucursal, con la actual marcada", () => {
    const r = armarLaSucursalDeLaBarra([HOSTERIA, CENTRO], "s2");
    expect(r).toMatchObject({ modo: "varias", actual: "Centro", elegir: "Elegí una sucursal" });
    expect(r?.opciones).toEqual([
      { id: "s1", etiqueta: "Hostería", actual: false },
      { id: "s2", etiqueta: "Centro", actual: true },
    ]);
  });

  it("sin sucursal efectiva hay que elegir: nunca «todas» ni la primera", () => {
    const r = armarLaSucursalDeLaBarra([HOSTERIA, CENTRO], "");
    expect(r).toMatchObject({ modo: "sin-elegir", actual: null });
    expect(r?.opciones.every((o) => !o.actual)).toBe(true);
  });

  it("una efectiva que no es de las elegibles no cuenta: se pide elegir (el servidor la rechazaría)", () => {
    expect(armarLaSucursalDeLaBarra([HOSTERIA, CENTRO], "ajena")).toMatchObject({
      modo: "sin-elegir",
      actual: null,
    });
  });

  it("una única sucursal cerrada sin elegir no se toma sola", () => {
    expect(armarLaSucursalDeLaBarra([CERRADA], "")).toMatchObject({ modo: "sin-elegir" });
  });

  it("una sucursal cerrada se marca como cerrada, en la lista y como actual", () => {
    const r = armarLaSucursalDeLaBarra([HOSTERIA, CERRADA], "s3");
    expect(r?.actual).toBe("Varvarco · Cerrada");
    expect(r?.opciones.map((o) => o.etiqueta)).toEqual(["Hostería", "Varvarco · Cerrada"]);
  });
});
