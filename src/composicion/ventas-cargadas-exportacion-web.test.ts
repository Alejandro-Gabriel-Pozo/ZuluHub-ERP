import { describe, expect, it } from "vitest";
import { leerZipComoTextos } from "../adaptadores/xlsx/leer-zip-de-prueba";
import { errorDeCodigo } from "../capacidades/experiencia/respuesta";
import type { ComprobanteDeLaLista } from "../modulos/venta_sin_emision/publico";
import { err, ok } from "../primitivas/resultado/resultado";
import { crearEscritorDeCsvDePlanilla, crearEscritorDePlanilla } from "./escritor-de-planilla";
import {
  exportarLosComprobantesCargados,
  type DependenciasDeLaExportacionDeComprobantes,
} from "./ventas-cargadas-exportacion-web";
import {
  encabezadosDeLaExportacionDeComprobantes,
  nombreDelTipoParaElArchivo,
} from "./ventas-cargadas-exportacion-textos";

/**
 * La exportación de los comprobantes cargados por la composición web, sin base: el archivo sale entero o sale el error (genérico, sin detalle), el formato es de una lista cerrada, del pedido solo se leen
 * las claves permitidas, un nombre de cliente que empieza como una fórmula nunca se escribe como fórmula (ni en Excel ni en CSV), el dinero sale exacto y con el signo de la nota de crédito, y el nombre
 * del archivo no lleva nada que escriba el cliente. El contenido real con la base está en `test/integracion/venta-sin-emision-exportacion.test.ts`.
 */

const FILA: ComprobanteDeLaLista = {
  id: "c1",
  tipo: "FACTURA_A",
  clase: "FACTURA",
  letra: "A",
  puntoNumero: 3,
  numero: 430,
  fecha: "2026-12-05",
  importe: "1210.00",
  sinCobroVinculado: false,
  tratamiento: "CON_DESGLOSE",
  clienteId: null,
  clienteNombre: null,
  receptorNombre: '=HYPERLINK("http://x","y")',
  receptorDocumento: "30712345678",
  sucursalId: "s1",
  estado: "REGISTRADO",
  motivoDeAnulacion: null,
  reemplazadaPor: null,
  sobreLaFactura: null,
};
const NOTA: ComprobanteDeLaLista = {
  ...FILA,
  id: "c2",
  tipo: "NOTA_CREDITO_A",
  clase: "NOTA_CREDITO",
  numero: 431,
  importe: "-121.00",
  receptorNombre: null,
  receptorDocumento: null,
};
const ANULADA: ComprobanteDeLaLista = {
  ...FILA,
  id: "c3",
  tipo: "TIQUE",
  clase: "FACTURA",
  letra: null,
  numero: 432,
  estado: "ANULADO",
  motivoDeAnulacion: "+Se cargó dos veces",
};

const registrados: string[] = [];
const llamadas: unknown[] = [];
const dependencias = (resultado: unknown): DependenciasDeLaExportacionDeComprobantes => ({
  casos: () => ({
    exportarComprobantesCargados: (_c: unknown, entrada: unknown) => {
      llamadas.push(entrada);
      return Promise.resolve(resultado as never);
    },
  }),
  escritorDeExcel: crearEscritorDePlanilla(),
  escritorDeCsv: crearEscritorDeCsvDePlanilla(),
  respuesta: { registrar: (x) => registrados.push(x), azar: () => new Uint8Array(4) },
});
const CONTEXTO = {} as never;
const DATOS_DE_SALIDA = {
  sucursal: { id: "s1", nombre: "Centro", activa: true },
  desde: "2026-12-01",
  hasta: "2026-12-31",
  filas: [FILA, NOTA, ANULADA],
};
const SALIDA = ok(DATOS_DE_SALIDA);
const PEDIDO = { desde: "2026-12-01", hasta: "2026-12-31" };

