import { chromium, type Browser, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { precioDeBase, productoDeBase } from "../integracion/catalogo-apoyo";
import { crearDominio } from "../integracion/marcas-apoyo";
import { levantarFachadaHttps, type FachadaHttps } from "./apoyo/fachada-https";
import { armarMundoDelRecorrido, type MundoDelRecorrido } from "./apoyo/mundo";
import { abrirElMenuLateral } from "./apoyo/menu";

/**
 * EL MODELO Y EL MENSAJE DE PORTADA DE «CARTA EN LÍNEA» (DEC-CAT-004), de punta a punta en la app REAL construida y como lo haría el gerente: entra por el menú a
 * «Carta en línea», escribe el nombre y el mensaje de portada, elige «Libro», guarda, la pone en línea (con su confirmación, DEC-CAT-047) y MIRA la carta pública (el celular ve el libro con su mensaje);
 * vuelve a «Lista», guarda y la carta pública es la lista de siempre; al final la saca de línea (cancelar primero no la saca). Sin la función del plan «vidriera_modelo_libro», elegir «Libro» no guarda nada (error genérico).
 */
const base = inject("baseDePruebas");
const interruptor = { tipo: "INTERRUPTOR", encendida: true };
const HOST_DE_LA_CARTA = "carta.modelo.localhost";

describe.skipIf(base === null)("recorrido del modelo y el mensaje de portada de la carta", () => {
  let navegador: Browser;
  let fachada: FachadaHttps | null = null;

  beforeAll(async () => {
    const ejecutable = process.env["PEDERNAL_NAVEGADOR"];
    navegador = await chromium.launch({
      ...(ejecutable === undefined || ejecutable === "" ? {} : { executablePath: ejecutable }),
      args: ["--no-proxy-server"],
    });
  });
  afterAll(async () => {
    await navegador?.close();
    await fachada?.cerrar();
  });

  /** Entra por el menú: abre la raíz y toca la entrada «Carta en línea» (cuelga del desplegable del área: el clic va directo al enlace, como el toque). */
  const entrarPorElMenu = async (mundo: MundoDelRecorrido): Promise<Page> => {
    const contexto = await navegador.newContext({ ignoreHTTPSErrors: true });
    await contexto.addCookies([...mundo.cookies]);
    const pagina = await contexto.newPage();
    await pagina.goto(`${mundo.url}/`);
    const entrada = (await abrirElMenuLateral(pagina)).locator(
      'a[href="/catalogo/carta-en-linea"]',
    );
    await entrada.waitFor({ state: "attached" });
    await entrada.dispatchEvent("click");
    await pagina.waitForURL(/\/catalogo\/carta-en-linea$/);
    await pagina.getByLabel("Nombre", { exact: true }).waitFor();
    return pagina;
  };
  const filas = async (mundo: MundoDelRecorrido) =>
    (
      await mundo.mundo.dueno.query<{
        modelo: string;
        mensaje_de_portada: string | null;
        codigo: string;
        estado: string;
      }>(
        "select modelo, mensaje_de_portada, codigo, estado from vidriera_publica where empresa_id = $1",
        [mundo.empresa],
      )
    ).rows;

  it("entrando por el menú: elegir «Libro» con mensaje, ponerla en línea y ver el libro en la carta pública; volver a «Lista» y ver la lista", async () => {
    if (base === null) return;
    const mundo = await armarMundoDelRecorrido(base, {
      modulosAdicionales: ["catalogo", "vidriera"],
      perillas: { vidriera_por_qr: interruptor, vidriera_modelo_libro: interruptor },
      activarModulosEnDesarrollo: true,
    });
    try {
      const dueno = mundo.mundo.dueno;
      await crearDominio(dueno, mundo.mundo.marcaA, {
        host: HOST_DE_LA_CARTA,
        superficie: "CARTA",
        canonico: true,
      });
      fachada = await levantarFachadaHttps(HOST_DE_LA_CARTA, mundo.app.puerto);
      const producto = await productoDeBase(dueno, mundo.empresa, {
        nombre: "Milanesa a la napolitana",
        clase: "VENDIBLE",
      });
      const seccion = (
        await dueno.query<{ id: string }>(
          "insert into seccion_de_vidriera (empresa_id, nombre, nombre_clave, orden, activa) values ($1, 'Platos', 'platos', 0, true) returning id",
          [mundo.empresa],
        )
      ).rows[0]?.id as string;
      await dueno.query("update producto set seccion_de_vidriera_id = $2 where id = $1", [
        producto,
        seccion,
      ]);
      await precioDeBase(dueno, {
        empresa: mundo.empresa,
        producto,
        precio: "9500",
        desde: "2026-10-01T00:00:00Z",
      });

      const pagina = await entrarPorElMenu(mundo);
      expect(await pagina.getByRole("radio", { name: "Lista" }).isChecked()).toBe(true);
      await pagina.getByLabel("Nombre", { exact: true }).fill("Parador del Lago");
      await pagina.getByLabel("Mensaje de portada").fill("Bienvenidos al Parador");
      await pagina.getByRole("radio", { name: "Libro" }).check();
      await pagina.getByRole("button", { name: "Guardar" }).click();
      await pagina.getByText("Fuera de línea", { exact: true }).waitFor();
      // DEC-CAT-047: poner en línea pide confirmación; «Cancelar» no manda nada.
      const hoja = pagina.getByRole("dialog");
      await pagina.getByRole("button", { name: "Poner en línea" }).click();
      await hoja.getByRole("heading", { name: "¿Poner la carta en línea?" }).waitFor();
      await hoja.getByRole("button", { name: "Cancelar" }).click();
      await hoja.waitFor({ state: "hidden" });
      expect((await filas(mundo))[0]?.estado).toBe("FUERA_DE_LINEA");
      await pagina.getByRole("button", { name: "Poner en línea" }).click();
      await hoja.getByRole("button", { name: "Poner en línea" }).click();
      await pagina.getByText("En línea", { exact: true }).first().waitFor();
      await hoja.waitFor({ state: "hidden" });
      const [guardada] = await filas(mundo);
      expect(guardada).toMatchObject({
        modelo: "LIBRO",
        mensaje_de_portada: "Bienvenidos al Parador",
      });

      // Lo que ve el comensal en el celular: el libro, con el mensaje en la portada.
      const celular = await navegador.newContext({
        ignoreHTTPSErrors: true,
        viewport: { width: 390, height: 780 },
      });
      const publica = await celular.newPage();
      const direccion = `https://${HOST_DE_LA_CARTA}:${fachada.puerto}/${guardada?.codigo ?? ""}`;
      await publica.goto(direccion);
      await publica.getByText("Bienvenidos al Parador").waitFor();
      await publica.getByRole("button", { name: "Siguiente" }).waitFor();

      // Volver a «Lista» desde la misma pantalla: la carta pública vuelve a ser la lista.
      await pagina.reload();
      await pagina.getByLabel("Nombre", { exact: true }).waitFor();
      expect(await pagina.getByRole("radio", { name: "Libro" }).isChecked()).toBe(true);
      expect(await pagina.getByLabel("Mensaje de portada").inputValue()).toBe(
        "Bienvenidos al Parador",
      );
      await pagina.getByRole("radio", { name: "Lista" }).check();
      await pagina.getByRole("button", { name: "Guardar" }).click();
      // Se espera a que el guardado llegue a la base antes de mirar la carta pública.
      await vi.waitFor(async () => {
        expect((await filas(mundo))[0]?.modelo).toBe("LISTA");
      });
      await publica.goto(direccion);
      await publica.getByText("Milanesa a la napolitana").first().waitFor();
      expect(await publica.getByRole("button", { name: "Siguiente" }).count()).toBe(0);
      expect((await filas(mundo))[0]?.modelo).toBe("LISTA");

      // Sacarla de línea también pide confirmación (con el aviso del QR): «Cancelar» la deja en línea y confirmar la saca.
      await pagina.getByRole("button", { name: "Sacar de línea" }).click();
      await hoja.getByText("Quien escanee el QR no la va a ver.").waitFor();
      await hoja.getByRole("button", { name: "Cancelar" }).click();
      await hoja.waitFor({ state: "hidden" });
      expect((await filas(mundo))[0]?.estado).toBe("EN_LINEA");
      await pagina.getByRole("button", { name: "Sacar de línea" }).click();
      await hoja.getByRole("button", { name: "Sacar de línea" }).click();
      await pagina.getByText("Fuera de línea", { exact: true }).waitFor();
      expect((await filas(mundo))[0]?.estado).toBe("FUERA_DE_LINEA");
    } finally {
      await mundo.cerrar();
    }
  });

  it("sin la función del plan, elegir «Libro» no guarda nada: error genérico y no se crea la carta", async () => {
    if (base === null) return;
    const mundo = await armarMundoDelRecorrido(base, {
      modulosAdicionales: ["catalogo", "vidriera"],
      perillas: { vidriera_por_qr: interruptor },
      activarModulosEnDesarrollo: true,
    });
    try {
      const pagina = await entrarPorElMenu(mundo);
      await pagina.getByLabel("Nombre", { exact: true }).fill("Parador del Lago");
      await pagina.getByRole("radio", { name: "Libro" }).check();
      await pagina.getByRole("button", { name: "Guardar" }).click();
      await pagina.getByText("Esta acción no está permitida").first().waitFor();
      expect(await filas(mundo)).toEqual([]);
    } finally {
      await mundo.cerrar();
    }
  });
});
