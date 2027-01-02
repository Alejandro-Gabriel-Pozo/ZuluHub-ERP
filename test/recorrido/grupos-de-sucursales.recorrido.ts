import { randomUUID } from "node:crypto";
import { chromium, type Browser, type BrowserContext, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import { productoDeBase } from "../integracion/catalogo-apoyo";
import { esperarLaAccion } from "./apoyo/accion";
import { abrirAreaDelMenu } from "./apoyo/menu";
import { HOST_DEL_RECORRIDO, armarMundoDelRecorrido, type MundoDelRecorrido } from "./apoyo/mundo";
import { vigilar, violacionesGravesDeAxe, type Vigilante } from "./apoyo/vigilante";

/**
 * «Grupos de sucursales» (DEC-CAT-100) de punta a punta: del menú a Tarifas y a los grupos, un alta con DOBLE toque (queda UNO), y en «Vincular sucursales» un solo toque marca las
 * cinco sucursales del grupo. Editar y dar de baja no cambian las tarifas ya vinculadas.
 */
const base = inject("baseDePruebas");
const SUCURSALES = ["Bosque", "Cerro", "Lago", "Río", "Valle"];

describe.skipIf(base === null)("recorrido de grupos de sucursales", () => {
  let mundo: MundoDelRecorrido;
  let navegador: Browser;
  let contexto: BrowserContext;
  let pagina: Page;
  let vigilante: Vigilante;

  const contar = async (sql: string) =>
    Number((await mundo.mundo.dueno.query<{ n: string }>(sql, [mundo.empresa])).rows[0]?.n);
  const vinculadas = () =>
    contar(
      "select count(*)::text as n from tarifa where empresa_id = $1 and compartida_id is not null",
    );
  const irATarifas = async () => {
    await pagina.goto(`${mundo.url}/reservas/tarifas`);
    await pagina.waitForLoadState("networkidle");
  };
  const abrirLaTarifa = async () => {
    await irATarifas();
    await pagina.getByRole("main").getByRole("link", { name: "Mostrador", exact: true }).click();
    await pagina.waitForURL("**/reservas/tarifas/tarifa?id=*");
    await pagina.waitForLoadState("networkidle");
  };

  beforeAll(async () => {
    if (base === null) return;
    mundo = await armarMundoDelRecorrido(base, {
      modulos: ["facturacion", "reservas", "catalogo"],
      activarModulosEnDesarrollo: true,
    });
    await productoDeBase(mundo.mundo.dueno, mundo.empresa, { nombre: "Alojamiento" });
    for (const nombre of SUCURSALES) {
      await mundo.mundo.dueno.query(
        "insert into sucursal (id, empresa_id, nombre) values ($1, $2, $3)",
        [randomUUID(), mundo.empresa, nombre],
      );
    }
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

  it("del menú a los grupos: sin nombre lo dice; con doble toque queda UNO", async () => {
    await pagina.goto(`${mundo.url}/reservas/habitaciones`);
    await pagina.waitForLoadState("networkidle");
    const menu = await abrirAreaDelMenu(pagina, "Ventas");
    await menu.getByRole("link", { name: "Tarifas", exact: true }).click();
    await pagina.waitForURL("**/reservas/tarifas");
    await pagina.waitForLoadState("networkidle");
    await pagina.getByRole("button", { name: "Elegí una sucursal" }).click();
    await pagina.getByText("Casa central", { exact: true }).last().click();
    await pagina.getByRole("main").getByRole("link", { name: "Grupos de sucursales" }).click();
    await pagina.waitForURL("**/reservas/tarifas/grupos");
    await pagina.getByText("Todavía no hay grupos.").waitFor();

    await pagina.getByRole("button", { name: "Nuevo grupo" }).click();
    const ventana = pagina.getByRole("dialog");
    for (const nombre of SUCURSALES) await ventana.getByLabel(nombre).check();
    await esperarLaAccion(pagina, () => ventana.getByRole("button", { name: "Guardar" }).click());
    await ventana.getByText("Falta el nombre").waitFor();
    await ventana.getByLabel("Nombre").fill("Hosterías");
    expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
    const respuesta = pagina.waitForResponse((r) => r.request().method() === "POST");
    await ventana.getByRole("button", { name: "Guardar" }).dblclick();
    await respuesta;
    await pagina.getByText("Bosque · Cerro · Lago · Río · Valle").waitFor();
    expect(
      await contar("select count(*)::text as n from grupo_de_sucursales where empresa_id = $1"),
    ).toBe(1);
    expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
    expect(vigilante.tomar()).toEqual([]);
  });

  it("un toque en el grupo marca sus cinco sucursales; vincular deja seis tarifas juntas", async () => {
    await irATarifas();
    await pagina.getByRole("button", { name: "Agregar tarifa" }).click();
    const alta = pagina.getByRole("dialog");
    await alta.getByLabel("Nombre").fill("Mostrador");
    await alta.getByLabel("Concepto base").selectOption({ label: "Alojamiento" });
    await alta.getByLabel("Se cobra").selectOption({ label: "Por cantidad de adultos" });
    await alta.getByLabel("Redondeo").selectOption({ index: 1 });
    await esperarLaAccion(pagina, () => alta.getByRole("button", { name: "Guardar" }).click());

    await abrirLaTarifa();
    await pagina.getByRole("button", { name: "Vincular sucursales" }).click();
    const ventana = pagina.getByRole("dialog");
    await ventana.getByRole("button", { name: "Hosterías", exact: true }).click();
    await ventana.getByText("Hosterías: marcadas 5 de 5.").waitFor();
    // Al desmarcar, el conteo sigue a lo que hay marcado.
    await ventana.getByLabel("Lago").uncheck();
    await ventana.getByText("Hosterías: marcadas 4 de 5.").waitFor();
    await ventana.getByRole("button", { name: "Hosterías", exact: true }).click();
    await ventana.getByText("Hosterías: marcadas 5 de 5.").waitFor();
    expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
    const respuesta = pagina.waitForResponse((r) => r.request().method() === "POST");
    await ventana.getByRole("button", { name: "Vincular", exact: true }).dblclick();
    await respuesta;
    await expect.poll(vinculadas).toBe(6);
    expect(vigilante.tomar()).toEqual([]);
  });

  it("si otra persona cambió el grupo, «Editar grupo» muestra lo nuevo y no lo pisa; la cerrada se ve y no se va sola", async () => {
    await pagina.goto(`${mundo.url}/reservas/tarifas/grupos`);
    await pagina.waitForLoadState("networkidle");
    const ventana = pagina.getByRole("dialog");
    const abrir = () => pagina.getByRole("button", { name: "Editar grupo" }).click();
    await abrir();
    await ventana.getByLabel("Nombre").fill("Borrador");
    await ventana.getByRole("button", { name: "Cancelar" }).click();
    await abrir();
    expect(await ventana.getByLabel("Nombre").inputValue()).toBe("Hosterías");
    // Otra persona lo renombra mientras esta ventana está abierta, y cierra «Valle».
    await mundo.mundo.dueno.query(
      "update grupo_de_sucursales set nombre = 'Costa norte' where empresa_id = $1",
      [mundo.empresa],
    );
    await mundo.mundo.dueno.query(
      "update sucursal set activa = false where empresa_id = $1 and nombre = 'Valle'",
      [mundo.empresa],
    );
    await ventana.getByLabel("Nombre").fill("Mi cambio");
    await esperarLaAccion(pagina, () => ventana.getByRole("button", { name: "Guardar" }).click());
    await ventana.getByText("Otra persona cambió este grupo. Volvé a abrirlo.").waitFor();
    await ventana.getByRole("button", { name: "Cancelar" }).click();
    await pagina.getByRole("button", { name: "Editar grupo Costa norte" }).waitFor();
    await abrir();
    expect(await ventana.getByLabel("Nombre").inputValue()).toBe("Costa norte");
    expect(await ventana.getByText("Otra persona cambió").count()).toBe(0);
    expect(await ventana.getByLabel("Valle: cerrada.").isChecked()).toBe(true);
    await ventana.getByLabel("Nombre").fill("Hosterías");
    await esperarLaAccion(pagina, () => ventana.getByRole("button", { name: "Guardar" }).click());
    await pagina.getByRole("button", { name: "Editar grupo Hosterías" }).waitFor();
    expect(
      await contar(
        "select count(*)::text as n from grupo_de_sucursales_miembro where empresa_id = $1 and activo",
      ),
    ).toBe(5);
    await mundo.mundo.dueno.query(
      "update sucursal set activa = true where empresa_id = $1 and nombre = 'Valle'",
      [mundo.empresa],
    );
    vigilante.tomar();
  });

  it("una sucursal que se cierra mientras se elige: lo dice en pantalla, y al reabrir no está ni queda el aviso", async () => {
    await pagina.goto(`${mundo.url}/reservas/tarifas/grupos`);
    await pagina.waitForLoadState("networkidle");
    const ventana = pagina.getByRole("dialog");
    const abrir = () => pagina.getByRole("button", { name: "Nuevo grupo" }).click();
    const aviso = "Una sucursal que marcaste está cerrada. Volvé a abrir la ventana.";
    await abrir();
    await ventana.getByLabel("Nombre").fill("Sierra");
    for (const nombre of ["Lago", "Cerro", "Río"]) await ventana.getByLabel(nombre).check();
    await mundo.mundo.dueno.query(
      "update sucursal set activa = false where empresa_id = $1 and nombre = 'Cerro'",
      [mundo.empresa],
    );
    await esperarLaAccion(pagina, () => ventana.getByRole("button", { name: "Guardar" }).click());
    await ventana.getByText(aviso).waitFor();
    await ventana.getByRole("button", { name: "Cancelar" }).click();
    // Al cerrar se vuelven a pedir los datos: la cerrada desaparece de las casillas y la lista la marca.
    await pagina.getByText("Cerro: cerrada.").first().waitFor();
    await abrir();
    expect(await ventana.getByLabel("Cerro").count()).toBe(0);
    await ventana.getByRole("button", { name: "Cancelar" }).click();
    await abrir();
    expect(await ventana.getByText(aviso).count()).toBe(0);
    await ventana.getByRole("button", { name: "Cancelar" }).click();
    await mundo.mundo.dueno.query(
      "update sucursal set activa = true where empresa_id = $1 and nombre = 'Cerro'",
      [mundo.empresa],
    );
    vigilante.tomar();
  });

  it("premarca parcial: dice cuál ya está vinculada; editar y dar de baja no tocan las tarifas", async () => {
    await abrirLaTarifa();
    const fila = pagina.getByRole("listitem").filter({ hasText: "Lago" }).first();
    await fila.getByRole("button", { name: "Desvincular" }).click();
    await esperarLaAccion(pagina, () =>
      pagina.getByRole("dialog").getByRole("button", { name: "Desvincular" }).click(),
    );
    await expect.poll(vinculadas).toBe(5);
    await abrirLaTarifa();
    await pagina.getByRole("button", { name: "Vincular sucursales" }).click();
    const ventana = pagina.getByRole("dialog");
    await ventana.getByRole("button", { name: "Hosterías", exact: true }).click();
    await ventana.getByText("Hosterías: marcadas 1 de 5.").waitFor();
    await ventana.getByText("Bosque: ya vinculada.").waitFor();
    await ventana.getByRole("button", { name: "Cancelar" }).click();

    await pagina.goto(`${mundo.url}/reservas/tarifas/grupos`);
    await pagina.waitForLoadState("networkidle");
    await pagina.getByRole("button", { name: "Editar grupo" }).click();
    const edicion = pagina.getByRole("dialog");
    await edicion.getByText("Las tarifas ya vinculadas no cambian.").waitFor();
    await edicion.getByLabel("Valle").uncheck();
    await esperarLaAccion(pagina, () => edicion.getByRole("button", { name: "Guardar" }).click());
    await pagina.getByText("Bosque · Cerro · Lago · Río", { exact: true }).waitFor();
    await pagina.getByRole("button", { name: "Dar de baja" }).click();
    await esperarLaAccion(pagina, () =>
      pagina.getByRole("dialog").getByRole("button", { name: "Dar de baja" }).click(),
    );
    await pagina.getByText("Todavía no hay grupos.").waitFor();
    expect(await vinculadas()).toBe(5);
    expect(vigilante.tomar()).toEqual([]);
  });
});
