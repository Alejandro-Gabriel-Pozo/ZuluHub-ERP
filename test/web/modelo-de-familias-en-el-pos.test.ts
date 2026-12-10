import { describe, expect, it } from "vitest";
import {
  productosVisibles,
  renglonesDeLaSeccion,
  type ProductoDeLaVenta,
} from "../../apps/web/ui/plantillas/venta/modelo-de-venta-rapida";

/**
 * FAM-3: cómo se juntan en renglones los productos de una familia del POS. Solo presentación: el servidor ya dijo quién es miembro; acá se decide qué se dibuja como un renglón que se despliega.
 */
const G = { id: "g", nombre: "Gaseosas" } as const;
const C = { id: "c", nombre: "Cafés" } as const;
const p = (
  id: string,
  nombre: string,
  seccionId: string,
  familia: typeof G | typeof C | null = null,
  nombreEnLaFamilia: string | null = null,
): ProductoDeLaVenta => ({
  id,
  nombre,
  codigo: null,
  codigoDeBarras: null,
  seccionId,
  unidadDeVentaId: "UNIDAD",
  pasoMinimo: "1.0000",
  porcionesOfrecidas: [],
  precio: { tipo: "BASE", importe: "100.00" },
  variante: null,
  grupos: [],
  familia,
  nombreEnLaFamilia,
});
const secciones = [
  { id: "b", nombre: "Bebidas" },
  { id: "k", nombre: "Calientes" },
] as const;

describe("renglonesDeLaSeccion", () => {
  it("sin familias deja los productos tal cual, en el orden del servidor", () => {
    const lista = [p("z", "Zeta", "b"), p("a", "Alfa", "b")];
    expect(
      renglonesDeLaSeccion(lista).map((r) => (r.tipo === "PRODUCTO" ? r.producto.id : "?")),
    ).toEqual(["z", "a"]);
  });

  it("dos o más miembros de la misma familia son UN renglón, con los miembros en su orden", () => {
    const r = renglonesDeLaSeccion([
      p("a", "Agua", "b"),
      p("z", "Coca Zero 500", "b", G, "Zero"),
      p("c", "Coca 500", "b", G, null),
    ]);
    expect(r.map((x) => x.tipo)).toEqual(["PRODUCTO", "FAMILIA"]);
    const f = r[1];
    expect(f).toMatchObject({ tipo: "FAMILIA", familiaId: "g", nombre: "Gaseosas" });
    expect(f?.tipo === "FAMILIA" ? f.miembros.map((m) => m.id) : []).toEqual(["z", "c"]);
  });

  it("un renglón de familia se ordena por el nombre de la familia entre los sueltos (sin tildes ni mayúsculas)", () => {
    const r = renglonesDeLaSeccion([
      p("a", "Agua", "b"),
      p("z", "Coca Zero 500", "b", G, "Zero"),
      p("c", "Coca 500", "b", G, null),
      p("s", "Soda", "b"),
    ]);
    expect(r.map((x) => (x.tipo === "PRODUCTO" ? x.producto.nombre : x.nombre))).toEqual([
      "Agua",
      "Gaseosas",
      "Soda",
    ]);
  });

  it("un solo miembro en la sección sale suelto con su nombre completo", () => {
    const r = renglonesDeLaSeccion([p("z", "Coca Zero 500", "b", G, "Zero")]);
    expect(r).toEqual([{ tipo: "PRODUCTO", producto: p("z", "Coca Zero 500", "b", G, "Zero") }]);
  });
});

describe("productosVisibles con familias", () => {
  const lista = [
    p("z", "Coca Zero 500", "b", G, "Zero"),
    p("c", "Coca 500", "b", G, null),
    p("t", "Tónica", "k", G, "Tónica"),
    p("l", "Latte", "k", C, null),
    p("m", "Moka", "k", C, null),
  ];

  it("una familia con miembros en secciones distintas hace un renglón por sección y nunca esconde un producto de su pestaña", () => {
    const g = productosVisibles(lista, secciones, "", null);
    const bebidas = g.find((x) => x.seccion?.id === "b");
    const calientes = g.find((x) => x.seccion?.id === "k");
    expect(bebidas?.renglones.map((r) => r.tipo)).toEqual(["FAMILIA"]);
    // Calientes: Cafés agrupa; la gaseosa Tónica está sola en su sección y sale suelta.
    expect(calientes?.renglones.map((r) => r.tipo)).toEqual(["FAMILIA", "PRODUCTO"]);
    const pestana = productosVisibles(lista, secciones, "", "k");
    expect(pestana).toHaveLength(1);
    expect(pestana[0]?.productos.map((x) => x.id)).toEqual(["t", "l", "m"]);
  });

  it("con algo escrito no se agrupa: cada producto suelto; y busca por nombre completo, nombre corto y nombre de la familia", () => {
    for (const texto of ["coca", "zero", "gaseosas"]) {
      const g = productosVisibles(lista, secciones, texto, null);
      expect(
        g.flatMap((x) => x.renglones).every((r) => r.tipo === "PRODUCTO"),
        texto,
      ).toBe(true);
    }
    const zero = productosVisibles(lista, secciones, "zero", null).flatMap((x) => x.productos);
    expect(zero.map((x) => x.id)).toEqual(["z"]);
    const porFamilia = productosVisibles(lista, secciones, "gaseosas", null).flatMap(
      (x) => x.productos,
    );
    expect(porFamilia.map((x) => x.id).sort()).toEqual(["c", "t", "z"]);
  });

  it("sin familia ni búsqueda, los renglones son los mismos productos de siempre", () => {
    const sueltos = [p("a", "Alfa", "b"), p("b", "Beta", "b")];
    const g = productosVisibles(sueltos, secciones, "", null);
    expect(g[0]?.renglones.map((r) => r.tipo)).toEqual(["PRODUCTO", "PRODUCTO"]);
  });
});
