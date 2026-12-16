import { describe, expect, it } from "vitest";
import {
  armarElEnlaceDeNuevaPromocion,
  armarLaListaDePromociones,
  RUTA_DE_PROMOCIONES,
  textosDeLaListaDePromociones,
} from "../../apps/web/ui/plantillas/promociones/modelo-de-lista-de-promociones";

/**
 * El modelo de la lista de promociones: lo que se ve en cada fila y qué pide cada botón. Previene: un botón que alterna en vez de fijar el estado, un importe con coma flotante y un botón de «Nueva
 * promoción» para quien no puede crear.
 */
const P = { id: "p1", nombre: "Menú", activa: true, precio: "18500.000000", lugares: 3 };

describe("modelo de la lista de promociones", () => {
  it("una fila activa: precio con formato, lugares y «Desactivar» (pide el estado contrario)", () => {
    const [f] = armarLaListaDePromociones([P], true, false);
    expect(f).toEqual({
      id: "p1",
      nombre: "Menú",
      precio: "$ 18.500,00",
      lugares: "3",
      marca: null,
      boton: "Desactivar",
      activaPedida: false,
      puede: true,
    });
  });

  it("una desactivada lleva la marca «Desactivado» y «Reactivar»; el botón se apaga según el permiso de ESA acción", () => {
    const [f] = armarLaListaDePromociones([{ ...P, activa: false }], true, false);
    expect(f).toMatchObject({
      marca: "Desactivado",
      boton: "Reactivar",
      activaPedida: true,
      puede: false,
    });
  });

  it("sin precio, la celda queda vacía (nunca un número inventado)", () => {
    const [f] = armarLaListaDePromociones([{ ...P, precio: null }], true, true);
    expect(f?.precio).toBe("");
  });

  it("el enlace de «Nueva promoción» solo sale a quien puede crear", () => {
    expect(armarElEnlaceDeNuevaPromocion(false)).toBeNull();
    expect(armarElEnlaceDeNuevaPromocion(true)).toEqual({
      href: "/catalogo/promociones/nueva",
      texto: "Nueva promoción",
    });
    expect(RUTA_DE_PROMOCIONES).toBe("/catalogo/promociones");
  });

  it("los textos fijos son los aprobados", () => {
    expect(textosDeLaListaDePromociones()).toEqual({
      nombre: "Nombre",
      precio: "Precio",
      lugares: "Lugares",
      vacia: "Todavía no hay promociones.",
    });
  });
});
