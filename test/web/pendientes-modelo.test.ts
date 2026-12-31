import { describe, expect, it } from "vitest";
import {
  armarLosPendientes,
  direccionDeLaPaginaDePendientes,
  pedidoDeLosPendientes,
  type PendientesParaMostrar,
} from "../../apps/web/ui/plantillas/facturacion/modelo-de-pendientes";

/** El modelo de vista de «Pendientes de facturar»: qué es, de cuándo, cuánto y el motivo; el cursor viaja por la dirección y se valida de nuevo. */

const T1 = "9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d";
const SUCURSAL = "5c4b3a29-1807-4f6e-9d5c-4b3a29180716";

const PAGINA: PendientesParaMostrar = {
  tickets: [
    {
      ticketId: T1,
      numero: 124,
      fechaNegocio: "2026-11-09",
      total: { moneda: "ARS", monto: "12000.00" },
    },
  ],
  siguiente: { fechaNegocio: "2026-11-09", numero: 124, sucursalId: SUCURSAL },
};

describe("armarLosPendientes", () => {
  it("cada fila lleva el enlace a Emitir desde ese ticket, «Venta N.º», el día y el total", () => {
    const m = armarLosPendientes({}, PAGINA);
    expect(m.filas).toEqual([
      {
        id: T1,
        href: `/facturacion/comprobantes/emitir/venta/${T1}`,
        titulo: "Venta N.º 124",
        detalle: ["09/11/2026"],
        total: "$ 12.000,00",
        motivo: "Lista para facturar",
      },
    ]);
    expect(m.vacio).toBeNull();
    expect(m.siguiente?.texto).toBe("Página siguiente");
  });

  it("solo sale lo aprobado: nada más que esas cinco cosas por fila (ni sucursal, ni cuenta, ni el motivo interno)", () => {
    const fila = armarLosPendientes(
      {},
      {
        ...PAGINA,
        tickets: [
          {
            ...(PAGINA.tickets[0] as (typeof PAGINA.tickets)[number]),
            motivo: "COMPROBANTE_ANULADO",
            sucursalId: SUCURSAL,
          } as never,
        ],
      },
    ).filas[0];
    expect(Object.keys(fila ?? {}).sort()).toEqual([
      "detalle",
      "href",
      "id",
      "motivo",
      "titulo",
      "total",
    ]);
  });

  it("sin tickets: el aviso «No hay ventas pendientes de facturar», sin filas ni página siguiente", () => {
    const m = armarLosPendientes({}, { tickets: [], siguiente: null });
    expect(m).toEqual({
      filas: [],
      rotuloDelMotivo: "Motivo",
      vacio: "No hay ventas pendientes de facturar",
      siguiente: null,
    });
  });

  it("la página que sigue lleva el cursor en la dirección, y el pedido lo vuelve a leer igual", () => {
    const direccion = direccionDeLaPaginaDePendientes({
      fechaNegocio: "2026-11-09",
      numero: 124,
      sucursalId: SUCURSAL,
    });
    expect(direccion).toBe(
      `/facturacion/comprobantes/pendientes?despuesFecha=2026-11-09&despuesNumero=124&despuesSucursal=${SUCURSAL}`,
    );
    const params = Object.fromEntries(new URL(direccion, "https://x.test").searchParams);
    expect(pedidoDeLosPendientes(params)).toEqual({
      despuesDe: { fechaNegocio: "2026-11-09", numero: "124", sucursalId: SUCURSAL },
    });
  });
});

describe("pedidoDeLosPendientes", () => {
  it("sin cursor, o con uno incompleto, es la primera página; nada más del pedido pasa", () => {
    expect(pedidoDeLosPendientes({})).toEqual({});
    expect(pedidoDeLosPendientes({ despuesFecha: "2026-11-09" })).toEqual({});
    expect(pedidoDeLosPendientes({ sucursalId: "otra", limite: "1000", motivo: "x" })).toEqual({});
  });

  it("un valor repetido toma el primero", () => {
    expect(
      pedidoDeLosPendientes({
        despuesFecha: ["2026-11-09", "otro"],
        despuesNumero: ["3", "4"],
        despuesSucursal: [SUCURSAL],
      }),
    ).toEqual({ despuesDe: { fechaNegocio: "2026-11-09", numero: "3", sucursalId: SUCURSAL } });
  });
});

