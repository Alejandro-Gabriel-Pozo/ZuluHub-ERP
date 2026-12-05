import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { guardarLaReceta, type DependenciasDeRecetasWeb } from "../../src/composicion/recetas-web";
import { crearConsultasDeIdentidad } from "../../src/modulos/identidad/publico";
import { crearConsultasDeProduccion } from "../../src/modulos/produccion/publico";
import { costoPorUnidadDeLaVersion } from "../../src/modulos/stock/casos-de-uso/lectura-de-recetas";
import {
  crearCasosDeUsoDeStock,
  crearConsultasDeStock,
  type CasosDeUsoDeStock,
  type TxDeStock,
} from "../../src/modulos/stock/publico";
import { ok } from "../../src/primitivas/resultado/resultado";
import type { Transacciones } from "../../src/puertos/transacciones";
import { productoDeBase } from "./catalogo-apoyo";
import type { TxDePrueba } from "./entorno";
import { firme } from "./stock-casos-apoyo";
import { articuloDeBase, depositoDeBase, existenciaDe, nivelDeBase } from "./stock-apoyo";
import {
  montarVentas,
  nuevaClave,
  nuevoId,
  valorDe,
  type EscenarioDeVentas,
  type MundoDeVentas,
} from "./ventas-apoyo";

