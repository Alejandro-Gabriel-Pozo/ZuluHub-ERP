import { describe, expect, it } from "vitest";
import { armarElLibro, type ComprobanteParaElLibro } from "../modulos/compras/publico";
import type { ContextoOperativo } from "../contexto/contexto";
import { err, ok } from "../primitivas/resultado/resultado";
import type { HojaDePlanilla } from "../primitivas/planilla/celda";
import { cargarElLibroIva, exportarElLibroIva, hojaDelLibroIva } from "./libro-iva-web";
import {
  avisoDeOtroTributo,
  nombreDelArchivoDelLibroIva,
  textoDeLaClase,
} from "./libro-iva-textos";

const base: ComprobanteParaElLibro = {
  id: "00000000-0000-4000-8000-000000000001",
  clase: "FACTURA",
  tipo: "FACTURA_A",
  puntoDeVenta: 4,
  numero: 123,
  fechaDelComprobante: "2026-10-15",
  fechaDeNegocio: "2026-10-16",
  periodo: null,
  naturaleza: "MERCADERIA",
  proveedorCuit: null,
  proveedorRazonSocial: "Proveedor SA",
  importesPorAlicuota: [
    { alicuota: "21", neto: "1000.00", iva: "210.00" },
    { alicuota: "10.5", neto: "100.00", iva: "10.50" },
  ],
  netoGravado: "1100.00",
  noGravado: "0.00",
  exento: "0.00",
  iva: "220.50",
  tributos: [],
  tributosTotal: "0.00",
  creditoFiscalComputable: "220.50",
  totalCalculado: "1320.50",
  estado: "REGISTRADO",
  anuladoEn: null,
  motivoDeAnulacion: null,
  confirmacion: null,
};
const rango = {
  desde: "2026-10-01",
  hasta: "2026-10-31",
  mesDesde: "2026-10",
  mesHasta: "2026-10",
};

describe("hojaDelLibroIva", () => {
  const anulada = {
    ...base,
    estado: "ANULADO" as const,
    anuladoEn: new Date("2026-10-20T15:00:00Z"),
    motivoDeAnulacion: "Duplicada",
  };
  const hoja = hojaDelLibroIva(armarElLibro([anulada], rango));

  it("trae una columna por encabezado en cada fila, también en los totales", () => {
    for (const fila of hoja.filas) expect(fila).toHaveLength(hoja.encabezados.length);
  });
  it("los encabezados por alícuota salen con coma decimal y solo de las alícuotas que aparecen", () => {
    expect(hoja.encabezados).toContain("Neto gravado 21 %");
    expect(hoja.encabezados).toContain("IVA 10,5 %");
    expect(hoja.encabezados.some((e) => e.includes("27"))).toBe(false);
  });
  it("una fila por comprobante, otra por la anulación y al final los totales, con la hoja con el título aprobado", () => {
    expect(hoja.nombre).toBe("Libro IVA Compras");
    expect(hoja.filas).toHaveLength(3);
    // El comprobante y su anulación suman cero: la fila de totales lo muestra.
    const totales = hoja.filas.at(-1);
    expect(totales?.at(0)).toEqual({ tipo: "texto", valor: "Total" });
    const iTotal = hoja.encabezados.indexOf("Total", 1);
    expect(totales?.[iTotal]).toEqual({ tipo: "decimal", valor: "0.00", decimales: 2 });
  });
  it("el dinero sale como texto decimal exacto (nunca un number), la anulación lleva marca y motivo y el CUIT ausente queda vacío", () => {
    const [comprobante, anul] = hoja.filas;
    const iTotal = hoja.encabezados.indexOf("Total", 1);
    expect(comprobante?.[iTotal]).toEqual({ tipo: "decimal", valor: "1320.50", decimales: 2 });
    expect(anul?.[iTotal]).toEqual({ tipo: "decimal", valor: "-1320.50", decimales: 2 });
    expect(comprobante?.[1]).toBeNull();
    expect(anul?.[1]).toEqual({ tipo: "texto", valor: "Anulación" });
    expect(anul?.at(-1)).toEqual({ tipo: "texto", valor: "Duplicada" });
    expect(comprobante?.[6]).toBeNull();
  });
  it("la fila del crédito confirmado lleva su marca en «Motivo», no en la columna «Anulación»", () => {
    const confirmada = {
      ...base,
      confirmacion: {
        periodo: "2026-10-01",
        creditoFiscal: "210.00",
        confirmadoEn: new Date("2026-10-20T15:00:00Z"),
      },
    };
    const [, despues] = hojaDelLibroIva(armarElLibro([confirmada], rango)).filas;
    expect(despues?.[1]).toBeNull();
    expect(despues?.at(-1)).toEqual({ tipo: "texto", valor: "Crédito confirmado" });
  });

  it("sin comprobantes solo queda la fila de totales en cero", () => {
    const vacia = hojaDelLibroIva(armarElLibro([], rango));
    expect(vacia.filas).toHaveLength(1);
  });
});

