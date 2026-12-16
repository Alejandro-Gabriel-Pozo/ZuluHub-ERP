import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { valorDe } from "../integracion/ventas-apoyo";
import { ESCENARIOS } from "./catalogo";
import { armarElDado, type ElDado } from "./dado";

/**
 * SITUACIÓN REAL (Hoteles del Neuquén, restaurante del hotel): la «Pizza muzzarella» se vende entera o como «media pizza». Es una VARIANTE DE TAMAÑO con factor (Entera 1, Media 0,5), la
 * que existe en el código; no una fracción de la cantidad vendida ni la perilla `composiciones_por_tamano` (sin consumidor en `src/modulos`). El adicional «Extra muzzarella» consume
 * 100 g y ESCALA con el tamaño. Vender 2 medias baja lo mismo que 1 entera en lo que escala con el tamaño (la muzzarella extra); la receta base (250 g de harina por pizza vendida)
 * NO escala con el tamaño: hoy el factor solo toca las opciones marcadas «escala con el tamaño». Eso es conducta actual a revisar si el negocio espera que la media pizza lleve la mitad
 * de la masa: no se marcó como correcto, solo como lo que hace el sistema. Repetir el cierre con la misma clave no descuenta dos veces y otra empresa no ve ni cambia ese stock.
 *
 * FUENTE: factor de tamaño de la variante sellada en la línea (paso 5 de `src/modulos/stock/dominio/explosion.ts`, E5 §3.3; P18 y «el sellado de la variante» en `stock-ventas.test.ts` y `ventas-stock.test.ts`).
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 300_000, hookTimeout: 300_000 });

describe.skipIf(base === null)(ESCENARIOS.PLATO_EN_MEDIO_TAMANO.titulo, () => {
  let d: ElDado;
  beforeAll(async () => {
    if (base === null) return;
    d = await armarElDado(base);
  });
  afterAll(async () => {
    if (base !== null) await d.cerrar();
  });

  /**
   * DADO una empresa con 10 kg de harina y 5 kg de muzzarella, la «Pizza muzzarella» (250 g de harina por pizza) que se vende «Entera» (factor 1, $2000) o «Media» (factor 0,5, $1200), y un
   * adicional «Extra muzzarella» que consume 100 g y escala con el tamaño.
   */
  const mundo = async () => {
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
    const { m } = d;
    const e = empresa.e;
    await m.dueno.query("begin");
    let entera: { opcion: string; version: string };
    let media: { opcion: string; version: string };
    let extraQueso: { opcion: string; version: string };
    try {
      const tamano = await m.grupoDeBase(e.empresa, pizza, {
        clase: "VARIANTE",
        esTamano: true,
        nombre: "Tamano",
      });
      entera = await m.opcionDeBase(e.empresa, pizza, tamano, {
        nombre: "Entera",
        factor: "1",
        orden: 1,
      });
      media = await m.opcionDeBase(e.empresa, pizza, tamano, {
        nombre: "Media",
        factor: "0.5",
        orden: 2,
      });
      const extras = await m.grupoDeBase(e.empresa, pizza, {
        clase: "ADICIONAL",
        nombre: "Extras",
      });
      extraQueso = await m.opcionDeBase(e.empresa, pizza, extras, { nombre: "Extra muzzarella" });
      await m.dueno.query(
        "insert into consumo_de_opcion (empresa_id, version_de_opcion_id, numero, insumo_id, cantidad, escala_con_tamano) values ($1, $2, 1, $3, '100', true)",
        [e.empresa, extraQueso.version, queso.producto],
      );
      await m.dueno.query("commit");
    } catch (error) {
      await m.dueno.query("rollback");
      throw error;
    }
    for (const [opcion, precio] of [
      [entera.opcion, "2000"],
      [media.opcion, "1200"],
    ] as const) {
      await m.precio({
        empresa: e.empresa,
        producto: pizza,
        opcion,
        precio,
        desde: "2026-01-01T00:00:00Z",
      });
    }
    /** CUANDO se vende esa cantidad de pizzas del tamaño dado, con queso. */
    const vender = async (
      tamanoElegido: { opcion: string },
      cantidad: string,
      ejemplarId?: string,
    ) => {
      const venta = await d.venderYCerrar(
        empresa,
        [
          {
            producto: pizza,
            cantidad,
            extra: { varianteId: tamanoElegido.opcion, opcionIds: [extraQueso.opcion] },
          },
        ],
        ejemplarId,
      );
      valorDe(await venta.cerrar());
      return venta;
    };
    return { empresa, harina, queso, entera, media, vender };
  };

  it("CUANDO vendo 2 medias con queso ENTONCES baja el queso de UNA entera (100 g) y la receta base de las 2 porciones (500 g de harina)", async () => {
    const { empresa, harina, queso, media, vender } = await mundo();

    const venta = await vender(media, "2");

    const salidas = await d.salidasDeLaVenta(venta.ejemplarId);
    expect(salidas).toHaveLength(2);
    expect(salidas).toEqual(
      expect.arrayContaining([
        { articulo: queso.articulo, cantidad: "-100.0000" },
        { articulo: harina.articulo, cantidad: "-500.0000" },
      ]),
    );
    expect(await d.existencia(empresa, queso.articulo)).toBe("4900.0000");
    expect(await d.existencia(empresa, harina.articulo)).toBe("9500.0000");
  });

  it("CUANDO vendo 1 entera con queso ENTONCES baja el queso completo (100 g): el doble por porción que la media", async () => {
    const { empresa, queso, entera, vender } = await mundo();

    const venta = await vender(entera, "1");

    expect(await d.salidasDeLaVenta(venta.ejemplarId)).toEqual(
      expect.arrayContaining([{ articulo: queso.articulo, cantidad: "-100.0000" }]),
    );
    expect(await d.existencia(empresa, queso.articulo)).toBe("4900.0000");
  });

  it("CUANDO repito el cierre de la misma venta ENTONCES no descuenta dos veces", async () => {
    const { empresa, harina, queso, media, vender } = await mundo();
    const venta = await vender(media, "2");

    const repetida = valorDe(await venta.cerrar());

    expect(repetida).toMatchObject({ yaEstabaCerrada: true });
    expect(await d.movimientosDeSalida(venta.ejemplarId)).toBe(1);
    expect(await d.existencia(empresa, queso.articulo)).toBe("4900.0000");
    expect(await d.existencia(empresa, harina.articulo)).toBe("9500.0000");
  });

  it("CUANDO otra empresa mira o intenta mover ese stock ENTONCES no ve nada y su intento se rechaza", async () => {
    const { empresa, queso, media, vender } = await mundo();
    const otra = await d.empresa();
    await vender(media, "2");

    const lo = await d.queLaOtraEmpresaNoVeNiCambia(empresa, otra, queso);

    expect(lo).toEqual({
      articulosAjenosQueVe: 0,
      depositoAjenoQueVe: 0,
      intento: { ok: false, error: "DEPOSITO_NO_ENCONTRADO" },
    });
    expect(await d.existencia(empresa, queso.articulo)).toBe("4900.0000");
  });
});
