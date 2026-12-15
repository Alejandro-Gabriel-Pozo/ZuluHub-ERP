import { describe, expect, it } from "vitest";
import { AGRUPAR_FAMILIAS_EN_EL_LIBRO, renglonesDelLibro } from "./renglones-del-libro";
import type { VistaDeFamilia, VistaDeProducto, VistaDeSeccion } from "./vista";

const producto = (nombre: string, precio = "$ 1.000"): VistaDeProducto => ({
  segmento: nombre.toLowerCase().replace(/\W+/g, "-"),
  href: `/x/${nombre}`,
  seccion: "s",
  nombre,
  descripcion: null,
  agotado: false,
  precioEnLista: precio,
  importeDeLista: { importe: { moneda: "ARS", monto: "0.00" }, desde: false },
  guarnicion: null,
  tamanos: [],
  obligatorios: [],
  adicionales: [],
  foto: null,
});

const zero = producto("Coca-Cola Zero 500 cc", "$ 2.000");
const pomelo = producto("Aquarius Pomelo 500 cc", "$ 1.800");
const agua = producto("Agua 500 cc", "$ 1.000");
const jugo = producto("Jugo de naranja", "$ 2.500");
const familia: VistaDeFamilia = {
  nombre: "Gaseosas",
  forma: { tipo: "LINEA", precio: "$ 1.000", aparte: [] },
  productos: [
    { producto: zero, nombreEnLaFamilia: "Zero" },
    { producto: pomelo, nombreEnLaFamilia: null },
  ],
};
const seccion = (productos: VistaDeProducto[], familias?: VistaDeFamilia[]): VistaDeSeccion => ({
  id: "s",
  nombre: "Bebidas",
  productos,
  ...(familias === undefined ? {} : { familias }),
});

describe("renglonesDelLibro (FAM-2c)", () => {
  it("la condición del supuesto P-2 está encendida", () => {
    expect(AGRUPAR_FAMILIAS_EN_EL_LIBRO).toBe(true);
  });

  it("sin familias: todos sueltos y en el mismo orden (regresión)", () => {
    expect(renglonesDelLibro(seccion([zero, agua, pomelo]))).toEqual([
      { tipo: "producto", producto: zero },
      { tipo: "producto", producto: agua },
      { tipo: "producto", producto: pomelo },
    ]);
  });

  it("la familia ocupa el lugar de su primer producto, sin repetir sus miembros como sueltos, y los demás siguen", () => {
    expect(renglonesDelLibro(seccion([agua, zero, jugo, pomelo], [familia]))).toEqual([
      { tipo: "producto", producto: agua },
      { tipo: "familia", familia },
      { tipo: "producto", producto: jugo },
    ]);
  });

  it("un producto que figura en dos familias queda en la primera y no se dibuja dos veces", () => {
    const otra: VistaDeFamilia = {
      nombre: "Otra",
      forma: { tipo: "LINEA", precio: "$ 1.000", aparte: [] },
      productos: [
        { producto: pomelo, nombreEnLaFamilia: null },
        { producto: jugo, nombreEnLaFamilia: null },
      ],
    };
    expect(renglonesDelLibro(seccion([pomelo, zero, jugo], [familia, otra]))).toEqual([
      { tipo: "familia", familia },
      { tipo: "familia", familia: otra },
    ]);
  });

  it("con la condición apagada, todo vuelve a salir suelto con el nombre completo", () => {
    expect(renglonesDelLibro(seccion([agua, zero, jugo, pomelo], [familia]), false)).toEqual(
      [agua, zero, jugo, pomelo].map((p) => ({ tipo: "producto", producto: p })),
    );
  });
});
