import { describe, expect, it } from "vitest";
import { REGLAS_DE_EMPRESA } from "../capacidades/permisos/empresa";
import { CATALOGO_DE_MODULOS } from "../capacidades/modulos/catalogo";
import type { ContextoOperativo } from "../contexto/contexto";
import type { MovimientoAReferir } from "../modulos/cuenta_corriente/publico";
import { importeDesdeTexto } from "../primitivas/dinero/importe";
import { ARS } from "../primitivas/dinero/moneda";
import { crearReferenciasDeLaCuenta } from "./referencias-de-la-cuenta";

/**
 * La suma de «Cubre» más «Quedó a favor» tiene que dar el importe de la fila, sea cual sea el cargo: previene que un cargo sin comprobante ni ticket (saldo inicial, ajuste, otro) haga
 * desaparecer plata de la lista. Con la transacción simulada; con base real: `test/integracion/cuenta-corriente-referencias-casos.ts`.
 */
const CONTEXTO = { empresaId: "empresa-1", personaId: "persona-1" } as unknown as ContextoOperativo;

describe("lo que cubrió un cobro cierra con su importe", () => {
  it.each([["SALDO_INICIAL"], ["AJUSTE"], ["CLASE_QUE_NADIE_PREVIO"]])(
    "con un cargo de clase %s, que no tiene documento",
    async (clase) => {
      const modulos = Object.keys(CATALOGO_DE_MODULOS);
      const cargos: Record<string, { clase: string; origenTipo: string; importe: string }> = {
        ticket: { clase: "VENTA", origenTipo: "ventas.ticket", importe: "1000.00" },
        suelto: { clase, origenTipo: "otro.origen", importe: "700.00" },
      };
      const tx = {
        autorizacion: {
          delActor: () =>
            Promise.resolve({
              rol: "GERENTE",
              modulosActivados: modulos,
              modulosHabilitados: modulos,
              acciones: ["ventas.ver"],
            }),
          sucursalesDelActor: () => Promise.resolve("TODAS"),
        },
        cargosDeSaldantes: {
          cargosDe: () => Promise.resolve(new Map([["pago", Object.keys(cargos)]])),
        },
        asientos: {
          obtener: (_e: string, id: string) =>
            Promise.resolve({ ...cargos[id], origenId: `origen-${id}` }),
        },
        historialDeCargos: {
          delCargo: (_e: string, id: string) =>
            Promise.resolve([
              {
                asientoId: "pago",
                importe: importeDesdeTexto(ARS, cargos[id]?.importe ?? "0.00"),
                vigente: true,
              },
            ]),
        },
        ticketsParaCuentas: {
          paraMostrar: () =>
            Promise.resolve([
              {
                ticketId: "origen-ticket",
                numero: 7,
                sucursalId: "2d1b8c30-4e5f-4071-8c9d-1e2f3a4b5c6d",
              },
            ]),
        },
        comprobantes: {},
        numerosDeComprobantesCargados: {},
        lecturas: {},
      };
      const pago: MovimientoAReferir = {
        asientoId: "pago",
        tipo: "SALDO_A_FAVOR",
        naturaleza: "ORIGINAL",
        origenTipo: "caja.movimiento_de_dinero",
        origenId: "i1",
        anulaA: null,
        importe: { moneda: "ARS", monto: "-9000.00" },
      };
      const r = (await crearReferenciasDeLaCuenta(REGLAS_DE_EMPRESA)(tx, CONTEXTO, [pago])).get(
        "pago",
      );
      expect(r?.cubre.map((c) => [c.documento.destino, c.importe.monto])).toEqual([
        ["TICKET", "1000.00"],
        ["SIN_DOCUMENTO", "700.00"],
      ]);
      expect(r?.quedaAFavor).toEqual({ moneda: "ARS", monto: "7300.00" });
    },
  );
});
