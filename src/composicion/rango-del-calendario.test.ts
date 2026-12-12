import { describe, expect, it } from "vitest";
import { fechaCivilDesdeTexto, type FechaCivil } from "../primitivas/tiempo/fecha-civil";
import {
  MAXIMO_DE_NOCHES_DEL_MES,
  NOCHES_DE_LA_SEMANA,
  rangoDelCalendario,
} from "./rango-del-calendario";

/**
 * El rango del «Calendario» (DEC-RES-041): la semana (lunes a domingo) o el mes que contiene el día pedido o, sin pedido válido, hoy. Siempre con tope: 7 noches la semana, de 28 a 31 el mes.
 * Previene: un pedido sin tope o con otro rango que el que se ve.
 */
const dia = (texto: string): FechaCivil => {
  const d = fechaCivilDesdeTexto(texto);
  if (!d.ok) throw new Error(texto);
  return d.valor;
};
const rango = (hoy: string, pedido: Parameters<typeof rangoDelCalendario>[1]) => {
  const r = rangoDelCalendario(dia(hoy), pedido);
  if (!r.ok) throw new Error(r.error);
  return r.valor;
};
// El 12/12/2026 es sábado.
const HOY = "2026-12-12";

describe("rango del calendario", () => {
  it("sin pedido es la semana que contiene hoy, de lunes a domingo", () => {
    const r = rango(HOY, {});
    expect(r).toMatchObject({
      vista: "semana",
      desde: "2026-12-07",
      hasta: "2026-12-14",
      anterior: "2026-11-30",
      siguiente: "2026-12-14",
    });
    expect(r.noches).toHaveLength(NOCHES_DE_LA_SEMANA);
    expect(r.noches[0]).toBe("2026-12-07");
    expect(r.noches[6]).toBe("2026-12-13");
  });

  it("cualquier día de la semana pedida da la misma semana; el lunes y el domingo también", () => {
    for (const d of ["2026-12-07", "2026-12-10", "2026-12-13"]) {
      expect(rango(HOY, { desde: d }).desde).toBe("2026-12-07");
    }
    expect(rango(HOY, { desde: "2026-12-14" }).desde).toBe("2026-12-14");
  });

  it("una semana que cruza de año y la de un año bisiesto", () => {
    expect(rango(HOY, { desde: "2026-12-31" })).toMatchObject({
      desde: "2026-12-28",
      hasta: "2027-01-04",
    });
    expect(rango(HOY, { desde: "2028-02-29" })).toMatchObject({
      desde: "2028-02-28",
      hasta: "2028-03-06",
    });
  });

  it("el mes es el que contiene el día pedido o hoy, con sus 28 a 31 noches", () => {
    const diciembre = rango(HOY, { vista: "mes" });
    expect(diciembre).toMatchObject({
      vista: "mes",
      desde: "2026-12-01",
      hasta: "2027-01-01",
      anterior: "2026-11-01",
      siguiente: "2027-01-01",
    });
    expect(diciembre.noches).toHaveLength(MAXIMO_DE_NOCHES_DEL_MES);
    expect(rango(HOY, { vista: "mes", desde: "2027-02-10" }).noches).toHaveLength(28);
    expect(rango(HOY, { vista: "mes", desde: "2028-02-10" }).noches).toHaveLength(29);
    expect(rango(HOY, { vista: "mes", desde: "2026-11-15" }).noches).toHaveLength(30);
    expect(rango(HOY, { vista: "mes", desde: "2026-01-01" })).toMatchObject({
      anterior: "2025-12-01",
      siguiente: "2026-02-01",
    });
  });

  it("cada noche es el día siguiente a la anterior y la última es la víspera de `hasta`", () => {
    for (const vista of ["semana", "mes"]) {
      const r = rango(HOY, { vista });
      r.noches.forEach((noche, i) => {
        if (i > 0) expect(noche > (r.noches[i - 1] ?? "")).toBe(true);
      });
      expect(r.noches[0]).toBe(r.desde);
      expect(r.noches[r.noches.length - 1]! < r.hasta).toBe(true);
    }
  });

  it("lo que no es una vista o un día válido se toma como sin pedido: hoy, nunca un rango abierto", () => {
    const porDefecto = rango(HOY, {});
    for (const pedido of [
      { vista: "año" },
      { vista: ["mes"] },
      { vista: 7 },
      { desde: "2026-02-30" },
      { desde: "mañana" },
      { desde: ["2026-12-01"] },
      { desde: 20261201 },
      { desde: "1999-12-31" },
      { desde: "2200-01-01" },
      { desde: "" },
    ]) {
      expect(rango(HOY, pedido)).toEqual(
        rango(HOY, { vista: pedido.vista === "mes" ? "mes" : undefined }),
      );
    }
    expect(rango(HOY, { vista: "otra" })).toEqual(porDefecto);
  });
});
