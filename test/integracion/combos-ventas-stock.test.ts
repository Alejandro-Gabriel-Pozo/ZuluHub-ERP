import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import type { ComponenteDeConjunto } from "../../src/modulos/catalogo/dominio/conjuntos";
import { productoId, seccionDeCartaId } from "../../src/modulos/catalogo/dominio/identificadores";
import {
  crearCasosDeUsoDeStock,
  type CasosDeUsoDeStock,
  type TxDeStock,
} from "../../src/modulos/stock/publico";
import type { Transacciones } from "../../src/puertos/transacciones";
import { nombreAlAzarDeProducto } from "./catalogo-apoyo";
import { crearComboParaVender, seccionParaCombos } from "./combos-ventas-apoyo";
import { articuloDeBase, depositoDeBase, existenciaDe } from "./stock-apoyo";
import {
  REGLAS_DE_PRUEBA_CON_STOCK,
  montarVentas,
  nuevoId,
  valorDe,
  type EscenarioDeVentas,
  type MundoDeVentas,
} from "./ventas-apoyo";

/**
 * Vender un combo con stock real (E8 §3.5): al cerrar la cuenta, stock descuenta lo que se ELIGIÓ en cada unidad (dos gaseosas iguales, como una línea de 2) y
 * nunca el combo, que no tiene receta ni artículo; una unidad sin receta no frena la venta. Con stock apagado la línea no descuenta. Previene: descontar el combo en
 * vez de la gaseosa elegida, o no descontarla.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 300_000 });

describe.skipIf(base === null)("combos: vender una promoción con stock", () => {
  let m: MundoDeVentas;
  let stock: CasosDeUsoDeStock;

  beforeAll(async () => {
    if (base === null) return;
    m = await montarVentas(base, { stock: true, conexiones: 8 });
    stock = crearCasosDeUsoDeStock({
      transacciones: m.entorno as unknown as Transacciones<TxDeStock>,
      reglas: REGLAS_DE_PRUEBA_CON_STOCK,
    });
  });
  afterAll(async () => {
    if (base !== null) await m.cerrar();
  });

  /** Una empresa con depósito de venta, una gaseosa de reventa con 10 en existencia y una hamburguesa sin receta; el combo: hamburguesa + 2 bebidas a elegir. */
  const mundo = async () => {
    const e: EscenarioDeVentas = await m.escenario();
    const dep = await depositoDeBase(m.dueno, e, { deVenta: true });
    const bebidas = await seccionParaCombos(m, e.empresa, "Bebidas");
    const gaseosa = await articuloDeBase(m.dueno, e, { clase: "REVENTA" });
    await m.dueno.query("update producto set seccion_de_vidriera_id = $2 where id = $1", [
      gaseosa.producto,
      bebidas,
    ]);
    await m.precio({
      empresa: e.empresa,
      producto: gaseosa.producto,
      precio: "1000",
      desde: "2026-01-01T00:00:00Z",
    });
    valorDe(
      await stock.registrarEntrada(e.gerente, {
        clave: nuevoId(),
        depositoId: dep,
        motivo: "COMPRA",
        renglones: [{ productoId: gaseosa.producto, cantidad: "10", unidadId: "UNIDAD" }],
      }),
    );
    const hamburguesa = await m.productoVendible(e.empresa, "4000", {
      nombre: nombreAlAzarDeProducto("Hamburguesa"),
    });
    const componentes: ComponenteDeConjunto[] = [
      { tipo: "FIJO", cantidad: 1, productoId: productoId(hamburguesa), varianteOpcionId: null },
      {
        tipo: "ELECCION_EN_SECCION",
        cantidad: 2,
        seccionDeCartaId: seccionDeCartaId(bebidas),
        platos: [],
      },
    ];
    const combo = await crearComboParaVender(m, e, componentes);
    return { e, dep, gaseosa, combo };
  };
  type Mundo = Awaited<ReturnType<typeof mundo>>;

  const venderCombo = async ({ e, gaseosa, combo }: Mundo) => {
    const cuenta = nuevoId();
    valorDe(await m.casos.abrirCuenta(e.gerente, { cuentaId: cuenta, sucursalId: e.sucursal }));
    const linea = nuevoId();
    valorDe(
      await m.casos.agregarLineaDeConjunto(e.gerente, {
        cuentaId: cuenta,
        lineaId: linea,
        productoId: combo,
        elecciones: [
          { posicion: 1, unidad: 1, opcionIds: [] },
          { posicion: 2, unidad: 1, productoId: gaseosa.producto, opcionIds: [] },
          { posicion: 2, unidad: 2, productoId: gaseosa.producto, opcionIds: [] },
        ],
      }),
    );
    const ejemplarId = nuevoId();
    valorDe(await m.casos.cerrarCuenta(e.gerente, { cuentaId: cuenta, ejemplarId }));
    return { linea, ejemplarId };
  };
  const controla = async (linea: string) =>
    (
      await m.filas<{ controla_stock: boolean }>(
        "select controla_stock from linea_cuenta where id = $1",
        [linea],
      )
    )[0]?.controla_stock;
  const renglonesDelEjemplar = (ejemplarId: string) =>
    m.filas<{ articulo_id: string; cantidad: string }>(
      `select r.articulo_id, r.cantidad::text as cantidad from renglon_de_movimiento r
         join movimiento_de_stock s on s.id = r.movimiento_id
        where s.origen_tipo = 'EJEMPLAR_DE_TICKET' and s.origen_id = $1 and s.clase = 'SALIDA'`,
      [ejemplarId],
    );

  it("cerrar una cuenta con un combo descuenta las gaseosas ELEGIDAS (sumadas, en un renglón) y nunca el combo; la hamburguesa sin receta no frena la venta", async () => {
    const w = await mundo();
    const { linea, ejemplarId } = await venderCombo(w);
    expect(await controla(linea)).toBe(true);
    expect(await renglonesDelEjemplar(ejemplarId)).toEqual([
      { articulo_id: w.gaseosa.articulo, cantidad: "-2.0000" },
    ]);
    expect(await existenciaDe(m.dueno, w.dep, w.gaseosa.articulo)).toBe("8.0000");
  });

  it("con stock apagado el combo se vende igual, la línea no descuenta y no hay movimiento", async () => {
    const w = await mundo();
    m.apagarStock();
    try {
      const { linea, ejemplarId } = await venderCombo(w);
      expect(await controla(linea)).toBe(false);
      expect(await renglonesDelEjemplar(ejemplarId)).toEqual([]);
      expect(await existenciaDe(m.dueno, w.dep, w.gaseosa.articulo)).toBe("10.0000");
    } finally {
      m.encenderStock();
    }
  });
});
