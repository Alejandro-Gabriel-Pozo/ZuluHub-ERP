import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { FechaCivil } from "../../../primitivas/tiempo/fecha-civil";
import {
  ESTADOS_DE_PRESUPUESTO,
  estaVencido,
  validezPasada,
  puedePasarA,
  sePuedeEditar,
  type EstadoDePresupuesto,
} from "./estados";

const fecha = (t: string) => t as FechaCivil;

/** Todas las transiciones permitidas; todo lo demás no se puede (lista de permitidos). */
const PERMITIDAS = [
  "BORRADOR>ENVIADO",
  "BORRADOR>ACEPTADO",
  "BORRADOR>RECHAZADO",
  "BORRADOR>ANULADO",
  "ENVIADO>ACEPTADO",
  "ENVIADO>RECHAZADO",
  "ENVIADO>ANULADO",
  "ACEPTADO>ANULADO",
];

describe("estados del presupuesto", () => {
  it("solo se puede pasar por las transiciones permitidas", () => {
    const halladas: string[] = [];
    for (const desde of ESTADOS_DE_PRESUPUESTO) {
      for (const hasta of ESTADOS_DE_PRESUPUESTO) {
        if (puedePasarA(desde, hasta)) halladas.push(`${desde}>${hasta}`);
      }
    }
    expect(halladas.sort()).toEqual([...PERMITIDAS].sort());
  });

  it("solo un borrador se edita", () => {
    const editables = ESTADOS_DE_PRESUPUESTO.filter((e) => sePuedeEditar(e));
    expect(editables).toEqual(["BORRADOR"]);
  });

  it("vence el día siguiente al último de validez, solo si se envió", () => {
    expect(estaVencido("ENVIADO", fecha("2027-01-31"), fecha("2027-01-31"))).toBe(false);
    expect(estaVencido("ENVIADO", fecha("2027-01-31"), fecha("2027-02-01"))).toBe(true);
    expect(estaVencido("ENVIADO", fecha("2027-02-01"), fecha("2027-01-31"))).toBe(false);
    const otros = ESTADOS_DE_PRESUPUESTO.filter((e) => e !== "ENVIADO");
    for (const e of otros as readonly EstadoDePresupuesto[]) {
      expect(estaVencido(e, fecha("2020-01-01"), fecha("2027-01-01")), e).toBe(false);
    }
  });

  it("la validez pasada no depende del estado: es el día siguiente al último", () => {
    expect(validezPasada(fecha("2027-01-31"), fecha("2027-01-31"))).toBe(false);
    expect(validezPasada(fecha("2027-01-31"), fecha("2027-02-01"))).toBe(true);
  });

  it("los estados son los mismos que admite la base (0218)", () => {
    const carpeta = join(process.cwd(), "migraciones");
    const archivo = readdirSync(carpeta).find((a) => a.endsWith("_presupuestos.sql"));
    const sql = readFileSync(join(carpeta, archivo as string), "utf8");
    const check = /presupuesto_estado_ck CHECK \(estado IN \(([^)]*)\)\)/.exec(sql)?.[1] ?? "";
    expect(check.split(",").map((t) => t.trim().slice(1, -1))).toEqual([...ESTADOS_DE_PRESUPUESTO]);
  });
});
