import { describe, expect, it } from "vitest";
import type { AlcanceDeSucursales } from "../../../capacidades/permisos/alcance";
import type { SucursalId } from "../../../primitivas/identificadores/marca";
import { alcanzaAlGasto } from "./alcance-del-gasto";

const A = "00000000-0000-4000-8000-00000000000a";
const B = "00000000-0000-4000-8000-00000000000b";
const C = "00000000-0000-4000-8000-00000000000c";
const lista = (...ids: string[]) => ids as unknown as readonly SucursalId[];

/** La tabla de verdad: alcance de quien opera × imputación del gasto → ¿lo alcanza? */
const CASOS: readonly Readonly<{
  caso: string;
  alcance: AlcanceDeSucursales;
  imputacion: readonly Readonly<{ sucursalId: string | null; porcentaje: string }>[];
  alcanza: boolean;
}>[] = [
  {
    caso: "TODAS alcanza a un reparto entre sucursales",
    alcance: "TODAS",
    imputacion: [
      { sucursalId: A, porcentaje: "60.00" },
      { sucursalId: B, porcentaje: "40.00" },
    ],
    alcanza: true,
  },
  {
    caso: "TODAS alcanza a «sin sucursal»",
    alcance: "TODAS",
    imputacion: [{ sucursalId: null, porcentaje: "100.00" }],
    alcanza: true,
  },
  {
    caso: "una sola sucursal alcanza a un gasto imputado 100 % a ella",
    alcance: lista(A),
    imputacion: [{ sucursalId: A, porcentaje: "100.00" }],
    alcanza: true,
  },
  {
    caso: "una sola sucursal NO alcanza a un gasto repartido con otra",
    alcance: lista(A),
    imputacion: [
      { sucursalId: A, porcentaje: "60.00" },
      { sucursalId: B, porcentaje: "40.00" },
    ],
    alcanza: false,
  },
  {
    caso: "dos sucursales alcanzan a un reparto entre ellas",
    alcance: lista(A, B),
    imputacion: [
      { sucursalId: A, porcentaje: "60.00" },
      { sucursalId: B, porcentaje: "40.00" },
    ],
    alcanza: true,
  },
  {
    caso: "dos sucursales NO alcanzan a un reparto que suma una tercera",
    alcance: lista(A, B),
    imputacion: [
      { sucursalId: A, porcentaje: "50.00" },
      { sucursalId: B, porcentaje: "30.00" },
      { sucursalId: C, porcentaje: "20.00" },
    ],
    alcanza: false,
  },
  {
    caso: "una sucursal NO alcanza a «sin sucursal»",
    alcance: lista(A),
    imputacion: [{ sucursalId: null, porcentaje: "100.00" }],
    alcanza: false,
  },
  {
    caso: "una sucursal NO alcanza a un reparto con una parte «sin sucursal»",
    alcance: lista(A),
    imputacion: [
      { sucursalId: A, porcentaje: "80.00" },
      { sucursalId: null, porcentaje: "20.00" },
    ],
    alcanza: false,
  },
  {
    caso: "un alcance vacío no alcanza a nada",
    alcance: lista(),
    imputacion: [{ sucursalId: A, porcentaje: "100.00" }],
    alcanza: false,
  },
  {
    caso: "una sucursal ajena no alcanza",
    alcance: lista(C),
    imputacion: [{ sucursalId: A, porcentaje: "100.00" }],
    alcanza: false,
  },
  {
    caso: "una fila con porcentaje cero no cuenta para el alcance",
    alcance: lista(A),
    imputacion: [
      { sucursalId: A, porcentaje: "100.00" },
      { sucursalId: B, porcentaje: "0.00" },
    ],
    alcanza: true,
  },
  {
    caso: "falla cerrado: sin ninguna fila con porcentaje, una lista no alcanza",
    alcance: lista(A),
    imputacion: [],
    alcanza: false,
  },
  {
    caso: "falla cerrado: todas las filas en cero, una lista no alcanza",
    alcance: lista(A),
    imputacion: [{ sucursalId: A, porcentaje: "0.00" }],
    alcanza: false,
  },
];

describe("alcance de sucursales de un gasto", () => {
  it.each(CASOS)("$caso", ({ alcance, imputacion, alcanza }) => {
    expect(alcanzaAlGasto(alcance, imputacion)).toBe(alcanza);
  });

  it("el orden de las filas no cambia el resultado", () => {
    const filas = [
      { sucursalId: A, porcentaje: "60.00" },
      { sucursalId: B, porcentaje: "40.00" },
    ] as const;
    expect(alcanzaAlGasto(lista(A, B), [...filas].reverse())).toBe(true);
    expect(alcanzaAlGasto(lista(A), [...filas].reverse())).toBe(false);
  });
});
