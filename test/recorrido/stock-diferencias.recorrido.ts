import { chromium, type Browser, type BrowserContext, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import { CATALOGO_DE_MODULOS } from "../../src/capacidades/modulos/catalogo";
import { articuloDeBase } from "../integracion/stock-apoyo";
import { HOST_DEL_RECORRIDO, armarMundoDelRecorrido, type MundoDelRecorrido } from "./apoyo/mundo";
import { vigilar, violacionesGravesDeAxe, type Vigilante } from "./apoyo/vigilante";

/**
 * «Diferencias observadas» de Stock (PR-STK-OBS, DEC-STK-022) con la app REAL construida, un navegador real y una base real, entrando desde el menú. Previene lo que ninguna prueba de unidad ve: la
 * pestaña que no aparece o lleva a un 404, el formulario del período que rompe en el navegador, o la consulta que no llega a la base. Los números (lo que faltó, el porcentaje, el valor, los períodos,
 * el permiso `costos.ver`, el aislamiento y que no escribe nada) los prueba `test/integracion/stock-diferencia-observada.test.ts`; acá se ve el camino de la persona gerente: un artículo con
 * existencia y sin dos conteos sale con «Faltan conteos para mostrar esto», el límite de la pantalla está a la vista y el período se cambia con el formulario.
 */
const base = inject("baseDePruebas");
const CELULAR = { width: 390, height: 844 } as const;
const stockAbierto = (CATALOGO_DE_MODULOS.stock.estado as string) === "disponible";

describe.skipIf(base === null || !stockAbierto)(
  "recorrido de las diferencias observadas de stock",
  () => {
    let mundo: MundoDelRecorrido;
    let navegador: Browser;
    let contexto: BrowserContext;
    let pagina: Page;
    let vigilante: Vigilante;

    beforeAll(async () => {
      if (base === null) return;
      mundo = await armarMundoDelRecorrido(base, { modulos: ["facturacion", "catalogo", "stock"] });
      const ejecutable = process.env["PEDERNAL_NAVEGADOR"];
      navegador = await chromium.launch({
        ...(ejecutable === undefined || ejecutable === "" ? {} : { executablePath: ejecutable }),
        args: ["--no-proxy-server"],
      });
      contexto = await navegador.newContext({ ignoreHTTPSErrors: true, viewport: CELULAR });
      await contexto.addCookies([...mundo.cookies]);
      pagina = await contexto.newPage();
      vigilante = await vigilar(pagina, HOST_DEL_RECORRIDO);
    });
    afterAll(async () => {
      await navegador?.close();
      await mundo?.cerrar();
    });

    // La entrada necesita un depósito: se agrega uno desde la pantalla de Depósitos, como lo haría la persona.
    const agregarDeposito = async (nombre: string) => {
      await pagina.goto(`${mundo.url}/stock/depositos/nuevo`);
      await pagina.waitForLoadState("networkidle");
      await pagina.getByLabel("Nombre", { exact: true }).fill(nombre);
      await pagina.getByLabel("De venta").check();
      await pagina.getByRole("button", { name: "Agregar depósito" }).click();
      await pagina.waitForURL((url) => url.pathname === "/stock/depositos");
      await pagina.getByText(nombre, { exact: true }).waitFor();
    };

    const registrarEntrada = async (articulo: string, cantidad: string, costo: string) => {
      await pagina.goto(`${mundo.url}/stock/existencias`);
      await pagina.waitForLoadState("networkidle");
      await pagina.getByRole("link", { name: "Entrada", exact: true }).click();
      await pagina.waitForURL("**/stock/movimientos/entrada");
      await pagina.getByLabel("Artículo").selectOption(articulo);
      await pagina.getByLabel("Cantidad").fill(cantidad);
      await pagina.getByLabel("Motivo").selectOption({ label: "Compra" });
      await pagina.getByLabel("Costo por unidad").fill(costo);
      await pagina.getByRole("button", { name: "Registrar" }).dblclick();
      await pagina.waitForURL((url) => url.pathname === "/stock/movimientos");
      await pagina.waitForLoadState("networkidle");
    };

    it("desde el menú «Stock» se llega a «Diferencias observadas»: el límite a la vista, el artículo sin dos conteos lo dice, y el período se cambia con el formulario", async () => {
      await agregarDeposito("Cocina");
      const articulo = await articuloDeBase(mundo.mundo.dueno, { empresa: mundo.empresa });
      await registrarEntrada(articulo.articulo, "10", "125");

      // Por el menú: en el celular «Stock» está dentro del desplegable de Catálogo y entra por Existencias.
      await pagina.goto(`${mundo.url}/stock/depositos`);
      await pagina.waitForLoadState("networkidle");
      await pagina
        .getByRole("navigation", { name: "Navegación principal" })
        .getByText("Catálogo")
        .click();
      await pagina.getByRole("link", { name: "Stock", exact: true }).click();
      await pagina.waitForURL("**/stock/existencias");
      const pestana = pagina
        .getByRole("main")
        .getByRole("link", { name: "Diferencias observadas" });
      await pestana.waitFor();
      expect(await pestana.getAttribute("href")).toBe("/stock/diferencias");
      await pestana.click();
      await pagina.waitForURL("**/stock/diferencias");
      await pagina.waitForLoadState("networkidle");

      expect(await pagina.getByRole("heading", { name: "Diferencias observadas" }).count()).toBe(1);
      await pagina.getByText("Faltan conteos para mostrar esto").waitFor();
      // Sin dos conteos no hay períodos: ni cantidades, ni importes, ni un cero inventado.
      expect(await pagina.getByText("$ 0,00", { exact: true }).count()).toBe(0);
      expect(await pagina.getByText("Faltó", { exact: true }).count()).toBe(0);
      expect(await violacionesGravesDeAxe(pagina)).toEqual([]);

      // El período: se aplica con «Aplicar filtros» y queda en la dirección y en los campos.
      await pagina.getByLabel("Desde").fill("2026-01-01");
      await pagina.getByLabel("Hasta").fill("2026-01-31");
      await pagina.getByRole("button", { name: "Aplicar filtros" }).click();
      await pagina.waitForURL((url) => url.searchParams.get("desde") === "2026-01-01");
      await pagina.waitForLoadState("networkidle");
      expect(await pagina.getByLabel("Hasta").inputValue()).toBe("2026-01-31");
      expect(
        await pagina
          .getByRole("main")
          .getByRole("link", { name: "Diferencias observadas" })
          .getAttribute("aria-current"),
      ).toBe("page");
      expect(vigilante.tomar()).toEqual([]);
    });

    it("un depósito ajeno o un período al revés en la dirección dan el mensaje genérico en vez de romper", async () => {
      for (const consulta of [
        "deposito=00000000-0000-4000-8000-000000000000",
        "desde=2026-12-10&hasta=2026-12-01",
      ]) {
        const respuesta = await pagina.goto(`${mundo.url}/stock/diferencias?${consulta}`);
        await pagina.waitForLoadState("networkidle");
        expect(respuesta?.status()).toBe(200);
        await pagina.getByText("Esta acción no está permitida").waitFor();
      }
      vigilante.tomar();
    });
  },
);
