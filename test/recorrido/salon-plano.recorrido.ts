import { chromium, type Browser, type BrowserContext, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import { HOST_DEL_RECORRIDO, armarMundoDelRecorrido, type MundoDelRecorrido } from "./apoyo/mundo";
import { abrirElServicioDelSalon } from "./apoyo/servicio-abierto";
import { vigilar, violacionesGravesDeAxe, type Vigilante } from "./apoyo/vigilante";

/**
 * «Armar el salón» (etapa 2 del plano vivo) de punta a punta en la app REAL construida, con un navegador real y una base real: desde el menú se llega a «Mesas» y de ahí al editor; el gerente agrega una mesa redonda y una barra,
 * toca «Guardar» DOS veces seguidas (una sola mesa y una sola figura en la base), la pantalla se recarga con lo guardado, mueve la barra con el teclado, guarda de nuevo y el plano del mozo (la pantalla «Salón») muestra la mesa nueva
 * en su lugar. Lo que esta prueba ve y las de componentes no: la acción de servidor (la sucursal, la persona y el permiso los pone el servidor), la recarga que sigue a guardar y que ningún componente rompa en el navegador.
 */
const base = inject("baseDePruebas");
const CELULAR = { width: 390, height: 844 } as const;

describe.skipIf(base === null)("recorrido de «Armar el salón»", () => {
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
  const contar = async (consulta: string, parametros: unknown[] = []) =>
    Number((await mundo.mundo.dueno.query<{ n: string }>(consulta, parametros)).rows[0]?.n);

  beforeAll(async () => {
    if (base === null) return;
    mundo = await armarMundoDelRecorrido(base, {
      modulos: ["facturacion", "catalogo", "caja", "ventas", "comandas", "salon"],
      perillas: { salon: { tipo: "INTERRUPTOR", encendida: true } },
      activarModulosEnDesarrollo: true,
    });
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

  it("del menú a «Mesas» y de ahí al editor; agregar una mesa y una barra; «Guardar» dos veces seguidas deja una sola de cada una", async () => {
    await ir("/ventas/venta-rapida");
    const entrada = pagina
      .getByRole("navigation", { name: "Navegación principal" })
      .locator('a[href="/salon/mesas"]');
    await entrada.waitFor({ state: "attached" });
    // Las entradas del área cuelgan de un desplegable: el clic va directo al enlace, que es lo que haría el toque.
    await entrada.dispatchEvent("click");
    await pagina.waitForURL(/\/salon\/mesas$/);
    await pagina.getByRole("link", { name: "Armar el salón" }).click();
    await pagina.waitForURL(/\/salon\/plano$/);
    await pagina.getByRole("group", { name: "Plano" }).waitFor();

    const paleta = (nombre: string) =>
      pagina.getByRole("listitem").getByRole("button", { name: nombre, exact: true });
    const guardar = pagina.getByRole("button", { name: "Guardar", exact: true });
    expect(await guardar.isDisabled()).toBe(true);
    await paleta("Mesa redonda").click();
    await paleta("Barra").click();
    await pagina.getByText("Hay cambios sin guardar").waitFor();
    await guardar.dblclick();
    await pagina.getByText("Guardado").waitFor();
    expect(
      await contar("select count(*) as n from mesa where empresa_id = $1 and activa", [
        mundo.empresa,
      ]),
    ).toBe(1);
    expect(
      await contar("select count(*) as n from mesa_celda where empresa_id = $1 and activa", [
        mundo.empresa,
      ]),
    ).toBe(4);
    expect(
      await contar(
        "select count(*) as n from figura_de_salon where empresa_id = $1 and tipo = 'BARRA' and activa",
        [mundo.empresa],
      ),
    ).toBe(1);
    expect(
      await contar("select count(*) as n from figura_celda where empresa_id = $1 and activa", [
        mundo.empresa,
      ]),
    ).toBe(10);
    expect(
      await contar(
        "select count(*) as n from auditoria_empresa where empresa_id = $1 and accion in ('MESA_CREADA','FIGURA_CREADA')",
        [mundo.empresa],
      ),
    ).toBe(2);
    expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
    expect(vigilante.tomar()).toEqual([]);
  });

  it("mover la barra con el teclado y guardar; recargar trae lo guardado; el plano de la pantalla «Salón» muestra la mesa nueva", async () => {
    await ir("/salon/plano");
    const barra = pagina
      .getByRole("group", { name: "Plano" })
      .getByRole("button", { name: "Barra", exact: true });
    await barra.focus();
    await pagina.keyboard.press("ArrowRight");
    await pagina.keyboard.press("ArrowRight");
    await pagina.getByText("Hay cambios sin guardar").waitFor();
    const columnaAntes = await contar(
      "select columna as n from figura_de_salon where empresa_id = $1 and tipo = 'BARRA'",
      [mundo.empresa],
    );
    await pagina.getByRole("button", { name: "Guardar", exact: true }).click();
    await pagina.getByText("Guardado").waitFor();
    expect(
      await contar(
        "select columna as n from figura_de_salon where empresa_id = $1 and tipo = 'BARRA'",
        [mundo.empresa],
      ),
    ).toBe(columnaAntes + 2);
    expect(
      await contar(
        "select version as n from figura_de_salon where empresa_id = $1 and tipo = 'BARRA'",
        [mundo.empresa],
      ),
    ).toBe(2);

    await ir("/salon");
    await pagina
      .getByRole("list", { name: "Plano", includeHidden: true })
      .getByRole("link", { name: "Mesa 1, Libre", includeHidden: true })
      .waitFor();
    expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
    expect(vigilante.tomar()).toEqual([]);
  });
});
