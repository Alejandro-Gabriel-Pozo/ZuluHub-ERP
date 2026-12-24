import { describe, expect, it } from "vitest";
import type { AlcanceDeSucursales } from "../../src/capacidades/permisos/alcance";
import { REGLAS_DE_EMPRESA } from "../../src/capacidades/permisos/empresa";
import type { ContextoOperativo } from "../../src/contexto/contexto";
import type { DependenciasDeConsultasDeVentas } from "../../src/modulos/ventas/consultas/contrato";
import { crearTicketACobrar } from "../../src/modulos/ventas/consultas/ticket-a-cobrar";
import { sucursalId } from "../../src/primitivas/identificadores/marca";

/**
 * Contrato del alcance de «ticket a cobrar»: la sucursal sale del ticket, no del pedido. Un ticket de una sucursal fuera del alcance (o con el alcance vacío) se rechaza sin leer nada más
 * de él (ni su cuenta ni su cliente), y todo se busca con la empresa del contexto. Previene: cobrar, o ver el total y el cliente, de un ticket de otra sucursal sabiendo su identificador.
 */
const A = sucursalId("00000000-0000-4000-8000-0000000000a1");
const B = sucursalId("00000000-0000-4000-8000-0000000000a2");
const EMPRESA = "00000000-0000-4000-8000-0000000000e1";
const TICKET = "00000000-0000-4000-8000-0000000000c1";
const CONTEXTO = {
  empresaId: EMPRESA,
  personaId: "00000000-0000-4000-8000-0000000000b1",
  ahora: new Date("2026-12-24T15:00:00Z"),
} as unknown as ContextoOperativo;

function armar(alcance: AlcanceDeSucursales) {
  const llamadas: { metodo: string; args: readonly unknown[] }[] = [];
  const anotar =
    (metodo: string, devuelve: unknown) =>
    (...args: unknown[]) => {
      llamadas.push({ metodo, args });
      return Promise.resolve(devuelve);
    };
  const ficha = {
    ticket: {
      id: TICKET,
      numero: 7,
      sucursalId: B,
      estado: "EMITIDO",
      cargadoAParteId: "00000000-0000-4000-8000-0000000000f1",
      cuentaId: "00000000-0000-4000-8000-0000000000d1",
      ejemplarVigente: 1,
      fechaNegocio: "2026-12-24",
    },
    ejemplares: [{ id: "ej-1", numeroDeEjemplar: 1, total: "100.00" }],
  };
  const tx = {
    autorizacion: {
      delActor: () =>
        Promise.resolve({
          rol: "GERENTE",
          modulosActivados: ["ventas"],
          modulosHabilitados: ["ventas"],
        }),
      sucursalesDelActor: () => Promise.resolve(alcance),
    },
    empresas: { obtener: () => Promise.resolve({ tenantId: "t1", estado: "ACTIVE" }) },
    tenants: { obtener: () => Promise.resolve({ estado: "ACTIVE" }) },
    derechos: {
      deLaEmpresa: () => Promise.resolve({ empresaId: EMPRESA, perillas: new Map() }),
    },
    lecturasDeVentas: { fichaDeTicket: anotar("fichaDeTicket", ficha) },
    cuentas: { obtener: anotar("cuenta", { ancla: null }) },
    partes: { obtenerVarias: anotar("partes", []) },
  };
  const consulta = crearTicketACobrar({
    reglas: REGLAS_DE_EMPRESA,
    transacciones: {
      ejecutar: (_opciones: unknown, trabajo: (t: unknown) => unknown) => trabajo(tx),
    },
  } as unknown as DependenciasDeConsultasDeVentas);
  return { pedir: () => consulta.ticketACobrar(CONTEXTO, { ticketId: TICKET }), llamadas };
}

describe("ticketACobrar: la sucursal es la del ticket", () => {
  it.each([
    ["una lista que no la tiene", [A]],
    ["una lista vacía", []],
  ] as const)("fuera del alcance (%s) se rechaza y no se lee nada más", async (_caso, alcance) => {
    const c = armar(alcance);
    expect(await c.pedir()).toEqual({ ok: false, error: "SUCURSAL_FUERA_DE_ALCANCE" });
    expect(c.llamadas.map((l) => l.metodo)).toEqual(["fichaDeTicket"]);
    expect(c.llamadas[0]?.args).toEqual([EMPRESA, TICKET]);
  });
});
