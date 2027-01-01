import { describe, expect, it } from "vitest";
import { armarElAlta } from "../../apps/web/ui/plantillas/catalogo/modelo-de-alta-de-producto";
import { armarLaFicha } from "../../apps/web/ui/plantillas/catalogo/modelo-de-ficha-de-producto";
import {
  entradaDeEditarProducto,
  entradaDeEditarSeccionDeCartaDeProducto,
  leerElPedidoDeLaFicha,
} from "../../src/composicion/entradas-de-ficha-de-producto";

/**
 * Un negocio sin comandas ni vidriera (una barbería) no ve los campos de cocina ni de carta, y guardar su ficha
 * NO borra lo que hubiera guardado: ocultar no es borrar.
 */
const SIN_NADA = { cocina: false, carta: false };
const datos = {
  id: "p",
  version: 1,
  titulo: "Corte",
  nombre: "Corte",
  claseDeUso: "VENDIBLE",
  unidadBaseId: "UNIDAD",
  seVende: true,
  admiteAlicuota: true,
  admiteControlDeStock: false,
  admiteStockPropio: false,
  nombreDeCocina: "Corte corto",
  codigo: null,
  codigoDeBarras: null,
  alicuota: null,
  seccion: null,
  alicuotas: [],
  secciones: [],
  foto: null,
  fotoVisible: true,
};

describe("campos de producto según los módulos", () => {
  it("sin comandas ni vidriera: sin cocina ni carta, y la sección sigue con otro rótulo", () => {
    const ficha = armarLaFicha(datos, {}, SIN_NADA);
    expect([ficha.nombreDeCocina, ficha.foto, ficha.fotoVisible]).toEqual([null, null, null]);
    expect(ficha.seccion?.etiqueta).toBe("Sección");
    const alta = armarElAlta(
      { clases: [], unidades: [], alicuotas: [], secciones: [] },
      {},
      false,
      SIN_NADA,
    );
    expect(alta.nombreDeCocina).toBeNull();
    expect(alta.seccion.etiqueta).toBe("Sección");
  });

  it("cada módulo manda solo en lo suyo", () => {
    const conCocina = armarLaFicha(datos, {}, { cocina: true, carta: false });
    expect([conCocina.nombreDeCocina?.valor, conCocina.foto]).toEqual(["Corte corto", null]);
    const conCarta = armarLaFicha(datos, {}, { cocina: false, carta: true });
    expect(conCarta.nombreDeCocina).toBeNull();
    expect(conCarta.seccion?.etiqueta).toBe("Sección de la carta");
  });

  it("guardar sin esos campos conserva el nombre de cocina y la sección, también repetido", () => {
    const id = "0190c2a0-0000-7000-8000-000000000001";
    const leido = leerElPedidoDeLaFicha({ productoId: id, versionEsperada: 1, nombre: "Corte" });
    expect(leido.ok).toBe(true);
    if (!leido.ok) return;
    const actual = {
      id: leido.valor.productoId,
      claseDeUso: "VENDIBLE",
      nombreDeCocina: "Corte corto",
      descripcionEnCarta: null,
      codigo: null,
      codigoDeBarras: null,
      alicuota: null,
      seccionDeCartaId: id,
    } as unknown as Parameters<typeof entradaDeEditarProducto>[1];
    const primera = entradaDeEditarProducto(leido.valor, actual);
    expect(primera.nombreDeCocina).toBe("Corte corto");
    expect(entradaDeEditarProducto(leido.valor, actual)).toEqual(primera);
    expect(entradaDeEditarSeccionDeCartaDeProducto(leido.valor, actual, 2).seccionDeCartaId).toBe(
      id,
    );
  });
});
