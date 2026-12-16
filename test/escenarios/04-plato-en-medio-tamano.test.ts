import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { valorDe } from "../integracion/ventas-apoyo";
import { ESCENARIOS } from "./catalogo";
import { armarElDado, type ElDado } from "./dado";

/**
 * Escenario 4: una milanesa que se vende entera (factor 1) o en media porción (factor 0,5), con un adicional de queso que consume 100 g y ESCALA con el tamaño. Vender 2 medias baja
 * lo mismo que 1 entera en lo que escala con el tamaño (el queso); la receta base de la milanesa (200 g de carne por porción vendida) NO escala con el tamaño: hoy el factor solo
 * toca las opciones marcadas «escala con el tamaño» (`explosion.ts`, paso 5). Si el negocio quiere que la media porción lleve la mitad de la receta base, este escenario es el que lo muestra.
 * Repetir la venta con la misma clave no descuenta dos veces y otra empresa no ve ni cambia ese stock.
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
   * DADO una empresa con 10 kg de carne y 5 kg de queso, una milanesa (200 g de carne por porción) que se vende «Entera» (factor 1, $2000) o «Media» (factor 0,5, $1200), y un
   * adicional «Queso» que consume 100 g y escala con el tamaño.
   */
  const mundo = async () => {
    const empresa = await d.empresa();
    const carne = await d.insumo(empresa, { existencia: "10000", unidad: "GRAMO" });
    const queso = await d.insumo(empresa, { existencia: "5000", unidad: "GRAMO" });
    const milanesa = await d.plato(empresa, { precio: null, receta: [[carne, "200"]] });
    const { m } = d;
    const e = empresa.e;
    await m.dueno.query("begin");
    let entera: { opcion: string; version: string };
    let media: { opcion: string; version: string };
    let extraQueso: { opcion: string; version: string };
    try {
      const tamano = await m.grupoDeBase(e.empresa, milanesa, {
        clase: "VARIANTE",
        esTamano: true,
        nombre: "Tamano",
      });
      entera = await m.opcionDeBase(e.empresa, milanesa, tamano, {
        nombre: "Entera",
        factor: "1",
        orden: 1,
      });
      media = await m.opcionDeBase(e.empresa, milanesa, tamano, {
        nombre: "Media",
        factor: "0.5",
        orden: 2,
      });
      const extras = await m.grupoDeBase(e.empresa, milanesa, {
        clase: "ADICIONAL",
        nombre: "Extras",
      });
      extraQueso = await m.opcionDeBase(e.empresa, milanesa, extras, { nombre: "Queso" });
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
        producto: milanesa,
        opcion,
        precio,
        desde: "2026-01-01T00:00:00Z",
      });
    }
    /** CUANDO se vende esa cantidad de milanesas del tamaño dado, con queso. */
    const vender = async (
      tamanoElegido: { opcion: string },
      cantidad: string,
      ejemplarId?: string,
    ) => {
      const venta = await d.venderYCerrar(
        empresa,
        [
          {
            producto: milanesa,
            cantidad,
            extra: { varianteId: tamanoElegido.opcion, opcionIds: [extraQueso.opcion] },
          },
        ],
        ejemplarId,
      );
      valorDe(await venta.cerrar());
      return venta;
    };
    return { empresa, carne, queso, entera, media, vender };
  };

  it("CUANDO vendo 2 medias con queso ENTONCES baja el queso de UNA entera (100 g) y la receta base de las 2 porciones (400 g de carne)", async () => {
    const { empresa, carne, queso, media, vender } = await mundo();

    const venta = await vender(media, "2");

    const salidas = await d.salidasDeLaVenta(venta.ejemplarId);
    expect(salidas).toHaveLength(2);
    expect(salidas).toEqual(
      expect.arrayContaining([
        { articulo: queso.articulo, cantidad: "-100.0000" },
        { articulo: carne.articulo, cantidad: "-400.0000" },
      ]),
    );
    expect(await d.existencia(empresa, queso.articulo)).toBe("4900.0000");
    expect(await d.existencia(empresa, carne.articulo)).toBe("9600.0000");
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
    const { empresa, carne, queso, media, vender } = await mundo();
    const venta = await vender(media, "2");

    const repetida = valorDe(await venta.cerrar());

    expect(repetida).toMatchObject({ yaEstabaCerrada: true });
    expect(await d.movimientosDeSalida(venta.ejemplarId)).toBe(1);
    expect(await d.existencia(empresa, queso.articulo)).toBe("4900.0000");
    expect(await d.existencia(empresa, carne.articulo)).toBe("9600.0000");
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
