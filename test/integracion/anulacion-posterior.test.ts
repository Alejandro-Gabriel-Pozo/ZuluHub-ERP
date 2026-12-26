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

  /** El plato de la mesa repartido entre dos cuentas, cada una con además una gaseosa propia (no se anula el único plato de una cuenta). */
  const enDosMitades = async (w: Mesa) => {
    const d = valorDe(
      await m.salon.dividirCuenta(w.e.gerente, {
        divisionId: nuevoId(),
        cuentaId: w.cuenta,
        partes: 2,
        asignaciones: [{ lineaId: w.linea, forma: "COMPARTIDO", partes: [1, 2] }],
        sucursalDeTrabajo: w.e.sucursal,
      }),
    );
    const mitades: { cuentaId: string; linea: string }[] = [];
    for (const { cuentaId } of d.cuentas) {
      const [l] = await m.filas<{ id: string; producto: string }>(
        "select id, producto_id as producto from linea_cuenta where cuenta_id = $1 and estado = 'VIGENTE'",
        [cuentaId],
      );
      valorDe(
        await m.salon.agregarAlPedido(w.e.gerente, {
          cuentaId,
          lineaId: nuevoId(),
          productoId: l?.producto as string,
          opcionIds: [],
          cantidad: "1",
        }),
      );
      valorDe(
        await m.salon.enviarACocina(w.e.gerente, {
          envioId: nuevoId(),
          cuentaId,
          claveIdempotencia: nuevaClave(),
        }),
      );
      mitades.push({ cuentaId, linea: l?.id as string });
    }
    return mitades as [(typeof mitades)[number], (typeof mitades)[number]];
  };
  const anularMitad = (
    w: Mesa,
    mitad: Readonly<{ cuentaId: string; linea: string }>,
    destino: string,
    avisoId: string = nuevoId(),
  ) =>
    m.salon.anularItemEnviado(w.e.gerente, {
      cuentaId: mitad.cuentaId,
      lineaId: mitad.linea,
      cantidad: "2",
      motivo: "se arrepintió",
      avisoId,
      destino,
    });
  const destinos = async (mitades: readonly Readonly<{ linea: string }>[]) =>
    (
      await m.filas<{ destino: string }>(
        "select destino from anulacion_posterior where linea_id = any($1::uuid[]) order by destino",
        [mitades.map((x) => x.linea)],
      )
    ).map((f) => f.destino);
  const estadoDe = async (linea: string) =>
    (await m.filas<{ estado: string }>("select estado from linea_cuenta where id = $1", [linea]))[0]
      ?.estado;

  it("PLATO COMPARTIDO: la primera mitad no necesita respuesta; la última sin respuesta se rechaza y no anula nada; «se perdió» descuenta una vez el plato", async () => {
    const w = await mesa();
    const [una, otra] = await enDosMitades(w);
    valorDe(await anularMitad(w, una, ""));
    expect(await destinos([una])).toEqual(["NO_APLICA"]);
    expect(await w.existencia()).toBe("10.0000");

    expect(await anularMitad(w, otra, "")).toEqual({ ok: false, error: "CUENTA_CAMBIO" });
    expect(await estadoDe(otra.linea)).toBe("VIGENTE");
    expect(await destinos([otra])).toEqual([]);

    const avisoId = nuevoId();
    valorDe(await anularMitad(w, otra, "SE_PERDIO", avisoId));
    valorDe(await anularMitad(w, otra, "SE_PERDIO", avisoId));
    expect(await destinos([otra])).toEqual(["SE_PERDIO"]);
    expect(await w.existencia()).toBe("8.0000");
    const [jornada] = await m.filas<{ f: string }>(
      "select jornada::text as f from anulacion_posterior where linea_id = $1",
      [otra.linea],
    );
    const informe = valorDe(
      await m.consultas.informeDeAnulaciones(w.e.gerente, {
        sucursalId: w.e.sucursal,
        desde: jornada?.f as string,
        hasta: jornada?.f as string,
      }),
    );
    expect(informe.detalle.map((d) => d.quePaso)).toContain("SE_PERDIO");
    expect(informe.detalle.map((d) => d.quePaso)).not.toContain("VOLVIO_O_NO_SE_PREPARO");
  });

  it("PLATO COMPARTIDO, CONCURRENCIA: las dos mitades a la vez con respuesta: una no toca stock y la otra, que resultó ser la última, lo descuenta una sola vez", async () => {
    const w = await mesa();
    const mitades = await enDosMitades(w);
    const r = await Promise.all(mitades.map((x) => anularMitad(w, x, "SE_PERDIO")));
    expect(r.map((x) => x.ok)).toEqual([true, true]);
    expect(await destinos(mitades)).toEqual(["NO_APLICA", "SE_PERDIO"]);
    expect(await w.existencia()).toBe("8.0000");
  });

  it("PLATO COMPARTIDO, CONCURRENCIA: las dos mitades a la vez sin respuesta: entra una sola; la otra pasó a ser la última y pide volver a mirar", async () => {
    const w = await mesa();
    const mitades = await enDosMitades(w);
    const r = await Promise.all(mitades.map((x) => anularMitad(w, x, "")));
    expect(r.filter((x) => x.ok)).toHaveLength(1);
    expect(r.filter((x) => !x.ok)).toEqual([{ ok: false, error: "CUENTA_CAMBIO" }]);
    expect(await destinos(mitades)).toEqual(["NO_APLICA"]);
    expect(await w.existencia()).toBe("10.0000");
  });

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
