import { readFileSync } from "node:fs";
import { join } from "node:path";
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
 * EL REGISTRO DE LO ANULADO DESPUÉS DE ENVIADO (plan B, etapa 1; migración 0260): queda el importe y qué pasó con el producto; solo lo perdido sale del stock; repetir o hacerlo dos a la vez deja
 * un solo registro y una sola salida; la base no deja registrar lo que no está anulado, ni autorizarse a sí mismo, ni tocar o borrar; otra empresa no lo ve.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 300_000 });
const monto = (m: string) => ({ moneda: "ARS", monto: m });

describe.skipIf(base === null)("anulaciones después de enviar", () => {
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

  /** Una mesa con dos gaseosas enviadas en UNA línea (cantidad 2, $ 100 cada una) y 10 en el depósito. */
  const mesa = async () => {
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
    const linea = nuevoId();
    valorDe(
      await m.salon.agregarAlPedido(e.gerente, {
        cuentaId: cuenta,
        lineaId: linea,
        productoId: gaseosa.producto,
        opcionIds: [],
        cantidad: "2",
      }),
    );
    valorDe(
      await m.salon.enviarACocina(e.gerente, {
        envioId: nuevoId(),
        cuentaId: cuenta,
        claveIdempotencia: nuevaClave(),
      }),
    );
    const existencia = () => existenciaDe(m.dueno, deposito, gaseosa.articulo);
    return { e, caja, cuenta, linea, existencia };
  };
  type Mesa = Awaited<ReturnType<typeof mesa>>;

  const anular = (
    w: Mesa,
    destino: string,
    cambios: Readonly<{ cantidad?: string; avisoId?: string }> = {},
  ) =>
    m.salon.anularItemEnviado(w.e.gerente, {
      cuentaId: w.cuenta,
      lineaId: w.linea,
      cantidad: cambios.cantidad ?? "2",
      motivo: "se arrepintió",
      avisoId: cambios.avisoId ?? nuevoId(),
      destino,
    });
  const registros = async (w: Mesa): Promise<unknown[]> =>
    (
      await m.dueno.query<Record<string, unknown>>(
        "select cantidad::text, importe::text, destino, movimiento_de_stock_id is not null as salio, anulada_por::text, motivo, jornada is not null as con_jornada from anulacion_posterior where cuenta_id = $1",
        [w.cuenta],
      )
    ).rows;

  it("«volvió o no se preparó»: queda el importe y quién, y el stock no se mueve", async () => {
    const w = await mesa();
    valorDe(await anular(w, "VOLVIO_O_NO_SE_PREPARO"));
    expect(await registros(w)).toEqual([
      {
        cantidad: "2.0000",
        importe: "200.00",
        destino: "VOLVIO_O_NO_SE_PREPARO",
        salio: false,
        anulada_por: w.e.gerente.personaId,
        motivo: "se arrepintió",
        con_jornada: true,
      },
    ]);
    expect(await w.existencia()).toBe("10.0000");
  });

  it("«se perdió»: sale del stock lo anulado, como merma y con la anulación como origen", async () => {
    const w = await mesa();
    valorDe(await anular(w, "SE_PERDIO"));
    expect(await w.existencia()).toBe("8.0000");
    const { rows } = await m.dueno.query(
      "select m.clase, m.motivo, m.origen_tipo, m.origen_id = a.id as es_la_anulacion from anulacion_posterior a join movimiento_de_stock m on m.id = a.movimiento_de_stock_id where a.cuenta_id = $1",
      [w.cuenta],
    );
    expect(rows).toEqual([
      { clase: "SALIDA", motivo: "MERMA", origen_tipo: "ANULACION_DE_ITEM", es_la_anulacion: true },
    ]);
  });

  it("anular una parte registra solo esa parte, y lo que sigue en la cuenta se descuenta al cobrar: nada dos veces", async () => {
    const w = await mesa();
    valorDe(await anular(w, "SE_PERDIO", { cantidad: "1" }));
    expect(await registros(w)).toMatchObject([{ cantidad: "1.0000", importe: "100.00" }]);
    expect(await w.existencia()).toBe("9.0000");
    valorDe(
      await m.salon.cobrarMesa(w.e.gerente, {
        sucursalDeTrabajo: w.e.sucursal,
        claveIdempotencia: nuevaClave(),
        cuentaId: w.cuenta,
        ejemplarId: nuevoId(),
        totalEsperado: monto("100.00"),
        cobro: {
          cajaId: w.caja.cajaId,
          cobros: [
            {
              medioDePagoId: w.caja.medios["EFECTIVO"] as string,
              cuentaDeCobroId: null,
              importe: monto("100.00"),
            },
          ],
        },
      }),
    );
    expect(await w.existencia()).toBe("8.0000");
  });

  it("IDEMPOTENCIA y CONCURRENCIA: el doble clic y dos personas a la vez dejan un registro y una sola salida", async () => {
    const w = await mesa();
    const avisoId = nuevoId();
    const resultados = await Promise.all([
      anular(w, "SE_PERDIO", { avisoId }),
      anular(w, "SE_PERDIO", { avisoId }),
      anular(w, "SE_PERDIO"),
    ]);
    expect(resultados.every((r) => r.ok)).toBe(true);
    valorDe(await anular(w, "SE_PERDIO", { avisoId }));
    expect(await registros(w)).toHaveLength(1);
    expect(await w.existencia()).toBe("8.0000");
  });

  it("un destino que no está en la lista no anula nada", async () => {
    const w = await mesa();
    expect((await anular(w, "OTRA_COSA")).ok).toBe(false);
    expect((await anular(w, "NO_APLICA")).ok).toBe(false);
    expect(await registros(w)).toHaveLength(0);
    expect(await w.existencia()).toBe("10.0000");
  });

  it("la base no registra una línea sin anular, no deja autorizarse a sí mismo, ni modificar ni borrar", async () => {
    const w = await mesa();
    const alta = (autorizada: string | null) =>
      m.dueno.query(
        `insert into anulacion_posterior (empresa_id, sucursal_id, cuenta_id, linea_id, jornada, cantidad, importe, motivo, destino, anulada_por, anulada_en, autorizada_por, autorizada_en)
         values ($1, $2, $3, $4, current_date, 1, 100, 'x', 'SE_PERDIO', $5, now(), $6, case when $6::uuid is null then null else now() end)`,
        [w.e.empresa, w.e.sucursal, w.cuenta, w.linea, w.e.gerente.personaId, autorizada],
      );
    await expect(alta(null)).rejects.toMatchObject({
      constraint: "anulacion_posterior_linea_anulada",
    });
    valorDe(await anular(w, "VOLVIO_O_NO_SE_PREPARO"));
    await expect(alta(w.e.gerente.personaId as string)).rejects.toMatchObject({
      constraint: "anulacion_posterior_no_se_autoriza_solo_ck",
    });
    await expect(
      m.dueno.query("update anulacion_posterior set importe = 0 where cuenta_id = $1", [w.cuenta]),
    ).rejects.toThrow();
    await expect(
      m.dueno.query("delete from anulacion_posterior where cuenta_id = $1", [w.cuenta]),
    ).rejects.toThrow();
  });

  it("la reversión de la 0260 frena si hay registros: no se pierde el rastro", async () => {
    const w = await mesa();
    valorDe(await anular(w, "VOLVIO_O_NO_SE_PREPARO"));
    const sql = readFileSync(
      join(process.cwd(), "migraciones/reversiones/0260_revertir_anulacion_posterior.sql"),
      "utf8",
    );
    await expect(m.dueno.query(sql)).rejects.toMatchObject({ code: "55000" });
  });
});
