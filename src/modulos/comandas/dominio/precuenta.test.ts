import { describe, expect, it } from "vitest";
import { columnasDelPapel, PAPELES_EN_MM } from "../../../primitivas/papel/modelo-de-papel";
import { documentoDePrecuenta, type FotoDePrecuenta } from "./precuenta";

/** DEC-VEN-150: el papel de la precuenta. Total destacado; un nombre largo pasa a otro renglón y un importe nunca se corta, en 58 y en 80 mm. */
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

  it.each([58, 80] as const)(
    "con el precio como lo guarda la base el papel de %i mm sale con su «c/u»; con 3 decimales de verdad sale sin ese renglón y con el importe",
    (ancho) => {
      const linea = foto().partes[0]?.lineas[0];
      const con = (precioUnitario: string) =>
        papel(
          ancho,
          foto({
            partes: [
              {
                titulo: null,
                lineas: [{ ...(linea as NonNullable<typeof linea>), precioUnitario }],
              },
            ],
          }),
        )
          .map((l) => l.texto.trim())
          .join("\n");
      expect(con("8500.000000")).toContain("8.500,00 c/u");
      expect(con("8500.125000")).not.toContain("c/u");
      expect(con("8500.125000")).toContain("17.000,00");
    },
  );

  it("lo cargado a cuenta corriente va con su importe entre «Pagado» y «Falta pagar»; sin pagado, igual dice lo que falta", () => {
    const texto = (cambios: Partial<FotoDePrecuenta>) =>
      papel(58, foto(cambios))
        .map((l) => l.texto.trim())
        .filter((t) => /^(Total|Pagado|Cuenta corriente|Falta pagar) /.test(t))
        .map((t) => t.replace(/\s+/g, " "));
    expect(
      texto({ total: "300.00", pagado: "100.00", aCuenta: "100.00", falta: "100.00" }),
    ).toEqual(["Total 300,00", "Pagado 100,00", "Cuenta corriente 100,00", "Falta pagar 100,00"]);
    expect(texto({ total: "300.00", pagado: "0.00", aCuenta: "100.00", falta: "200.00" })).toEqual([
      "Total 300,00",
      "Cuenta corriente 100,00",
      "Falta pagar 200,00",
    ]);
  });

  it("lo cargado a una habitación va en su renglón, con el número, y alcanza para que diga lo que falta", () => {
    const texto = papel(
      80,
      foto({
        total: "300.00",
        pagado: "0.00",
        falta: "100.00",
        aHabitaciones: [
          { habitacion: "101", importe: "150.00" },
          { habitacion: "Suite 2", importe: "50.00" },
        ],
      }),
    )
      .map((l) => l.texto.trim().replace(/\s+/g, " "))
      .filter((t) => /^(Total|Pagado|Cargado|Falta pagar) /.test(t));
    expect(texto).toEqual([
      "Total 300,00",
      "Cargado a la habitación 101 150,00",
      "Cargado a la habitación Suite 2 50,00",
      "Falta pagar 100,00",
    ]);
  });

  it("un importe que no se puede mostrar no saca un papel a medias", () => {
    expect(
      documentoDePrecuenta(foto({ total: "abc" }), encabezado, { ancho: 58, reimpresion: false }),
    ).toEqual({ ok: false, error: "IMPORTE_NO_MOSTRABLE" });
  });
});

