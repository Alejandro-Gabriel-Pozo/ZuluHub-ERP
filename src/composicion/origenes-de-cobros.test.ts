import { describe, expect, it, vi } from "vitest";
import { REGLAS_DE_EMPRESA } from "../capacidades/permisos/empresa";
import { CATALOGO_DE_MODULOS } from "../capacidades/modulos/catalogo";
import type { ContextoOperativo } from "../contexto/contexto";
import {
  ORIGEN_DE_LA_COBRANZA_A_CUENTA,
  ORIGEN_DEL_CARGO_DE_VENTA,
} from "../modulos/cuenta_corriente/publico";
import { crearLecturaDeOrigenesDeCobros } from "./origenes-de-cobros";

/**
 * De qué ticket es cada cobro, con la transacción simulada: quién puede leerlo, qué se pregunta con la empresa del contexto y cómo se arman los tickets de un cobro a cuenta.
 * Con la base y los roles de verdad: `test/integracion/cuenta-corriente-cobranza-a-cuenta.test.ts`.
 */

const CONTEXTO = { empresaId: "empresa-1", personaId: "persona-1" } as unknown as ContextoOperativo;
const DE_TICKET = "ventas.cobranza_de_ticket";

type Asiento = { id: string; origenTipo?: string; origenId?: string };

function armar(
  cambios: Partial<{
    acciones: readonly string[];
    /** Los asientos de cada cobranza a cuenta, por `ingresoId:orden`. */
    asientos: Record<string, Asiento>;
    pares: Record<string, { saldanteId: string; saldadoId: string }[]>;
    cargos: Record<string, Asiento>;
    porCobranza: { cobranzaId: string; ticketId: string; numero: number }[];
    numeros: ReadonlyMap<string, number>;
  }> = {},
) {
  const modulos = Object.keys(CATALOGO_DE_MODULOS);
  const tx = {
    autorizacion: {
      delActor: vi.fn(() =>
        Promise.resolve({
          rol: "OPERADOR",
          modulosActivados: modulos,
          modulosHabilitados: modulos,
          acciones: cambios.acciones ?? ["cajas.ver", "ventas.ver"],
        }),
      ),
    },
    lecturasDeVentas: {
      ticketsPorCobranzaDelContexto: vi.fn(() => Promise.resolve(cambios.porCobranza ?? [])),
      numerosDeTicketsDelContexto: vi.fn(() => Promise.resolve(cambios.numeros ?? new Map())),
    },
    asientos: {
      porOrigen: vi.fn((_empresa: string, _tipo: string, id: string, orden: number) =>
        Promise.resolve(cambios.asientos?.[`${id}:${String(orden)}`] ?? null),
      ),
      obtener: vi.fn((_empresa: string, id: string) =>
        Promise.resolve(cambios.cargos?.[id] ?? null),
      ),
    },
    imputaciones: {
      paresVigentesDe: vi.fn((_empresa: string, id: string) =>
        Promise.resolve(cambios.pares?.[id] ?? []),
      ),
    },
  };
  const opciones: unknown[] = [];
  const leer = crearLecturaDeOrigenesDeCobros({
    reglas: REGLAS_DE_EMPRESA,
    transacciones: () =>
      ({
        ejecutar: (o: unknown, trabajo: (t: unknown) => unknown) => {
          opciones.push(o);
          return trabajo(tx);
        },
      }) as never,
  });
  return { tx, leer, opciones };
}

const dato = async (r: ReturnType<ReturnType<typeof armar>["leer"]>) => {
  const x = await r;
  if (!x.ok) throw new Error(`se esperaba un dato y vino ${JSON.stringify(x.error)}`);
  return x.valor;
};

describe("permisos", () => {
  it("sin «ver la caja» no lee nada", async () => {
    const { tx, leer } = armar({ acciones: ["ventas.ver"] });
    expect((await leer(CONTEXTO, [{ tipo: DE_TICKET, id: "o1" }])).ok).toBe(false);
    expect(tx.lecturasDeVentas.ticketsPorCobranzaDelContexto).not.toHaveBeenCalled();
    expect(tx.asientos.porOrigen).not.toHaveBeenCalled();
  });

  it.each([
    [["cajas.ver", "ventas.ver"], true],
    [["cajas.ver"], false],
  ])("con %j, ¿puede abrir tickets? %s", async (acciones, puedeVerTickets) => {
    const { leer } = armar({ acciones });
    expect((await dato(leer(CONTEXTO, []))).puedeVerTickets).toBe(puedeVerTickets);
  });

  it("lee en una transacción de solo lectura con el contexto del pedido", async () => {
    const { leer, opciones } = armar();
    await dato(leer(CONTEXTO, []));
    expect(opciones).toEqual([
      { contexto: CONTEXTO, aislamiento: "read committed", soloLectura: true },
    ]);
  });
});

