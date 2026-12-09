import { chromium, type Browser, type BrowserContext, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import { crearAsignacionDeBase } from "../integracion/fixtures-identidad";
import { HOST_DEL_RECORRIDO, armarMundoDelRecorrido, type MundoDelRecorrido } from "./apoyo/mundo";
import { vigilar, violacionesGravesDeAxe, type Vigilante } from "./apoyo/vigilante";

/**
 * «COMPROBANTES DE VENTA CARGADOS»: «Administrar», «Puntos de venta externos» y «Conceptos» (CVC-3a-2) de punta a punta en la app REAL con un navegador real y un Postgres real. El GERENTE llega por el MENÚ de Ventas a
 * la página provisoria (DEC-CVC-036), abre «Administrar» (panel lateral: Escape cierra y el foco vuelve al botón), elige «Puntos de venta externos» y da de alta un punto (tocar «Guardar» dos veces seguidas deja UN punto y
 * UNA auditoría; dos pestañas con el mismo número dejan uno solo), elige «Conceptos» y crea uno (doble clic = uno; dos pestañas con el mismo nombre = uno y la segunda ve «Ya existe un concepto con ese nombre.»;
 * «Desactivar» lo deja a la vista con «Desactivado»). El OPERADOR ve el botón, el panel y las dos pantallas de SOLO LECTURA (sin formularios ni botones) y sin permiso de ver no entra a nada. Los módulos
 * en desarrollo se leen «disponibles» SOLO en el proceso de esta app (`apoyo/activar-modulos-en-desarrollo.mjs`): en producción «Comprobantes de venta cargados» sigue cerrado hasta que el dueño lo abra.
 */
const base = inject("baseDePruebas");

describe.skipIf(base === null)(
  "recorrido de «Comprobantes de venta cargados»: «Administrar»",
  () => {
    let mundo: MundoDelRecorrido;
    let navegador: Browser;
    let contexto: BrowserContext;
    let pagina: Page;
    let vigilante: Vigilante;
    let persona = "";

    const dueno = () => mundo.mundo.dueno;
    const ir = async (ruta: string, p: Page = pagina) => {
      await p.goto(`${mundo.url}${ruta}`);
      await p.waitForLoadState("networkidle");
    };
    const sinViolacionesDeAxe = async () =>
      expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
    const contar = async (sql: string, parametros: unknown[]) =>
      Number((await dueno().query<{ n: string }>(sql, parametros)).rows[0]?.n);
    const puntos = () =>
      contar("select count(*)::text as n from punto_de_venta_externo where empresa_id = $1", [
        mundo.empresa,
      ]);
    const conceptos = () =>
      contar("select count(*)::text as n from concepto_de_venta_cargada where empresa_id = $1", [
        mundo.empresa,
      ]);
    const auditorias = (accion: string) =>
      contar(
        "select count(*)::text as n from auditoria_empresa where empresa_id = $1 and accion = $2",
        [mundo.empresa, accion],
      );
    const conRol = async (rol: "GERENTE" | "OPERADOR") => {
      const c = dueno();
      await c.query("begin");
      try {
        await c.query("set local session_replication_role = replica");
        await c.query("update membresia set rol = $3 where empresa_id = $1 and persona_id = $2", [
          mundo.empresa,
          persona,
          rol,
        ]);
        await c.query("commit");
      } catch (error) {
        await c.query("rollback");
        throw error;
      }
    };
    const abrirAdministrar = async (p: Page = pagina) => {
      await p.getByRole("button", { name: "Administrar" }).click();
      await p.getByRole("dialog", { name: "Administrar" }).waitFor();
    };

    beforeAll(async () => {
      if (base === null) return;
      mundo = await armarMundoDelRecorrido(base, {
        modulosAdicionales: ["clientes", "venta_sin_emision"],
        activarModulosEnDesarrollo: true,
      });
      const c = dueno();
      persona = (
        await c.query<{ persona_id: string }>(
          "select persona_id from membresia where empresa_id = $1 limit 1",
          [mundo.empresa],
        )
      ).rows[0]?.persona_id as string;
      const sucursal = (
        await c.query<{ id: string }>("select id from sucursal where empresa_id = $1 limit 1", [
          mundo.empresa,
        ])
      ).rows[0]?.id as string;
      await conRol("GERENTE");
      await crearAsignacionDeBase(c, mundo.empresa, persona, sucursal);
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

    it("el gerente llega por el menú de Ventas a la página con SOLO «Administrar»; el panel abre, Escape lo cierra y el foco vuelve al botón", async () => {
      await ir("/ventas/tickets-del-dia");
      await pagina
        .getByRole("navigation", { name: "Navegación principal" })
        .getByText("Ventas", { exact: true })
        .first()
        .click();
      const entrada = pagina
        .getByRole("navigation", { name: "Navegación principal" })
        .getByRole("link", { name: "Comprobantes de venta cargados", exact: true });
      await entrada.waitFor();
      expect(await entrada.getAttribute("href")).toBe("/ventas-cargadas");
      await entrada.click();
      await pagina.waitForURL("**/ventas-cargadas");
      await pagina.getByRole("button", { name: "Administrar" }).waitFor();
      expect(await pagina.getByRole("heading", { level: 1 }).allTextContents()).toEqual([
        "Comprobantes de venta cargados",
      ]);
      await sinViolacionesDeAxe();
      await abrirAdministrar();
      const dialogo = pagina.getByRole("dialog", { name: "Administrar" });
      expect(await dialogo.getByRole("link").allTextContents()).toEqual([
        "Puntos de venta externos",
        "Conceptos",
      ]);
      await sinViolacionesDeAxe();
      await pagina.keyboard.press("Escape");
      await dialogo.waitFor({ state: "hidden" });
      // Sin la librería del DOM en estas pruebas: el elemento enfocado se pide como expresión.
      expect(await pagina.evaluate("document.activeElement?.textContent ?? null")).toBe(
        "Administrar",
      );
    });

    it("«Puntos de venta externos»: el panel lleva a la pantalla; «Guardar» está apagado con el formulario vacío; tocar «Guardar» dos veces seguidas deja UN punto y UNA auditoría", async () => {
      await ir("/ventas-cargadas");
      await abrirAdministrar();
      await pagina
        .getByRole("dialog")
        .getByRole("link", { name: "Puntos de venta externos" })
        .click();
      await pagina.waitForURL("**/ventas-cargadas/puntos-de-venta");
      await pagina.getByLabel("Número del punto de venta externo").waitFor();
      expect(await pagina.getByRole("heading", { level: 1 }).allTextContents()).toEqual([
        "Puntos de venta externos",
      ]);
      expect(await puntos()).toBe(0);
      expect(await pagina.getByRole("button", { name: "Guardar" }).isDisabled()).toBe(true);
      await sinViolacionesDeAxe();
      await pagina.getByLabel("Número del punto de venta externo").fill("7");
      await pagina.getByLabel("Sucursal", { exact: true }).selectOption({ index: 1 });
      await pagina.getByLabel("Número inicial · Factura B").fill("120");
      await pagina.getByRole("button", { name: "Guardar" }).dblclick();
      await expect.poll(() => auditorias("PUNTO_DE_VENTA_EXTERNO_CREADO")).toBe(1);
      await pagina.getByText("00007", { exact: true }).waitFor();
      expect(await puntos()).toBe(1);
      expect(await auditorias("PUNTO_DE_VENTA_EXTERNO_CREADO")).toBe(1);
      expect(
        await contar(
          "select numero::text as n from numero_inicial_de_punto_externo where empresa_id = $1 and tipo = 'FACTURA_B'",
          [mundo.empresa],
        ),
      ).toBe(120);
      await sinViolacionesDeAxe();
    });

    it("dos pestañas que dan de alta el MISMO número dejan UN solo punto", async () => {
      const otraPestana = await contexto.newPage();
      try {
        await ir("/ventas-cargadas/puntos-de-venta");
        await ir("/ventas-cargadas/puntos-de-venta", otraPestana);
        for (const p of [pagina, otraPestana]) {
          await p.getByLabel("Número del punto de venta externo").fill("9");
          await p.getByLabel("Sucursal", { exact: true }).selectOption({ index: 1 });
        }
        await pagina.getByRole("button", { name: "Guardar" }).click();
        await expect.poll(() => puntos()).toBe(2);
        await otraPestana.getByRole("button", { name: "Guardar" }).click();
        await otraPestana.getByText("Esta acción no está permitida").waitFor();
        expect(await puntos()).toBe(2);
        expect(await auditorias("PUNTO_DE_VENTA_EXTERNO_CREADO")).toBe(2);
      } finally {
        await otraPestana.close();
      }
    });

    it("«Conceptos»: se llega desde el panel; crear «Desayuno» y tocar «Guardar» dos veces seguidas deja UN concepto y UNA auditoría; recargar lo muestra con su alícuota", async () => {
      await ir("/ventas-cargadas");
      await abrirAdministrar();
      await pagina.getByRole("dialog").getByRole("link", { name: "Conceptos" }).click();
      await pagina.waitForURL("**/ventas-cargadas/conceptos");
      await pagina.getByLabel("Nuevo concepto").waitFor();
      expect(await conceptos()).toBe(0);
      await pagina.getByText("Todavía no hay conceptos. Creá el primero.").waitFor();
      expect(await pagina.getByRole("button", { name: "Guardar" }).isDisabled()).toBe(true);
      await pagina.getByLabel("Nuevo concepto").fill("Desayuno");
      await pagina.getByLabel("Alícuota por defecto").selectOption("10.5");
      await pagina.getByRole("button", { name: "Guardar" }).dblclick();
      await expect.poll(() => auditorias("CONCEPTO_DE_VENTA_CARGADA_CREADO")).toBe(1);
      await pagina.getByText("Desayuno", { exact: true }).waitFor();
      expect(await conceptos()).toBe(1);
      expect(await auditorias("CONCEPTO_DE_VENTA_CARGADA_CREADO")).toBe(1);
      await ir("/ventas-cargadas/conceptos");
      await pagina.getByText("Alícuota por defecto 10,5 %").waitFor();
      await sinViolacionesDeAxe();
    });

    it("dos pestañas con el mismo nombre de concepto: la primera lo crea y la segunda ve «Ya existe un concepto con ese nombre.»; queda UNO", async () => {
      const otraPestana = await contexto.newPage();
      try {
        await ir("/ventas-cargadas/conceptos");
        await ir("/ventas-cargadas/conceptos", otraPestana);
        await pagina.getByLabel("Nuevo concepto").fill("Almuerzo");
        await otraPestana.getByLabel("Nuevo concepto").fill("almuerzo");
        await pagina.getByRole("button", { name: "Guardar" }).click();
        await expect.poll(() => conceptos()).toBe(2);
        await otraPestana.getByRole("button", { name: "Guardar" }).click();
        await otraPestana.getByText("Ya existe un concepto con ese nombre.").waitFor();
        expect(await conceptos()).toBe(2);
        expect(await auditorias("CONCEPTO_DE_VENTA_CARGADA_CREADO")).toBe(2);
      } finally {
        await otraPestana.close();
      }
    });

    it("«Desactivar» deja el concepto a la vista con «Desactivado» y sin botón; dos toques seguidos = UNA desactivación y UNA auditoría", async () => {
      await ir("/ventas-cargadas/conceptos");
      const fila = pagina
        .getByRole("list", { name: "Conceptos de la empresa" })
        .getByRole("listitem")
        .filter({ hasText: "Desayuno" });
      await fila.getByRole("button", { name: "Desactivar" }).dblclick();
      await expect.poll(() => auditorias("CONCEPTO_DE_VENTA_CARGADA_DESACTIVADO")).toBe(1);
      await fila.getByText("Desactivado").waitFor();
      expect(await fila.getByRole("button").count()).toBe(0);
      expect(await auditorias("CONCEPTO_DE_VENTA_CARGADA_DESACTIVADO")).toBe(1);
      await sinViolacionesDeAxe();
    });

    it("el operador ve «Administrar», el panel y las dos pantallas de SOLO LECTURA: sin formularios, sin «Guardar» y sin «Desactivar»", async () => {
      await conRol("OPERADOR");
      await ir("/ventas-cargadas");
      await abrirAdministrar();
      await pagina
        .getByRole("dialog")
        .getByRole("link", { name: "Puntos de venta externos" })
        .click();
      await pagina.waitForURL("**/ventas-cargadas/puntos-de-venta");
      await pagina.getByText("00007", { exact: true }).waitFor();
      expect(await pagina.getByRole("button").count()).toBe(0);
      expect(await pagina.locator("form").count()).toBe(0);
      await ir("/ventas-cargadas/conceptos");
      await pagina.getByText("Desayuno", { exact: true }).waitFor();
      expect(await pagina.getByRole("button").count()).toBe(0);
      expect(await pagina.locator("form").count()).toBe(0);
      await sinViolacionesDeAxe();
      expect(await puntos()).toBe(2);
      expect(await conceptos()).toBe(2);
      await conRol("GERENTE");
      expect(vigilante.tomar()).toEqual([]);
    });
  },
);
