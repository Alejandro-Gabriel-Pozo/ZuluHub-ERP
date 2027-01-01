import { chromium, type Browser, type BrowserContext, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import {
  grupoDeBase,
  opcionDeBase,
  precioDeBase,
  productoDeBase,
} from "../integracion/catalogo-apoyo";
import { HOST_DEL_RECORRIDO, armarMundoDelRecorrido, type MundoDelRecorrido } from "./apoyo/mundo";
import { vigilar, violacionesGravesDeAxe, type Vigilante } from "./apoyo/vigilante";

/**
 * La VENTA RÁPIDA del mostrador, de punta a punta en la app REAL construida y con un navegador real (pantalla de computadora: la cuenta va al costado, DEC-VEN-111): la persona abre la venta, ve
 * lo que se ofrece, suma un producto simple con un toque (un doble toque suma dos), uno por fracciones (con un doble toque en «Agregar») y uno con medida y opciones, corrige con «−» y «+» y mira el total. Lo que esta prueba ve y las de componentes no: la página en el servidor (el permiso, la
 * sucursal, la lectura de la base), la acción de servidor que cotiza, las cabeceras de la app (CSP) y que ningún componente rompa en el navegador (un `Boton` sin `"use client"`, React #441).
 *
 * Los módulos `catalogo`, `caja` y `ventas` están «en desarrollo» en la app real: SOLO en el proceso de esta prueba se leen como «disponibles» (`apoyo/activar-modulos-en-desarrollo.mjs`);
 * la empresa los tiene activos por su plan, como pide el guard. El total y el importe de cada línea los calcula el servidor: la prueba lo comprueba contra la base.
 */
const base = inject("baseDePruebas");
const DESDE = "2026-01-01T00:00:00.000Z";

describe.skipIf(base === null)("recorrido de la venta rápida: de la lista al total", () => {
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
  const sinViolacionesDeAxe = async () => expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
  const pantallaLimpia = () => expect(vigilante.tomar()).toEqual([]);
  const total = () => pagina.locator("[data-total]");
  const tarjeta = (nombre: string) =>
    pagina.getByRole("button", { name: new RegExp(`^${nombre}`) });
  const contarEnLaBase = async (tabla: string) =>
    Number(
      (
        await mundo.mundo.dueno.query<{ n: string }>(
          `select count(*)::text as n from ${tabla} where empresa_id = $1`,
          [mundo.empresa],
        )
      ).rows[0]?.n,
    );

  beforeAll(async () => {
    if (base === null) return;
    mundo = await armarMundoDelRecorrido(base, {
      modulosAdicionales: ["catalogo", "caja", "ventas"],
      activarModulosEnDesarrollo: true,
    });
    const c = mundo.mundo.dueno;
    const medialuna = await productoDeBase(c, mundo.empresa, { nombre: "Medialuna" });
    await precioDeBase(c, {
      empresa: mundo.empresa,
      producto: medialuna,
      precio: "800.00",
      desde: DESDE,
    });
    const muzza = await productoDeBase(c, mundo.empresa, { nombre: "Muzzarella", paso: "0.25" });
    await c.query("update producto set porciones_ofrecidas = array[2,4] where id = $1", [muzza]);
    await precioDeBase(c, {
      empresa: mundo.empresa,
      producto: muzza,
      precio: "9000.00",
      desde: DESDE,
    });
    const latte = await productoDeBase(c, mundo.empresa, { nombre: "Latte" });
    // Una sección de la carta con el Latte: así la pantalla ofrece «Todo» y la sección.
    const cafes = (
      await c.query<{ id: string }>(
        "insert into seccion_de_vidriera (empresa_id, nombre, nombre_clave, orden) values ($1, 'Cafés', 'cafes', 1) returning id",
        [mundo.empresa],
      )
    ).rows[0]?.id;
    await c.query("update producto set seccion_de_vidriera_id = $1 where id = $2", [cafes, latte]);
    const medida = await grupoDeBase(c, mundo.empresa, latte, {
      clase: "VARIANTE",
      nombre: "Tamaño",
      esTamano: true,
      esObligatorio: true,
    });
    const chico = (await opcionDeBase(c, mundo.empresa, latte, medida, { nombre: "Chico" })).opcion;
    const mediano = (await opcionDeBase(c, mundo.empresa, latte, medida, { nombre: "Mediano" }))
      .opcion;
    await precioDeBase(c, {
      empresa: mundo.empresa,
      producto: latte,
      opcion: chico,
      precio: "3200.00",
      desde: DESDE,
    });
    await precioDeBase(c, {
      empresa: mundo.empresa,
      producto: latte,
      opcion: mediano,
      precio: "3800.00",
      desde: DESDE,
    });
    const extras = await grupoDeBase(c, mundo.empresa, latte, {
      clase: "ADICIONAL",
      nombre: "Adicionales",
      admiteVarias: true,
    });
    await opcionDeBase(c, mundo.empresa, latte, extras, {
      nombre: "Leche de almendras",
      recargo: "700.00",
    });

    const ejecutable = process.env["PEDERNAL_NAVEGADOR"];
    navegador = await chromium.launch({
      ...(ejecutable === undefined || ejecutable === "" ? {} : { executablePath: ejecutable }),
      args: ["--no-proxy-server"],
    });
    contexto = await navegador.newContext({
      ignoreHTTPSErrors: true,
      viewport: { width: 1440, height: 900 },
    });
    await contexto.addCookies([...mundo.cookies]);
    pagina = await contexto.newPage();
    vigilante = await vigilar(pagina, HOST_DEL_RECORRIDO);
  });
  afterAll(async () => {
    await navegador?.close();
    await mundo?.cerrar();
  });

  it("la venta muestra lo que se ofrece, con su precio, y ningún componente rompe", async () => {
    const r = await ir("/ventas/venta-rapida");
    expect(r?.status()).toBe(200);
    await tarjeta("Medialuna").waitFor();
    expect(await tarjeta("Medialuna").innerText()).toContain("$ 800,00");
    expect(await tarjeta("Latte").innerText()).toContain("Según medida");
    expect(await tarjeta("Latte").innerText()).toContain("Con opciones");
    expect(await total().innerText()).toBe("$ 0,00"); // la cuenta vacía suma cero
    // Sin ninguna caja creada la barra lo dice con su texto aprobado, no con el genérico (H6 de Usuario 0).
    await pagina.getByText("Todavía no hay una caja en esta sucursal.").waitFor();
    expect(await pagina.locator("body").innerText()).not.toContain("Esta acción no está permitida");
    await sinViolacionesDeAxe();
    pantallaLimpia();
  });

  it("«Todo» está elegido al entrar; una sección deja solo sus productos y «Todo» vuelve a mostrar todo", async () => {
    const todo = pagina.getByRole("button", { name: "Todo", exact: true });
    const cafes = pagina.getByRole("button", { name: "Cafés", exact: true });
    expect(await todo.getAttribute("aria-pressed")).toBe("true");
    await cafes.click();
    expect(await cafes.getAttribute("aria-pressed")).toBe("true");
    await tarjeta("Latte").waitFor();
    expect(await tarjeta("Medialuna").count()).toBe(0);
    await todo.click();
    await tarjeta("Medialuna").waitFor();
    expect(await todo.getAttribute("aria-pressed")).toBe("true");
    pantallaLimpia();
  });

  it("un producto simple con DOBLE TOQUE: sin hoja, suma dos en una sola línea y el total es el que calcula el servidor (DEC-VEN-111)", async () => {
    // En la computadora la cuenta está al costado sin tocar «Ver cuenta».
    await pagina.getByText("La cuenta está vacía").waitFor();
    await tarjeta("Medialuna").dblclick();
    await expect.poll(() => total().innerText()).toBe("$ 1.600,00");
    expect(await pagina.getByRole("dialog", { name: "Medialuna" }).count()).toBe(0);
    await pagina.getByText("2 Medialuna").waitFor();
    expect(await pagina.getByText("2 Medialuna").count()).toBe(1);
    await sinViolacionesDeAxe();
    pantallaLimpia();
  });

  it("por fracciones con DOBLE TOQUE en «Agregar»: entra una sola vez (4 ½) y el total sigue siendo del servidor", async () => {
    await pagina.waitForTimeout(600); // la espera de 500 ms tras cerrar la hoja
    await tarjeta("Muzzarella").click();
    await pagina.getByRole("textbox", { name: "Cantidad" }).fill("4");
    await pagina.getByRole("button", { name: "½" }).click();
    await pagina.getByRole("button", { name: "Agregar" }).dblclick();
    // 2 × 800 + 4,5 × 9000 = 42.100
    await expect.poll(() => total().innerText()).toBe("$ 42.100,00");
    await pagina.getByText("4 ½ Muzzarella").waitFor();
    expect(await pagina.getByText("4 ½ Muzzarella").count()).toBe(1);
    await sinViolacionesDeAxe();
    pantallaLimpia();
  });

  it("con medida y opciones: «Agregar» espera la medida y el total suma el recargo (hecho por el servidor)", async () => {
    await pagina.waitForTimeout(600);
    await tarjeta("Latte").click();
    expect(await pagina.getByRole("button", { name: "Agregar" }).isDisabled()).toBe(true);
    await pagina.getByRole("radio", { name: /Mediano/ }).check();
    await pagina.getByRole("checkbox", { name: /Leche de almendras/ }).check();
    await pagina.getByRole("button", { name: "Agregar" }).click();
    // 42.100 + 3.800 + 700 = 46.600
    await expect.poll(() => total().innerText()).toBe("$ 46.600,00");
    pantallaLimpia();
  });

  it("la cuenta se corrige con «−» y «+» (por unidad) o escribiendo (por fracciones) y el total vuelve a salir del servidor; nada se escribe en la base", async () => {
    // La medialuna es la primera línea por unidad: «+» y «−» la mueven de a una.
    await pagina.getByRole("button", { name: "Sumar uno" }).first().click();
    await expect.poll(() => total().innerText()).toBe("$ 47.400,00"); // 3 × 800 + 40.500 + 4.500
    await pagina.getByRole("button", { name: "Restar uno" }).first().click();
    await expect.poll(() => total().innerText()).toBe("$ 46.600,00");
    // La muzzarella (por fracciones) se corrige escribiendo el entero: 2 ½ (lo no válido lo cubre la prueba de componentes, con un producto por peso).
    const campo = pagina.getByRole("textbox", { name: "Cantidad" }).first();
    await campo.fill("2");
    await expect.poll(() => total().innerText()).toBe("$ 28.600,00"); // 2 × 800 + 2,5 × 9000 + 4.500
    pantallaLimpia();
    // Armar la cuenta es local: no hay cuentas, tickets ni cobros, y la auditoría no se movió.
    expect(await contarEnLaBase("cuenta_consumo")).toBe(0);
    expect(await contarEnLaBase("ticket")).toBe(0);
  });

  it("con la caja en cierre se arma la cuenta y, cancelado el cierre en otra pestaña, «Cobrar» cobra esa MISMA cuenta una sola vez (DEC-VEN-190)", async () => {
    // La caja y el efectivo, sembrados: lo que se prueba es cobrar, no configurarlos.
    const c = mundo.mundo.dueno;
    await c.query(
      "insert into caja (empresa_id, sucursal_id, nombre) select $1, id, 'Caja 1' from sucursal where empresa_id = $1 order by creado_en limit 1",
      [mundo.empresa],
    );
    await c.query(
      "insert into medio_de_pago (empresa_id, tipo) values ($1, 'EFECTIVO') on conflict do nothing",
      [mundo.empresa],
    );
    await ir("/caja");
    await pagina.getByRole("button", { name: "Abrir caja" }).first().click();
    await pagina.getByLabel("Fondo inicial").fill("1000");
    await pagina.getByRole("button", { name: "Abrir caja" }).last().click();
    await pagina.getByText("Abierta", { exact: true }).first().waitFor({ timeout: 30_000 });
    const caja = await contexto.newPage();
    await caja.goto(`${mundo.url}/caja`);
    await caja.getByRole("button", { name: "Cerrar caja" }).click();
    await caja.getByRole("heading", { name: "Contar" }).waitFor();

    await pagina.bringToFront();
    await ir("/ventas/venta-rapida");
    await tarjeta("Medialuna").click();
    await pagina.getByText("La caja está en cierre").waitFor();
    await expect.poll(() => total().textContent()).toContain("800,00");

    await caja.getByRole("button", { name: "Cancelar cierre" }).click();
    await caja.getByRole("button", { name: "Cerrar caja" }).waitFor({ timeout: 30_000 });
    await caja.close();

    const cobrar = pagina.getByRole("button", { name: "Cobrar", exact: true });
    // Sin red, tocar «Cobrar» y volver a la pestaña no pierden la cuenta ni rompen la pantalla.
    await contexto.setOffline(true);
    await cobrar.click();
    await pagina.evaluate("document.dispatchEvent(new Event('visibilitychange'))");
    await pagina.waitForTimeout(4000);
    await pagina.getByText("La caja está en cierre").waitFor();
    expect(await total().textContent()).toContain("800,00");
    await contexto.setOffline(false);
    // Los pedidos cortados a propósito quedan en el vigilante: no son de la pantalla.
    vigilante.tomar();

    await cobrar.click();
    await pagina.getByRole("heading", { name: "Cobro", level: 2 }).waitFor({ timeout: 30_000 });
    await expect
      .poll(() => pagina.locator("[data-total-del-cobro]").textContent())
      .toContain("800,00");
    expect(await contarEnLaBase("cobro")).toBe(0);
    await pagina.waitForTimeout(1000);
    await cobrar.dblclick();
    await pagina.getByRole("heading", { name: "Resultado", level: 2 }).waitFor({ timeout: 30_000 });
    expect(await contarEnLaBase("cobro")).toBe(1);
    pantallaLimpia();
  });
});
