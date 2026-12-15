import { chromium, type Browser, type BrowserContext, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import { HOST_DEL_RECORRIDO, armarMundoDelRecorrido, type MundoDelRecorrido } from "./apoyo/mundo";
import { vigilar, violacionesGravesDeAxe, type Vigilante } from "./apoyo/vigilante";

/**
 * «Traer desde ARCA» (DEC-FIS-050) en la app REAL y con un navegador real: de Puntos de venta, el botón «Traer desde ARCA» lleva a la pantalla. El mundo trae
 * un certificado de homologación y ninguno de producción: la pantalla dice «Falta cargar» y ofrece «Cargar certificado», sin preguntar a ARCA. Solo lectura.
 */
const base = inject("baseDePruebas");

describe.skipIf(base === null)(
  "recorrido de traer desde ARCA: de Puntos de venta a la pantalla",
  () => {
    let mundo: MundoDelRecorrido;
    let navegador: Browser;
    let contexto: BrowserContext;
    let pagina: Page;
    let vigilante: Vigilante;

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

    it("de Puntos de venta, «Traer desde ARCA» abre la pantalla; sin certificado de producción lo dice y ofrece cargarlo", async () => {
      const respuesta = await ir("/configuracion-fiscal/puntos-de-venta");
      expect(respuesta?.status()).toBe(200);
      await pagina.getByRole("link", { name: "Traer desde ARCA" }).click();
      await pagina.waitForURL(/\/configuracion-fiscal\/puntos-de-venta\/traer-desde-arca$/);
      await pagina.getByRole("heading", { name: "Traer desde ARCA" }).waitFor();
      await pagina.getByText("Falta cargar").waitFor();
      await pagina.getByRole("button", { name: "Cargar certificado" }).waitFor();
      expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
      expect(vigilante.tomar()).toEqual([]);
    });

    it("reabierta por su dirección sigue igual y no agrega ningún punto de venta", async () => {
      const antes = await mundo.mundo.dueno.query<{ n: string }>(
        "select count(*)::text as n from punto_de_venta where empresa_id = $1",
        [mundo.empresa],
      );
      const respuesta = await ir("/configuracion-fiscal/puntos-de-venta/traer-desde-arca");
      expect(respuesta?.status()).toBe(200);
      await pagina.getByText("Falta cargar").waitFor();
      const despues = await mundo.mundo.dueno.query<{ n: string }>(
        "select count(*)::text as n from punto_de_venta where empresa_id = $1",
        [mundo.empresa],
      );
      expect(despues.rows).toEqual(antes.rows);
      expect(vigilante.tomar()).toEqual([]);
    });
  },
);
