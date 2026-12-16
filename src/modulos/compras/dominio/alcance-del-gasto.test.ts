import { describe, expect, it } from "vitest";
import type { AlcanceDeSucursales } from "../../../capacidades/permisos/alcance";
import type { SucursalId } from "../../../primitivas/identificadores/marca";
import { alcanzaAlGasto, alcanzaParaVerElGasto } from "./alcance-del-gasto";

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
    caso: "falla cerrado: sin ninguna fila, una lista no alcanza",
    alcance: lista(A),
    imputacion: [],
    alcanza: false,
  },
  {
    caso: "TODAS alcanza aunque la imputación no traiga filas (el alcance total no mira el reparto)",
    alcance: "TODAS",
    imputacion: [],
    alcanza: true,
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

describe("ver un gasto (DEC-COM-177): TODAS o al menos una sucursal del reparto", () => {
  const repartido = [
    { sucursalId: A, porcentaje: "50.00" },
    { sucursalId: B, porcentaje: "30.00" },
    { sucursalId: null, porcentaje: "20.00" },
  ] as const;
  it.each([
    { caso: "TODAS ve un repartido", alcance: "TODAS" as const, imputacion: repartido, ve: true },
    {
      caso: "TODAS ve un todo «sin sucursal»",
      alcance: "TODAS" as const,
      imputacion: [{ sucursalId: null, porcentaje: "100.00" }],
      ve: true,
    },
    { caso: "TODAS ve aunque no haya filas", alcance: "TODAS" as const, imputacion: [], ve: true },
    {
      caso: "el encargado de una sucursal incluida ve el repartido",
      alcance: lista(A),
      imputacion: repartido,
      ve: true,
    },
    {
      caso: "el encargado de la segunda sucursal incluida también",
      alcance: lista(B),
      imputacion: repartido,
      ve: true,
    },
    { caso: "una sucursal NO incluida no ve", alcance: lista(C), imputacion: repartido, ve: false },
    {
      caso: "un todo «sin sucursal» no lo ve una lista",
      alcance: lista(A, B, C),
      imputacion: [{ sucursalId: null, porcentaje: "100.00" }],
      ve: false,
    },
    { caso: "un alcance vacío no ve nada", alcance: lista(), imputacion: repartido, ve: false },
    { caso: "sin filas, una lista no ve", alcance: lista(A), imputacion: [], ve: false },
  ])("$caso", ({ alcance, imputacion, ve }) => {
    expect(alcanzaParaVerElGasto(alcance, imputacion)).toBe(ve);
  });

  it("ver es más abierto que operar: el encargado de una sucursal incluida ve el repartido pero no lo opera", () => {
    expect(alcanzaParaVerElGasto(lista(A), repartido)).toBe(true);
    expect(alcanzaAlGasto(lista(A), repartido)).toBe(false);
  });
});
