import { describe, expect, it } from "vitest";
import type { FechaCivil } from "../../../primitivas/tiempo/fecha-civil";
import {
  excedeLaCapacidad,
  excesoDeCapacidad,
  nochesEntreFechas,
  ordenarTiposParaElGrupo,
  type TipoCandidato,
  type TopesDelTipo,
} from "./capacidad";

const topes = (maximoAdultos: number, maximoMenores: number, plazas: number): TopesDelTipo => ({
  maximoAdultos,
  maximoMenores,
  plazas,
});
const fecha = (texto: string) => texto as FechaCivil;

describe("excede la capacidad", () => {
  it.each([
    // adultos, menores, máx. adultos, máx. menores, plazas, excede
    [2, 0, 2, 1, 3, false],
    [3, 0, 2, 1, 3, true],
    [2, 1, 2, 1, 3, false],
    [1, 2, 2, 1, 3, true],
    [2, 1, 2, 1, 2, true],
    [1, 1, 2, 1, 2, false],
    [4, 0, 2, 0, 2, true],
  ])("%i adultos y %i menores en %i/%i/%i: %s", (a, m, ma, mm, p, esperado) => {
    expect(excedeLaCapacidad({ adultos: a, menores: m }, topes(ma, mm, p))).toBe(esperado);
  });
});

describe("las noches de la estadía", () => {
  it("cuenta la entrada y no la salida", () => {
    expect(nochesEntreFechas(fecha("2027-01-30"), fecha("2027-02-02"))).toEqual([
      "2027-01-30",
      "2027-01-31",
      "2027-02-01",
    ]);
  });
});

describe("el exceso de una estadía", () => {
  const grupo = { adultos: 3, menores: 0 };
  const tipos = [
    { tipoId: "triple", vigenteDesde: "2027-01-01" },
    { tipoId: "doble", vigenteDesde: "2027-01-12" },
  ];
  const capacidades = [
    { tipoId: "triple", vigenteDesde: "2027-01-01", capacidad: topes(3, 0, 3) },
    { tipoId: "doble", vigenteDesde: "2027-01-01", capacidad: topes(2, 0, 2) },
  ];
  const noches = nochesEntreFechas(fecha("2027-01-10"), fecha("2027-01-14"));

  it("avisa la primera noche en la que el tipo que rige no alcanza", () => {
    expect(excesoDeCapacidad(noches, tipos, capacidades, grupo)).toEqual({
      noche: "2027-01-12",
      tipoId: "doble",
      maximoAdultos: 2,
      maximoMenores: 0,
      plazas: 2,
    });
  });

  it("usa la capacidad que rige esa noche, no la de hoy", () => {
    const ampliada = [
      ...capacidades,
      { tipoId: "doble", vigenteDesde: "2027-01-12", capacidad: topes(3, 0, 3) },
    ];
    expect(excesoDeCapacidad(noches, tipos, ampliada, grupo)).toBeNull();
  });

  it("sin tipo o sin capacidad esa noche no hay con qué comparar", () => {
    expect(excesoDeCapacidad(noches, [], capacidades, grupo)).toBeNull();
    expect(excesoDeCapacidad(noches, tipos, [], grupo)).toBeNull();
  });
});

describe("la recomendación de tipo", () => {
  const candidato = (nombre: string, plazas: number, libres = ["h1"]): TipoCandidato => ({
    tipoId: nombre,
    nombre,
    habitacionesLibres: libres,
    topesPorNoche: [topes(plazas, plazas, plazas)],
  });
  const vista = (candidatos: readonly TipoCandidato[], adultos: number) =>
    ordenarTiposParaElGrupo(candidatos, { adultos, menores: 0 }).map((t) => [
      t.nombre,
      t.alcanza,
      t.recomendado,
    ]);
  const tres = [candidato("Suite", 5), candidato("Doble", 2), candidato("Triple", 3)];

  it("primero los que alcanzan con menos sobrante, y se recomienda el primero", () => {
    expect(vista(tres, 3)).toEqual([
      ["Triple", true, true],
      ["Suite", true, false],
      ["Doble", false, false],
    ]);
  });

  it("si ninguno alcanza no recomienda y pone primero el más grande", () => {
    expect(vista(tres, 8)).toEqual([
      ["Suite", false, false],
      ["Triple", false, false],
      ["Doble", false, false],
    ]);
  });

  it("un tipo sin habitación libre o sin capacidad no se ofrece", () => {
    const sin = { ...candidato("Sin capacidad", 4), topesPorNoche: [] };
    expect(vista([candidato("Doble", 2, []), sin], 2)).toEqual([]);
  });

  it("si la capacidad cambia en el rango rige la más chica", () => {
    const cambia = { ...candidato("Doble", 2), topesPorNoche: [topes(3, 3, 3), topes(2, 2, 2)] };
    expect(vista([cambia], 3)).toEqual([["Doble", false, false]]);
  });

  it("a igual tamaño ordena por nombre", () => {
    expect(vista([candidato("B", 2), candidato("A", 2)], 2).map((t) => t[0])).toEqual(["A", "B"]);
  });
});
