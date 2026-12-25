import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import type { ContextoOperativo } from "../../src/contexto/contexto";
import { ayudantesDeHabitaciones } from "./consumos-apoyo";
import { crearBaseAparte } from "./entorno";
import { conAppDe } from "./fiscal-apoyo";
import { fallo } from "./reservas-estadia-cliente-apoyo";
import { montarSalon, type MundoDeSalon } from "./salon-apoyo";
import {
  REGLAS_DE_PRUEBA_CON_CUENTA_CORRIENTE,
  nuevaClave,
  nuevoId,
  valorDe,
  type EscenarioDeVentas,
} from "./ventas-apoyo";
import { crearCasosDeUsoDeVentas } from "../../src/modulos/ventas/publico";
import { crearCuentaDeEstadiaDeVentas } from "../../src/composicion/cuenta-de-estadia-de-ventas";

/**
 * Consumos a la habitación (DEC-RES-101 a 104) con casos de uso reales, base real y el rol de la aplicación. Previene: un consumo cargado dos veces, cargado después de la salida o sin su
 * cargo en la cuenta, cobrado además en la caja del bar, o visto desde otra empresa o sucursal.
 */

const base = inject("baseDePruebas");
const MIGRACION = new URL("../../migraciones/0254_consumos_a_la_habitacion.sql", import.meta.url);
const REVERSION = new URL(
  "../../migraciones/reversiones/0254_revertir_consumos_a_la_habitacion.sql",
  import.meta.url,
);
vi.setConfig({ testTimeout: 180_000 });

const monto = (v: string) => ({ moneda: "ARS", monto: v });
const error = (r: Readonly<{ ok: boolean; error?: unknown }>) => (r.ok ? null : r.error);