describe("hojaDelLibroIva: percepciones y tributos por columna (DEC-COM-221)", () => {
  const conTributos: ComprobanteParaElLibro = {
    ...base,
    tributos: [
      { tipo: "PERCEPCION_INGRESOS_BRUTOS", importe: "33.33" },
      { tipo: "PERCEPCION_IVA", importe: "0.10" },
      { tipo: "PERCEPCION_SIN_CLASIFICAR", importe: "0.20" },
      { tipo: "OTRO_TRIBUTO", importe: "1.00" },
    ],
    tributosTotal: "34.63",
    totalCalculado: "1355.13",
  };
  const otro: ComprobanteParaElLibro = {
    ...base,
    id: "00000000-0000-4000-8000-000000000002",
    numero: 124,
    tributos: [{ tipo: "PERCEPCION_IVA", importe: "0.20" }],
    tributosTotal: "0.20",
    totalCalculado: "1320.70",
  };
  const hoja = hojaDelLibroIva(armarElLibro([conTributos, otro], rango));
  const columna = (rotulo: string) => hoja.encabezados.indexOf(rotulo);
  const iTotal = hoja.encabezados.indexOf("Total", 1);
  const centavos = (celda: (typeof hoja.filas)[number][number] | undefined): bigint =>
    celda?.tipo === "decimal" ? BigInt(celda.valor.replace(".", "")) : 0n;

  it("una columna por tipo que aparece, antes de «Total», en el orden en que se cargan; las que no aparecen no salen", () => {
    expect(hoja.encabezados.slice(columna("IVA") + 1, iTotal)).toEqual([
      "Percepción de IVA",
      "Percepción de Ingresos Brutos",
      "Otro tributo",
    ]);
  });

  it("cada fila cierra con su total, los totales por columna suman las filas y lo que no tiene ese tributo queda vacío", () => {
    const desde = columna("Neto gravado");
    const sumandos = [desde, columna("No gravado"), columna("Exento"), columna("IVA")];
    const tributos = [1, 2, 3].map((n) => columna("IVA") + n);
    for (const fila of hoja.filas) {
      const suma = [...sumandos, ...tributos].reduce((a, i) => a + centavos(fila[i]), 0n);
      expect(suma).toBe(centavos(fila[iTotal]));
    }
    const totales = hoja.filas.at(-1);
    expect(tributos.map((i) => centavos(totales?.[i]))).toEqual([30n, 3333n, 120n]);
    expect(hoja.filas[1]?.[tributos[1] ?? 0]).toBeNull();
  });
});

describe("el nombre del archivo", () => {
  it("lleva el título, el período y la fecha de descarga, sin espacios", () => {
    expect(nombreDelArchivoDelLibroIva("2026-10-01", "2026-10-31", "2026-12-05")).toBe(
      "Libro_IVA_Compras_2026-10-01_2026-10-31_2026-12-05.xlsx",
    );
  });
});

describe("el aviso de «Otro tributo» (DEC-COM-233)", () => {
  it("sin nada no hay aviso; singular y plural con su cantidad", () => {
    expect(avisoDeOtroTributo(0)).toBeNull();
    expect(avisoDeOtroTributo(1)).toBe(
      "Hay 1 importe en «Otro tributo». Revisalo antes de cerrar el mes.",
    );
    expect(avisoDeOtroTributo(2)).toBe(
      "Hay 2 importes en «Otro tributo». Revisalos antes de cerrar el mes.",
    );
  });

  it("la pantalla recibe el aviso del libro que leyó, y el archivo no lo lleva", async () => {
    const libro = armarElLibro(
      [{ ...base, tributos: [{ tipo: "OTRO_TRIBUTO", importe: "1.00" }] }],
      rango,
    );
    const r = await cargarElLibroIva(
      {
        consultas: () => ({ libroIvaCompras: () => Promise.resolve(ok(libro)) }),
        escritor: { escribir: () => Promise.resolve(new Uint8Array()) },
        respuesta: { registrar: () => undefined },
      },
      {} as ContextoOperativo,
      { desde: rango.desde, hasta: rango.hasta },
    );
    expect(r).toMatchObject({ ok: true, dato: { aviso: avisoDeOtroTributo(1) } });
    expect(JSON.stringify(hojaDelLibroIva(libro).filas)).not.toContain("Revisalo");
  });
});

