import { describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { page, userEvent } from "vitest/browser";
import { tocar, violacionesDeAccesibilidad } from "../../pruebas/ayudas";
import { FormularioDelImportador } from "./FormularioDelImportador.cliente";
import type {
  GrupoDeLaVistaPrevia,
  ResultadoDeConfirmar,
  ResultadoDeSubir,
} from "./modelo-de-importar-comprobantes";
import { textosDeImportarComprobantes } from "./textos-de-importar-comprobantes";

/**
 * La pantalla del importador de ARCA (CVC-7c) en un navegador real: elegir el archivo, la vista previa agrupada por punto (de la sucursal, de otra sucursal, no registrado), el archivo rechazado entero con su motivo
 * (nunca el código crudo), las filas con su número y «Ver las {n} restantes», «Nada nuevo», confirmar con el doble toque en un solo envío, el resultado por lote con el que falló, y «Descartar». Sin violaciones de accesibilidad (axe).
 */
const textos = textosDeImportarComprobantes();
const ARCHIVO = new File(["a;b\r\n"], "reporte.csv", { type: "text/csv" });
const IMPORTACION = "11111111-1111-4111-8111-111111111111";
const GENERICO = {
  codigo: "VENTA_SIN_EMISION_ACCION_NO_PERMITIDA",
  clave: "ventas_cargadas.error.accion_no_permitida",
  presentacion: "AVISO",
} as never;
const grupo = (parcial: Partial<GrupoDeLaVistaPrevia> = {}): GrupoDeLaVistaPrevia => ({
  puntoDeVenta: 3,
  estado: "DE_LA_SUCURSAL",
  nuevas: 2,
  yaCargadas: 1,
  conProblemas: [],
  filasDelArchivo: 3,
  confirmado: null,
  ...parcial,
});
const leida = (
  grupos: readonly GrupoDeLaVistaPrevia[],
  conProblemasDelArchivo: ResultadoDeSubir["vista"] extends infer V
    ? V extends { conProblemasDelArchivo: infer P }
      ? P
      : never
    : never = [],
): ResultadoDeSubir => ({
  error: null,
  vista: { archivo: "LEIDO", importacionId: IMPORTACION, grupos, conProblemasDelArchivo },
});
const SIN_LOTES: ResultadoDeConfirmar = { error: null, lotes: [] };

async function conVistaPrevia(
  resultado: ResultadoDeSubir,
  confirmar: (d: FormData) => Promise<ResultadoDeConfirmar> = () => Promise.resolve(SIN_LOTES),
) {
  await render(
    <FormularioDelImportador
      subir={() => Promise.resolve(resultado)}
      confirmar={confirmar}
      textos={textos}
      rutaDePuntos="/ventas-cargadas/puntos-de-venta"
    />,
  );
  await userEvent.upload(page.getByLabelText("Reporte descargado de ARCA"), ARCHIVO);
  // Con el archivo elegido el botón se enciende (el estado de React se actualiza después del evento): recién ahí se toca.
  await expect.element(page.getByRole("button", { name: "Ver vista previa" })).toBeEnabled();
  tocar(page.getByRole("button", { name: "Ver vista previa" }));
}

describe("FormularioDelImportador", () => {
  it("sin archivo elegido «Ver vista previa» está apagado; el selector dice cómo elegir", async () => {
    await render(
      <FormularioDelImportador
        subir={() => Promise.resolve(leida([]))}
        confirmar={() => Promise.resolve(SIN_LOTES)}
        textos={textos}
        rutaDePuntos={null}
      />,
    );
    expect(page.getByRole("button", { name: "Ver vista previa" }).element()).toBeDisabled();
    await expect.element(page.getByText("Elegí el archivo")).toBeVisible();
    expect(await violacionesDeAccesibilidad(document.body)).toEqual([]);
  });

  it("la vista previa agrupa por punto: los de la sucursal con sus contadores, el de otra sucursal sin contar nada, y el no registrado con su enlace", async () => {
    await conVistaPrevia(
      leida([
        grupo(),
        grupo({ puntoDeVenta: 5, estado: "DE_OTRA_SUCURSAL", nuevas: 0, yaCargadas: 0 }),
        grupo({ puntoDeVenta: 99, estado: "NO_REGISTRADO", nuevas: 0, yaCargadas: 0 }),
      ]),
    );
    await expect
      .element(page.getByRole("heading", { name: "Punto de venta externo 00003" }))
      .toBeVisible();
    await expect.element(page.getByText("Nuevas")).toBeVisible();
    await expect.element(page.getByText("Ya cargadas")).toBeVisible();
    await expect.element(page.getByText("Punto de venta de otra sucursal")).toBeVisible();
    await expect
      .element(page.getByText("Cambiá a esa sucursal y volvé a subir el archivo."))
      .toBeVisible();
    await expect.element(page.getByText("Punto de venta no registrado")).toBeVisible();
    await expect
      .element(page.getByRole("link", { name: "Ir a Puntos de venta" }))
      .toHaveAttribute("href", "/ventas-cargadas/puntos-de-venta");
    await expect.element(page.getByRole("button", { name: "Confirmar importación" })).toBeVisible();
    expect(await violacionesDeAccesibilidad(document.body)).toEqual([]);
  });

  it("un archivo rechazado entero dice su motivo (nunca el código) y las columnas que faltan y sobran; no ofrece confirmar", async () => {
    await conVistaPrevia({
      error: null,
      vista: {
        archivo: "RECHAZADO",
        error: { codigo: "ENCABEZADO_NO_COINCIDE", faltan: ["Total"], sobran: ["Extra"] },
      },
    });
    await expect.element(page.getByText("El archivo no tiene el formato esperado")).toBeVisible();
    await expect.element(page.getByText("Faltan las columnas Total")).toBeVisible();
    await expect.element(page.getByText("Sobran las columnas Extra")).toBeVisible();
    expect(document.body.textContent).not.toContain("ENCABEZADO_NO_COINCIDE");
    expect(page.getByRole("button", { name: "Confirmar importación" }).elements()).toHaveLength(0);
  });

  it("otro CUIT y un código desconocido salen con su texto, sin decir ningún CUIT", async () => {
    await conVistaPrevia({
      error: null,
      vista: { archivo: "RECHAZADO", error: { codigo: "ARCHIVO_DE_OTRO_CUIT" } },
    });
    await expect.element(page.getByText("El archivo es de otro CUIT")).toBeVisible();
    expect(document.body.textContent).not.toContain("ARCHIVO_DE_OTRO_CUIT");
  });

  it("las filas con problema llevan su número de fila y su texto; ven cuatro y «Ver las {n} restantes» despliega el resto", async () => {
    const problemas = [3, 4, 5, 6, 7, 8].map((n) => ({
      filaDeOrigen: n,
      motivo: n === 3 ? "IMPORTE_INVALIDO" : "CODIGO_RARO",
    }));
    await conVistaPrevia(leida([grupo({ conProblemas: problemas })]));
    await expect.element(page.getByText("Importe inválido")).toBeVisible();
    // Un código que la pantalla no conoce sale con el texto general, nunca crudo.
    expect(document.body.textContent).not.toContain("CODIGO_RARO");
    await expect.element(page.getByText("Ver las 2 restantes")).toBeVisible();
    await userEvent.click(page.getByRole("button", { name: "Ver las 2 restantes" }));
    await expect.element(page.getByText("8", { exact: true })).toBeVisible();
    expect(page.getByRole("button", { name: /restantes/ }).elements()).toHaveLength(0);
    await expect.element(page.getByText("Las que tienen problemas no se importan.")).toBeVisible();
  });

  it("sin nada nuevo lo dice, explica que repetir no duplica y solo ofrece «Descartar»", async () => {
    await conVistaPrevia(leida([grupo({ nuevas: 0, yaCargadas: 3 })]));
    await expect.element(page.getByText("No hay nada nuevo para importar.")).toBeVisible();
    await expect
      .element(
        page.getByText("Subir el mismo archivo otra vez no duplica ni pisa lo ya completado."),
      )
      .toBeVisible();
    expect(page.getByRole("button", { name: "Confirmar importación" }).elements()).toHaveLength(0);
    await userEvent.click(page.getByRole("button", { name: "Descartar" }));
    expect(page.getByText("No hay nada nuevo para importar.").elements()).toHaveLength(0);
  });

  it("confirmar manda el archivo y se toca una sola vez aunque se toque dos; muestra el resultado por punto con el que falló", async () => {
    let liberar: () => void = () => undefined;
    const confirmar = vi.fn<(d: FormData) => Promise<ResultadoDeConfirmar>>(async () => {
      await new Promise<void>((r) => {
        liberar = r;
      });
      return {
        error: null,
        lotes: [
          { puntoDeVenta: 3, nuevas: 2, yaCargadas: 1, fallo: false },
          { puntoDeVenta: 4, nuevas: 0, yaCargadas: 0, fallo: true },
        ],
      };
    });
    await conVistaPrevia(leida([grupo(), grupo({ puntoDeVenta: 4, nuevas: 1 })]), confirmar);
    const boton = page.getByRole("button", { name: "Confirmar importación" });
    await expect.element(boton).toBeVisible();
    tocar(boton);
    await expect.element(boton).toHaveAttribute("aria-busy", "true");
    tocar(boton);
    tocar(boton);
    await vi.waitFor(() => expect(confirmar).toHaveBeenCalledTimes(1));
    liberar();
    const datos = confirmar.mock.calls[0]?.[0];
    expect((datos?.get("archivo") as File).name).toBe("reporte.csv");
    await expect.element(page.getByText("Importación confirmada")).toBeVisible();
    await expect.element(page.getByText("Importadas")).toBeVisible();
    await expect
      .element(
        page.getByText(
          "No se pudo importar este punto de venta. Volvé a confirmar: lo ya importado no se repite.",
        ),
      )
      .toBeVisible();
    expect(confirmar).toHaveBeenCalledTimes(1);
    expect(await violacionesDeAccesibilidad(document.body)).toEqual([]);
  });

  it("un rechazo del servidor sale con su aviso y no muestra ninguna vista previa", async () => {
    await conVistaPrevia({ error: GENERICO, vista: null });
    await expect.element(page.getByRole("alert")).toBeVisible();
    expect(page.getByRole("button", { name: "Confirmar importación" }).elements()).toHaveLength(0);
  });
});
