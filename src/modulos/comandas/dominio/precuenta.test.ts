import { describe, expect, it } from "vitest";
import { columnasDelPapel, PAPELES_EN_MM } from "../../../primitivas/papel/modelo-de-papel";
import { documentoDePrecuenta, type FotoDePrecuenta } from "./precuenta";

/** DEC-VEN-143: el papel de la precuenta. Total destacado; un nombre largo pasa a otro renglón y un importe nunca se corta, en 58 y en 80 mm. */
const NOMBRE_LARGO =
  "Milanesa napolitana especial de la casa con guarnición de papas rústicas y ensalada mixta";
const foto = (cambios: Partial<FotoDePrecuenta> = {}): FotoDePrecuenta => ({
  rotulo: "Mesa 7",
  atendidaPor: "p1",
  partes: [
    {
      titulo: null,
      lineas: [
        {
          cantidad: "2",
          unidadDeVenta: "UNIDAD",
          descripcion: NOMBRE_LARGO,
          detalle: ["Grande", "Sin sal"],
          precioUnitario: "8500",
          importe: "17000.00",
        },
        {
          cantidad: "1",
          unidadDeVenta: "UNIDAD",
          descripcion: "Vino",
          detalle: [],
          precioUnitario: null,
          importe: "999999999.00",
        },
      ],
    },
  ],
  total: "999999999.00",
  pagado: "0.00",
  falta: "999999999.00",
  ...cambios,
});
const encabezado = { local: "Bar del Puerto", fechaYHora: "25/12/2026 21:40", atiende: "sofia" };

const papel = (ancho: 58 | 80, f = foto(), reimpresion = false) => {
  const r = documentoDePrecuenta(f, encabezado, { ancho, reimpresion });
  if (!r.ok) throw new Error(r.error);
  return r.valor.lineas;
};

describe.each(PAPELES_EN_MM)("la precuenta en papel de %i mm", (ancho) => {
  const columnas = columnasDelPapel(ancho);
  const lineas = papel(ancho);
  const textos = lineas.map((l) => l.texto.trim());

  it("ningún renglón pasa del ancho (la letra grande ocupa el doble)", () => {
    for (const l of lineas) {
      expect(l.texto.length).toBeLessThanOrEqual(l.estilo === "GRANDE" ? columnas / 2 : columnas);
    }
  });

  it("cada importe sale ENTERO en un renglón, también el más grande, y el nombre largo se parte sin perder palabras", () => {
    const todo = textos.join("\n");
    for (const importe of ["17.000,00", "8.500,00", "999.999.999,00"])
      expect(todo).toContain(importe);
    expect(textos.join(" ")).toContain("ensalada mixta");
    expect(textos.join(" ").replace(/\s+/g, " ")).toContain("Milanesa napolitana especial");
  });

  it("el total va destacado, en letra grande", () => {
    const grandes = lineas.filter((l) => l.estilo === "GRANDE").map((l) => l.texto.trim());
    expect(grandes.join(" ").replace(/\s+/g, " ")).toBe("Total 999.999.999,00");
  });

  it("sin nombre cargado el renglón «Atiende» no sale", () => {
    const r = documentoDePrecuenta(
      foto(),
      { ...encabezado, atiende: null },
      { ancho, reimpresion: false },
    );
    expect(r.ok && r.valor.lineas.map((l) => l.texto).join("\n")).not.toContain("Atiende");
  });

  it("muestra mesa, fecha y hora, quién atiende y «No válido como factura» arriba y abajo; sin número de comprobante", () => {
    expect(textos.join(" ")).toContain("Mesa 7");
    expect(textos.join(" ")).toContain("25/12/2026 21:40");
    expect(textos).toContain("Atiende: sofia");
    expect(textos.filter((t) => t === "No válido como factura")).toHaveLength(2);
    expect(textos.join(" ")).not.toContain("N.º");
  });
});

describe("la precuenta: reimpresión y pago parcial", () => {
  it("«Reimpresión» solo desde la segunda", () => {
    expect(papel(58).map((l) => l.texto.trim())).not.toContain("Reimpresión");
    expect(papel(58, foto(), true).map((l) => l.texto.trim())).toContain("Reimpresión");
  });

  it("con algo pagado muestra «Pagado» y «Falta pagar»; sin nada pagado, no", () => {
    const con = papel(58, foto({ total: "300.00", pagado: "100.00", falta: "200.00" }))
      .map((l) => l.texto)
      .join("\n");
    expect(con).toMatch(/Pagado\s+100,00/);
    expect(con).toMatch(/Falta pagar\s+200,00/);
    expect(
      papel(58)
        .map((l) => l.texto)
        .join("\n"),
    ).not.toContain("Pagado");
  });

  it("un importe que no se puede mostrar no saca un papel a medias", () => {
    expect(
      documentoDePrecuenta(foto({ total: "abc" }), encabezado, { ancho: 58, reimpresion: false }),
    ).toEqual({ ok: false, error: "IMPORTE_NO_MOSTRABLE" });
  });
});
