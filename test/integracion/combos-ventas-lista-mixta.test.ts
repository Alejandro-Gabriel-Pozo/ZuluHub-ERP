import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import type { ComponenteDeConjunto } from "../../src/modulos/catalogo/dominio/conjuntos";
import { productoId } from "../../src/modulos/catalogo/dominio/identificadores";
import {
  crearCasosDeUsoDeStock,
  type CasosDeUsoDeStock,
  type TxDeStock,
} from "../../src/modulos/stock/publico";
import type { Transacciones } from "../../src/puertos/transacciones";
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
 * Vender una promoción con un lugar de platos de varias secciones (0190, dueño 15/12/2026: «Sí, avanzá con mezclar secciones»), con la base real y stock real: el
 * cliente elige una gaseosa (sección Bebidas) y un agua (sección Sin alcohol) del mismo lugar, la línea sale al precio del combo, la unidad se sella con cada plato
 * y, al cerrar la cuenta, stock descuenta lo elegido de cada uno. Un plato que la lista no nombra aunque sea de la carta, o uno sin precio, no se puede elegir;
 * un clic doble deja una sola línea. Previene: ofrecer al vender lo que la promoción no incluye, descontar el plato equivocado y una línea duplicada.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 300_000 });

describe.skipIf(base === null)("combos: vender una promoción con lista de varias secciones", () => {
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

  /** Una empresa con depósito de venta y tres bebidas de reventa con 10 en existencia: gaseosa (Bebidas), agua (Sin alcohol) y jugo (Bebidas, fuera de la lista). */
  const mundo = async () => {
    const e: EscenarioDeVentas = await m.escenario();
    const dep = await depositoDeBase(m.dueno, e, { deVenta: true });
    const bebidas = await seccionParaCombos(m, e.empresa, "Bebidas");
    const sinAlcohol = await seccionParaCombos(m, e.empresa, "Sin alcohol");
    const bebida = async (seccion: string, conPrecio = true) => {
      const a = await articuloDeBase(m.dueno, e, { clase: "REVENTA" });
      await m.dueno.query("update producto set seccion_de_vidriera_id = $2 where id = $1", [
        a.producto,
        seccion,
      ]);
      if (conPrecio) {
        await m.precio({
          empresa: e.empresa,
          producto: a.producto,
          precio: "1000",
          desde: "2026-01-01T00:00:00Z",
        });
      }
      valorDe(
        await stock.registrarEntrada(e.gerente, {
          clave: nuevoId(),
          depositoId: dep,
          motivo: "COMPRA",
          renglones: [{ productoId: a.producto, cantidad: "10", unidadId: "UNIDAD" }],
        }),
      );
      return a;
    };
    const gaseosa = await bebida(bebidas);
    const agua = await bebida(sinAlcohol);
    const jugo = await bebida(bebidas);
    const sinPrecio = await bebida(sinAlcohol, false);
    const plato = (producto: string) => ({
      productoId: productoId(producto),
      varianteOpcionId: null,
      opcionIds: [],
      medidas: [],
    });
    const componentes: ComponenteDeConjunto[] = [
      {
        tipo: "ELECCION_EN_LISTA",
        cantidad: 2,
        platos: [plato(gaseosa.producto), plato(agua.producto), plato(sinPrecio.producto)],
      },
    ];
    const combo = await crearComboParaVender(m, e, componentes, "1500");
    return { e, dep, gaseosa, agua, jugo, sinPrecio, combo };
  };
  type Mundo = Awaited<ReturnType<typeof mundo>>;

  const pedido = (
    w: Mundo,
    cuenta: string,
    lineaId: string,
    platos: readonly [string, string],
  ) => ({
    cuentaId: cuenta,
    lineaId,
    productoId: w.combo,
    elecciones: platos.map((producto, i) => ({
      posicion: 1,
      unidad: i + 1,
      productoId: producto,
      opcionIds: [],
    })),
  });
  const abrirCuenta = async (w: Mundo) => {
    const cuenta = nuevoId();
    valorDe(await m.casos.abrirCuenta(w.e.gerente, { cuentaId: cuenta, sucursalId: w.e.sucursal }));
    return cuenta;
  };
  const lineasDe = (cuenta: string) =>
    m.contar("select count(*) as n from linea_cuenta where cuenta_id = $1", [cuenta]);
  const renglonesDelEjemplar = (ejemplarId: string) =>
    m.filas<{ articulo_id: string; cantidad: string }>(
      `select r.articulo_id, r.cantidad::text as cantidad from renglon_de_movimiento r
         join movimiento_de_stock s on s.id = r.movimiento_id
        where s.origen_tipo = 'EJEMPLAR_DE_TICKET' and s.origen_id = $1 and s.clase = 'SALIDA'
        order by r.articulo_id`,
      [ejemplarId],
    );

  it("una gaseosa y un agua de secciones distintas: la línea sale al precio del combo, sella cada plato y al cerrar descuenta cada uno una vez", async () => {
    const w = await mundo();
    const cuenta = await abrirCuenta(w);
    const linea = nuevoId();
    valorDe(
      await m.casos.agregarLineaDeConjunto(
        w.e.operador,
        pedido(w, cuenta, linea, [w.gaseosa.producto, w.agua.producto]),
      ),
    );
    expect(
      await m.filas<{ producto_id: string; precio_unitario: string }>(
        `select k.producto_id, l.precio_unitario::text as precio_unitario from linea_cuenta_componente k
           join linea_cuenta l on l.id = k.linea_id where k.linea_id = $1 order by k.unidad`,
        [linea],
      ),
    ).toEqual([
      { producto_id: w.gaseosa.producto, precio_unitario: "1500.000000" },
      { producto_id: w.agua.producto, precio_unitario: "1500.000000" },
    ]);
    const ejemplarId = nuevoId();
    valorDe(await m.casos.cerrarCuenta(w.e.gerente, { cuentaId: cuenta, ejemplarId }));
    expect(await renglonesDelEjemplar(ejemplarId)).toEqual(
      [
        { articulo_id: w.gaseosa.articulo, cantidad: "-1.0000" },
        { articulo_id: w.agua.articulo, cantidad: "-1.0000" },
      ].sort((a, b) => a.articulo_id.localeCompare(b.articulo_id)),
    );
    expect(await existenciaDe(m.dueno, w.dep, w.gaseosa.articulo)).toBe("9.0000");
    expect(await existenciaDe(m.dueno, w.dep, w.agua.articulo)).toBe("9.0000");
    expect(await existenciaDe(m.dueno, w.dep, w.jugo.articulo)).toBe("10.0000");
  });

  it("un plato que la lista no nombra (aunque sea de la carta) o que no tiene precio: ELECCION_INVALIDA y no escribe nada", async () => {
    const w = await mundo();
    const cuenta = await abrirCuenta(w);
    for (const intruso of [w.jugo.producto, w.sinPrecio.producto]) {
      expect(
        await m.casos.agregarLineaDeConjunto(
          w.e.operador,
          pedido(w, cuenta, nuevoId(), [w.gaseosa.producto, intruso]),
        ),
      ).toEqual({ ok: false, error: { error: "ELECCION_INVALIDA", posicion: 1, unidad: 2 } });
    }
    expect(await lineasDe(cuenta)).toBe(0);
  });

  it("repetir la misma línea devuelve la misma (yaExistia) y un clic doble a la vez deja una sola línea", async () => {
    const w = await mundo();
    const cuenta = await abrirCuenta(w);
    const p = pedido(w, cuenta, nuevoId(), [w.agua.producto, w.agua.producto]);
    valorDe(await m.casos.agregarLineaDeConjunto(w.e.operador, p));
    expect(await m.casos.agregarLineaDeConjunto(w.e.operador, p)).toMatchObject({
      ok: true,
      valor: { posicion: 1, yaExistia: true },
    });
    const otra = pedido(w, cuenta, nuevoId(), [w.gaseosa.producto, w.agua.producto]);
    const dobles = await Promise.all([
      m.casos.agregarLineaDeConjunto(w.e.operador, otra),
      m.casos.agregarLineaDeConjunto(w.e.operador, otra),
    ]);
    expect(dobles.filter((r) => r.ok && !r.valor.yaExistia)).toHaveLength(1);
    for (const r of dobles) {
      if (!r.ok) expect(r.error).toBe("LINEA_ID_EN_USO");
    }
    expect(await lineasDe(cuenta)).toBe(2);
  });
});
