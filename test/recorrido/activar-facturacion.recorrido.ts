import { chromium, type Browser, type BrowserContext, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import { HOST_DEL_RECORRIDO, armarMundoDelRecorrido, type MundoDelRecorrido } from "./apoyo/mundo";
import { vigilar, violacionesGravesDeAxe, type Vigilante } from "./apoyo/vigilante";

/**
 * «Activar facturación» (DEC-FIS-049) en la app REAL y con un navegador real: de Configuración fiscal a Puntos de venta, al punto de venta de pruebas y a
 * «Pasar a producción», que ahora lleva a la revisión de los tres pasos. El mundo nace sin puntos de venta y con un certificado de homologación pero ninguno de producción: la persona carga el primer punto de venta (queda en pruebas) y el primer paso
 * dice «Falta cargar», los otros quedan «Pendiente» y «Pasar a producción» sale apagado. Solo lectura: no se pregunta nada a ARCA mientras falta el certificado.
 */
const base = inject("baseDePruebas");

describe.skipIf(base === null)(
  "recorrido de activar facturación: del punto de venta a los tres pasos",
  () => {
    let mundo: MundoDelRecorrido;
    let navegador: Browser;
    let contexto: BrowserContext;
    let pagina: Page;
    let vigilante: Vigilante;
    let idDelPuntoDeVenta = "";

    const ir = async (ruta: string) => {
      const respuesta = await pagina.goto(`${mundo.url}${ruta}`);
      await pagina.waitForLoadState("networkidle");
      return respuesta;
    };

    beforeAll(async () => {
      if (base === null) return;
      mundo = await armarMundoDelRecorrido(base);
      const ejecutable = process.env["PEDERNAL_NAVEGADOR"];
      navegador = await chromium.launch({
        ...(ejecutable === undefined || ejecutable === "" ? {} : { executablePath: ejecutable }),
        // Sin proxy del entorno: la app es de loopback y nada de la prueba tiene que salir a internet.
        args: ["--no-proxy-server"],
      });
      // El certificado de la fachada es autofirmado y de esta corrida: solo por eso se aceptan los errores de TLS.
      contexto = await navegador.newContext({ ignoreHTTPSErrors: true });
      await contexto.addCookies([...mundo.cookies]);
      pagina = await contexto.newPage();
      vigilante = await vigilar(pagina, HOST_DEL_RECORRIDO);
    });
    afterAll(async () => {
      await navegador?.close();
      await mundo?.cerrar();
    });

    it("de Puntos de venta, «Pasar a producción» lleva a «Activar facturación» con los tres pasos", async () => {
      // La empresa nace sin puntos de venta: la persona carga el primero (queda en pruebas), como en el recorrido de facturación.
      const alta = await ir("/configuracion-fiscal/puntos-de-venta/nuevo");
      expect(alta?.status()).toBe(200);
      await pagina.getByLabel("Número de punto de venta").fill("1");
      await pagina.getByLabel("Calle").fill("Avenida Siempre Viva");
      await pagina.getByLabel("Número", { exact: true }).fill("742");
      await pagina.getByLabel("Localidad").fill("Rosario");
      await pagina.getByLabel("Provincia").selectOption({ label: "Santa Fe" });
      await pagina.getByLabel("Código postal").fill("2000");
      await pagina.getByRole("button", { name: "Guardar" }).click();
      await pagina.waitForURL(/\/configuracion-fiscal\/puntos-de-venta$/);
      await pagina.getByRole("link", { name: /^00001/ }).click();
      await pagina.getByRole("button", { name: "Pasar a producción" }).click();
      await pagina.waitForURL(/\/configuracion-fiscal\/puntos-de-venta\/[0-9a-f-]{36}\/activar$/);
      idDelPuntoDeVenta = /puntos-de-venta\/([0-9a-f-]{36})\/activar/.exec(pagina.url())?.[1] ?? "";
      expect(idDelPuntoDeVenta).not.toBe("");
      await pagina.getByRole("heading", { name: "Activar facturación" }).waitFor();
      await pagina.getByText("Servicio de facturación electrónica").waitFor();
      await pagina.getByText("Falta resolver").waitFor();
      expect(await pagina.getByText("Pendiente").count()).toBe(2);
      await pagina.getByRole("button", { name: "Cargar certificado" }).waitFor();
      expect(await pagina.getByRole("button", { name: "Pasar a producción" }).isDisabled()).toBe(
        true,
      );
      expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
      expect(vigilante.tomar()).toEqual([]);
    });

    it("al reabrirla por su dirección sigue igual: los mismos tres pasos, sin escribir nada", async () => {
      const respuesta = await ir(
        `/configuracion-fiscal/puntos-de-venta/${idDelPuntoDeVenta}/activar`,
      );
      expect(respuesta?.status()).toBe(200);
      await pagina.getByText("Falta resolver").waitFor();
      expect(await pagina.getByText("Pendiente").count()).toBe(2);
      expect(vigilante.tomar()).toEqual([]);
    });

    it("«Cargar certificado» lleva a la carga del certificado", async () => {
      await pagina.getByRole("button", { name: "Cargar certificado" }).click();
      await pagina.waitForURL(`${mundo.url}/configuracion-fiscal/certificado-de-arca`);
      expect(vigilante.tomar()).toEqual([]);
    });
  },
);
