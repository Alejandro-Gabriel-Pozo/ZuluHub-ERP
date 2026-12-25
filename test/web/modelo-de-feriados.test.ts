import { describe, expect, it } from "vitest";
import { armarLosFeriados } from "../../apps/web/ui/plantillas/reservas/modelo-de-feriados";

/** Los «Feriados» de «Tarifas» (DEC-RES-077). Previene: un botón sin la oferta de editar y una fecha mostrada como la guarda la base. */
const UNO = { id: "f-1", fecha: "2027-05-25", nombre: "Revolución de Mayo" };

describe("los feriados", () => {
  it("cada fila lleva la fecha como se lee y su nombre", () => {
    const f = armarLosFeriados([UNO], { editarTarifa: true });
    expect(f.filas).toEqual([
      { id: "f-1", detalle: "25/05/2027 · Revolución de Mayo", darDeBaja: true },
    ]);
    expect([f.agregar, f.vacio]).toEqual(["Agregar feriado", null]);
  });

  it("sin feriados lo dice; sin la oferta de editar no hay botones", () => {
    const f = armarLosFeriados([], { editarTarifa: false });
    expect([f.vacio, f.agregar]).toEqual(["Todavía no hay feriados.", null]);
    expect(armarLosFeriados([UNO], { editarTarifa: false }).filas[0]?.darDeBaja).toBe(false);
  });
});
