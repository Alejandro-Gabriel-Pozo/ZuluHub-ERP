import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import type { ComponenteDeConjunto } from "../../src/modulos/catalogo/dominio/conjuntos";
import { productoId, seccionDeCartaId } from "../../src/modulos/catalogo/dominio/identificadores";
import { crearComboParaVender, seccionParaCombos } from "../integracion/combos-ventas-apoyo";
import { articuloDeBase } from "../integracion/stock-apoyo";
import { nuevoId, valorDe } from "../integracion/ventas-apoyo";
import { ESCENARIOS } from "./catalogo";
import { armarElDado, type ElDado } from "./dado";

/**
 * SITUACIÓN REAL (Hoteles del Neuquén, bar / parador): el «Combo hamburguesa + 2 bebidas» a $5000 (por separado serían $4000 + 2 × $1000 = $6000). Al cerrar la cuenta el ticket sale por
 * el precio de la promoción y baja el stock de cada componente (lo que lleva la receta de la hamburguesa y las 2 gaseosas ELEGIDAS), nunca el combo, que no tiene artículo ni receta.
 * Anular el ticket devuelve todo el stock una sola vez (aunque se anule dos veces). Repetir el cierre con la misma clave no descuenta dos veces y otra empresa no ve ni cambia ese stock.
 *
 * FUENTE: combos, vender una promoción con stock (E8 §3.5; `combos-ventas-stock.test.ts`), explosión de lo vendido (E5 §3.3) y anulación del ticket con devolución al stock (`ventas-stock.test.ts`).
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 300_000, hookTimeout: 300_000 });

describe.skipIf(base === null)(ESCENARIOS.COMBO_O_PROMOCION.titulo, () => {
  let d: ElDado;
  beforeAll(async () => {
    if (base === null) return;
    d = await armarElDado(base);
  });
  afterAll(async () => {
    if (base !== null) await d.cerrar();
  });

  /**
   * DADO una empresa con 10 kg de carne, 20 panes y 10 gaseosas ($1000 cada una, en la sección «Bebidas»), una hamburguesa ($4000) que lleva 200 g de carne y 1 pan, y la promoción
   * a $5000 con la hamburguesa fija y 2 bebidas de esa sección a elegir.
   */
  const mundo = async () => {
    const empresa = await d.empresa();
    const { m } = d;
    const e = empresa.e;
    const carne = await d.insumo(empresa, {
      existencia: "10000",
      unidad: "GRAMO",
      nombre: "Carne molida",
    });
    const pan = await d.insumo(empresa, { existencia: "20", nombre: "Pan de hamburguesa" });
    const hamburguesa = await d.plato(empresa, {
      nombre: "Hamburguesa completa",
      precio: "4000",
      receta: [
        [carne, "200"],
        [pan, "1"],
      ],
    });
    const bebidas = await seccionParaCombos(m, e.empresa, "Bebidas");
    const gaseosa = await articuloDeBase(m.dueno, e, { clase: "REVENTA" });
    await m.dueno.query("update producto set seccion_de_carta_id = $2 where id = $1", [
      gaseosa.producto,
      bebidas,
    ]);
    await d.ponerNombre(gaseosa.producto, "Gaseosa cola");
    await m.precio({
      empresa: e.empresa,
      producto: gaseosa.producto,
      precio: "1000",
      desde: "2026-01-01T00:00:00Z",
    });
    valorDe(
      await d.stock.registrarEntrada(e.gerente, {
        clave: nuevoId(),
        depositoId: empresa.dep,
        motivo: "COMPRA",
        renglones: [{ productoId: gaseosa.producto, cantidad: "10", unidadId: "UNIDAD" }],
      }),
    );
    const componentes: ComponenteDeConjunto[] = [
      { tipo: "FIJO", cantidad: 1, productoId: productoId(hamburguesa), varianteOpcionId: null },
      {
        tipo: "ELECCION_EN_SECCION",
        cantidad: 2,
        seccionDeCartaId: seccionDeCartaId(bebidas),
        platos: [],
      },
    ];
    const combo = await crearComboParaVender(m, e, componentes, "5000");

    /** CUANDO se agrega la promoción con las 2 gaseosas elegidas y se cierra la cuenta (repetir el mismo `ejemplarId` es repetir la venta). */
    const vender = async (ejemplarId: string = nuevoId(), cuentaId: string = nuevoId()) => {
      valorDe(await m.casos.abrirCuenta(e.gerente, { cuentaId, sucursalId: e.sucursal }));
      valorDe(
        await m.casos.agregarLineaDeConjunto(e.gerente, {
          cuentaId,
          lineaId: nuevoId(),
          productoId: combo,
          elecciones: [
            { posicion: 1, unidad: 1, opcionIds: [] },
            { posicion: 2, unidad: 1, productoId: gaseosa.producto, opcionIds: [] },
            { posicion: 2, unidad: 2, productoId: gaseosa.producto, opcionIds: [] },
          ],
        }),
      );
      const cerrar = () => m.casos.cerrarCuenta(e.gerente, { cuentaId, ejemplarId });
      return { ejemplarId, cerrar, cerrada: valorDe(await cerrar()) };
    };
    return { empresa, carne, pan, gaseosa, combo, vender };
  };

  it("CUANDO vendo la promoción ENTONCES el ticket sale a $5000 (no $6000) y bajan 200 g de carne, 1 pan y 2 gaseosas, sin tocar el combo", async () => {
    const { empresa, carne, pan, gaseosa, combo, vender } = await mundo();

    const venta = await vender();

    expect(await d.totalDelEjemplar(venta.ejemplarId)).toBe("5000.00");
    const salidas = await d.salidasDeLaVenta(venta.ejemplarId);
    expect(salidas).toHaveLength(3);
    expect(salidas).toEqual(
      expect.arrayContaining([
        { articulo: carne.articulo, cantidad: "-200.0000" },
        { articulo: pan.articulo, cantidad: "-1.0000" },
        { articulo: gaseosa.articulo, cantidad: "-2.0000" },
      ]),
    );
    expect(await d.existencia(empresa, carne.articulo)).toBe("9800.0000");
    expect(await d.existencia(empresa, pan.articulo)).toBe("19.0000");
    expect(await d.existencia(empresa, gaseosa.articulo)).toBe("8.0000");
    expect(
      await d.m.contar("select count(*) as n from articulo_de_stock where producto_id = $1", [
        combo,
      ]),
    ).toBe(0);
  });

  it("CUANDO repito el cierre de la misma venta ENTONCES no cobra ni descuenta dos veces", async () => {
    const { empresa, carne, gaseosa, vender } = await mundo();
    const venta = await vender();

    const repetida = valorDe(await venta.cerrar());

    expect(repetida).toMatchObject({ ticketId: venta.cerrada.ticketId, yaEstabaCerrada: true });
    expect(await d.movimientosDeSalida(venta.ejemplarId)).toBe(1);
    expect(await d.totalDelEjemplar(venta.ejemplarId)).toBe("5000.00");
    expect(await d.existencia(empresa, carne.articulo)).toBe("9800.0000");
    expect(await d.existencia(empresa, gaseosa.articulo)).toBe("8.0000");
  });

  it("CUANDO anulo el ticket de la promoción ENTONCES el stock vuelve entero y anular otra vez no devuelve dos veces", async () => {
    const { empresa, carne, pan, gaseosa, vender } = await mundo();
    const venta = await vender();
    const anular = d.anulacion(empresa, {
      ticketId: venta.cerrada.ticketId,
      ejemplarId: venta.ejemplarId,
    });

    const primera = valorDe(await anular());
    const repetida = valorDe(await anular());

    expect(primera.yaExistia).toBe(false);
    expect(repetida.yaExistia).toBe(true);
    expect(await d.movimientosDeAnulacion(venta.ejemplarId)).toBe(1);
    expect(await d.existencia(empresa, carne.articulo)).toBe("10000.0000");
    expect(await d.existencia(empresa, pan.articulo)).toBe("20.0000");
    expect(await d.existencia(empresa, gaseosa.articulo)).toBe("10.0000");
  });

  it("CUANDO otra empresa mira o intenta mover ese stock ENTONCES no ve nada y su intento se rechaza", async () => {
    const { empresa, carne, vender } = await mundo();
    const otra = await d.empresa();
    await vender();

    const lo = await d.queLaOtraEmpresaNoVeNiCambia(empresa, otra, carne);

    expect(lo).toEqual({
      articulosAjenosQueVe: 0,
      depositoAjenoQueVe: 0,
      intento: { ok: false, error: "DEPOSITO_NO_ENCONTRADO" },
    });
    expect(await d.existencia(empresa, carne.articulo)).toBe("9800.0000");
  });
});
