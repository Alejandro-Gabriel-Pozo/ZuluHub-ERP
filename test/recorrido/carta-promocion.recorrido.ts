import { chromium, type Browser, type BrowserContext, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import { precioDeBase, productoDeBase } from "../integracion/catalogo-apoyo";
import { cartaDeBase } from "../integracion/carta-publica-apoyo";
import { crearDominio } from "../integracion/marcas-apoyo";
import { levantarFachadaHttps, type FachadaHttps } from "./apoyo/fachada-https";
import { HOST_DEL_RECORRIDO, armarMundoDelRecorrido, type MundoDelRecorrido } from "./apoyo/mundo";
import { vigilar, violacionesGravesDeAxe, type Vigilante } from "./apoyo/vigilante";

/**
 * «Sale en la carta» de una promoción de punta a punta (E8-T10, PR-E3), en la app REAL con un navegador real y una base real: se arma una promoción («Toda la sección Bebidas»), se abre su
 * pantalla de editar, se prende «Sale en la carta» eligiendo la sección «Promociones» (con un doble toque al apagar: UN solo cambio y UNA sola auditoría), y la carta PÚBLICA (otra puerta, sin sesión)
 * la muestra con su nombre y su precio; si se oculta el único plato que la promoción ofrece, desaparece sola, y vuelve al mostrarlo. Lo que esto prueba y no una unitaria: el rol público verdadero
 * leyendo el combo y su contenido, la acción de servidor real con su auditoría y que ningún componente rompe en el navegador.
 */
const base = inject("baseDePruebas");
const HOST_DE_LA_CARTA = "carta.promocion.localhost";
const DESDE = "2026-01-01T00:00:00.000Z";

describe.skipIf(base === null)("recorrido: una promoción sale en la carta pública", () => {
  let mundo: MundoDelRecorrido;
  let fachada: FachadaHttps;
  let navegador: Browser;
  let administrador: BrowserContext;
  let paginaDelAdministrador: Page;
  let vigilante: Vigilante;
  let codigo = "";
  let gaseosa = "";
  let promocion = "";

  const direccionPublica = () => `https://${HOST_DE_LA_CARTA}:${fachada.puerto}/${codigo}`;
  const consulta = async <T extends Record<string, unknown>>(texto: string, p: unknown[] = []) =>
    (await mundo.mundo.dueno.query<T>(texto, p)).rows;
  const auditorias = async (accion: string) =>
    Number(
      (
        await consulta<{ n: string }>(
          "select count(*)::text as n from auditoria_empresa where empresa_id = $1 and accion = $2",
          [mundo.empresa, accion],
        )
      )[0]?.n,
    );
  /** Lo que ve quien entra a la carta, sin sesión: una visita nueva en cada lectura. */
  const laCartaDicePromocion = async (): Promise<boolean> => {
    const visitante = await navegador.newContext({ ignoreHTTPSErrors: true });
    try {
      const pagina = await visitante.newPage();
      await pagina.goto(direccionPublica());
      await pagina.getByText("Gaseosa", { exact: false }).first().waitFor({ state: "attached" });
      return (await pagina.getByText("Menú de la casa").count()) > 0;
    } finally {
      await visitante.close();
    }
  };

  beforeAll(async () => {
    if (base === null) return;
    mundo = await armarMundoDelRecorrido(base, {
      modulosAdicionales: ["catalogo", "vidriera", "ventas"],
      perillas: {
        vidriera_por_qr: { tipo: "INTERRUPTOR", encendida: true },
        conjuntos: { tipo: "INTERRUPTOR", encendida: true },
      },
      activarModulosEnDesarrollo: true,
    });
    const dueno = mundo.mundo.dueno;
    await crearDominio(dueno, mundo.mundo.marcaA, {
      host: HOST_DE_LA_CARTA,
      superficie: "CARTA",
      canonico: true,
    });
    fachada = await levantarFachadaHttps(HOST_DE_LA_CARTA, mundo.app.puerto);
    const seccion = async (nombre: string, orden: number) =>
      (
        await dueno.query<{ id: string }>(
          "insert into seccion_de_vidriera (empresa_id, nombre, nombre_clave, orden, activa) values ($1, $2, lower($2), $3, true) returning id",
          [mundo.empresa, nombre, orden],
        )
      ).rows[0]?.id as string;
    const bebidas = await seccion("Bebidas", 0);
    await seccion("Promociones", 1);
    gaseosa = await productoDeBase(dueno, mundo.empresa, { nombre: "Gaseosa", clase: "VENDIBLE" });
    await dueno.query("update producto set seccion_de_vidriera_id = $2 where id = $1", [
      gaseosa,
      bebidas,
    ]);
    await precioDeBase(dueno, {
      empresa: mundo.empresa,
      producto: gaseosa,
      precio: "2200",
      desde: DESDE,
    });
    const sucursal = (
      await consulta<{ id: string }>(
        "select id from sucursal where empresa_id = $1 order by id limit 1",
        [mundo.empresa],
      )
    )[0]?.id;
    const carta = await cartaDeBase(dueno, mundo.empresa, sucursal as string, {
      nombre: "Parador del Lago",
    });
    codigo = carta.codigo;
    const ejecutable = process.env["PEDERNAL_NAVEGADOR"];
    navegador = await chromium.launch({
      ...(ejecutable === undefined || ejecutable === "" ? {} : { executablePath: ejecutable }),
      args: ["--no-proxy-server"],
    });
    administrador = await navegador.newContext({ ignoreHTTPSErrors: true });
    await administrador.addCookies([...mundo.cookies]);
    paginaDelAdministrador = await administrador.newPage();
    vigilante = await vigilar(paginaDelAdministrador, HOST_DEL_RECORRIDO);
  });
  afterAll(async () => {
    await navegador?.close();
    await fachada?.cerrar();
    await mundo?.cerrar();
  });

  it("se arma la promoción y, sin prender «Sale en la carta», la carta pública NO la muestra", async () => {
    const pagina = paginaDelAdministrador;
    await pagina.goto(`${mundo.url}/catalogo/promociones/nueva`);
    await pagina.waitForLoadState("networkidle");
    await pagina.getByRole("checkbox", { name: "Bebidas", exact: true }).check();
    await pagina.getByLabel("Nombre", { exact: true }).fill("Menú de la casa");
    await pagina.getByLabel("Precio", { exact: true }).fill("11000");
    const guardada = pagina.waitForResponse((x) => x.request().method() === "POST");
    await pagina.getByRole("button", { name: "Guardar versión", exact: true }).click();
    await guardada;
    await pagina.getByRole("status").getByText("Guardado", { exact: true }).waitFor();
    promocion = (
      await consulta<{ id: string }>(
        "select id from producto where empresa_id = $1 and clase_de_uso = 'CONJUNTO'",
        [mundo.empresa],
      )
    )[0]?.id as string;
    expect(promocion).toMatch(/^[0-9a-f-]{36}$/);
    expect(await laCartaDicePromocion()).toBe(false);
  });

  it("en su pantalla de editar se prende «Sale en la carta» en la sección «Promociones»: queda una fila y UNA auditoría, y la carta pública la muestra con su precio", async () => {
    const pagina = paginaDelAdministrador;
    await pagina.goto(`${mundo.url}/catalogo/promociones/${promocion}`);
    await pagina.waitForLoadState("networkidle");
    const casilla = pagina.getByRole("checkbox", { name: "Sale en la carta", exact: true });
    expect(await casilla.isChecked()).toBe(false);
    await casilla.check();
    const cambio = pagina.waitForResponse((x) => x.request().method() === "POST");
    await pagina.getByRole("radio", { name: "Promociones", exact: true }).check();
    await cambio;
    await expect
      .poll(async () =>
        (
          await consulta<{ sale: boolean }>(
            "select sale from conjunto_en_la_vidriera where empresa_id = $1 and producto_id = $2",
            [mundo.empresa, promocion],
          )
        ).map((f) => f.sale),
      )
      .toEqual([true]);
    expect(await auditorias("PROMOCION_SALE_EN_LA_CARTA")).toBe(1);
    expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
    expect(await laCartaDicePromocion()).toBe(true);
    // La carta pública muestra el precio del combo.
    const visitante = await navegador.newContext({ ignoreHTTPSErrors: true });
    try {
      const publica = await visitante.newPage();
      await publica.goto(direccionPublica());
      await publica.getByText("Menú de la casa").first().waitFor();
      await publica.getByText("$ 11.000").first().waitFor();
    } finally {
      await visitante.close();
    }
    expect(vigilante.tomar()).toEqual([]);
  });

  it("al ocultar el único plato que la promoción ofrece, desaparece de la carta; al mostrarlo, vuelve", async () => {
    await mundo.mundo.dueno.query(
      "insert into disponibilidad_de_producto (empresa_id, producto_id, sucursal_id, oculto, actualizado_en) select $1, $2, sucursal_id, true, now() from vidriera_publica where codigo = $3",
      [mundo.empresa, gaseosa, codigo],
    );
    // Sin ningún plato visible en la carta, la sección Bebidas desaparece y la promoción también: se lee la carta por su código.
    const visitante = await navegador.newContext({ ignoreHTTPSErrors: true });
    try {
      const publica = await visitante.newPage();
      await publica.goto(direccionPublica());
      await publica.getByText("Parador del Lago").first().waitFor();
      expect(await publica.getByText("Menú de la casa").count()).toBe(0);
    } finally {
      await visitante.close();
    }
    await mundo.mundo.dueno.query(
      "update disponibilidad_de_producto set oculto = false where producto_id = $1",
      [gaseosa],
    );
    expect(await laCartaDicePromocion()).toBe(true);
  });

  it("apagar «Sale en la carta» con DOBLE TOQUE deja un solo cambio y una sola auditoría; la carta ya no la muestra", async () => {
    const pagina = paginaDelAdministrador;
    await pagina.goto(`${mundo.url}/catalogo/promociones/${promocion}`);
    await pagina.waitForLoadState("networkidle");
    const casilla = pagina.getByRole("checkbox", { name: "Sale en la carta", exact: true });
    expect(await casilla.isChecked()).toBe(true);
    await casilla.dblclick();
    await expect
      .poll(async () =>
        (
          await consulta<{ sale: boolean }>(
            "select sale from conjunto_en_la_vidriera where empresa_id = $1 and producto_id = $2",
            [mundo.empresa, promocion],
          )
        ).map((f) => f.sale),
      )
      .toEqual([false]);
    expect(await auditorias("PROMOCION_FUERA_DE_LA_CARTA")).toBe(1);
    expect(await laCartaDicePromocion()).toBe(false);
    expect(vigilante.tomar()).toEqual([]);
  });
});
