import { chromium, type Browser, type BrowserContext, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import { armarCsvSintetico, type CasoSintetico } from "../utilidades/archivo-sintetico-de-arca";
import { HOST_DEL_RECORRIDO, armarMundoDelRecorrido, type MundoDelRecorrido } from "./apoyo/mundo";
import { vigilar, violacionesGravesDeAxe, type Vigilante } from "./apoyo/vigilante";

/**
 * «IMPORTAR DESDE ARCA» (CVC-7c) de punta a punta en la app REAL con un navegador real y un Postgres real. El GERENTE llega por el MENÚ de Ventas a la lista, toca «Subir reporte descargado de ARCA», elige un CSV
 * sintético, ve la vista previa agrupada por punto (uno registrado con dos facturas nuevas, otro que no está registrado y una fila con un tipo que no se soporta), confirma tocando dos veces seguidas («Confirmar importación»
 * deja UNA importación y DOS comprobantes pendientes de completar) y al subir el mismo archivo otra vez la pantalla dice que no hay nada nuevo y no duplica nada.
 */
const base = inject("baseDePruebas");
const HOY = new Date().toISOString().slice(0, 10);
const CAE = "70000000000001";

const factura = (numeroDesde: number, puntoDeVenta = 3): CasoSintetico => ({
  nombre: `factura A ${String(numeroDesde)}`,
  fecha: HOY,
  codigoDeTipo: 1,
  puntoDeVenta,
  numeroDesde,
  cae: CAE,
  documento: { codigo: 80, numero: "20123456786" },
  denominacion: "Cliente de Prueba 001",
  neto21: "1000.00",
  iva21: "210.00",
  netoTotal: "1000.00",
  totalIva: "210.00",
  total: "1210.00",
});
const ARCHIVO = armarCsvSintetico([
  factura(101),
  factura(102),
  factura(103, 99),
  { ...factura(104), codigoDeTipo: 82, nombre: "tipo que no se soporta" },
]);

describe.skipIf(base === null)("recorrido de «Importar desde ARCA»", () => {
  let mundo: MundoDelRecorrido;
  let navegador: Browser;
  let contexto: BrowserContext;
  let pagina: Page;
  let vigilante: Vigilante;

  const dueno = () => mundo.mundo.dueno;
  const ir = async (ruta: string) => {
    await pagina.goto(`${mundo.url}${ruta}`);
    await pagina.waitForLoadState("networkidle");
  };
  const contar = async (sql: string, parametros: unknown[]) =>
    Number((await dueno().query<{ n: string }>(sql, parametros)).rows[0]?.n);
  const sinViolacionesDeAxe = async () => expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
  const subir = async () => {
    await pagina.getByLabel("Reporte descargado de ARCA").setInputFiles({
      name: "reporte.csv",
      mimeType: "text/csv",
      buffer: Buffer.from(ARCHIVO),
    });
    await pagina.getByRole("button", { name: "Ver vista previa" }).click();
  };

  beforeAll(async () => {
    if (base === null) return;
    mundo = await armarMundoDelRecorrido(base, {
      modulosAdicionales: ["clientes", "venta_sin_emision"],
      activarModulosEnDesarrollo: true,
    });
    const ejecutable = process.env["PEDERNAL_NAVEGADOR"];
    navegador = await chromium.launch({
      ...(ejecutable === undefined || ejecutable === "" ? {} : { executablePath: ejecutable }),
      args: ["--no-proxy-server"],
    });
    contexto = await navegador.newContext({ ignoreHTTPSErrors: true });
    await contexto.addCookies([...mundo.cookies]);
    pagina = await contexto.newPage();
    vigilante = await vigilar(pagina, HOST_DEL_RECORRIDO);
  });
  afterAll(async () => {
    await navegador?.close();
    await mundo?.cerrar();
  });

  it("el gerente llega desde el menú de Ventas, sube el reporte, ve la vista previa por punto, confirma (doble clic = una importación) y subirlo otra vez no duplica", async () => {
    await ir("/ventas-cargadas/puntos-de-venta");
    await pagina.getByLabel("Número del punto de venta externo").fill("3");
    await pagina.getByLabel("Sucursal", { exact: true }).selectOption({ index: 1 });
    await pagina.getByRole("button", { name: "Guardar" }).click();
    await pagina.getByText("00003", { exact: true }).waitFor();

    await ir("/ventas/tickets-del-dia");
    await pagina
      .getByRole("navigation", { name: "Navegación principal" })
      .getByText("Ventas", { exact: true })
      .first()
      .click();
    await pagina
      .getByRole("navigation", { name: "Navegación principal" })
      .getByRole("link", { name: "Comprobantes de venta cargados", exact: true })
      .click();
    await pagina.waitForURL("**/ventas-cargadas");
    await pagina.getByRole("link", { name: "Subir reporte descargado de ARCA" }).click();
    await pagina.waitForURL("**/ventas-cargadas/importar");
    expect(await pagina.getByRole("button", { name: "Ver vista previa" }).isDisabled()).toBe(true);

    await subir();
    await pagina.getByRole("heading", { name: "Punto de venta externo 00003" }).waitFor();
    await pagina.getByText("Punto de venta no registrado").waitFor();
    await pagina.getByText("Tipo de comprobante no soportado").waitFor();
    await sinViolacionesDeAxe();
    expect(
      await contar(
        "select count(*)::text as n from comprobante_de_venta_cargado where empresa_id = $1",
        [mundo.empresa],
      ),
    ).toBe(0);

    await pagina.getByRole("button", { name: "Confirmar importación" }).dblclick();
    await pagina.getByText("Importación confirmada").waitFor();
    expect(
      await contar(
        "select count(*)::text as n from comprobante_de_venta_cargado where empresa_id = $1 and origen = 'ARCA' and estado = 'PENDIENTE_DE_COMPLETAR'",
        [mundo.empresa],
      ),
    ).toBe(2);
    expect(
      await contar(
        "select count(*)::text as n from importacion_de_comprobantes where empresa_id = $1",
        [mundo.empresa],
      ),
    ).toBe(1);
    expect(
      await contar("select count(*)::text as n from lote_de_importacion where empresa_id = $1", [
        mundo.empresa,
      ]),
    ).toBe(1);
    await sinViolacionesDeAxe();

    await ir("/ventas-cargadas/importar");
    await subir();
    await pagina.getByText("No hay nada nuevo para importar.").waitFor();
    expect(
      await contar(
        "select count(*)::text as n from comprobante_de_venta_cargado where empresa_id = $1",
        [mundo.empresa],
      ),
    ).toBe(2);
    expect(
      await contar(
        "select count(*)::text as n from importacion_de_comprobantes where empresa_id = $1",
        [mundo.empresa],
      ),
    ).toBe(1);
    expect(vigilante.tomar()).toEqual([]);
  });
});
