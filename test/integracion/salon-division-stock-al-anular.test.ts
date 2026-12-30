import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import {
  crearCasosDeUsoDeStock,
  type CasosDeUsoDeStock,
  type TxDeStock,
} from "../../src/modulos/stock/publico";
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

/**
 * DEC-SAL-023, condición (e): el stock de un plato anulado se trata IGUAL en la mesa sin dividir y en una cuenta de una mesa dividida. La misma historia por los dos caminos (dos gaseosas enviadas y una se anula)
 * descuenta lo mismo: una sola.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 300_000 });
const monto = (m: string) => ({ moneda: "ARS", monto: m });

describe.skipIf(base === null)("salón: stock de un plato anulado", () => {
  let m: MundoDeSalon;
  let stock: CasosDeUsoDeStock;
  let proxima = 0;
  beforeAll(async () => {
    if (base === null) return;
    m = await montarSalon(base, { stock: true });
    stock = crearCasosDeUsoDeStock({
      transacciones: m.entorno as unknown as Transacciones<TxDeStock>,
      reglas: REGLAS_DE_PRUEBA_CON_STOCK,
    });
  });
  afterAll(async () => {
    await m.cerrar();
  });

  const mundo = async () => {
    const e: EscenarioDeVentas = await m.escenario();
    const caja = await m.cajaAbierta(e);
    const deposito = await depositoDeBase(m.dueno, e, { deVenta: true });
    const gaseosa = await articuloDeBase(m.dueno, e, { clase: "REVENTA" });
    await m.precio({
      empresa: e.empresa,
      producto: gaseosa.producto,
      precio: "100",
      desde: "2026-01-01T00:00:00Z",
    });
    valorDe(
      await stock.registrarEntrada(e.gerente, {
        clave: nuevoId(),
        depositoId: deposito,
        motivo: "COMPRA",
        renglones: [{ productoId: gaseosa.producto, cantidad: "10", unidadId: "UNIDAD" }],
      }),
    );
    return { e, caja, deposito, gaseosa };
  };
  type Mundo = Awaited<ReturnType<typeof mundo>>;

  /** Una mesa con `n` gaseosas enviadas, cada una en su línea. */
  const mesa = async ({ e, gaseosa }: Mundo, n: number) => {
    const numero = ++proxima;
    const mesaId = nuevoId();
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
    const lineas: string[] = [];
    for (let i = 0; i < n; i++) {
      const lineaId = nuevoId();
      lineas.push(lineaId);
      valorDe(
        await m.salon.agregarAlPedido(e.gerente, {
          cuentaId: cuenta,
          lineaId,
          productoId: gaseosa.producto,
          opcionIds: [],
          cantidad: "1",
        }),
      );
    }
    valorDe(
      await m.salon.enviarACocina(e.gerente, {
        envioId: nuevoId(),
        cuentaId: cuenta,
        claveIdempotencia: nuevaClave(),
      }),
    );
    return { cuenta, lineas };
  };
  const anular = async ({ e }: Mundo, cuentaId: string, lineaId: string) =>
    valorDe(
      await m.salon.anularItemEnviado(e.gerente, {
        cuentaId,
        lineaId,
        cantidad: "1",
        motivo: "se arrepintió",
        destino: "VOLVIO_O_NO_SE_PREPARO",
        avisoId: nuevoId(),
      }),
    );
  const cobrar = async ({ e, caja }: Mundo, cuentaId: string) =>
    valorDe(
      await m.salon.cobrarMesa(e.gerente, {
        sucursalDeTrabajo: e.sucursal,
        claveIdempotencia: nuevaClave(),
        cuentaId,
        ejemplarId: nuevoId(),
        totalEsperado: monto("100.00"),
        cobro: {
          cajaId: caja.cajaId,
          cobros: [
            {
              medioDePagoId: caja.medios["EFECTIVO"] as string,
              cuentaDeCobroId: null,
              importe: monto("100.00"),
            },
          ],
        },
      }),
    );

  it("en la mesa sin dividir y en una cuenta dividida descuenta lo mismo: lo anulado no sale", async () => {
    const entera = await mundo();
    const a = await mesa(entera, 2);
    await anular(entera, a.cuenta, a.lineas[0] as string);
    expect(await existenciaDe(m.dueno, entera.deposito, entera.gaseosa.articulo)).toBe("10.0000");
    await cobrar(entera, a.cuenta);
    const sinDividir = await existenciaDe(m.dueno, entera.deposito, entera.gaseosa.articulo);

    const otro = await mundo();
    const b = await mesa(otro, 3);
    const division = valorDe(
      await m.salon.dividirCuenta(otro.e.gerente, {
        divisionId: nuevoId(),
        cuentaId: b.cuenta,
        partes: 2,
        asignaciones: b.lineas.map((lineaId, i) => ({
          lineaId,
          forma: "ENTERO" as const,
          parte: i < 2 ? 1 : 2,
        })),
        sucursalDeTrabajo: otro.e.sucursal,
      }),
    );
    const uno = division.cuentas[0]?.cuentaId as string;
    const [linea] = await m.filas<{ id: string }>(
      "select id from linea_cuenta where cuenta_id = $1 and estado = 'VIGENTE' order by posicion limit 1",
      [uno],
    );
    await anular(otro, uno, linea?.id as string);
    await cobrar(otro, uno);
    const enLaDividida = await existenciaDe(m.dueno, otro.deposito, otro.gaseosa.articulo);

    expect(sinDividir).toBe("9.0000");
    expect(enLaDividida).toBe(sinDividir);
  });
});
