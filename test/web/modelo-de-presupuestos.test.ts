import { describe, expect, it } from "vitest";
import {
  contenidoDelFormulario,
  fechaVisible,
  formularioDe,
  formularioVacio,
  importeVisible,
  nombreDelEstado,
  seccionVacia,
  subtotalVisible,
  tonoDelEstado,
  vistaDeLosRenglonesDelPresupuesto,
  type Formulario,
} from "../../apps/web/ui/plantillas/presupuestos/modelo-de-presupuestos";

const guardado = {
  parteId: "p",
  titulo: "Cena",
  subtitulo: null,
  destinatario: "Delegación",
  servicioDesde: null,
  servicioHasta: "2027-03-08",
  validezHasta: "2027-01-31",
  secciones: [
    {
      titulo: "Uno",
      descripcion: null,
      renglones: [
        {
          fecha: null,
          descripcion: "Menú",
          cantidad: "1.5",
          precio: "100.5",
          descuento: null,
          alicuota: null,
        },
        {
          fecha: "2027-03-07",
          descripcion: "Sala",
          cantidad: "2",
          precio: "10",
          descuento: "2.5",
          alicuota: "21",
        },
      ],
    },
    { titulo: "Dos", descripcion: "Con vista", renglones: [] },
  ],
};

describe("el formulario de un presupuesto guardado", () => {
  it("escribe los números con coma, los precios con centavos y lo que no hay como vacío", () => {
    expect(formularioDe(guardado)).toEqual({
      parteId: "p",
      titulo: "Cena",
      subtitulo: "",
      destinatario: "Delegación",
      servicioDesde: "",
      servicioHasta: "2027-03-08",
      validezHasta: "2027-01-31",
      secciones: [
        {
          id: 1,
          titulo: "Uno",
          descripcion: "",
          renglones: [
            {
              id: 1,
              descripcion: "Menú",
              cantidad: "1,5",
              precio: "100.50",
              descuento: "",
              alicuota: "",
              fecha: "",
            },
            {
              id: 2,
              descripcion: "Sala",
              cantidad: "2",
              precio: "10",
              descuento: "2,5",
              alicuota: "21",
              fecha: "2027-03-07",
            },
          ],
        },
        { id: 2, titulo: "Dos", descripcion: "Con vista", renglones: [] },
      ],
    });
  });

  it("los campos vacíos pasan a «no hay» y lo que hay se conserva", () => {
    const f = formularioDe({
      ...guardado,
      subtitulo: "Sub",
      destinatario: null,
      servicioDesde: "2027-03-07",
      servicioHasta: null,
    });
    expect([f.subtitulo, f.destinatario, f.servicioDesde, f.servicioHasta]).toEqual([
      "Sub",
      "",
      "2027-03-07",
      "",
    ]);
  });

  it("los precios con dos decimales o enteros no se tocan", () => {
    const con = (precio: string) =>
      formularioDe({
        ...guardado,
        secciones: [
          {
            titulo: "S",
            descripcion: null,
            renglones: [{ ...guardado.secciones[0]!.renglones[0]!, precio }],
          },
        ],
      }).secciones[0]!.renglones[0]!.precio;
    expect([con("100.55"), con("100"), con("0.5"), con("x1.5")]).toEqual([
      "100.55",
      "100",
      "0.50",
      "x1.5",
    ]);
  });

  it("vacío: una sección con un renglón de cantidad 1", () => {
    expect(formularioVacio()).toEqual({
      parteId: "",
      titulo: "",
      subtitulo: "",
      destinatario: "",
      servicioDesde: "",
      servicioHasta: "",
      validezHasta: "",
      secciones: [seccionVacia(1)],
    });
    expect(seccionVacia(3)).toMatchObject({
      id: 3,
      titulo: "",
      descripcion: "",
      renglones: [{ id: 1, cantidad: "1", precio: "" }],
    });
  });
});

describe("el pedido que viaja al servidor", () => {
  const formulario: Formulario = formularioDe(guardado);

  it("los números viajan como texto con punto; la alícuota solo si la empresa discrimina", () => {
    const renglones = [
      {
        fecha: "",
        descripcion: "Menú",
        cantidad: "1.5",
        precio: "100.50",
        descuento: "",
        alicuota: "",
      },
      {
        fecha: "2027-03-07",
        descripcion: "Sala",
        cantidad: "2",
        precio: "10",
        descuento: "2.5",
        alicuota: "21",
      },
    ];
    expect(contenidoDelFormulario(formulario, true)).toEqual({
      parteId: "p",
      titulo: "Cena",
      subtitulo: "",
      destinatario: "Delegación",
      servicioDesde: "",
      servicioHasta: "2027-03-08",
      validezHasta: "2027-01-31",
      secciones: [
        { titulo: "Uno", descripcion: "", renglones },
        { titulo: "Dos", descripcion: "Con vista", renglones: [] },
      ],
    });
    const sinIva = contenidoDelFormulario(formulario, false);
    expect(sinIva.secciones[0]!.renglones.map((r) => r.alicuota)).toEqual(["", ""]);
  });

  it("sin fecha ni descuento escritos, viajan vacíos", () => {
    const f: Formulario = {
      ...formularioVacio(),
      secciones: [seccionVacia(1)],
    };
    expect(contenidoDelFormulario(f, true).secciones[0]!.renglones[0]).toEqual({
      fecha: "",
      descripcion: "",
      cantidad: "1",
      precio: "",
      descuento: "",
      alicuota: "",
    });
  });
});

describe("lo que se muestra", () => {
  it("importes, fechas y subtotales", () => {
    expect(importeVisible("1234.5")).toContain("1.234,50");
    expect(importeVisible("no es")).toBe("no es");
    expect(fechaVisible("2027-01-31")).toBe("31/01/2027");
    expect(subtotalVisible([{ importe: "0.10" }, { importe: "0.20" }])).toContain("0,30");
    expect(subtotalVisible([])).toContain("0,00");
  });

  it.each([
    ["BORRADOR", "Borrador", "neutro"],
    ["ENVIADO", "Enviado", "neutro"],
    ["ACEPTADO", "Aceptado", "exito"],
    ["RECHAZADO", "Rechazado", "peligro"],
    ["ANULADO", "Anulado", "peligro"],
  ] as const)("estado %s", (estado, nombre, tono) => {
    expect(nombreDelEstado(estado, false)).toBe(nombre);
    expect(tonoDelEstado(estado, false)).toBe(tono);
  });

  it("vencido gana al estado", () => {
    expect(nombreDelEstado("ENVIADO", true)).toBe("Vencido");
    expect(tonoDelEstado("ENVIADO", true)).toBe("aviso");
  });

  it("el renglón pide fecha y descuento además de lo de «Emitir»", () => {
    const vista = vistaDeLosRenglonesDelPresupuesto(true);
    expect(vista.etiquetas).toMatchObject({
      fecha: "Fecha (opcional)",
      descuento: "Descuento %",
      iva: "IVA",
    });
    expect(vistaDeLosRenglonesDelPresupuesto(false).etiquetas.iva).toBeNull();
  });
});
