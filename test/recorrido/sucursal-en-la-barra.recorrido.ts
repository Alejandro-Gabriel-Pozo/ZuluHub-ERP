import { chromium, type Browser, type BrowserContext, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import { HOST_DEL_RECORRIDO, armarMundoDelRecorrido, type MundoDelRecorrido } from "./apoyo/mundo";
import { vigilar, violacionesGravesDeAxe, type Vigilante } from "./apoyo/vigilante";

/**
 * La SUCURSAL EN LA BARRA, de punta a punta en la app REAL construida y con un navegador real (dueño, 02/12/2026, maqueta «Sucursal en la barra»): la persona ingresa, elige su sucursal al entrar (la
 * puerta de siempre), ve su nombre en la barra de arriba en las pantallas de operación y la cambia en un toque desde ahí, sin pasar por «Cuenta». Lo que esta prueba ve y las de componentes no: la
 * barra armada por el servidor (las sucursales que su alcance deja elegir), la acción de servidor que escribe la cookie real, la redirección a la pantalla donde estaba y que ningún componente rompa en el
 * navegador. La base y la cookie se miran por separado.
 */
const base = inject("baseDePruebas");
const COOKIE = "pd_sucursal";

describe.skipIf(base === null)("recorrido de la sucursal en la barra", () => {
  let mundo: MundoDelRecorrido;
  let navegador: Browser;
  let contexto: BrowserContext;
  let pagina: Page;
  let vigilante: Vigilante;
  let primera = "";
  let segunda = "";
  const NOMBRE_DE_LA_SEGUNDA = "Sucursal Centro";
  let nombreDeLaPrimera = "";

  const ir = async (ruta: string) => {
    await pagina.goto(`${mundo.url}${ruta}`);
    await pagina.waitForLoadState("networkidle");
  };
  /**
   * Elegir una sucursal guarda la cookie con una acción de servidor y la app recarga la pantalla (una petición POST y una navegación de documento a la misma dirección). La cookie ya está
   * escrita cuando esa navegación todavía va en camino: si la prueba seguía con un `goto` a la misma dirección, chocaba con ella («Navigation … is interrupted by another navigation»).
   * Por eso, tras elegir se espera a que la navegación empiece (el evento se escucha ANTES del clic) y a que la página termine de cargar; recién ahí se sigue.
   */
  const eligiendo = async (elegir: () => Promise<void>) => {
    const navegado = pagina.waitForEvent("framenavigated", {
      predicate: (marco) => marco === pagina.mainFrame(),
    });
    await elegir();
    await navegado;
    await pagina.waitForLoadState("load");
    await pagina.waitForLoadState("networkidle");
  };
  const cookieDeSucursal = async () =>
    (await contexto.cookies()).find((c) => c.name.endsWith(COOKIE))?.value ?? null;

  beforeAll(async () => {
    if (base === null) return;
    mundo = await armarMundoDelRecorrido(base, {});
    const c = mundo.mundo.dueno;
    const fila = (
      await c.query<{ id: string; nombre: string }>(
        "select id, nombre from sucursal where empresa_id = $1",
        [mundo.empresa],
      )
    ).rows[0];
    if (fila === undefined) throw new Error("el escenario no trae una sucursal");
    primera = fila.id;
    nombreDeLaPrimera = fila.nombre;
    segunda = (
      await c.query<{ id: string }>(
        "insert into sucursal (empresa_id, nombre) values ($1, $2) returning id",
        [mundo.empresa, NOMBRE_DE_LA_SEGUNDA],
      )
    ).rows[0]?.id as string;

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

  it("con dos sucursales y ninguna elegida, la barra pide elegir (nunca «todas») y la puerta «Elegir sucursal» guarda la elegida", async () => {
    await ir("/");
    await pagina.getByRole("banner").getByRole("button", { name: "Elegí una sucursal" }).waitFor();
    expect(await cookieDeSucursal()).toBeNull();
    await ir("/sucursal");
    await pagina.getByLabel("Sucursal", { exact: true }).selectOption(primera);
    await eligiendo(() => pagina.getByRole("button", { name: "Continuar" }).click());
    await expect.poll(cookieDeSucursal).toBe(primera);
    expect(vigilante.tomar()).toEqual([]);
  });

  it("la barra muestra la sucursal con la que se trabaja, en el Inicio y en Cuenta, y Cuenta ya no tiene el selector local", async () => {
    for (const ruta of ["/", "/cuenta"]) {
      await ir(ruta);
      const barra = pagina.getByRole("banner");
      await barra.getByText("Sucursal:").waitFor();
      await barra.getByRole("button", { name: nombreDeLaPrimera }).waitFor();
    }
    expect(await pagina.getByRole("combobox", { name: "Sucursal" }).count()).toBe(0);
    expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
  });

  it("la cambia en un toque desde la barra: vuelve a la misma pantalla, escribe la cookie real y se ve en toda la app", async () => {
    await ir("/cuenta");
    const barra = pagina.getByRole("banner");
    await barra.getByRole("button", { name: nombreDeLaPrimera }).click();
    const hoja = pagina.getByRole("dialog", { name: "Elegí una sucursal" });
    await hoja.waitFor();
    expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
    expect(await hoja.getByRole("button").allInnerTexts()).toEqual([
      nombreDeLaPrimera,
      NOMBRE_DE_LA_SEGUNDA,
    ]);
    await eligiendo(() => hoja.getByRole("button", { name: NOMBRE_DE_LA_SEGUNDA }).click());
    expect(new URL(pagina.url()).pathname).toBe("/cuenta");
    await pagina.getByRole("banner").getByRole("button", { name: NOMBRE_DE_LA_SEGUNDA }).waitFor();
    expect(await cookieDeSucursal()).toBe(segunda);
    await ir("/");
    await pagina.getByRole("banner").getByRole("button", { name: NOMBRE_DE_LA_SEGUNDA }).waitFor();
    expect(vigilante.tomar()).toEqual([]);
  });

  it("elegir la misma otra vez deja todo igual, y tocar afuera o Esc cierra la hoja sin cambiar nada", async () => {
    await ir("/cuenta");
    const barra = pagina.getByRole("banner");
    await barra.getByRole("button", { name: NOMBRE_DE_LA_SEGUNDA }).click();
    await pagina.keyboard.press("Escape");
    await pagina.getByRole("dialog").waitFor({ state: "detached" });
    expect(await cookieDeSucursal()).toBe(segunda);
    await barra.getByRole("button", { name: NOMBRE_DE_LA_SEGUNDA }).click();
    await eligiendo(() =>
      pagina.getByRole("dialog").getByRole("button", { name: NOMBRE_DE_LA_SEGUNDA }).click(),
    );
    expect(new URL(pagina.url()).pathname).toBe("/cuenta");
    expect(await cookieDeSucursal()).toBe(segunda);
  });
});