/**
 * Receta propia por sucursal, T3: la receta que RIGE en una sucursal (la propia más reciente si no está vacía; si no, la de la central) es la que usan la venta (línea de cuenta, cierre y mostrador), la
 * orden de producción (la sella al abrir y avisa si cambió) y el costo, de punta a punta con la base real y los roles reales. Las propias se insertan con SQL del dueño de la base: ningún camino de la
 * aplicación puede escribirlas todavía (la migración no da permiso sobre las columnas nuevas; eso llega con los casos de uso, T4).
 * Previene: vender en una sucursal con la receta de otra, o descontar la central cuando la sucursal tiene la suya (stock y costo equivocados sin que nadie lo vea).
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 900_000 });

const kilos = { unidadBase: "KILOGRAMO", dimension: "MASA" } as const;
const monto = (valor: string) => ({ moneda: "ARS", monto: valor });

describe.skipIf(base === null)("la receta que rige en cada sucursal (T3)", () => {
  let m: MundoDeVentas;
  let stock: CasosDeUsoDeStock;
  let recetas: DependenciasDeRecetasWeb;
  let transacciones: Transacciones<TxDeStock>;

  beforeAll(async () => {
    if (base === null) return;
    m = await montarVentas(base, {
      stock: true,
      produccion: true,
      conexiones: 16,
      ajustarTx: (tx: TxDePrueba): TxDePrueba => ({
        ...tx,
        derechos: {
          ...tx.derechos,
          deLaEmpresa: async (contexto) => {
            const reales = await tx.derechos.deLaEmpresa(contexto);
            return {
              ...reales,
              perillas: new Map(
                [...reales.perillas].map(([perilla, valor]) => [
                  perilla,
                  (perilla === "produccion" || perilla === "subcomposiciones") &&
                  valor.tipo === "INTERRUPTOR"
                    ? { ...valor, encendida: true }
                    : valor,
                ]),
              ),
            };
          },
        },
      }),
    });
    transacciones = m.entorno as unknown as Transacciones<TxDeStock>;
    stock = crearCasosDeUsoDeStock({ transacciones, reglas: m.reglas });
    recetas = {
      casosDeUso: () => stock,
      consultas: () => crearConsultasDeStock({ transacciones, reglas: m.reglas }),
      personas: () => crearConsultasDeIdentidad({ transacciones: m.entorno, reglas: m.reglas }),
      respuesta: { registrar: () => undefined },
    };
  });
  afterAll(async () => {
    if (base !== null) await m.cerrar();
  });

  // ---- el escenario ---------------------------------------------------------------------------------------------------------------

  const existencia = (dep: string, articulo: string) => existenciaDe(m.dueno, dep, articulo);
  const guardar = async (
    e: EscenarioDeVentas,
    productoId: string,
    versionEsperada: number,
    rinde: string,
    lineas: readonly Readonly<{ ingrediente: string; bruto: string }>[],
  ) => {
    const r = await guardarLaReceta(recetas, e.gerente, {
      productoId,
      versionEsperada,
      rinde,
      pasos: "",
      lineas: lineas.map((l) => ({ ingredienteId: l.ingrediente, bruto: l.bruto, merma: "" })),
      unidades: Object.fromEntries(lineas.map((l) => [l.ingrediente, "KILOGRAMO"])),
    });
    if (!r.ok) throw new Error(`la receta no se guardó: ${JSON.stringify(r.error)}`);
    return r.dato;
  };
  /** Una versión PROPIA de la sucursal (a mano, como dueño de la base), nacida de la versión `origen` de la central; sin componentes = «volver a la central». */
  const propia = async (
    e: EscenarioDeVentas,
    productoId: string,
    sucursal: string,
    numero: number,
    componentes: readonly Readonly<{ articulo: string; cantidad: string }>[],
    rinde = "1",
  ): Promise<string> => {
    await m.dueno.query("begin");
    try {
      const { rows } = await m.dueno.query<{ id: string }>(
        `insert into composicion (empresa_id, producto_id, numero, rinde, creada_por, creada_en, sucursal_id, origen_numero)
         values ($1, $2, $3, $4, $5, now(), $6, 1) returning id`,
        [e.empresa, productoId, numero, rinde, e.gerente.personaId, sucursal],
      );
      let n = 0;
      for (const c of componentes) {
        n += 1;
        await m.dueno.query(
          `insert into componente_de_composicion (empresa_id, composicion_id, numero, articulo_id, cantidad, unidad_id, dimension)
           values ($1, $2, $3, $4, $5, 'KILOGRAMO', 'MASA')`,
          [e.empresa, rows[0]?.id, n, c.articulo, c.cantidad],
        );
      }
      await m.dueno.query("commit");
      return rows[0]?.id as string;
    } catch (falla) {
      await m.dueno.query("rollback");
      throw falla;
    }
  };

  /**
   * Una empresa con dos sucursales, cada una con su depósito de venta con 10 kg de harina y de queso (la harina a $100 el kilo y el queso a $200), y un plato con receta central de 0,1 kg de harina por
   * plato. En la sucursal principal el plato tiene una receta PROPIA (versión 1, nacida de la central 1) con 0,5 kg de queso.
   */
  const escenario = async (conPropia = true) => {
    const e = await m.escenario();
    const dep = await depositoDeBase(m.dueno, e, { deVenta: true });
    const depOtra = await depositoDeBase(m.dueno, e, { deVenta: true, sucursal: e.otraSucursal });
    const harina = await articuloDeBase(m.dueno, e, { clase: "MATERIA_PRIMA", ...kilos });
    const queso = await articuloDeBase(m.dueno, e, { clase: "MATERIA_PRIMA", ...kilos });
    for (const deposito of [dep, depOtra]) {
      for (const [articulo, costo] of [
        [harina.producto, "100"],
        [queso.producto, "200"],
      ] as const) {
        valorDe(
          await stock.registrarEntrada(e.gerente, {
            clave: nuevoId(),
            depositoId: deposito,
            motivo: "COMPRA",
            renglones: [
              { productoId: articulo, cantidad: "10", unidadId: "KILOGRAMO", costoUnitario: costo },
            ],
          }),
        );
      }
    }
    const plato = await productoDeBase(m.dueno, e.empresa, { clase: "VENDIBLE" });
    await m.precio({
      empresa: e.empresa,
      producto: plato,
      precio: "1000",
      desde: "2026-01-01T00:00:00Z",
    });
    await guardar(e, plato, 0, "1", [{ ingrediente: harina.producto, bruto: "0.1" }]);
    const propiaId = conPropia
      ? await propia(e, plato, e.sucursal, 1, [{ articulo: queso.articulo, cantidad: "0.5" }])
      : null;
    return { e, dep, depOtra, harina, queso, plato, propiaId };
  };

  /** Vende `cantidad` del plato en la sucursal por la cuenta (línea agregada y cierre). */
  const venderPorCuenta = async (
    e: EscenarioDeVentas,
    sucursal: string,
    plato: string,
    cantidad: string,
  ) => {
    const cuenta = nuevoId();
    valorDe(await m.casos.abrirCuenta(e.gerente, { cuentaId: cuenta, sucursalId: sucursal }));
    const lineaId = nuevoId();
    valorDe(
      await m.casos.agregarLinea(e.gerente, {
        cuentaId: cuenta,
        lineaId,
        productoId: plato,
        opcionIds: [],
        cantidad,
      }),
    );
    const ejemplarId = nuevoId();
    valorDe(await m.casos.cerrarCuenta(e.gerente, { cuentaId: cuenta, ejemplarId }));
    return { cuenta, lineaId, ejemplarId };
  };
  const composicionesSelladas = (ejemplarId: string) =>
    m.filas<{ composicion_id: string }>(
      `select r.composicion_id from movimiento_de_stock mv join renglon_de_movimiento r on r.movimiento_id = mv.id
        where mv.origen_tipo = 'EJEMPLAR_DE_TICKET' and mv.origen_id = $1 and mv.clase = 'SALIDA'`,
      [ejemplarId],
    );

  // ---- la venta -------------------------------------------------------------------------------------------------------------------

  it("sin recetas propias todo sigue igual: la venta descuenta la central", async () => {
    const { e, dep, harina, queso, plato } = await escenario(false);
    const { ejemplarId } = await venderPorCuenta(e, e.sucursal, plato, "3");
    expect(await existencia(dep, harina.articulo)).toBe("9.7000");
    expect(await existencia(dep, queso.articulo)).toBe("10.0000");
    expect((await composicionesSelladas(ejemplarId)).length).toBeGreaterThan(0);
  });

  it("la cuenta de la sucursal con receta propia descuenta la PROPIA (queso) y sella su versión; la de otra sucursal, la central (harina)", async () => {
    const { e, dep, depOtra, harina, queso, plato, propiaId } = await escenario();
    const aqui = await venderPorCuenta(e, e.sucursal, plato, "3");
    expect(await existencia(dep, queso.articulo)).toBe("8.5000");
    expect(await existencia(dep, harina.articulo)).toBe("10.0000");
    expect((await composicionesSelladas(aqui.ejemplarId)).map((f) => f.composicion_id)).toEqual([
      propiaId,
    ]);
    // La línea quedó marcada como «controla stock» con la receta de la sucursal.
    const [linea] = await m.filas<{ controla_stock: boolean }>(
      "select controla_stock from linea_cuenta where id = $1",
      [aqui.lineaId],
    );
    expect(linea?.controla_stock).toBe(true);

    const alla = await venderPorCuenta(e, e.otraSucursal, plato, "3");
    expect(await existencia(depOtra, harina.articulo)).toBe("9.7000");
    expect(await existencia(depOtra, queso.articulo)).toBe("10.0000");
    expect(
      (await composicionesSelladas(alla.ejemplarId)).every((f) => f.composicion_id !== propiaId),
    ).toBe(true);
  });

  it("una receta propia VACÍA es «volver a la central»: la venta vuelve a descontar la central", async () => {
    const { e, dep, harina, queso, plato } = await escenario();
    await propia(e, plato, e.sucursal, 2, []);
    await venderPorCuenta(e, e.sucursal, plato, "3");
    expect(await existencia(dep, harina.articulo)).toBe("9.7000");
    expect(await existencia(dep, queso.articulo)).toBe("10.0000");
  });

  it("la central cambia y la propia sigue rigiendo; la otra sucursal usa la central nueva", async () => {
    const { e, dep, depOtra, harina, queso, plato } = await escenario();
    await guardar(e, plato, 1, "1", [{ ingrediente: harina.producto, bruto: "0.2" }]);
    await venderPorCuenta(e, e.sucursal, plato, "2");
    expect(await existencia(dep, queso.articulo)).toBe("9.0000");
    expect(await existencia(dep, harina.articulo)).toBe("10.0000");
    await venderPorCuenta(e, e.otraSucursal, plato, "2");
    expect(await existencia(depOtra, harina.articulo)).toBe("9.6000");
  });

  it("la venta de mostrador (cuenta, cobro y salida en una sola operación) también usa la propia", async () => {
    const { e, dep, queso, harina, plato } = await escenario();
    const caja = await m.cajaAbierta(e);
    valorDe(
      await m.casos.venderYCobrar(e.gerente, {
        claveIdempotencia: nuevaClave(),
        cuentaId: nuevoId(),
        ejemplarId: nuevoId(),
        sucursalId: e.sucursal,
        lineas: [{ lineaId: nuevoId(), productoId: plato, opcionIds: [], cantidad: "2" }],
        totalEsperado: monto("2000"),
        cobro: {
          cajaId: caja.cajaId,
          cobros: [
            {
              medioDePagoId: caja.medios["EFECTIVO"] as string,
              cuentaDeCobroId: null,
              importe: monto("2000"),
            },
          ],
        },
      }),
    );
    expect(await existencia(dep, queso.articulo)).toBe("9.0000");
    expect(await existencia(dep, harina.articulo)).toBe("10.0000");
  });

  it("idempotencia: repetir el cierre de la misma cuenta no descuenta dos veces", async () => {
    const { e, dep, queso, plato } = await escenario();
    const venta = await venderPorCuenta(e, e.sucursal, plato, "3");
    await m.casos.cerrarCuenta(e.gerente, { cuentaId: venta.cuenta, ejemplarId: venta.ejemplarId });
    expect(await existencia(dep, queso.articulo)).toBe("8.5000");
    const salidas = await m.filas<{ id: string }>(
      "select id from movimiento_de_stock where origen_tipo = 'EJEMPLAR_DE_TICKET' and origen_id = $1 and clase = 'SALIDA'",
      [venta.ejemplarId],
    );
    expect(salidas).toHaveLength(1);
  });

  it("una sub-receta propia (un elaborado dentro de la receta del plato) también rige en su sucursal", async () => {
    const e = await m.escenario();
    const dep = await depositoDeBase(m.dueno, e, { deVenta: true });
    const depOtra = await depositoDeBase(m.dueno, e, { deVenta: true, sucursal: e.otraSucursal });
    const harina = await articuloDeBase(m.dueno, e, { clase: "MATERIA_PRIMA", ...kilos });
    const queso = await articuloDeBase(m.dueno, e, { clase: "MATERIA_PRIMA", ...kilos });
    for (const deposito of [dep, depOtra]) {
      for (const articulo of [harina.producto, queso.producto]) {
        valorDe(
          await stock.registrarEntrada(e.gerente, {
            clave: nuevoId(),
            depositoId: deposito,
            motivo: "COMPRA",
            renglones: [{ productoId: articulo, cantidad: "10", unidadId: "KILOGRAMO" }],
          }),
        );
      }
    }
    const masa = await productoDeBase(m.dueno, e.empresa, { clase: "ELABORADO", ...kilos });
    await guardar(e, masa, 0, "1", [{ ingrediente: harina.producto, bruto: "1" }]);
    const plato = await productoDeBase(m.dueno, e.empresa, { clase: "VENDIBLE" });
    await m.precio({
      empresa: e.empresa,
      producto: plato,
      precio: "1000",
      desde: "2026-01-01T00:00:00Z",
    });
    await guardar(e, plato, 0, "1", [{ ingrediente: masa, bruto: "1" }]);
    await propia(e, masa, e.sucursal, 1, [{ articulo: queso.articulo, cantidad: "1" }]);

    await venderPorCuenta(e, e.sucursal, plato, "1");
    expect(await existencia(dep, queso.articulo)).toBe("9.0000");
    expect(await existencia(dep, harina.articulo)).toBe("10.0000");
    await venderPorCuenta(e, e.otraSucursal, plato, "1");
    expect(await existencia(depOtra, harina.articulo)).toBe("9.0000");
    expect(await existencia(depOtra, queso.articulo)).toBe("10.0000");
  });

  it("aislamiento: la propia de una empresa no se usa en la venta de otra", async () => {
    const a = await escenario();
    const b = await escenario(false);
    await venderPorCuenta(b.e, b.e.sucursal, b.plato, "3");
    expect(await existencia(b.dep, b.harina.articulo)).toBe("9.7000");
    expect(await existencia(b.dep, b.queso.articulo)).toBe("10.0000");
    expect(await existencia(a.dep, a.queso.articulo)).toBe("10.0000");
  });

  it("concurrencia: una venta a la vez que se guarda una versión nueva de la propia usa UNA versión completa (nunca una mezcla) y sella la que usó", async () => {
    const { e, dep, queso, plato, propiaId } = await escenario();
    const [venta, nueva] = await Promise.all([
      venderPorCuenta(e, e.sucursal, plato, "2"),
      propia(e, plato, e.sucursal, 2, [{ articulo: queso.articulo, cantidad: "0.8" }]),
    ]);
    const sellada = (await composicionesSelladas(venta.ejemplarId)).map((f) => f.composicion_id);
    expect(sellada).toHaveLength(1);
    const restante = await existencia(dep, queso.articulo);
    if (sellada[0] === propiaId) expect(restante).toBe("9.0000");
    else {
      expect(sellada[0]).toBe(nueva);
      expect(restante).toBe("8.4000");
    }
  });

  it("concurrencia: dos cierres de la misma cuenta a la vez descuentan una sola vez", async () => {
    const { e, dep, queso, plato } = await escenario();
    const cuenta = nuevoId();
    valorDe(await m.casos.abrirCuenta(e.gerente, { cuentaId: cuenta, sucursalId: e.sucursal }));
    valorDe(
      await m.casos.agregarLinea(e.gerente, {
        cuentaId: cuenta,
        lineaId: nuevoId(),
        productoId: plato,
        opcionIds: [],
        cantidad: "2",
      }),
    );
    const ejemplarId = nuevoId();
    await Promise.all([
      firme(() => m.casos.cerrarCuenta(e.gerente, { cuentaId: cuenta, ejemplarId })),
      firme(() => m.casos.cerrarCuenta(e.gerente, { cuentaId: cuenta, ejemplarId })),
    ]);
    expect(await existencia(dep, queso.articulo)).toBe("9.0000");
  });

  // ---- la orden de producción -----------------------------------------------------------------------------------------------------

  const consultasDeProduccion = () =>
    crearConsultasDeProduccion({ transacciones: m.entorno as never, reglas: m.reglas });

  it("la orden abierta en la sucursal con propia usa y sella la propia; en otra sucursal, la central; «la receta cambió» se calcula por ámbito", async () => {
    const e = await m.escenario();
    // Esta prueba mira qué receta rige, no el control: PERMITIR explícito (sin fila el control nace en AVISAR, DEC-STK-011).
    await nivelDeBase(m.dueno, e.empresa, "PERMITIR");
    const dep = await depositoDeBase(m.dueno, e, { deVenta: true });
    const destino = await depositoDeBase(m.dueno, e, {});
    const depOtra = await depositoDeBase(m.dueno, e, { sucursal: e.otraSucursal });
    const destinoOtra = await depositoDeBase(m.dueno, e, { sucursal: e.otraSucursal });
    const harina = await articuloDeBase(m.dueno, e, { clase: "MATERIA_PRIMA", ...kilos });
    const queso = await articuloDeBase(m.dueno, e, { clase: "MATERIA_PRIMA", ...kilos });
    for (const deposito of [dep, depOtra]) {
      for (const articulo of [harina.producto, queso.producto]) {
        valorDe(
          await stock.registrarEntrada(e.gerente, {
            clave: nuevoId(),
            depositoId: deposito,
            motivo: "COMPRA",
            renglones: [{ productoId: articulo, cantidad: "10", unidadId: "KILOGRAMO" }],
          }),
        );
      }
    }
    const masa = await articuloDeBase(m.dueno, e, { clase: "ELABORADO", ...kilos });
    await guardar(e, masa.producto, 0, "8", [{ ingrediente: harina.producto, bruto: "6" }]);
    const propiaV1 = await propia(
      e,
      masa.producto,
      e.sucursal,
      1,
      [{ articulo: queso.articulo, cantidad: "4" }],
      "8",
    );
    const abrir = async (origen: string, destinoId: string) =>
      valorDe(
        await (m.produccion as NonNullable<typeof m.produccion>).abrirOrden(e.gerente, {
          id: nuevoId(),
          productoId: masa.producto,
          cantidad: "16",
          unidadId: "KILOGRAMO",
          depositoId: origen,
          depositoDestinoId: destinoId,
          confirmaciones: [],
        }),
      );
    const aqui = await abrir(dep, destino);
    const alla = await abrir(depOtra, destinoOtra);
    expect(aqui.esperados.map((x) => x.productoId)).toEqual([queso.producto]);
    expect(aqui.esperados[0]?.cantidad).toBe("8.0000");
    expect(alla.esperados.map((x) => x.productoId)).toEqual([harina.producto]);
    const selladas = await m.filas<{ id: string; composicion_id: string }>(
      "select id, composicion_id from orden_de_produccion where id = any($1::uuid[])",
      [[aqui.ordenId, alla.ordenId]],
    );
    expect(selladas.find((f) => f.id === aqui.ordenId)?.composicion_id).toBe(propiaV1);
    expect(selladas.find((f) => f.id === alla.ordenId)?.composicion_id).not.toBe(propiaV1);

    const cambio = async (ordenId: string) => {
      const ficha = await consultasDeProduccion().fichaDeOrden(e.gerente, { ordenId });
      return ficha.ok ? ficha.valor?.recetaCambiada : undefined;
    };
    expect(await cambio(aqui.ordenId)).toBe(false);
    expect(await cambio(alla.ordenId)).toBe(false);
    // Una versión nueva de la propia: cambió para la orden de su sucursal, no para la de la otra.
    await propia(
      e,
      masa.producto,
      e.sucursal,
      2,
      [{ articulo: queso.articulo, cantidad: "5" }],
      "8",
    );
    expect(await cambio(aqui.ordenId)).toBe(true);
    expect(await cambio(alla.ordenId)).toBe(false);
    // Volver a la central (una propia vacía): rige otro ámbito, así que también cambió para la que sellaba la propia.
    await propia(e, masa.producto, e.sucursal, 3, [], "8");
    expect(await cambio(aqui.ordenId)).toBe(true);
    expect(await cambio(alla.ordenId)).toBe(false);
    // Una orden nueva en la sucursal, ahora que volvió a la central, usa la central.
    const despues = await abrir(dep, destino);
    expect(despues.esperados.map((x) => x.productoId)).toEqual([harina.producto]);
    expect(await cambio(despues.ordenId)).toBe(false);
  });

  // ---- el costo -------------------------------------------------------------------------------------------------------------------

  it("el costo con sucursal usa la sub-receta que rige ahí; sin sucursal, la central (como siempre)", async () => {
    const { e, harina, queso } = await escenario(false);
    const masa = await productoDeBase(m.dueno, e.empresa, { clase: "ELABORADO", ...kilos });
    await guardar(e, masa, 0, "8", [{ ingrediente: harina.producto, bruto: "6" }]);
    const plato = await productoDeBase(m.dueno, e.empresa, { clase: "VENDIBLE" });
    await guardar(e, plato, 0, "1", [{ ingrediente: masa, bruto: "1" }]);
    await propia(e, masa, e.sucursal, 1, [{ articulo: queso.articulo, cantidad: "0.5" }]);
    const costoDe = (sucursal: string | null) =>
      transacciones.ejecutar({ contexto: e.gerente, soloLectura: true }, async (tx) => {
        const version = await tx.composicionesDeStock.ultimaVersion(e.empresa as never, plato);
        if (version === null) throw new Error("el plato no tiene receta");
        return ok(
          await costoPorUnidadDeLaVersion(tx, e.gerente, "TODAS", version, new Map(), sucursal),
        );
      });
    // Central: 6 kg de harina a $100 ÷ rinde 8 = $75 por kilo de masa. Propia: 0,5 kg de queso a $200 por kilo de masa = $100.
    expect(valorDe(await costoDe(null))).toBe("75.000000");
    expect(valorDe(await costoDe(e.sucursal))).toBe("100.000000");
    expect(valorDe(await costoDe(e.otraSucursal))).toBe("75.000000");
  });
});
