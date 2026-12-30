import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import { crearCasosDeUsoDeStock, type TxDeStock } from "../../src/modulos/stock/publico";
import type { Transacciones } from "../../src/puertos/transacciones";
import { montarSalon, type MundoDeSalon } from "./salon-apoyo";
import { articuloDeBase, depositoDeBase, existenciaDe } from "./stock-apoyo";
import {
  REGLAS_DE_PRUEBA_CON_STOCK,
  nuevaClave,
  nuevoId,
  valorDe,
  type EscenarioDeVentas,
} from "./ventas-apoyo";

/** La mesa en $ 0 (DEC-VEN-192 y 193): descuenta stock una sola vez y, si el cliente ya la vio con importe, la cierra solo quien puede cambiar precios. */
const base = inject("baseDePruebas");
const CERO = { moneda: "ARS", monto: "0.00" };

describe.skipIf(base === null)("cerrar una mesa en $ 0", () => {
  let m: MundoDeSalon;
  let proxima = 0;
  beforeAll(async () => {
    if (base === null) return;
    m = await montarSalon(base, { stock: true });
  });
  afterAll(async () => {
    await m.cerrar();
  });

  /** Una mesa con una gaseosa gratis (que lleva stock, 10 en el depósito de venta) y, al lado, una de $ 800. */
  const mundo = async () => {
    const e: EscenarioDeVentas = await m.escenario();
    const caja = await m.cajaAbierta(e);
    const deposito = await depositoDeBase(m.dueno, e, { deVenta: true });
    const gratis = await articuloDeBase(m.dueno, e, { clase: "REVENTA" });
    const paga = await articuloDeBase(m.dueno, e, { clase: "REVENTA" });
    const desde = "2026-01-01T00:00:00Z";
    await m.precio({ empresa: e.empresa, producto: gratis.producto, precio: "0", desde });
    await m.precio({ empresa: e.empresa, producto: paga.producto, precio: "800", desde });
    const stock = crearCasosDeUsoDeStock({
      transacciones: m.entorno as unknown as Transacciones<TxDeStock>,
      reglas: REGLAS_DE_PRUEBA_CON_STOCK,
    });
    for (const a of [gratis, paga]) {
      valorDe(
        await stock.registrarEntrada(e.gerente, {
          clave: nuevoId(),
          depositoId: deposito,
          motivo: "COMPRA",
          renglones: [{ productoId: a.producto, cantidad: "10", unidadId: "UNIDAD" }],
        }),
      );
    }
    const mesaId = nuevoId();
    const numero = ++proxima;
    valorDe(
      await m.salon.crearMesa(e.gerente, {
        mesaId,
        sucursalId: e.sucursal,
        numero,
        forma: "CUADRADA",
        tamano: "CHICA",
        sillas: 4,
        columna: 1 + ((numero - 1) % 7) * 2,
        fila: 1,
      }),
    );
    const cuenta = valorDe(
      await m.salon.tomarPedido(e.gerente, { comensales: 2, cuentaId: nuevoId(), mesaId }),
    ).cuentaId;
    const agregar = async (productoId: string) => {
      const lineaId = nuevoId();
      valorDe(
        await m.salon.agregarAlPedido(e.gerente, {
          cuentaId: cuenta,
          lineaId,
          productoId,
          opcionIds: [],
          cantidad: "1",
          confirmaciones: ["VENTA_A_CERO"],
        }),
      );
      return lineaId;
    };
    const enviar = async () =>
      valorDe(
        await m.salon.enviarACocina(e.gerente, {
          envioId: nuevoId(),
          cuentaId: cuenta,
          claveIdempotencia: nuevaClave(),
        }),
      );
    const sacar = async (lineaId: string) =>
      valorDe(
        await m.salon.anularItemEnviado(e.gerente, {
          cuentaId: cuenta,
          lineaId,
          cantidad: "1",
          motivo: "No salió",
          destino: "VOLVIO_O_NO_SE_PREPARO",
          avisoId: nuevoId(),
        }),
      );
    const cerrar = () => ({
      sucursalDeTrabajo: e.sucursal,
      claveIdempotencia: nuevaClave(),
      cuentaId: cuenta,
      ejemplarId: nuevoId(),
      totalEsperado: CERO,
      confirmaciones: ["VENTA_A_CERO"],
      cobro: { cajaId: caja.cajaId, cobros: [] },
    });
    const existencia = (articulo: string) => existenciaDe(m.dueno, deposito, articulo);
    const tickets = () =>
      m.contar("select count(*) as n from ticket where cuenta_id = $1", [cuenta]);
    return { e, cuenta, gratis, paga, agregar, enviar, sacar, cerrar, existencia, tickets };
  };

  it("descuenta el stock UNA sola vez, aunque el cierre llegue dos veces a la vez y se repita", async () => {
    const x = await mundo();
    await x.agregar(x.gratis.producto);
    await x.enviar();
    const pedido = x.cerrar();
    const [a, b] = await Promise.all([
      m.salon.cobrarMesa(x.e.gerente, pedido),
      m.salon.cobrarMesa(x.e.gerente, pedido),
    ]);
    expect([a.ok, b.ok]).toEqual([true, true]);
    expect((await m.salon.cobrarMesa(x.e.gerente, pedido)).ok).toBe(true);
    expect(await x.tickets()).toBe(1);
    expect(Number(await x.existencia(x.gratis.articulo))).toBe(9);
  });

  it("si la cuenta ya se mostró con importe (se le sacó el plato de $ 800), el operador no la cierra en $ 0 y el gerente sí, con quién y cuándo", async () => {
    const x = await mundo();
    await x.agregar(x.gratis.producto);
    const deOchocientos = await x.agregar(x.paga.producto);
    await x.enviar();
    valorDe(
      await m.salon.imprimirCuenta(x.e.gerente, {
        cuentaId: x.cuenta,
        claveIdempotencia: nuevaClave(),
        sucursalDeTrabajo: x.e.sucursal,
      }),
    );
    await x.sacar(deOchocientos);
    const rechazo = await m.salon.cobrarMesa(x.e.operador, x.cerrar());
    expect(rechazo).toEqual({ ok: false, error: "CUENTA_MOSTRADA_CON_IMPORTE" });
    expect(await x.tickets()).toBe(0);
    const pedido = x.cerrar();
    const [a, b] = await Promise.all([
      m.salon.cobrarMesa(x.e.gerente, pedido),
      m.salon.cobrarMesa(x.e.gerente, pedido),
    ]);
    expect([a.ok, b.ok]).toEqual([true, true]);
    expect(await x.tickets()).toBe(1);
    expect(
      await m.contar(
        "select count(*) as n from ticket where cuenta_id = $1 and emitido_por = $2 and emitido_en is not null",
        [x.cuenta, x.e.gerente.personaId],
      ),
    ).toBe(1);
  });

  it("sin haber mostrado importe (se sacó antes de mostrarla), el operador la cierra en $ 0", async () => {
    const x = await mundo();
    await x.agregar(x.gratis.producto);
    const deOchocientos = await x.agregar(x.paga.producto);
    await x.enviar();
    await x.sacar(deOchocientos);
    expect((await m.salon.cobrarMesa(x.e.operador, x.cerrar())).ok).toBe(true);
  });

  /** Una mesa mostrada a la que se le sacó el plato de $ 800: quedan los de $ 0. */
  const mostradaYBajada = async (gratis: number) => {
    const x = await mundo();
    const lineas: string[] = [];
    for (let i = 0; i < gratis; i++) lineas.push(await x.agregar(x.gratis.producto));
    const deOchocientos = await x.agregar(x.paga.producto);
    await x.enviar();
    valorDe(
      await m.salon.imprimirCuenta(x.e.gerente, {
        cuentaId: x.cuenta,
        claveIdempotencia: nuevaClave(),
        sucursalDeTrabajo: x.e.sucursal,
      }),
    );
    await x.sacar(deOchocientos);
    return { ...x, lineas };
  };

  it("dividir no borra lo anulado: la cuenta hija tampoco la cierra en $ 0 el operador", async () => {
    const x = await mostradaYBajada(2);
    const division = valorDe(
      await m.salon.dividirCuenta(x.e.gerente, {
        divisionId: nuevoId(),
        cuentaId: x.cuenta,
        partes: 2,
        asignaciones: x.lineas.map((lineaId, i) => ({
          lineaId,
          forma: "ENTERO" as const,
          parte: i + 1,
        })),
        sucursalDeTrabajo: x.e.sucursal,
      }),
    );
    const hija = { ...x.cerrar(), cuentaId: division.cuentas[0]?.cuentaId as string };
    expect(await m.salon.cobrarMesa(x.e.operador, hija)).toEqual({
      ok: false,
      error: "CUENTA_MOSTRADA_CON_IMPORTE",
    });
    expect((await m.salon.cobrarMesa(x.e.gerente, hija)).ok).toBe(true);
  });

  it("unir no borra lo anulado: la mesa que queda, que estaba en $ 0, tampoco la cierra el operador", async () => {
    const origen = await mostradaYBajada(1);
    const { e } = origen;
    const mesaId = nuevoId();
    const numero = ++proxima;
    valorDe(
      await m.salon.crearMesa(e.gerente, {
        mesaId,
        sucursalId: e.sucursal,
        numero,
        forma: "CUADRADA",
        tamano: "CHICA",
        sillas: 4,
        columna: 1 + ((numero - 1) % 7) * 2,
        fila: 3,
      }),
    );
    const destino = valorDe(
      await m.salon.tomarPedido(e.gerente, { comensales: 2, cuentaId: nuevoId(), mesaId }),
    ).cuentaId;
    valorDe(
      await m.salon.agregarAlPedido(e.gerente, {
        cuentaId: destino,
        lineaId: nuevoId(),
        productoId: origen.gratis.producto,
        opcionIds: [],
        cantidad: "1",
        confirmaciones: ["VENTA_A_CERO"],
      }),
    );
    valorDe(
      await m.salon.enviarACocina(e.gerente, {
        envioId: nuevoId(),
        cuentaId: destino,
        claveIdempotencia: nuevaClave(),
      }),
    );
    const cerrarDestino = () => ({ ...origen.cerrar(), cuentaId: destino });
    valorDe(
      await m.salon.unirMesas(origen.e.gerente, {
        unionId: nuevoId(),
        cuentaDestinoId: destino,
        cuentaOrigenId: origen.cuenta,
        clave: nuevaClave(),
        sucursalDeTrabajo: origen.e.sucursal,
      }),
    );
    expect(await m.salon.cobrarMesa(origen.e.operador, cerrarDestino())).toEqual({
      ok: false,
      error: "CUENTA_MOSTRADA_CON_IMPORTE",
    });
    expect((await m.salon.cobrarMesa(origen.e.gerente, cerrarDestino())).ok).toBe(true);
  });

  it("una mesa que siempre estuvo en $ 0 la cierra el operador, también dividida", async () => {
    const x = await mundo();
    const uno = await x.agregar(x.gratis.producto);
    const dos = await x.agregar(x.gratis.producto);
    await x.enviar();
    const division = valorDe(
      await m.salon.dividirCuenta(x.e.gerente, {
        divisionId: nuevoId(),
        cuentaId: x.cuenta,
        partes: 2,
        asignaciones: [
          { lineaId: uno, forma: "ENTERO", parte: 1 },
          { lineaId: dos, forma: "ENTERO", parte: 2 },
        ],
        sucursalDeTrabajo: x.e.sucursal,
      }),
    );
    const hija = { ...x.cerrar(), cuentaId: division.cuentas[0]?.cuentaId as string };
    expect((await m.salon.cobrarMesa(x.e.operador, hija)).ok).toBe(true);
  });
});