describe("las estadías y las señas", () => {
  const ESTADIA = "1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d";
  const COBRO = "2b3c4d5e-6f7a-4b8c-9d0e-1f2a3b4c5d6e";
  const base = {
    estadiaId: ESTADIA,
    reservaId: null,
    titular: "Ana Pérez",
    habitacion: "101",
    entrada: "2026-12-25",
    salida: "2026-12-27",
    porFacturar: "3000.00",
    sinPasar: [],
    senas: [],
    retenciones: [],
  };
  const armar = (estadia: object) =>
    armarLosPendientes({}, { tickets: [], siguiente: null, estadias: [{ ...base, ...estadia }] });

  it("con todo en la cuenta: lleva a facturar la estadía, con el total del servidor", () => {
    expect(armar({}).filas).toEqual([
      {
        id: ESTADIA,
        href: `/reservas/cuenta/facturar?estadia=${ESTADIA}&reserva=`,
        titulo: "Ana Pérez",
        detalle: ["Habitación 101", "25/12/2026 – 27/12/2026"],
        total: "$ 3.000,00",
        motivo: "Lista para facturar",
      },
    ]);
  });

  it("con noches sin pasar: el texto aprobado y el enlace a la cuenta; sin nada en la cuenta, sin importe", () => {
    const [fila] = armar({
      porFacturar: null,
      sinPasar: [
        { noche: "2026-12-25", productos: ["Alojamiento"] },
        { noche: "2026-12-26", productos: ["Alojamiento", "Desayuno"] },
      ],
    }).filas;
    expect(fila?.href).toBe(`/reservas/cuenta?estadia=${ESTADIA}&reserva=`);
    expect(fila?.total).toBeNull();
    expect(fila?.motivo).toBe(
      "Falta pasar a la cuenta: 25/12 (Alojamiento) y 26/12 (Alojamiento, Desayuno). La factura de la estadía espera esa carga. Pasalas vos, o pedíselo a alguien con el permiso «Pasar las noches a la cuenta».",
    );
  });

  it("cada seña es una fila, con la fecha del cobro y el enlace a facturarla", () => {
    const m = armar({
      porFacturar: null,
      senas: [{ cobroId: COBRO, fecha: "2026-12-20", importe: "500.00" }],
    });
    expect(m.filas).toEqual([
      {
        id: COBRO,
        href: `/facturacion/comprobantes/pendientes/sena?estadia=${ESTADIA}&cobro=${COBRO}`,
        titulo: "Ana Pérez",
        detalle: ["Habitación 101", "20/12/2026"],
        total: "$ 500,00",
        motivo: "Seña sin facturar",
      },
    ]);
    expect(m.vacio).toBeNull();
  });

  it("cada penalidad retenida sin factura es una fila, con la fecha de la retención y el enlace a facturarla", () => {
    const resolucionId = "3c4d5e6f-7a8b-4c9d-8e1f-2a3b4c5d6e7f";
    const m = armar({
      porFacturar: null,
      retenciones: [{ resolucionId, cobroId: COBRO, fecha: "2026-12-22", importe: "200.00" }],
    });
    expect(m.filas).toEqual([
      {
        id: resolucionId,
        href: `/facturacion/comprobantes/pendientes/sena?estadia=${ESTADIA}&cobro=${COBRO}&retencion=${resolucionId}`,
        titulo: "Ana Pérez",
        detalle: ["Habitación 101", "22/12/2026"],
        total: "$ 200,00",
        motivo: "Penalidad retenida sin facturar",
      },
    ]);
    expect(m.vacio).toBeNull();
  });

  it("si las estadías no se pudieron mirar por falta de permiso, no afirma que no hay nada pendiente", () => {
    const m = armarLosPendientes(
      {},
      { tickets: [], siguiente: null, estadias: [], estadiasSinPermiso: true },
    );
    expect(m.filas).toEqual([]);
    expect(m.vacio).toBeNull();
  });

  it("el cursor de las estadías viaja por la dirección y se vuelve a leer igual", () => {
    const cursor = { entrada: "2026-12-25", estadiaId: ESTADIA };
    const m = armarLosPendientes(
      {},
      { tickets: [], siguiente: null, estadias: [], siguienteDeEstadias: cursor },
    );
    const params = Object.fromEntries(
      new URL(m.siguiente?.href ?? "", "https://x.test").searchParams,
    );
    expect(pedidoDeLosPendientes(params)).toEqual({ despuesDeEstadia: cursor });
  });
});
