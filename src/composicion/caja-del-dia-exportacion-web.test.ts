import { describe, expect, it, vi } from "vitest";
import { leerZipComoTextos } from "../adaptadores/xlsx/leer-zip-de-prueba";
import { texto } from "../capacidades/vocabulario/vocabulario";
import type { ContextoOperativo } from "../contexto/contexto";
import { err, ok } from "../primitivas/resultado/resultado";
import {
  exportarLaCajaDelDia,
  type DependenciasDeExportacionDeLaCaja,
} from "./caja-del-dia-exportacion-web";
import { crearEscritorDePlanilla } from "./escritor-de-planilla";

/** Lo que la web hace con la descarga de la caja del día: la fecha llega tal cual al caso de uso (que la valida), un rechazo nunca es un archivo y el nombre sale del catálogo y la fecha. */
const CONTEXTO = { ahora: new Date("2026-12-31T02:00:00Z") } as unknown as ContextoOperativo;
const SALIDA = {
  fechaDeNegocio: "2026-12-30",
  conciliacion: { estadoDeLaJornada: "ABIERTA", lineas: [] },
  movimientos: [],
  cobros: [],
};
const dependencias = (exportarCajaDelDia: unknown): DependenciasDeExportacionDeLaCaja =>
  ({
    casos: () => ({ exportarCajaDelDia }),
    consultasDeIdentidad: () => ({ personasParaMostrar: () => Promise.resolve(ok(new Map())) }),
    sucursales: () => Promise.resolve(new Map([["s1", "Casa central"]])),
    escritor: crearEscritorDePlanilla(),
    respuesta: { registrar: () => undefined },
  }) as unknown as DependenciasDeExportacionDeLaCaja;

describe("la descarga de la caja del día en la web", () => {
  it("un Excel con las tres hojas y el nombre del catálogo con la fecha", async () => {
    const caso = vi.fn(() => Promise.resolve(ok(SALIDA)));
    const r = await exportarLaCajaDelDia(dependencias(caso), CONTEXTO, "s1", "2026-12-30");
    expect(caso).toHaveBeenCalledWith(CONTEXTO, {
      sucursalId: "s1",
      fechaDeNegocio: "2026-12-30",
    });
    if (!r.ok) throw new Error("se esperaba el archivo");
    expect(r.dato.nombre).toBe(`${texto({}, "caja.pantalla.titulo")}_2026-12-30.xlsx`);
    const libro = leerZipComoTextos(r.dato.contenido).get("xl/workbook.xml") ?? "";
    expect(libro).toContain(`name="${texto({}, "compras.exportacion.hoja_resumen")}"`);
    expect(libro).toContain(`name="${texto({}, "stock.pantalla.movimientos")}"`);
    expect(libro).toContain(`name="${texto({}, "ventas.ticket.cobros")}"`);
  });

  it("un rechazo sale como error, sin archivo", async () => {
    const r = await exportarLaCajaDelDia(
      dependencias(() => Promise.resolve(err("FECHA_INVALIDA"))),
      CONTEXTO,
      "s1",
      undefined,
    );
    expect(r.ok).toBe(false);
  });
});