describe("la exportación de los comprobantes cargados por la composición web", () => {
  it("arma el Excel con el nombre del período, la hoja con el título del módulo y el importe como número exacto", async () => {
    const r = await exportarLosComprobantesCargados(dependencias(SALIDA), CONTEXTO, PEDIDO);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.dato.nombre).toBe("comprobantes-de-venta-cargados_2026-12-01_2026-12-31.xlsx");
    expect(r.dato.formato).toBe("xlsx");
    const zip = leerZipComoTextos(r.dato.contenido);
    expect(zip.get("xl/workbook.xml")).toContain('name="Comprobantes de venta cargados"');
    const hoja = zip.get("xl/worksheets/sheet1.xml") ?? "";
    expect(hoja).toContain("<v>1210</v>");
    expect(hoja).toContain("<v>-121</v>");
    // Ninguna celda es una fórmula: el nombre que empieza con «=» queda como texto con comilla antepuesta.
    expect(hoja).not.toContain("<f>");
  });

  it("el CSV lleva las mismas columnas, el dinero con el texto exacto y ningún texto que empiece como fórmula", async () => {
    const r = await exportarLosComprobantesCargados(dependencias(SALIDA), CONTEXTO, {
      ...PEDIDO,
      formato: "csv",
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.dato.nombre).toBe("comprobantes-de-venta-cargados_2026-12-01_2026-12-31.csv");
    const texto = new TextDecoder().decode(r.dato.contenido); // el decodificador ya saca la marca de orden
    const lineas = texto.split("\r\n");
    expect(lineas[0]).toBe(encabezadosDeLaExportacionDeComprobantes().join(","));
    expect(lineas[1]).toContain(",1210.00,");
    expect(lineas[2]).toContain(",-121.00,");
    for (const linea of lineas.slice(1, 4)) {
      for (const celda of linea.split(",")) {
        expect(/^[=+\-@\t\r]/.test(celda) && !/^-\d/.test(celda)).toBe(false);
      }
    }
    expect(lineas[1]).toContain(`'=HYPERLINK`);
    expect(lineas[3]).toContain("'+Se cargó dos veces");
  });

  it("las filas llevan punto de venta y número con ceros, tipo con su nombre, consumidor final y estado", async () => {
    const r = await exportarLosComprobantesCargados(dependencias(SALIDA), CONTEXTO, {
      ...PEDIDO,
      formato: "csv",
    });
    if (!r.ok) throw new Error("se esperaba ok");
    const lineas = new TextDecoder().decode(r.dato.contenido).split("\r\n");
    expect(lineas[2]).toContain(
      "2026-12-05,Nota de crédito A,00003,00000431,Consumidor final,,-121.00,Cargado,",
    );
    expect(lineas[3]).toContain("Tique,00003,00000432");
    expect(lineas[3]).toContain("Anulado");
  });

  it("nombra los doce tipos; uno sin nombre sale con su código, nunca inventado", () => {
    expect(nombreDelTipoParaElArchivo("FACTURA_A")).toBe("Factura A");
    expect(nombreDelTipoParaElArchivo("FACTURA_C")).toBe("Factura C");
    expect(nombreDelTipoParaElArchivo("NOTA_CREDITO_B")).toBe("Nota de crédito B");
    expect(nombreDelTipoParaElArchivo("NOTA_DEBITO_C")).toBe("Nota de débito C");
    expect(nombreDelTipoParaElArchivo("FACTURA_T")).toBe("Factura T");
    expect(nombreDelTipoParaElArchivo("TIQUE")).toBe("Tique");
    expect(nombreDelTipoParaElArchivo("TIQUE_FACTURA_A")).toBe("Tique factura A");
    expect(nombreDelTipoParaElArchivo("FACTURA_Z")).toBe("FACTURA_Z");
    expect(nombreDelTipoParaElArchivo("RARO")).toBe("RARO");
  });

  it("un período sin comprobantes genera igual el archivo con el encabezado", async () => {
    const vacio = ok({ ...DATOS_DE_SALIDA, filas: [] });
    const r = await exportarLosComprobantesCargados(dependencias(vacio), CONTEXTO, {
      ...PEDIDO,
      formato: "csv",
    });
    if (!r.ok) throw new Error("se esperaba ok");
    expect(new TextDecoder().decode(r.dato.contenido)).toBe(
      `${encabezadosDeLaExportacionDeComprobantes().join(",")}\r\n`,
    );
  });

  it("al caso de uso solo llegan la sucursal, las fechas; el formato no (es de la frontera)", async () => {
    llamadas.length = 0;
    await exportarLosComprobantesCargados(dependencias(SALIDA), CONTEXTO, {
      ...PEDIDO,
      sucursalElegida: "d4c3b2a1-0000-4000-8000-000000000001",
      formato: "xlsx",
    });
    expect(llamadas).toEqual([
      {
        sucursalElegida: "d4c3b2a1-0000-4000-8000-000000000001",
        desde: "2026-12-01",
        hasta: "2026-12-31",
      },
    ]);
  });

  it.each([
    { ...PEDIDO, empresaId: "otra" },
    { ...PEDIDO, formato: "pdf" },
    { desde: "2026-12-01" },
    { hasta: "2026-12-31" },
    { ...PEDIDO, sucursalElegida: "no-es-un-id" },
    { desde: "ayer", hasta: "hoy" },
    {},
    null,
  ])(
    "un pedido con otra clave, formato ajeno o incompleto (%j) no llega al caso: sale el genérico",
    async (crudo) => {
      llamadas.length = 0;
      const r = await exportarLosComprobantesCargados(dependencias(SALIDA), CONTEXTO, crudo);
      expect(r.ok).toBe(false);
      if (r.ok) return;
      expect(r.error.codigo).toBe("VENTA_SIN_EMISION_ACCION_NO_PERMITIDA");
      expect(llamadas).toEqual([]);
    },
  );

  it("lo que rechaza el caso de uso sale como el genérico, sin detalle; la sucursal sin elegir y el guard salen con su código", async () => {
    for (const motivo of ["EXPORTACION_DEMASIADO_GRANDE", "FILTRO_INVALIDO"]) {
      const r = await exportarLosComprobantesCargados(dependencias(err(motivo)), CONTEXTO, PEDIDO);
      expect(r.ok).toBe(false);
      if (r.ok) return;
      expect(r.error.codigo).toBe("VENTA_SIN_EMISION_ACCION_NO_PERMITIDA");
      expect(JSON.stringify(r.error)).not.toContain(motivo);
    }
    const sinSucursal = await exportarLosComprobantesCargados(
      dependencias(err("SUCURSAL_NO_ELEGIDA")),
      CONTEXTO,
      PEDIDO,
    );
    expect(sinSucursal.ok).toBe(false);
    if (!sinSucursal.ok) expect(sinSucursal.error.codigo).toBe("FISCAL_SUCURSAL_NO_ELEGIDA");
    const sinPermiso = await exportarLosComprobantesCargados(
      dependencias(err("SIN_PERMISO")),
      CONTEXTO,
      PEDIDO,
    );
    expect(sinPermiso.ok).toBe(false);
    if (!sinPermiso.ok) expect(sinPermiso.error.codigo).toBe(errorDeCodigo("SIN_PERMISO").codigo);
  });

  it("una excepción sale con referencia y sin detalle: nunca un archivo a medias", async () => {
    const roto: DependenciasDeLaExportacionDeComprobantes = {
      ...dependencias(SALIDA),
      escritorDeExcel: { escribir: () => Promise.reject(new Error("secreto interno")) },
    };
    const r = await exportarLosComprobantesCargados(roto, CONTEXTO, PEDIDO);
    expect(r.ok).toBe(false);
    expect(JSON.stringify(r)).not.toContain("secreto interno");
  });
});
