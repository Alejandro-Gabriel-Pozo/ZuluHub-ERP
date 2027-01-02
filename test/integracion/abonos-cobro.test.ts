import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { crearCuotasDeAbonoDeVentas } from "../../src/composicion/cuotas-de-abono-de-ventas";
import { CATALOGO_DE_MODULOS } from "../../src/capacidades/modulos/catalogo";
import type { ReglasDeEmpresa } from "../../src/capacidades/permisos/empresa";
import {
  crearCasosDeUsoDeAbonos,
  crearCobroDeAbonos,
  crearRepositoriosDeAbonos,
} from "../../src/modulos/abonos/publico";
import { crearRepositoriosDeClientes } from "../../src/modulos/clientes/publico";
import { crearCasosDeUsoDeVentas } from "../../src/modulos/ventas/publico";
import { crearCliente } from "./presupuestos-apoyo";
import { personaConRolPropio } from "./roles-propios-apoyo";
import {
  montarVentas,
  nuevaClave,
  nuevoId,
  valorDe,
  type EscenarioDeVentas,
  type MundoDeVentas,
} from "./ventas-apoyo";

/**
 * Cobrar una cuota de abono en la caja, con la venta, la caja y la base reales. Previene: cobrar dos veces la misma cuota (doble toque, dos cajas, un reintento viejo), cobrar otro importe que
 * el congelado, que anular el ticket deje la cuota como cobrada y que se cobre sin permiso, con el módulo apagado o después de la baja.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 120_000 });

const error = (r: Readonly<{ ok: boolean }> & { error?: unknown }) => (r.ok ? null : r.error);

describe.skipIf(base === null)("abonos: cobrar una cuota", () => {
  let m: MundoDeVentas;
  let reglas: ReglasDeEmpresa;
  let cobro: ReturnType<typeof crearCobroDeAbonos>;
  let abonos: ReturnType<typeof crearCasosDeUsoDeAbonos>;
  let ventas: ReturnType<typeof crearCasosDeUsoDeVentas>;

  beforeAll(async () => {
    if (base === null) return;
    m = await montarVentas(base, {
      ajustarTx: (tx) => ({
        ...tx,
        ...crearRepositoriosDeAbonos(tx.db),
        partes: crearRepositoriosDeClientes(tx.db).partes,
        autorizacion: {
          ...tx.autorizacion,
          delActor: async (contexto) => {
            const datos = await tx.autorizacion.delActor(contexto);
            if (datos.rol === null) return datos;
            return {
              ...datos,
              modulosActivados: [...datos.modulosActivados, "abonos", "clientes"],
              modulosHabilitados: [...datos.modulosHabilitados, "abonos", "clientes"],
            };
          },
        },
      }),
    });
    reglas = {
      ...m.reglas,
      catalogo: {
        ...m.reglas.catalogo,
        clientes: { ...CATALOGO_DE_MODULOS.clientes, estado: "disponible" },
        abonos: { ...CATALOGO_DE_MODULOS.abonos, estado: "disponible" },
      },
    };
    const transacciones = m.entorno as never;
    cobro = crearCobroDeAbonos({ transacciones, reglas });
    abonos = crearCasosDeUsoDeAbonos({ transacciones, reglas });
    ventas = crearCasosDeUsoDeVentas({
      transacciones,
      reglas,
      cuotasDeAbono: crearCuotasDeAbonoDeVentas(),
    });
  });
  afterAll(async () => {
    await m.cerrar();
  });

  /** Un escenario con caja abierta, un abono y su cuota de noviembre a $500 generada. */
  const conCuota = async (desde = "2026-11", mes = "2026-11") => {
    const e = await m.escenario();
    const persona = e.gerente.personaId as string;
    const parteId = await crearCliente(m.dueno, {
      empresa: e.empresa as never,
      persona: persona as never,
    });
    const plan = await m.productoVendible(e.empresa, "500");
    const abonoId = randomUUID();
    valorDe(
      await abonos.darDeAltaAbono(e.gerente, {
        id: abonoId,
        sucursalId: e.sucursal,
        parteId,
        productoId: plan,
        desdeMes: desde,
      }),
    );
    valorDe(await abonos.generarCuotasDelMes(e.gerente, { sucursalId: e.sucursal, mes }));
    const cuotaId = (
      await m.filas<{ id: string }>("select id from cuota_de_abono where abono_id = $1", [abonoId])
    )[0]?.id as string;
    const caja = await m.cajaAbierta(e);
    return { e, abonoId, plan, cuotaId, caja };
  };
  type Caso = Awaited<ReturnType<typeof conCuota>>;

  const pedido = (c: Caso, intento = 0, caja = c.caja, monto = "500.00") => ({
    cuotaId: c.cuotaId,
    intento,
    cajaId: caja.cajaId,
    cobros: [
      {
        medioDePagoId: caja.medios["EFECTIVO"] as string,
        cuentaDeCobroId: null,
        importe: { moneda: "ARS", monto },
      },
    ],
  });
  /** Cuántas ventas, cobros de caja y cobros de cuota vigentes hay en la empresa. */
  const hecho = async (e: EscenarioDeVentas) => ({
    tickets: await m.contar("select count(*) as n from ticket where empresa_id = $1", [e.empresa]),
    cobranzas: await m.contar(
      "select count(*) as n from cobranza_de_ticket where empresa_id = $1",
      [e.empresa],
    ),
    deCuota: await m.contar(
      "select count(*) as n from cobro_de_cuota where empresa_id = $1 and anulado_en is null",
      [e.empresa],
    ),
  });
  const anular = async (c: Caso, e: EscenarioDeVentas, ticketId: string) => {
    const [t] = await m.filas<{ ejemplar: string }>(
      "select id as ejemplar from ticket_ejemplar where ticket_id = $1 order by numero_de_ejemplar desc limit 1",
      [ticketId],
    );
    return ventas.anularTicket(e.gerente, {
      claveIdempotencia: nuevaClave(),
      ticketId,
      ejemplarBaseId: t?.ejemplar as string,
      ejemplarNuevoId: nuevoId(),
      motivo: "Cobro equivocado",
      sucursalDeTrabajo: e.sucursal,
      cajaId: c.caja.cajaId,
    });
  };

  it("cobrar dos veces la misma cuota (doble toque) deja una sola venta, un solo cobro y un solo movimiento de caja", async () => {
    const c = await conCuota();
    const dos = await Promise.all([
      cobro.cobrarCuota(c.e.operador, pedido(c)),
      cobro.cobrarCuota(c.e.operador, pedido(c)),
    ]);
    expect(dos.map(error)).toEqual([null, null]);
    const repetido = valorDe(await cobro.cobrarCuota(c.e.operador, pedido(c)));
    expect(repetido.yaExistia).toBe(true);
    expect(repetido.total).toEqual({ moneda: "ARS", monto: "500.00" });
    expect(await hecho(c.e)).toEqual({ tickets: 1, cobranzas: 1, deCuota: 1 });
    expect(await m.auditoria(c.e.empresa, "CUOTA_COBRADA")).toHaveLength(1);
  });

  it("dos cajas cobran la misma cuota a la vez: una sola venta y la otra se entera", async () => {
    const c = await conCuota();
    const otra = await m.cajaAbierta(c.e);
    const dos = await Promise.all([
      cobro.cobrarCuota(c.e.gerente, pedido(c)),
      cobro.cobrarCuota(c.e.gerente, pedido(c, 0, otra)),
    ]);
    expect(dos.map(error).sort()).toEqual(["CUOTA_YA_COBRADA", null]);
    expect(await hecho(c.e)).toEqual({ tickets: 1, cobranzas: 1, deCuota: 1 });
  });

  it("cobra el importe congelado aunque el precio cambie, e ignora un precio mandado en el pedido", async () => {
    const c = await conCuota();
    await m.precio({
      empresa: c.e.empresa,
      producto: c.plan,
      precio: "900",
      desde: "2026-06-01T00:00:00Z",
    });
    const conPrecio = { ...pedido(c), precio: "1.00", importe: "1.00", precioAbierto: "1.00" };
    const venta = valorDe(await cobro.cobrarCuota(c.e.gerente, conPrecio));
    expect(venta.total.monto).toBe("500.00");
    const lineas = await m.filas<{ precio: string; origen: string }>(
      "select precio_unitario::numeric(18,2)::text as precio, origen_del_precio as origen from linea_cuenta where empresa_id = $1",
      [c.e.empresa],
    );
    expect(lineas).toEqual([{ precio: "500.00", origen: "ABIERTO" }]);
  });

  it("anular el ticket libera la cuota con su rastro; un reintento viejo no cobra y el siguiente intento sí", async () => {
    const c = await conCuota();
    const primera = valorDe(await cobro.cobrarCuota(c.e.gerente, pedido(c)));
    valorDe(await anular(c, c.e, primera.ticketId));
    expect(await hecho(c.e)).toMatchObject({ deCuota: 0 });
    const [rastro] = await m.auditoria(c.e.empresa, "CUOTA_LIBERADA");
    expect(rastro?.["antes"]).toMatchObject({ cobrada: true, ticketId: primera.ticketId });
    expect(rastro?.["despues"]).toMatchObject({ cobrada: false });
    expect(error(await cobro.cobrarCuota(c.e.gerente, pedido(c)))).toBe("COBRO_ANULADO");
    expect(await hecho(c.e)).toMatchObject({ tickets: 1, deCuota: 0 });
    const segunda = valorDe(await cobro.cobrarCuota(c.e.gerente, pedido(c, 1)));
    expect(segunda.ticketId).not.toBe(primera.ticketId);
    expect(await hecho(c.e)).toMatchObject({ tickets: 2, deCuota: 1 });
  });

  it("sin el importe justo, con el módulo apagado o desde otra empresa no se cobra nada", async () => {
    const c = await conCuota();
    expect(
      error(await cobro.cobrarCuota(c.e.gerente, pedido(c, 0, c.caja, "499.00"))),
    ).not.toBeNull();
    const cerrado = crearCobroDeAbonos({
      transacciones: m.entorno as never,
      reglas: { ...reglas, catalogo: { ...reglas.catalogo, abonos: CATALOGO_DE_MODULOS.abonos } },
    });
    expect(error(await cerrado.cobrarCuota(c.e.gerente, pedido(c)))).toBe("MODULO_EN_DESARROLLO");
    const otra = await m.escenario();
    expect(error(await cobro.cobrarCuota(otra.gerente, pedido(c)))).toBe("CUOTA_NO_ENCONTRADA");
    expect(await hecho(c.e)).toEqual({ tickets: 0, cobranzas: 0, deCuota: 0 });
  });

  it("sin el puerto de abonos no se puede anular el ticket de una cuota: error de negocio y todo queda como estaba", async () => {
    const c = await conCuota();
    const venta = valorDe(await cobro.cobrarCuota(c.e.gerente, pedido(c)));
    const sinPuerto = crearCasosDeUsoDeVentas({ transacciones: m.entorno as never, reglas });
    const conPuerto = ventas;
    ventas = sinPuerto;
    try {
      expect(error(await anular(c, c.e, venta.ticketId))).toBe("TICKET_CON_CUOTA_DE_ABONO");
    } finally {
      ventas = conPuerto;
    }
    expect(await hecho(c.e)).toEqual({ tickets: 1, cobranzas: 1, deCuota: 1 });
  });

  it("quien ve los abonos pero no puede cobrar tickets no cobra una cuota", async () => {
    const c = await conCuota();
    const sinCobrar = await personaConRolPropio(m.dueno, {
      empresa: c.e.empresa,
      sucursal: c.e.sucursal,
      acciones: ["abonos.ver", "cuentas.abrir", "cuentas.agregar_linea", "cuentas.cerrar"],
      ahora: c.e.gerente.ahora,
    });
    expect(error(await cobro.cobrarCuota(sinCobrar, pedido(c)))).toBe("SIN_PERMISO");
    expect(await hecho(c.e)).toEqual({ tickets: 0, cobranzas: 0, deCuota: 0 });
  });

  it("una cuota de un mes que quedó fuera por la baja no se cobra", async () => {
    const c = await conCuota("2026-11", "2026-12");
    valorDe(await abonos.darDeBajaAbono(c.e.gerente, { abonoId: c.abonoId, versionEsperada: 1 }));
    expect(error(await cobro.cobrarCuota(c.e.gerente, pedido(c)))).toBe("CUOTA_NO_SE_COBRA");
    expect(await hecho(c.e)).toEqual({ tickets: 0, cobranzas: 0, deCuota: 0 });
  });
});