describe("las columnas por alícuota y la clase del comprobante", () => {
  const solo = (
    n: number,
    alicuota: "21" | "10.5",
    neto: string,
    iva: string,
  ): ComprobanteParaElLibro => ({
    ...base,
    id: `00000000-0000-4000-8000-00000000000${n}`,
    numero: n,
    importesPorAlicuota: [{ alicuota, neto, iva }],
    netoGravado: neto,
    iva,
    creditoFiscalComputable: iva,
  });
  const hoja = hojaDelLibroIva(
    armarElLibro([solo(2, "21", "1000.00", "210.00"), solo(3, "10.5", "200.00", "21.00")], rango),
  );
  const decimal = (valor: string) => ({ tipo: "decimal", valor, decimales: 2 });
  const deLaFila = (n: number, rotulo: string) => hoja.filas[n]?.[hoja.encabezados.indexOf(rotulo)];

  it("cada importe va en la columna de SU alícuota; la que el comprobante no tiene queda vacía", () => {
    expect(deLaFila(0, "Neto gravado 21 %")).toEqual(decimal("1000.00"));
    expect(deLaFila(0, "IVA 21 %")).toEqual(decimal("210.00"));
    expect(deLaFila(0, "Neto gravado 10,5 %")).toBeNull();
    expect(deLaFila(0, "IVA 10,5 %")).toBeNull();
    expect(deLaFila(1, "Neto gravado 10,5 %")).toEqual(decimal("200.00"));
    expect(deLaFila(1, "IVA 10,5 %")).toEqual(decimal("21.00"));
    expect(deLaFila(1, "Neto gravado 21 %")).toBeNull();
    expect(deLaFila(1, "IVA 21 %")).toBeNull();
  });

  it("la clase sale con su nombre", () => {
    expect(textoDeLaClase("FACTURA")).toBe("Factura");
    expect(textoDeLaClase("NOTA_DE_DEBITO")).toBe("Nota de débito");
    expect(textoDeLaClase("NOTA_DE_CREDITO")).toBe("Nota de crédito");
  });
});

describe("exportarElLibroIva", () => {
  const contexto = { ahora: new Date("2026-12-05T15:00:00Z") } as ContextoOperativo;
  const pedido = { desde: rango.desde, hasta: rango.hasta };
  const exportar = (
    respuestaDelLibro:
      ReturnType<typeof ok<ReturnType<typeof armarElLibro>>> | ReturnType<typeof err>,
  ) => {
    const escritas: (readonly HojaDePlanilla[])[] = [];
    const r = exportarElLibroIva(
      {
        consultas: () => ({
          libroIvaCompras: () => Promise.resolve(respuestaDelLibro as never),
        }),
        escritor: {
          escribir: (hojas) => {
            escritas.push(hojas);
            return Promise.resolve(new Uint8Array([1, 2, 3]));
          },
        },
        respuesta: { registrar: () => undefined },
      },
      contexto,
      pedido,
    );
    return { r, escritas };
  };

  it("el archivo lleva la MISMA hoja que la pantalla, con el nombre del período y la fecha de descarga", async () => {
    const libro = armarElLibro([base], rango);
    const { r, escritas } = exportar(ok(libro));
    expect(await r).toEqual({
      ok: true,
      dato: {
        nombre: "Libro_IVA_Compras_2026-10-01_2026-10-31_2026-12-05.xlsx",
        contenido: new Uint8Array([1, 2, 3]),
      },
    });
    expect(escritas).toEqual([[hojaDelLibroIva(libro)]]);
  });

  it("si la lectura rechaza, sale ese rechazo (el mismo que ve la pantalla) y no se escribe ningún archivo", async () => {
    const rechazo = err("SUCURSAL_FUERA_DE_ALCANCE" as const);
    const { r, escritas } = exportar(rechazo);
    const enLaPantalla = await cargarElLibroIva(
      {
        consultas: () => ({ libroIvaCompras: () => Promise.resolve(rechazo) }),
        escritor: { escribir: () => Promise.resolve(new Uint8Array()) },
        respuesta: { registrar: () => undefined },
      },
      contexto,
      pedido,
    );
    expect(enLaPantalla.ok).toBe(false);
    expect(await r).toEqual(enLaPantalla);
    expect(escritas).toEqual([]);
  });
});