describe.skipIf(base === null)("consumos a la habitación", () => {
  let m: MundoDeSalon;
  let e: EscenarioDeVentas;
  let otra: EscenarioDeVentas;
  let h: ReturnType<typeof ayudantesDeHabitaciones>;
  let proximaMesa = 0;

  beforeAll(async () => {
    if (base === null) return;
    m = await montarSalon(base, { conexiones: 16, cuentaCorriente: true, habitaciones: true });
    h = ayudantesDeHabitaciones(m);
    e = await m.escenario();
    otra = await m.escenario();
  });
  afterAll(async () => {
    if (base !== null) await m.cerrar();
  });

  const estadiaEnCasa = (opciones: Parameters<typeof h.estadia>[2] = {}) =>
    h.estadia(e.gerente, e.sucursal, opciones);
  const pedido = (estadiaId: string, de: EscenarioDeVentas = e) => ({
    cuentaId: nuevoId(),
    ejemplarId: nuevoId(),
    sucursalId: de.sucursal,
    lineas: [{ lineaId: nuevoId(), productoId: de.producto, opcionIds: [], cantidad: "1" }],
    totalEsperado: monto("1000.00"),
    estadiaId,
  });
  const vender = (p: ReturnType<typeof pedido>, contexto: ContextoOperativo = e.gerente) =>
    m.casos.venderALaHabitacion(contexto, p);
  const salir = (estadiaId: string) => h.casos.registrarSalida(e.gerente, { estadiaId });
  const anular = (venta: { ticketId: string; ejemplarId: string }) =>
    m.casos.anularTicket(e.gerente, {
      ticketId: venta.ticketId,
      ejemplarBaseId: venta.ejemplarId,
      ejemplarNuevoId: nuevoId(),
      motivo: "Cargado a otra mesa",
      claveIdempotencia: nuevaClave(),
      sucursalDeTrabajo: e.sucursal,
    });
  const ticketsDe = (estadiaId: string) =>
    m.contar("select count(*) as n from ticket where cargado_a_estadia_id = $1", [estadiaId]);
  const nada = { cuentas: 0, cargos: 0, saldo: "0.00" };

  it("C1: repetir venderALaHabitacion con la misma cuenta deja una venta, un ticket y un cargo, y devuelve yaEstabaCerrada", async () => {
    const estadia = await estadiaEnCasa();
    const p = pedido(estadia);
    const primera = valorDe(await vender(p));
    expect(primera).toMatchObject({ yaEstabaCerrada: false, total: monto("1000.00") });
    expect(valorDe(await vender(p))).toMatchObject({
      yaEstabaCerrada: true,
      ticketId: primera.ticketId,
    });
    expect(error(await vender({ ...p, estadiaId: await estadiaEnCasa() }))).toBe(
      "CLAVE_REUTILIZADA",
    );
    expect(await ticketsDe(estadia)).toBe(1);
    expect(await h.cuentaDe(estadia)).toEqual({ cuentas: 1, cargos: 1, saldo: "1000.00" });
    const [t] = await m.filas(
      "select estado, sesion_de_caja_id, total::text from ticket where id = $1",
      [primera.ticketId],
    );
    expect(t).toEqual({ estado: "EMITIDO", sesion_de_caja_id: null, total: "1000.00" });
    expect(
      await m.contar(
        "select count(*) as n from auditoria_empresa where accion = 'CONSUMO_CARGADO_A_LA_HABITACION' and empresa_id = $1 and despues->>'ticketId' = $2",
        [e.empresa, primera.ticketId],
      ),
    ).toBe(1);
  });

  it("el mismo pedido enviado dos veces A LA VEZ deja un solo ticket y un solo cargo", async () => {
    const estadia = await estadiaEnCasa();
    const p = pedido(estadia);
    const [a, b] = await Promise.all([vender(p), vender(p)]);
    expect(valorDe(a).ticketId).toBe(valorDe(b).ticketId);
    expect(await h.cuentaDe(estadia)).toEqual({ cuentas: 1, cargos: 1, saldo: "1000.00" });
  });

  it("dos consumos distintos a la vez entran los dos, en una sola cuenta", async () => {
    const estadia = await estadiaEnCasa();
    const [a, b] = await Promise.all([vender(pedido(estadia)), vender(pedido(estadia))]);
    valorDe(a);
    valorDe(b);
    expect(await h.cuentaDe(estadia)).toEqual({ cuentas: 1, cargos: 2, saldo: "2000.00" });
  });

  it("consumo y salida a la vez: o entra en el saldo o se rechaza sin dejar nada", async () => {
    for (let vuelta = 0; vuelta < 3; vuelta += 1) {
      const estadia = await estadiaEnCasa();
      const p = pedido(estadia);
      const [venta, salida] = await Promise.all([vender(p), salir(estadia)]);
      valorDe(salida);
      if (venta.ok) {
        expect(await h.cuentaDe(estadia)).toMatchObject({ cargos: 1, saldo: "1000.00" });
      } else {
        expect(venta.error).toBe("ESTADIA_NO_EN_CASA");
        expect(await h.cuentaDe(estadia)).toEqual(nada);
        expect(await ticketsDe(estadia)).toBe(0);
        expect(
          await m.contar("select count(*) as n from cuenta_consumo where id = $1", [p.cuentaId]),
        ).toBe(0);
      }
    }
  });

  it("rechazos sin escribir: no llegó, ya salió, no permite, sin ficha, de otra sucursal o de otra empresa", async () => {
    const noLlego = await estadiaEnCasa({ entrar: false });
    const salio = await estadiaEnCasa();
    valorDe(await salir(salio));
    const noPermite = await estadiaEnCasa();
    await m.dueno.query("update estadia set permite_consumos = false where id = $1", [noPermite]);
    const sinFicha = await estadiaEnCasa({ conFicha: false });
    const deOtraSucursal = await h.estadia(e.gerente, e.otraSucursal);
    const deOtraEmpresa = await h.estadia(otra.gerente, otra.sucursal);
    for (const [estadia, esperado] of [
      [noLlego, "ESTADIA_NO_EN_CASA"],
      [salio, "ESTADIA_NO_EN_CASA"],
      [noPermite, "ESTADIA_SIN_CONSUMOS"],
      [sinFicha, "HUESPED_SIN_FICHA"],
      [deOtraSucursal, "ESTADIA_NO_ENCONTRADA"],
      [deOtraEmpresa, "ESTADIA_NO_ENCONTRADA"],
      [randomUUID(), "ESTADIA_NO_ENCONTRADA"],
    ] as const) {
      const p = pedido(estadia);
      expect(error(await vender(p))).toBe(esperado);
      expect(await h.cuentaDe(estadia)).toEqual(nada);
      expect(
        await m.contar("select count(*) as n from cuenta_consumo where id = $1", [p.cuentaId]),
      ).toBe(0);
    }
  });

  it("sin el permiso o con Reservas sin abrir no se carga nada", async () => {
    const estadia = await estadiaEnCasa();
    const cerrado = crearCasosDeUsoDeVentas({
      transacciones: m.entorno,
      reglas: REGLAS_DE_PRUEBA_CON_CUENTA_CORRIENTE,
      cuentaDeEstadia: crearCuentaDeEstadiaDeVentas(),
    });
    expect(error(await cerrado.venderALaHabitacion(e.gerente, pedido(estadia)))).toBe(
      "MODULO_EN_DESARROLLO",
    );
    expect(await h.cuentaDe(estadia)).toEqual(nada);
  });

  it("anular antes de la salida deja el cargo y su inverso; repetido no duplica", async () => {
    const estadia = await estadiaEnCasa();
    const venta = valorDe(await vender(pedido(estadia)));
    const pedidoDeAnulacion = {
      ticketId: venta.ticketId,
      ejemplarBaseId: venta.ejemplarId,
      ejemplarNuevoId: nuevoId(),
      motivo: "Cargado a otra mesa",
      claveIdempotencia: nuevaClave(),
      sucursalDeTrabajo: e.sucursal,
    };
    valorDe(await m.casos.anularTicket(e.gerente, pedidoDeAnulacion));
    valorDe(await m.casos.anularTicket(e.gerente, pedidoDeAnulacion));
    expect(await h.cuentaDe(estadia)).toEqual({ cuentas: 1, cargos: 2, saldo: "0.00" });
  });

  it("después de la salida no se anula: el ticket y el cargo quedan", async () => {
    const estadia = await estadiaEnCasa();
    const venta = valorDe(await vender(pedido(estadia)));
    valorDe(await salir(estadia));
    expect(error(await anular(venta))).toBe("ESTADIA_NO_EN_CASA");
    expect(await h.cuentaDe(estadia)).toEqual({ cuentas: 1, cargos: 1, saldo: "1000.00" });
    const [t] = await m.filas("select estado from ticket where id = $1", [venta.ticketId]);
    expect(t).toEqual({ estado: "EMITIDO" });
  });

  it("dos anulaciones a la vez dejan un solo inverso", async () => {
    const estadia = await estadiaEnCasa();
    const venta = valorDe(await vender(pedido(estadia)));
    const resultados = await Promise.all([anular(venta), anular(venta)]);
    expect(resultados.filter((r) => r.ok)).toHaveLength(1);
    expect(await h.cuentaDe(estadia)).toEqual({ cuentas: 1, cargos: 2, saldo: "0.00" });
  });

  it("el ticket cargado no se cobra en la caja del bar", async () => {
    const estadia = await estadiaEnCasa();
    const venta = valorDe(await vender(pedido(estadia)));
    const caja = await m.cajaAbierta(e);
    const cobro = await m.casos.cobrar(e.gerente, {
      ticketId: venta.ticketId,
      ejemplarId: venta.ejemplarId,
      cajaId: caja.cajaId,
      claveIdempotencia: nuevaClave(),
      cobros: [
        {
          medioDePagoId: caja.medios["EFECTIVO"] as string,
          cuentaDeCobroId: null,
          importe: monto("1000.00"),
        },
      ],
    });
    expect(error(cobro)).toBe("TICKET_CARGADO_A_HABITACION");
  });

  it("la base, con el rol de la aplicación: el cargo es del total del ticket y hay uno solo vivo", async () => {
    const estadia = await estadiaEnCasa();
    const venta = valorDe(await vender(pedido(estadia)));
    const [c] = await m.filas<{ sucursal_id: string; folio_id: string; cargado_por: string }>(
      "select sucursal_id, folio_id, cargado_por from cargo_de_folio where ticket_id = $1",
      [venta.ticketId],
    );
    if (c === undefined) throw new Error("sin cargo");
    await conAppDe(m.propia.base, { empresa: e.empresa, persona: c.cargado_por }, async (s) => {
      const insertar = async (importe: string) =>
        fallo(
          await s.intentar(
            `insert into cargo_de_folio (empresa_id, sucursal_id, folio_id, origen, estadia_id, ticket_id, importe, cargado_por, cargado_en)
             values ($1, $2, $3, 'CONSUMO', $4, $5, $6, $7, now())`,
            [e.empresa, c.sucursal_id, c.folio_id, estadia, venta.ticketId, importe, c.cargado_por],
          ),
        );
      expect(await insertar("1.00")).toBe("cargo_de_su_ticket");
      expect(await insertar("1000.00")).toBe("cargo_por_ticket_uk");
    });
  });

  it("la reversión de la 0254 frena (55000) con consumos cargados y no borra nada", async () => {
    const estadia = await estadiaEnCasa();
    valorDe(await vender(pedido(estadia)));
    const reversion = await readFile(REVERSION, "utf8");
    await expect(m.dueno.query(reversion)).rejects.toMatchObject({ code: "55000" });
    expect(await h.cuentaDe(estadia)).toEqual({ cuentas: 1, cargos: 1, saldo: "1000.00" });
  });

  it("la reversión sin datos deja el esquema anterior, se puede repetir y la migración se vuelve a aplicar", async () => {
    const aparte = await crearBaseAparte(base as NonNullable<typeof base>);
    const dueno = new pg.Client({ connectionString: aparte.base.dueno });
    await dueno.connect();
    const columnas = async () =>
      (
        await dueno.query<{ n: string }>(
          `select count(*) as n from information_schema.columns where table_schema = 'public'
              and (table_name, column_name) in (('ticket', 'cargado_a_estadia_id'), ('cargo_de_folio', 'ticket_id'), ('estadia', 'permite_consumos'))`,
        )
      ).rows[0]?.n;
    try {
      const reversion = await readFile(REVERSION, "utf8");
      await dueno.query(reversion);
      await dueno.query(reversion);
      expect(await columnas()).toBe("0");
      await dueno.query(await readFile(MIGRACION, "utf8"));
      expect(await columnas()).toBe("3");
    } finally {
      await dueno.end();
      await aparte.destruir();
    }
  });

  it("C2: cerrar dos veces la mesa a la habitación deja un ticket, un cargo y la mesa libre", async () => {
    const estadia = await estadiaEnCasa();
    const n = ++proximaMesa;
    const mesaId = nuevoId();
    valorDe(
      await m.salon.crearMesa(e.gerente, {
        mesaId,
        sucursalId: e.sucursal,
        numero: n,
        forma: "CUADRADA",
        tamano: "CHICA",
        sillas: 4,
        columna: 1,
        fila: 1,
      }),
    );
    const cuentaId = valorDe(
      await m.salon.tomarPedido(e.gerente, { comensales: 2, cuentaId: nuevoId(), mesaId }),
    ).cuentaId;
    valorDe(
      await m.salon.agregarAlPedido(e.gerente, {
        cuentaId,
        lineaId: nuevoId(),
        productoId: e.producto,
        opcionIds: [],
        cantidad: "1",
      }),
    );
    valorDe(
      await m.salon.enviarACocina(e.gerente, {
        envioId: nuevoId(),
        cuentaId,
        claveIdempotencia: nuevaClave(),
      }),
    );
    const cierre = {
      cuentaId,
      ejemplarId: nuevoId(),
      estadiaId: estadia,
      totalEsperado: monto("1000.00"),
      sucursalDeTrabajo: e.sucursal,
    };
    const [a, b] = await Promise.all([
      m.salon.cerrarMesaALaHabitacion(e.gerente, cierre),
      m.salon.cerrarMesaALaHabitacion(e.gerente, cierre),
    ]);
    expect(valorDe(a).ticketId).toBe(valorDe(b).ticketId);
    expect(await h.cuentaDe(estadia)).toEqual({ cuentas: 1, cargos: 1, saldo: "1000.00" });
    const siguiente = await m.salon.tomarPedido(e.gerente, {
      comensales: 2,
      cuentaId: nuevoId(),
      mesaId,
    });
    expect(valorDe(siguiente).cuentaId).not.toBe(cuentaId);
  });
});
