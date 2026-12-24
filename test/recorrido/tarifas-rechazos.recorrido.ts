import { chromium, type Browser, type BrowserContext, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { productoDeBase } from "../integracion/catalogo-apoyo";
import { esperarLaAccion, otraPestana } from "./apoyo/accion";
import { HOST_DEL_RECORRIDO, armarMundoDelRecorrido, type MundoDelRecorrido } from "./apoyo/mundo";
import { vigilar, violacionesGravesDeAxe, type Vigilante } from "./apoyo/vigilante";

/**
 * Los rechazos de «Tarifas» de punta a punta (DEC-RES-098), con la app real construida, un navegador y una base: con la tarifa tomada por otro guardado se avisa, lo escrito queda y
 * reintentar entra; con la tarifa cambiada por otra persona, cerrar y reabrir muestra lo nuevo.
 * Previene: el mensaje genérico ante un guardado en curso, que se pierda lo escrito y que reabrir la ventana siga mostrando datos viejos y volviendo a ser rechazada.
 */
const base = inject("baseDePruebas");
// La espera del bloqueo de la aplicación es de 15 s: el caso del guardado en curso la agota a propósito.
vi.setConfig({ testTimeout: 90_000 });

const EN_GUARDADO =
  "Otra persona está guardando cambios en esta tarifa. Esperá unos minutos y reintentá: no se pierde nada.";
const CAMBIO = "Otra persona cambió esta tarifa. Volvé a abrirla.";

describe.skipIf(base === null)("recorrido de los rechazos de tarifas", () => {
  let mundo: MundoDelRecorrido;
  let navegador: Browser;
  let contexto: BrowserContext;
  let pagina: Page;
  let vigilante: Vigilante;
  let tarifaId: string;
  let ficha: string;

  const nombreGuardado = async () =>
    (
      await mundo.mundo.dueno.query<{ nombre: string }>("select nombre from tarifa where id = $1", [
        tarifaId,
      ])
    ).rows[0]?.nombre;
  const editar = async (en: Page, nombre: string) => {
    await en.getByRole("button", { name: "Editar", exact: true }).click();
    const ventana = en.getByRole("dialog");
    await ventana.getByLabel("Nombre", { exact: true }).fill(nombre);
    return ventana;
  };
  const abrirLaFicha = async () => {
    await pagina.goto(ficha);
    await pagina.waitForLoadState("networkidle");
  };

  beforeAll(async () => {
    if (base === null) return;
    mundo = await armarMundoDelRecorrido(base, {
      modulos: ["facturacion", "reservas", "catalogo"],
      activarModulosEnDesarrollo: true,
    });
    await productoDeBase(mundo.mundo.dueno, mundo.empresa, { nombre: "Alojamiento" });
    const ejecutable = process.env["PEDERNAL_NAVEGADOR"];
    navegador = await chromium.launch({
      ...(ejecutable === undefined || ejecutable === "" ? {} : { executablePath: ejecutable }),
      args: ["--no-proxy-server"],
    });
    contexto = await navegador.newContext({ ignoreHTTPSErrors: true });
    await contexto.addCookies([...mundo.cookies]);
    pagina = await contexto.newPage();
    vigilante = await vigilar(pagina, HOST_DEL_RECORRIDO);

    await pagina.goto(`${mundo.url}/reservas/tarifas`);
    await pagina.waitForLoadState("networkidle");
    await pagina.getByRole("button", { name: "Agregar tarifa" }).click();
    const alta = pagina.getByRole("dialog");
    await alta.getByLabel("Nombre", { exact: true }).fill("Rack");
    await alta.getByLabel("Concepto base").selectOption({ label: "Alojamiento" });
    await alta.getByLabel("Se cobra").selectOption({ label: "Por cantidad de adultos" });
    await alta.getByLabel("Redondeo").selectOption("100");
    await esperarLaAccion(pagina, () => alta.getByRole("button", { name: "Guardar" }).click());
    tarifaId = (
      await mundo.mundo.dueno.query<{ id: string }>("select id from tarifa where empresa_id = $1", [
        mundo.empresa,
      ])
    ).rows[0]!.id;
    ficha = `${mundo.url}/reservas/tarifas/tarifa?id=${tarifaId}`;
  });
  afterAll(async () => {
    await navegador?.close();
    await mundo?.cerrar();
  });

  it("con otro guardado en curso lo dice, conserva lo escrito y reintentar después guarda", async () => {
    await abrirLaFicha();
    const { dueno } = mundo.mundo;
    let ventana;
    await dueno.query("begin");
    try {
      // Lo mismo que hace un guardado: tener la tarifa tomada.
      await dueno.query("select id from tarifa where id = $1 for no key update", [tarifaId]);
      ventana = await editar(pagina, "Rack nuevo");
      await esperarLaAccion(pagina, () =>
        ventana!.getByRole("button", { name: "Guardar" }).click(),
      );
      await ventana.getByText(EN_GUARDADO).waitFor();
    } finally {
      await dueno.query("rollback");
    }
    expect(await ventana.getByLabel("Nombre", { exact: true }).inputValue()).toBe("Rack nuevo");
    expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
    expect(await nombreGuardado()).toBe("Rack");

    await esperarLaAccion(pagina, () => ventana.getByRole("button", { name: "Guardar" }).click());
    await pagina.getByRole("heading", { name: "Rack nuevo" }).waitFor();
    expect(await nombreGuardado()).toBe("Rack nuevo");
    expect(vigilante.tomar()).toEqual([]);
  });

  it("con la tarifa cambiada por otra persona lo dice; al cerrar y reabrir se ve lo nuevo y se puede guardar", async () => {
    await abrirLaFicha();
    const vieja = pagina;
    ({ pagina, vigilante } = await otraPestana(contexto, vigilante, HOST_DEL_RECORRIDO));
    await abrirLaFicha();
    const deLaOtra = await editar(pagina, "De la otra persona");
    await esperarLaAccion(pagina, () => deLaOtra.getByRole("button", { name: "Guardar" }).click());
    await pagina.getByRole("heading", { name: "De la otra persona" }).waitFor();

    const ventana = await editar(vieja, "Pisada");
    await esperarLaAccion(vieja, () => ventana.getByRole("button", { name: "Guardar" }).click());
    await ventana.getByText(CAMBIO).waitFor();
    expect(await nombreGuardado()).toBe("De la otra persona");

    await ventana.getByRole("button", { name: "Cancelar" }).click();
    await vieja.getByRole("heading", { name: "De la otra persona" }).waitFor();
    await vieja.getByRole("button", { name: "Editar", exact: true }).click();
    const reabierta = vieja.getByRole("dialog");
    expect(await reabierta.getByLabel("Nombre", { exact: true }).inputValue()).toBe(
      "De la otra persona",
    );
    expect(await reabierta.getByText(CAMBIO).count()).toBe(0);
    await reabierta.getByLabel("Nombre", { exact: true }).fill("Acordado");
    await esperarLaAccion(vieja, () => reabierta.getByRole("button", { name: "Guardar" }).click());
    await vieja.getByRole("heading", { name: "Acordado" }).waitFor();
    expect(await nombreGuardado()).toBe("Acordado");
    expect(vigilante.tomar()).toEqual([]);
  });
});
