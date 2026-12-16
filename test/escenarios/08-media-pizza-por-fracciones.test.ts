import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { nuevoId, valorDe } from "../integracion/ventas-apoyo";
import { ESCENARIOS } from "./catalogo";
import { armarElDado, type Empresa, type ElDado } from "./dado";

/**
 * SITUACIÓN REAL (Hoteles del Neuquén, restaurante del hotel): la «Pizza muzzarella» se vende por FRACCIONES (dueño, 16/12/2026: «la pizza va por fracciones, no por la opción Media»): se ofrecen ½ y ⅛ (porciones 2
 * y 8, paso mínimo 0,125) y el precio es el de la pizza entera. Vender ½ cobra la mitad, baja de stock la mitad de la receta y la mitad de lo que consume una opción; ½ + ½ vale lo mismo que una entera y
 * baja el stock una sola vez; una fracción cuyo valor no es centavo exacto se redondea UNA vez, hacia arriba, y el cobro coincide con el ticket; una cantidad que no es múltiplo del paso se rechaza sin
 * escribir nada; repetir la venta (clic doble o reintento) no cobra ni descuenta dos veces; anular devuelve exactamente lo que salió, una sola vez; y otra empresa no ve ni cambia ese stock.
 *
 * FUENTE: fracciones y paso derivado (DEC-0370, `porciones.ts`, migración 0051); importe `precio × cantidad` exacto con redondeo único por ticket (`calcularTicket`, ADR-006); explosión de lo vendido
 * (`src/modulos/stock/dominio/explosion.ts`: suma exacta por ejemplar y redondeo una sola vez); salida única por ejemplar (P9) y espejo al anular.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 300_000, hookTimeout: 300_000 });

describe.skipIf(base === null)(ESCENARIOS.MEDIA_PIZZA_POR_FRACCIONES.titulo, () => {
  let d: ElDado;
  beforeAll(async () => {
    if (base === null) return;
    d = await armarElDado(base);
  });
  afterAll(async () => {
    if (base !== null) await d.cerrar();
  });

  /**
   * DADO una empresa con 10 kg de harina y 5 kg de muzzarella, la «Pizza muzzarella» (250 g de harina por pizza) que se vende por fracciones ½ y ⅛ al precio de la entera, y una caja
   * abierta. Las porciones se cargan con el SQL del dueño de la base (la pantalla las pone con `cambiarFormaDeVenta`, que prueba su propia suite): acá se prueba la VENTA.
   */
  const mundo = async (precio = "9000") => {
    const empresa = await d.empresa();
    const harina = await d.insumo(empresa, {
      existencia: "10000",
      unidad: "GRAMO",
      nombre: "Harina 000",
    });
    const queso = await d.insumo(empresa, {
      existencia: "5000",
      unidad: "GRAMO",
      nombre: "Muzzarella",
    });
    const pizza = await d.plato(empresa, {
      nombre: "Pizza muzzarella",
      precio: null,
      receta: [[harina, "250"]],
    });
    await d.m.dueno.query(
      "update producto set paso_minimo = 0.125, porciones_ofrecidas = array[2, 8] where id = $1",
      [pizza],
    );
    await d.m.precio({
      empresa: empresa.e.empresa,
      producto: pizza,
      precio,
      desde: "2026-01-01T00:00:00Z",
    });
    const caja = await d.cajaAbierta(empresa);
    return { empresa, harina, queso, pizza, caja };
  };
  const venderYCobrarFraccion = async (
    empresa: Empresa,
    caja: Awaited<ReturnType<ElDado["cajaAbierta"]>>,
    pizza: string,
    cantidad: string,
    total: string,
  ) => {
    const pedido = d.pedidoDeMostrador(empresa, caja, { producto: pizza, cantidad, total });
    const venta = valorDe(await d.venderYCobrar(empresa, pedido));
    return { pedido, venta };
  };

  it("CUANDO vendo ½ pizza ENTONCES cobro la mitad ($ 4.500), baja la mitad de la harina (125 g) y el ticket queda cobrado en la caja", async () => {
    const { empresa, harina, pizza, caja } = await mundo();

    const { pedido, venta } = await venderYCobrarFraccion(empresa, caja, pizza, "0.5", "4500.00");

    expect(venta).toMatchObject({ estado: "COBRADO", yaExistia: false });
    expect(await d.totalDelEjemplar(pedido.ejemplarId)).toBe("4500.00");
    expect(await d.cajasDelCobro(venta.ticketId)).toEqual([caja.cajaId]);
    expect(await d.salidasDeLaVenta(pedido.ejemplarId)).toEqual([
      { articulo: harina.articulo, cantidad: "-125.0000" },
    ]);
    expect(await d.existencia(empresa, harina.articulo)).toBe("9875.0000");
  });

  it("CUANDO vendo ½ + ⅛ (0,625) ENTONCES cobro $ 5.625 y bajan 156,25 g de harina, exactos", async () => {
    const { empresa, harina, pizza, caja } = await mundo();

    const { pedido } = await venderYCobrarFraccion(empresa, caja, pizza, "0.625", "5625.00");

    expect(await d.totalDelEjemplar(pedido.ejemplarId)).toBe("5625.00");
    expect(await d.existencia(empresa, harina.articulo)).toBe("9843.7500");
  });

  it("CUANDO vendo ⅛ de una pizza cuyo octavo no es un centavo exacto ($ 9.995) ENTONCES el ticket y el cobro coinciden en $ 1.249,38 (se redondea una sola vez, hacia arriba)", async () => {
    const { empresa, harina, pizza, caja } = await mundo("9995");

    const { pedido, venta } = await venderYCobrarFraccion(empresa, caja, pizza, "0.125", "1249.38");

    expect(venta).toMatchObject({ estado: "COBRADO" });
    expect(await d.totalDelEjemplar(pedido.ejemplarId)).toBe("1249.38");
    expect(await d.existencia(empresa, harina.articulo)).toBe("9968.7500");
  });

  it("CUANDO vendo ½ y ½ en dos líneas ENTONCES vale una pizza entera ($ 9.000) y el stock baja una sola vez (250 g)", async () => {
    const { empresa, harina, pizza } = await mundo();

    const venta = await d.venderYCerrar(empresa, [
      { producto: pizza, cantidad: "0.5" },
      { producto: pizza, cantidad: "0.5" },
    ]);
    valorDe(await venta.cerrar());

    expect(await d.totalDelEjemplar(venta.ejemplarId)).toBe("9000.00");
    expect(await d.movimientosDeSalida(venta.ejemplarId)).toBe(1);
    expect(await d.salidasDeLaVenta(venta.ejemplarId)).toEqual([
      { articulo: harina.articulo, cantidad: "-250.0000" },
    ]);
    expect(await d.existencia(empresa, harina.articulo)).toBe("9750.0000");
  });

  it("CUANDO vendo ½ con una opción que consume 100 g de muzzarella ENTONCES baja la mitad también de lo que consume la opción (50 g)", async () => {
    const { empresa, harina, queso, pizza } = await mundo();
    const extra = await d.opcionQueConsume(empresa, pizza, {
      nombre: "Extra muzzarella",
      consumos: [[queso.producto, "100"]],
    });

    const venta = await d.venderYCerrar(empresa, [
      { producto: pizza, cantidad: "0.5", extra: { opcionIds: [extra] } },
    ]);
    valorDe(await venta.cerrar());

    expect(await d.salidasDeLaVenta(venta.ejemplarId)).toEqual(
      expect.arrayContaining([
        { articulo: harina.articulo, cantidad: "-125.0000" },
        { articulo: queso.articulo, cantidad: "-50.0000" },
      ]),
    );
    expect(await d.existencia(empresa, queso.articulo)).toBe("4950.0000");
  });

  it("CUANDO la cantidad no es múltiplo del paso (0,3) ENTONCES se rechaza y no queda nada escrito", async () => {
    const { empresa, harina, pizza } = await mundo();
    const cuentaId = nuevoId();
    valorDe(
      await d.m.casos.abrirCuenta(empresa.e.gerente, {
        cuentaId,
        sucursalId: empresa.e.sucursal,
      }),
    );

    const rechazada = await d.m.casos.agregarLinea(empresa.e.gerente, {
      cuentaId,
      lineaId: nuevoId(),
      productoId: pizza,
      opcionIds: [],
      cantidad: "0.3",
    });

    expect(rechazada.ok).toBe(false);
    expect(
      await d.m.contar("select count(*) as n from linea_cuenta where cuenta_id = $1", [cuentaId]),
    ).toBe(0);
    expect(await d.existencia(empresa, harina.articulo)).toBe("10000.0000");
  });

  it("CUANDO repito la misma venta de ½ (clic doble o reintento) ENTONCES no cobra ni descuenta dos veces", async () => {
    const { empresa, harina, pizza, caja } = await mundo();
    const { pedido, venta } = await venderYCobrarFraccion(empresa, caja, pizza, "0.5", "4500.00");

    const repetida = valorDe(await d.venderYCobrar(empresa, pedido));

    expect(repetida).toMatchObject({ ticketId: venta.ticketId, yaExistia: true });
    expect(await d.movimientosDeSalida(pedido.ejemplarId)).toBe(1);
    expect(await d.existencia(empresa, harina.articulo)).toBe("9875.0000");
    expect(await d.cajasDelCobro(venta.ticketId)).toEqual([caja.cajaId]);
  });

  it("CUANDO anulo la venta de ½ ENTONCES el stock vuelve a lo que había, y anular otra vez no devuelve dos veces", async () => {
    const { empresa, harina, pizza } = await mundo();
    const venta = await d.venderYCerrar(empresa, [{ producto: pizza, cantidad: "0.5" }]);
    const cerrada = valorDe(await venta.cerrar());
    expect(await d.existencia(empresa, harina.articulo)).toBe("9875.0000");
    const anular = d.anulacion(empresa, {
      ticketId: cerrada.ticketId,
      ejemplarId: venta.ejemplarId,
    });

    const primera = valorDe(await anular());
    const repetida = valorDe(await anular());

    expect(primera.yaExistia).toBe(false);
    expect(repetida.yaExistia).toBe(true);
    expect(await d.movimientosDeAnulacion(venta.ejemplarId)).toBe(1);
    expect(await d.existencia(empresa, harina.articulo)).toBe("10000.0000");
  });

  it("CUANDO otra empresa mira o intenta mover ese stock ENTONCES no ve nada y su intento se rechaza", async () => {
    const { empresa, harina, pizza, caja } = await mundo();
    const otra = await d.empresa();
    await venderYCobrarFraccion(empresa, caja, pizza, "0.5", "4500.00");

    const lo = await d.queLaOtraEmpresaNoVeNiCambia(empresa, otra, harina);

    expect(lo).toEqual({
      articulosAjenosQueVe: 0,
      depositoAjenoQueVe: 0,
      intento: { ok: false, error: "DEPOSITO_NO_ENCONTRADO" },
    });
    expect(await d.existencia(empresa, harina.articulo)).toBe("9875.0000");
  });
});
