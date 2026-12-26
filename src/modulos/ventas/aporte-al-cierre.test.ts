import { describe, expect, it } from "vitest";
import { fechaCivilDesdeTexto } from "../../primitivas/tiempo/fecha-civil";
import type { JornadaRef } from "../cierre/publico";
import { aporteDeVentas, type TxDeAporteDeVentas } from "./aporte-al-cierre";
import { huellaDelDetalle } from "./dominio/detalle-del-control";

/**
 * El control «anulaciones» del cierre: se cuenta cada anulación, pero el enlace lleva a la CUENTA. Previene: que el identificador de una línea viaje rotulado como cuenta (un enlace que no abre nada) y que
 * arreglar el enlace cambie la huella con la que se cierra el día.
 */
const fecha = fechaCivilDesdeTexto("2026-11-09");
if (!fecha.ok) throw new Error("fecha de prueba inválida");
const JORNADA = {
  empresaId: "e",
  sucursalId: "s",
  fechaDeNegocio: fecha.valor,
} as unknown as JornadaRef;

const ANULACIONES = [
  { tipo: "LINEA", cuentaId: "c-1", lineaId: "l-1", importe: "100.00" },
  { tipo: "LINEA", cuentaId: "c-1", lineaId: "l-2", importe: "50.00" },
  { tipo: "CUENTA", cuentaId: "c-2", lineaId: null, importe: "0.00" },
];

const vacio = () => Promise.resolve([]);
const tx = {
  lecturasDeVentas: {
    cuentasAbiertas: vacio,
    ticketsDeLaJornada: vacio,
    cortesiasDeLaJornada: vacio,
    anulacionesDeLaJornada: () => Promise.resolve(ANULACIONES),
    correccionesDeLaJornada: vacio,
  },
  servicios: { abiertoDeLaSucursal: () => Promise.resolve(null) },
  saldadoDeVentas: { deLosTickets: () => Promise.resolve(new Map()) },
} as unknown as TxDeAporteDeVentas;

describe("control «anulaciones» del cierre", () => {
  it("enlaza la cuenta (una vez cada una) y sigue contando y firmando cada anulación", async () => {
    const r = await aporteDeVentas.controles(tx, JORNADA);
    const control = r.ok ? r.valor.find((c) => c.clave === "ventas.anulaciones") : undefined;
    expect(control?.referencias).toEqual(["ventas.cuenta:c-1", "ventas.cuenta:c-2"]);
    expect(control?.cantidad).toBe(3);
    // La misma huella que se calculaba antes del arreglo: cada anulación con su id propio (el de la línea, o el de la cuenta).
    expect(control?.huellaDelDetalle).toBe(
      huellaDelDetalle([
        { numero: null, id: "l-1", datos: "LINEA:100.00" },
        { numero: null, id: "l-2", datos: "LINEA:50.00" },
        { numero: null, id: "c-2", datos: "CUENTA:0.00" },
      ]),
    );
  });
});
