import { chromium, type Browser, type BrowserContext, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import { precioDeBase, productoDeBase } from "../integracion/catalogo-apoyo";
import { HOST_DEL_RECORRIDO, armarMundoDelRecorrido, type MundoDelRecorrido } from "./apoyo/mundo";
import { abrirElServicioDelSalon } from "./apoyo/servicio-abierto";
import { vigilar, violacionesGravesDeAxe, type Vigilante } from "./apoyo/vigilante";

/**
 * Vender una promoción en la mesa del salón de punta a punta (E8-T10, PR-E1b), en la app REAL con un navegador real y una base real: se arma una promoción («Toda la sección» de bebidas y una milanesa),
 * se abre la mesa, aparece la sección «Promociones» con la promoción UNA sola vez, la hoja pide el plato a elegir, «Agregar» con un doble toque deja UNA línea con el precio del combo y sus sellos,
 * y ningún componente rompe en el navegador. Lo que esto prueba y no una unitaria: la acción de servidor real, la lectura única de lo que se puede vender y la recarga que sigue.
 */
const base = inject("baseDePruebas");
const DESDE = "2026-01-01T00:00:00.000Z";
const CELULAR = { width: 390, height: 844 } as const;

describe.skipIf(base === null)("recorrido: vender una promoción en la mesa", () => {
  let mundo: MundoDelRecorrido;
  let navegador: Browser;
  let contexto: BrowserContext;
  let pagina: Page;
  let vigilante: Vigilante;

  const contar = async (sql: string, parametros: unknown[] = []) =>
    Number((await mundo.mundo.dueno.query<{ n: string }>(sql, parametros)).rows[0]?.n);
  const ir = async (ruta: string) => {
    await pagina.goto(`${mundo.url}${ruta}`);
    await pagina.waitForLoadState("networkidle");
  };

  beforeAll(async () => {
    if (base === null) return;
    mundo = await armarMundoDelRecorrido(base, {
      modulos: ["facturacion", "catalogo", "caja", "ventas", "comandas", "salon"],
      perillas: {
        salon: { tipo: "INTERRUPTOR", encendida: true },
        conjuntos: { tipo: "INTERRUPTOR", encendida: true },
      },
      activarModulosEnDesarrollo: true,
    });
    const c = mundo.mundo.dueno;
    const bebidas = (
      await c.query<{ id: string }>(
        "insert into seccion_de_vidriera (empresa_id, nombre, nombre_clave, orden) values ($1, 'Bebidas', 'bebidas', 1) returning id",
        [mundo.empresa],
      )
    ).rows[0]?.id;
    const plato = async (nombre: string, seccionId: string | undefined, precio: string) => {
      const id = await productoDeBase(c, mundo.empresa, { nombre });
      if (seccionId !== undefined) {
        await c.query("update producto set seccion_de_vidriera_id = $1 where id = $2", [
          seccionId,
          id,
        ]);
      }
      await precioDeBase(c, { empresa: mundo.empresa, producto: id, precio, desde: DESDE });
    };
    await plato("Gaseosa", bebidas, "2200.00");
    await plato("Agua", bebidas, "1800.00");
    await plato("Milanesa", undefined, "8500.00");
    const ejecutable = process.env["PEDERNAL_NAVEGADOR"];
    navegador = await chromium.launch({
      ...(ejecutable === undefined || ejecutable === "" ? {} : { executablePath: ejecutable }),
      args: ["--no-proxy-server"],
    });
    contexto = await navegador.newContext({ ignoreHTTPSErrors: true, viewport: CELULAR });
    await contexto.addCookies([...mundo.cookies]);
    pagina = await contexto.newPage();
    vigilante = await vigilar(pagina, HOST_DEL_RECORRIDO);
    await abrirElServicioDelSalon(pagina, mundo.url);
  });
  afterAll(async () => {
    await navegador?.close();
    await mundo?.cerrar();
  });

  it("se arma la promoción y una mesa; la sección «Promociones» ofrece la promoción UNA vez; la hoja pide el plato; «Agregar» con doble toque deja una sola línea con el precio del combo", async () => {
    await ir("/catalogo/promociones/nueva");
    await pagina.getByRole("checkbox", { name: "Bebidas", exact: true }).check();
    await pagina.getByLabel("Nombre", { exact: true }).fill("Menú ejecutivo");
    await pagina.getByLabel("Precio", { exact: true }).fill("11000");
    const guardada = pagina.waitForResponse((x) => x.request().method() === "POST");
    await pagina.getByRole("button", { name: "Guardar versión", exact: true }).click();
    await guardada;
    await pagina.getByRole("status").getByText("Guardado", { exact: true }).waitFor();

    await ir("/salon/mesas/nueva");
    await pagina.getByLabel("Número", { exact: true }).fill("9");
    await pagina.getByLabel(/^Columna/).fill("3");
    await pagina.getByLabel(/^Fila/).fill("2");
    await pagina.getByLabel(/^Sillas/).fill("4");
    await pagina.getByRole("button", { name: "Guardar" }).click();
    await pagina.waitForURL("**/salon/mesas");

    await ir("/salon");
    await pagina.getByRole("link", { name: "Mesa 9" }).click();
    await pagina.waitForURL(/\/salon\/cuenta\/[0-9a-f-]{36}$/);
    await pagina.getByLabel("Comensales", { exact: true }).fill("2");
    await pagina.getByRole("button", { name: "Tomar pedido" }).click();
    await pagina.getByText("La mesa no tiene pedido").waitFor();

    await pagina.getByRole("heading", { name: "Promociones", exact: true }).waitFor();
    expect(await pagina.getByRole("button", { name: /^Menú ejecutivo/ }).count()).toBe(1);
    await pagina.getByRole("button", { name: /^Menú ejecutivo/ }).click();
    const agregar = pagina.getByRole("button", { name: /^Agregar/ });
    expect(await agregar.isDisabled()).toBe(true);
    await pagina.getByRole("radio", { name: "Gaseosa", exact: true }).check();
    expect(await agregar.isEnabled()).toBe(true);
    expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
    await agregar.dblclick();
    await pagina.getByText("1 × Menú ejecutivo").waitFor();
    await pagina.locator("p", { hasText: "Total" }).getByText("$ 11.000,00").waitFor();

    const lineas =
      "select count(*)::text as n from linea_cuenta where empresa_id = $1 and estado = 'VIGENTE'";
    expect(await contar(lineas, [mundo.empresa])).toBe(1);
    // Los sellos de lo que se vendió: una unidad por lugar, con el plato que se eligió.
    expect(
      await contar(
        "select count(*)::text as n from linea_cuenta_componente where empresa_id = $1",
        [mundo.empresa],
      ),
    ).toBe(1);
    expect(vigilante.tomar()).toEqual([]);
  });
});