describe("de qué es cada cobro", () => {
  it("el cobro de un ticket trae su número; a ventas se le preguntan solo los cobros de ticket", async () => {
    const { tx, leer } = armar({
      porCobranza: [{ cobranzaId: "o1", ticketId: "t1", numero: 7 }],
    });
    const r = await dato(
      leer(CONTEXTO, [
        { tipo: DE_TICKET, id: "o1" },
        { tipo: "caja.otra_cosa", id: "o2" },
      ]),
    );
    expect(tx.lecturasDeVentas.ticketsPorCobranzaDelContexto).toHaveBeenCalledWith(["o1"]);
    expect(tx.asientos.porOrigen).not.toHaveBeenCalled();
    expect([...r.porOrigen]).toEqual([
      ["o1", { aCuenta: false, tickets: [{ id: "t1", numero: 7 }] }],
    ]);
  });

  it("un cobro a cuenta trae TODOS los tickets a los que se aplicó (la cobranza y el excedente), sin repetir y por número", async () => {
    const { tx, leer } = armar({
      asientos: { "i1:1": { id: "a1" }, "i1:2": { id: "a2" } },
      pares: {
        a1: [
          { saldanteId: "a1", saldadoId: "c9" },
          { saldanteId: "a1", saldadoId: "c2" },
          // Lo que salda a la cobranza (y no al revés) no es un ticket suyo.
          { saldanteId: "otro", saldadoId: "c-ajeno" },
        ],
        a2: [
          { saldanteId: "a2", saldadoId: "c2" },
          { saldanteId: "a2", saldadoId: "c-manual" },
          { saldanteId: "a2", saldadoId: "c-perdido" },
        ],
      },
      cargos: {
        c9: { id: "c9", origenTipo: ORIGEN_DEL_CARGO_DE_VENTA, origenId: "t9" },
        c2: { id: "c2", origenTipo: ORIGEN_DEL_CARGO_DE_VENTA, origenId: "t2" },
        "c-manual": { id: "c-manual", origenTipo: "otra.cosa", origenId: "x" },
      },
      numeros: new Map([
        ["t9", 9],
        ["t2", 2],
      ]),
    });
    const r = await dato(leer(CONTEXTO, [{ tipo: ORIGEN_DE_LA_COBRANZA_A_CUENTA, id: "i1" }]));
    expect(tx.asientos.porOrigen.mock.calls).toEqual([
      ["empresa-1", ORIGEN_DE_LA_COBRANZA_A_CUENTA, "i1", 1],
      ["empresa-1", ORIGEN_DE_LA_COBRANZA_A_CUENTA, "i1", 2],
    ]);
    expect(tx.lecturasDeVentas.numerosDeTicketsDelContexto).toHaveBeenCalledWith(["t9", "t2"]);
    expect(r.porOrigen.get("i1")).toEqual({
      aCuenta: true,
      tickets: [
        { id: "t2", numero: 2 },
        { id: "t9", numero: 9 },
      ],
    });
  });

  it("un cobro a cuenta sin aplicar es a cuenta y sin tickets; solo con excedente también cuenta", async () => {
    const { leer } = armar({ asientos: { "i1:2": { id: "a2" } } });
    const r = await dato(leer(CONTEXTO, [{ tipo: ORIGEN_DE_LA_COBRANZA_A_CUENTA, id: "i1" }]));
    expect(r.porOrigen.get("i1")).toEqual({ aCuenta: true, tickets: [] });
  });

  it("un ingreso sin asientos no es un cobro a cuenta; dos cobros del mismo ingreso se leen una vez", async () => {
    const { tx, leer } = armar();
    const origen = { tipo: ORIGEN_DE_LA_COBRANZA_A_CUENTA, id: "i1" };
    const r = await dato(leer(CONTEXTO, [origen, origen]));
    expect(r.porOrigen.size).toBe(0);
    expect(tx.asientos.porOrigen).toHaveBeenCalledTimes(2);
    expect(tx.lecturasDeVentas.numerosDeTicketsDelContexto).not.toHaveBeenCalled();
  });
});