describe("la precuenta: el papel renglón por renglón", () => {
  const una = (cambios: Partial<FotoDePrecuenta["partes"][number]["lineas"][number]> = {}) => ({
    cantidad: "1",
    unidadDeVenta: "UNIDAD",
    descripcion: "Café",
    detalle: [] as string[],
    precioUnitario: null as string | null,
    importe: "100.00",
    ...cambios,
  });

  it("cada renglón con su estilo: encabezado, título de la parte, detalle, «c/u», total grande y lo pagado", () => {
    const lineas = papel(
      58,
      foto({
        partes: [
          { titulo: "Cuenta 1", lineas: [una({ detalle: ["Sin azúcar"], precioUnitario: "50" })] },
        ],
        total: "300.00",
        pagado: "100.00",
        falta: "200.00",
      }),
      true,
    );
    const noValido = { texto: "     No válido como factura", estilo: "NEGRITA" };
    const separador = { texto: "", estilo: "SEPARADOR" };
    expect(lineas).toEqual([
      { texto: "         Bar del Puerto", estilo: "NEGRITA" },
      { texto: "Mesa 7          25/12/2026 21:40", estilo: "NORMAL" },
      { texto: "Atiende: sofia", estilo: "NORMAL" },
      noValido,
      { texto: "          Reimpresión", estilo: "NEGRITA" },
      separador,
      { texto: "Cuenta 1", estilo: "NEGRITA" },
      { texto: "1 Café                    100,00", estilo: "NORMAL" },
      { texto: "  Sin azúcar", estilo: "NORMAL" },
      { texto: "  50,00 c/u", estilo: "NORMAL" },
      separador,
      { texto: "Total     300,00", estilo: "GRANDE" },
      { texto: "Pagado                    100,00", estilo: "NORMAL" },
      { texto: "Falta pagar               200,00", estilo: "NEGRITA" },
      separador,
      noValido,
    ]);
  });

  it("el nombre que entra JUSTO queda en el mismo renglón que su importe; uno más largo lo deja en el siguiente", () => {
    // 32 columnas − «100,00» (6) − un espacio = 25 para «1 » más el nombre.
    const justo = "x".repeat(23);
    const textos = (descripcion: string) =>
      papel(58, foto({ partes: [{ titulo: null, lineas: [una({ descripcion })] }] })).map(
        (l) => l.texto,
      );
    expect(textos(justo)).toContain(`1 ${justo} 100,00`);
    expect(textos(`${justo}x`)).toContain(`1 ${justo}x`);
    expect(textos(`${justo}x`)).toContain(`${" ".repeat(26)}100,00`);
  });

  it("una cantidad o un precio por unidad que no se pueden mostrar no sacan un papel a medias", () => {
    const de = (linea: ReturnType<typeof una>) =>
      documentoDePrecuenta(foto({ partes: [{ titulo: null, lineas: [linea] }] }), encabezado, {
        ancho: 58,
        reimpresion: false,
      });
    expect(de(una({ cantidad: "abc" }))).toEqual({ ok: false, error: "CANTIDAD_NO_MOSTRABLE" });
    expect(de(una({ importe: "abc" }))).toEqual({ ok: false, error: "IMPORTE_NO_MOSTRABLE" });
    expect(de(una({ precioUnitario: "abc" }))).toEqual({
      ok: false,
      error: "IMPORTE_NO_MOSTRABLE",
    });
  });
});

describe("la precuenta que reemplaza a otra", () => {
  const texto = (f: FotoDePrecuenta, ancho: 58 | 80) =>
    papel(ancho, f)
      .map((l) => l.texto.trim())
      .join(" ");

  it.each(PAPELES_EN_MM)(
    "en %i mm dice a las de qué hora reemplaza, sin «Reimpresión»",
    (ancho) => {
      const t = texto(foto({ reemplazaALasDe: "21:40" }), ancho);
      expect(t).toContain("Reemplaza a la cuenta de las 21:40.");
      const renglones = papel(ancho, foto({ reemplazaALasDe: "21:40" })).map((l) => l.texto.trim());
      expect(renglones).toEqual(
        expect.arrayContaining(
          ancho === 58
            ? ["Reemplaza a la cuenta", "de las 21:40."]
            : ["Reemplaza a la cuenta de las 21:40."],
        ),
      );
      expect(t).not.toContain("Reimpresión");
    },
  );

  it("la primera (o una igual a la anterior) no dice que reemplaza nada", () => {
    expect(texto(foto({ reemplazaALasDe: null }), 58)).not.toContain("Reemplaza");
    expect(texto(foto(), 58)).not.toContain("Reemplaza");
  });
});
