import { describe, expect, it, vi } from "vitest";
import { REGLAS_DE_EMPRESA } from "../capacidades/permisos/empresa";
import { CATALOGO_DE_MODULOS } from "../capacidades/modulos/catalogo";
import type { ContextoOperativo } from "../contexto/contexto";
import {
  ORIGEN_DE_LA_COBRANZA_A_CUENTA,
  ORIGEN_DEL_CARGO_DE_COMPROBANTE_CARGADO,
  ORIGEN_DEL_CARGO_DE_FACTURA,
  ORIGEN_DEL_CARGO_DE_VENTA,
} from "../modulos/cuenta_corriente/publico";
import { documentosReferidos } from "./documentos-referidos";
import { crearReferenciasDeLaCuenta } from "./referencias-de-la-cuenta";
import type { MovimientoAReferir } from "../modulos/cuenta_corriente/publico";
import { importeDesdeTexto } from "../primitivas/dinero/importe";
import { ARS } from "../primitivas/dinero/moneda";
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
      ["o1", { aCuenta: false, tickets: [{ id: "t1", numero: 7 }], facturas: [] }],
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
      facturas: [],
    });
  });

  it("un cobro a cuenta sin aplicar es a cuenta y sin tickets; solo con excedente también cuenta", async () => {
    const { leer } = armar({ asientos: { "i1:2": { id: "a2" } } });
    const r = await dato(leer(CONTEXTO, [{ tipo: ORIGEN_DE_LA_COBRANZA_A_CUENTA, id: "i1" }]));
    expect(r.porOrigen.get("i1")).toEqual({ aCuenta: true, tickets: [], facturas: [] });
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

const FACTURA = "0b9f6a1e-2c3d-4e5f-8a7b-9c0d1e2f3a4b";
const CARGADA = "1c0a7b2f-3d4e-4f60-9b8c-0d1e2f3a4b5c";
const SUCURSAL = "2d1b8c30-4e5f-4071-8c9d-1e2f3a4b5c6d";

/** Las piezas que usa `documentosReferidos`, simuladas: qué permisos tiene la persona y en qué sucursales opera. */
function piezas(acciones: readonly string[], alcance: "TODAS" | readonly string[] = "TODAS") {
  const modulos = Object.keys(CATALOGO_DE_MODULOS);
  return {
    autorizacion: {
      delActor: () =>
        Promise.resolve({
          rol: "GERENTE",
          modulosActivados: modulos,
          modulosHabilitados: modulos,
          acciones,
        }),
      sucursalesDelActor: () => Promise.resolve(alcance),
    },
    comprobantes: {
      obtener: (_empresa: string, id: string) =>
        Promise.resolve(
          id === FACTURA
            ? { tipo: "FACTURA_B", numero: 12n, emisor: { puntoDeVentaNumero: 1 } }
            : null,
        ),
    },
    lecturas: { sucursalDelComprobante: () => Promise.resolve(SUCURSAL) },
    numerosDeComprobantesCargados: {
      numerosDe: () =>
        Promise.resolve([
          { id: CARGADA, tipo: "FACTURA_A", puntoDeVenta: 3, numero: 7, sucursalId: SUCURSAL },
        ]),
    },
    ticketsParaCuentas: {
      paraMostrar: () => Promise.resolve([{ ticketId: "t1", numero: 7, sucursalId: SUCURSAL }]),
    },
  } as never;
}

const ORIGENES = [
  { origenTipo: ORIGEN_DEL_CARGO_DE_FACTURA, origenId: FACTURA },
  { origenTipo: ORIGEN_DEL_CARGO_DE_COMPROBANTE_CARGADO, origenId: CARGADA },
  { origenTipo: ORIGEN_DEL_CARGO_DE_VENTA, origenId: "t1" },
  { origenTipo: "saldo.inicial", origenId: "x" },
];
const referir = async (acciones: readonly string[], alcance?: "TODAS" | readonly string[]) => [
  ...(
    await documentosReferidos(piezas(acciones, alcance), REGLAS_DE_EMPRESA, CONTEXTO, ORIGENES)
  ).values(),
];
const TODOS = ["comprobantes.ver", "ventas_cargadas.ver", "ventas.ver"];

describe("el documento de un cargo y si se puede ir a él", () => {
  it("con el permiso de cada destino: número impreso y enlace; lo que no es un documento no figura", async () => {
    expect(await referir(TODOS)).toEqual([
      {
        destino: "FACTURA",
        id: FACTURA,
        tipo: "FACTURA_B",
        numero: "00001-00000012",
        enlace: true,
      },
      {
        destino: "FACTURA_CARGADA",
        id: CARGADA,
        tipo: "FACTURA_A",
        numero: "00003-00000007",
        enlace: true,
      },
      { destino: "TICKET", id: "t1", tipo: null, numero: "7", enlace: true },
    ]);
  });

  it("sin permiso se ve la referencia y no se enlaza", async () => {
    expect((await referir([])).map((r) => r.enlace)).toEqual([false, false, false]);
  });

  it("con todos los permisos pero en otra sucursal: ni la factura, ni el comprobante cargado, ni el ticket se enlazan", async () => {
    const vistos = await referir(TODOS, ["3e2c9d41-5f60-4182-9dae-2f3a4b5c6d7e"]);
    expect(vistos.map((r) => [r.destino, r.numero !== null, r.enlace])).toEqual([
      ["FACTURA", true, false],
      ["FACTURA_CARGADA", true, false],
      ["TICKET", true, false],
    ]);
  });
});

describe("un cobro a cuenta que pagó facturas", () => {
  it("las nombra, además de los tickets", async () => {
    const { tx, leer } = armar({
      acciones: ["cajas.ver"],
      asientos: { "i1:1": { id: "a1" } },
      pares: { a1: [{ saldanteId: "a1", saldadoId: "c1" }] },
      cargos: { c1: { id: "c1", origenTipo: ORIGEN_DEL_CARGO_DE_FACTURA, origenId: FACTURA } },
    });
    Object.assign(tx, {
      comprobantes: {
        obtener: () =>
          Promise.resolve({ tipo: "FACTURA_B", numero: 12n, emisor: { puntoDeVentaNumero: 1 } }),
      },
    });
    const r = await dato(leer(CONTEXTO, [{ tipo: ORIGEN_DE_LA_COBRANZA_A_CUENTA, id: "i1" }]));
    expect(r.porOrigen.get("i1")?.facturas).toEqual([
      {
        destino: "FACTURA",
        id: FACTURA,
        tipo: "FACTURA_B",
        numero: "00001-00000012",
        enlace: false,
      },
    ]);
  });
});

/**
 * La suma de «Cubre» más «Quedó a favor» tiene que dar el importe de la fila de la cuenta, sea cual sea el cargo: previene que un cargo sin comprobante ni ticket (saldo inicial, ajuste, otro)
 * haga desaparecer plata de la lista. Va acá, junto al resolutor de documentos que comparten: un archivo de prueba más empujaba una primitiva fiscal sobre el umbral de alcance.
 */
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
          // La base los entrega en otro orden: la lista sale del más antiguo al más nuevo.
          cargosDe: () => Promise.resolve(new Map([["pago", Object.keys(cargos).reverse()]])),
        },
        asientos: {
          obtener: (_e: string, id: string) =>
            Promise.resolve({
              ...cargos[id],
              id,
              origenId: `origen-${id}`,
              venceEl: null,
              registradoEn: new Date(id === "ticket" ? "2026-12-01" : "2026-12-02"),
            }),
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
