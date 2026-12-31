import { readFileSync } from "node:fs";
import { chromium, type Browser, type BrowserContext, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import { leerZipComoTextos } from "../../src/adaptadores/xlsx/leer-zip-de-prueba";
import { HOST_DEL_RECORRIDO, armarMundoDelRecorrido, type MundoDelRecorrido } from "./apoyo/mundo";
import {
  registrarDiferenciaSobreLaJornada,
  sembrarJornadaParaElCierre,
  type JornadaSembrada,
} from "./apoyo/jornada-de-caja";
import { vigilar, violacionesGravesDeAxe, type Vigilante } from "./apoyo/vigilante";

/**
 * El CIERRE DEL DÍA, de punta a punta en la app REAL construida y con un navegador real: la persona abre la jornada, corrige el medio de un cobro con el día abierto, empieza el cierre (con un doble toque), declara el total de
 * un medio, pasa por la conciliación, prueba cerrar sin reconocer lo que hay que reconocer (el servidor responde el genérico), reconoce y cierra (con un doble toque) y ve «Cerrada» con quién y cuándo. Lo
 * que esta prueba ve y las de componentes no: la página en el servidor (el permiso, la sucursal, la lectura de la base con el correo de quien hizo cada cosa), las acciones de servidor, las cabeceras de la app
 * (CSP) y que ningún componente rompa en el navegador (un `Boton` sin `"use client"`, React #441). Los módulos «en desarrollo» se leen como «disponibles» SOLO en el proceso de esta prueba
 * (`apoyo/activar-modulos-en-desarrollo.mjs`); la empresa los tiene activos por su plan, como pide el guard. Cada escritura se comprueba contra la base.
 */
const base = inject("baseDePruebas");

describe.skipIf(base === null)(
  "recorrido del cierre del día: de la jornada abierta a «Cerrada»",
  () => {
    let mundo: MundoDelRecorrido;
    let dia: JornadaSembrada;
    let navegador: Browser;
    let contexto: BrowserContext;
    let pagina: Page;
    let vigilante: Vigilante;

    const ir = async (ruta: string) => {
      const respuesta = await pagina.goto(`${mundo.url}${ruta}`);
      await pagina.waitForLoadState("networkidle");
      return respuesta;
    };
    const sinViolacionesDeAxe = async () =>
      expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
    const pantallaLimpia = () => expect(vigilante.tomar()).toEqual([]);
    const filas = async <T extends object>(texto: string, parametros: unknown[] = []) =>
      (await mundo.mundo.dueno.query<T>(texto, parametros)).rows;
    const contar = async (texto: string, parametros: unknown[] = []) =>
      Number((await filas<{ n: string }>(texto, parametros))[0]?.n);
    const boton = (nombre: string | RegExp) => pagina.getByRole("button", { name: nombre });
    const fechaEnPantalla = () => dia.fechaDeNegocio.split("-").reverse().join("/");
    const titulo = (nombre: string) => pagina.getByRole("heading", { name: nombre });

    beforeAll(async () => {
      if (base === null) return;
      mundo = await armarMundoDelRecorrido(base, {
        modulosAdicionales: ["catalogo", "caja", "cierre", "ventas"],
        activarModulosEnDesarrollo: true,
      });
      dia = await sembrarJornadaParaElCierre(mundo);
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

    it("la jornada abierta muestra su fecha, los cobros para corregir y «Empezar el cierre»; ningún componente rompe", async () => {
      const r = await ir("/caja/cierre-del-dia");
      expect(r?.status()).toBe(200);
      await pagina.getByText(`Jornada ${fechaEnPantalla()}`).waitFor();
      await pagina.getByText("Abierta", { exact: true }).waitFor();
      expect(await boton("Empezar el cierre").count()).toBe(1);
      expect(await pagina.getByRole("main").getByRole("button").count()).toBeGreaterThanOrEqual(1);
      await sinViolacionesDeAxe();
      pantallaLimpia();
    });

    it("con la jornada ABIERTA, «Corregir medio» con DOBLE TOQUE en «Guardar»: una sola corrección; el cobro queda con su medio nuevo, quién y por qué", async () => {
      await pagina
        .getByRole("group", { name: "$ 600,00" })
        .getByRole("button", { name: "Corregir medio" })
        .click();
      const dialogo = pagina.getByRole("dialog", { name: "Corregir medio" });
      await dialogo.waitFor();
      await sinViolacionesDeAxe();
      await dialogo.getByLabel("Medio correcto").selectOption({ label: "Tarjeta de débito" });
      await dialogo.getByLabel("Cuenta de cobro").selectOption({ label: "Posnet 1" });
      await dialogo.getByLabel("Motivo").fill("Se cobró con crédito y era débito");
      await dialogo.getByRole("button", { name: "Guardar" }).dblclick();
      await dialogo.waitFor({ state: "detached" });
      await pagina.getByText(`Corregido por ${dia.correo}`, { exact: false }).waitFor();
      await pagina.getByText("Se cobró con crédito y era débito").waitFor();
      expect(await pagina.getByRole("group", { name: "$ 600,00" }).innerText()).toContain(
        "Tarjeta de débito · Posnet 1",
      );
      expect(
        await contar("select count(*) as n from correccion_de_medio where empresa_id = $1", [
          mundo.empresa,
        ]),
      ).toBe(1);
      // La jornada sigue abierta: corregir no empieza el cierre.
      await pagina.getByText("Abierta", { exact: true }).waitFor();
      pantallaLimpia();
    });

    it("«Empezar el cierre» con DOBLE TOQUE: la jornada pasa a «En cierre» una sola vez (una sola auditoría)", async () => {
      await boton("Empezar el cierre").dblclick();
      await titulo("Cobros").waitFor();
      await pagina.getByText("En cierre", { exact: true }).waitFor();
      expect(
        (
          await filas<{ estado: string }>(
            "select estado from jornada_de_sucursal where empresa_id = $1",
            [mundo.empresa],
          )
        )[0]?.estado,
      ).toBe("EN_AUDITORIA");
      expect(
        await contar(
          "select count(*) as n from auditoria_empresa where empresa_id = $1 and accion = 'JORNADA_EN_AUDITORIA'",
          [mundo.empresa],
        ),
      ).toBe(1);
      pantallaLimpia();
    });

    it("paso 1, «Cobros»: cada cobro con su importe, quién lo registró (el correo) y su medio", async () => {
      const cobroDeTarjeta = pagina.getByRole("group", { name: "$ 600,00" });
      await cobroDeTarjeta.waitFor();
      expect(await cobroDeTarjeta.innerText()).toContain(dia.correo);
      expect(await cobroDeTarjeta.innerText()).toContain("Tarjeta de débito · Posnet 1");
      const cobroEnEfectivo = pagina.getByRole("group", { name: "$ 400,00" });
      expect(await cobroEnEfectivo.innerText()).toContain("Efectivo");
      await sinViolacionesDeAxe();
      pantallaLimpia();
    });

    it("paso 2, «Conciliación por medio»: lo registrado, lo corregido y lo declarado; declarar el total del débito se guarda una vez", async () => {
      await boton("Conciliación por medio").click();
      await titulo("Conciliación por medio").waitFor();
      await sinViolacionesDeAxe();
      expect(await pagina.getByText("Sin declarar").count()).toBe(1);
      const debito = pagina.getByRole("listitem").filter({ hasText: "Tarjeta de débito" });
      await debito.getByLabel("Declarado").fill("600");
      await debito.getByRole("button", { name: "Guardar" }).dblclick();
      await pagina.getByText("Sin declarar").waitFor({ state: "detached" });
      expect(
        await contar("select count(*) as n from declaracion_de_total where empresa_id = $1", [
          mundo.empresa,
        ]),
      ).toBe(1);
      // El crédito quedó con lo registrado (600) menos lo corregido (600) contra lo que dijo la terminal al cerrar la caja (600): una diferencia que hay que reconocer.
      expect(
        await pagina.getByRole("listitem").filter({ hasText: "Tarjeta de crédito" }).innerText(),
      ).toContain("-$ 600,00");
      pantallaLimpia();
    });

    it("paso 3: cerrar SIN reconocer dice qué falta (DEC-CAJ-144) y no cierra nada", async () => {
      await boton("Hay que reconocer").click();
      await titulo("Hay que reconocer").waitFor();
      await pagina.getByRole("group", { name: "Conciliación por medio · 1" }).waitFor();
      await sinViolacionesDeAxe();
      await boton("Cerrar el día").click();
      await pagina
        .getByText("Falta reconocer. Tocá «Reconocer» en cada punto y volvé a cerrar el día.")
        .waitFor();
      expect(
        (
          await filas<{ estado: string }>(
            "select estado from jornada_de_sucursal where empresa_id = $1",
            [mundo.empresa],
          )
        )[0]?.estado,
      ).toBe("EN_AUDITORIA");
      pantallaLimpia();
    });

    it("«Reconocer» solo marca (nada se manda); «Cerrar el día» con DOBLE TOQUE cierra UNA vez y deja quién y cuándo", async () => {
      const antes = await contar(
        "select count(*) as n from auditoria_empresa where empresa_id = $1",
        [mundo.empresa],
      );
      await pagina
        .getByRole("group", { name: "Conciliación por medio · 1" })
        .getByRole("button", { name: "Reconocer" })
        .click();
      const dialogo = pagina.getByRole("dialog", { name: "Reconocer · Conciliación por medio" });
      await dialogo.getByLabel("Observación (opcional)").fill("Se corrigió el medio del cobro");
      await dialogo.getByRole("button", { name: "Reconocer" }).click();
      await boton("✓ Reconocer").waitFor();
      expect(
        await contar("select count(*) as n from auditoria_empresa where empresa_id = $1", [
          mundo.empresa,
        ]),
      ).toBe(antes);

      await boton("Cerrar el día").dblclick();
      await pagina.getByText("Cerrada", { exact: true }).waitFor();
      expect(
        (
          await filas<{ estado: string }>(
            "select estado from jornada_de_sucursal where empresa_id = $1",
            [mundo.empresa],
          )
        )[0]?.estado,
      ).toBe("CERRADA");
      expect(
        await contar(
          "select count(*) as n from auditoria_empresa where empresa_id = $1 and accion = 'JORNADA_CERRADA'",
          [mundo.empresa],
        ),
      ).toBe(1);
      pantallaLimpia();
    });

    it("«Cerrada»: quién y cuándo, lo reconocido con quién lo reconoció, y solo se mira (sin acciones)", async () => {
      await pagina.getByText(dia.correo, { exact: false }).first().waitFor();
      await pagina.getByText(`Reconocido por ${dia.correo}`, { exact: false }).waitFor();
      await pagina.getByText("Se corrigió el medio del cobro").waitFor();
      // Lo cerrado no se toca: el único botón es «Registrar diferencia», que anota un registro nuevo (DEC-CAJ-142).
      expect(await pagina.getByRole("main").getByRole("button").allInnerTexts()).toEqual([
        "Registrar diferencia",
      ]);
      expect(await pagina.getByLabel("Declarado").count()).toBe(0);
      // Sin correcciones registradas después, no hay ninguna sección «Corrección posterior».
      expect(await titulo("Corrección posterior").count()).toBe(0);
      // Las salidas del día, plegadas: el total y cada una.
      await pagina.getByText("Salida de dinero", { exact: true }).last().click();
      await pagina.getByText("Total de salidas").waitFor();
      await pagina.getByText("Egreso manual · Compra de hielo").waitFor();
      // La conciliación y los cobros siguen ahí, plegados, para mirarlos.
      await pagina.getByText("Cobros", { exact: true }).click();
      await pagina.getByRole("group", { name: "$ 600,00" }).waitFor();
      await sinViolacionesDeAxe();
      pantallaLimpia();
    });

    it("«Exportar» baja a Excel la caja del día ya cerrado, con sus tres hojas, y repetirlo anda igual", async () => {
      await ir("/caja/cierre-del-dia");
      await pagina.locator("summary", { hasText: "Exportar" }).click();
      expect(await pagina.getByLabel("Fecha").inputValue()).toBe(dia.fechaDeNegocio);
      for (let vez = 0; vez < 2; vez += 1) {
        const [descarga] = await Promise.all([
          pagina.waitForEvent("download"),
          boton("Exportar").click(),
        ]);
        expect(descarga.suggestedFilename()).toBe(`Caja_${dia.fechaDeNegocio}.xlsx`);
        const zip = leerZipComoTextos(new Uint8Array(readFileSync(await descarga.path())));
        const libro = zip.get("xl/workbook.xml") ?? "";
        expect(libro).toContain('name="Resumen"');
        expect(libro).toContain('name="Movimientos"');
        expect(libro).toContain('name="Cobros"');
        for (const [nombre, xml] of zip)
          if (nombre.startsWith("xl/worksheets/")) expect(xml).not.toContain("<f");
      }
      await sinViolacionesDeAxe();
      pantallaLimpia();
    });

    it("recargar la pantalla muestra lo mismo: la jornada cerrada es la de hoy y ya no hay otra abierta", async () => {
      await ir("/caja/cierre-del-dia");
      await pagina.getByText(`Jornada ${fechaEnPantalla()}`).waitFor();
      await pagina.getByText("Cerrada", { exact: true }).waitFor();
      // Lo cerrado no se toca: el único botón es «Registrar diferencia», que anota un registro nuevo (DEC-CAJ-142).
      expect(await pagina.getByRole("main").getByRole("button").allInnerTexts()).toEqual([
        "Registrar diferencia",
      ]);
      pantallaLimpia();
    });

    it("«Corrección posterior»: registrada una diferencia sobre la jornada cerrada, la pantalla la muestra debajo de lo cerrado (importe con signo, caja y medio, motivo, quién y cuándo) y lo cerrado no cambia", async () => {
      const diferenciaId = await registrarDiferenciaSobreLaJornada(mundo, dia, {
        monto: "-2000.00",
        motivo: "Faltante de la jornada cerrada",
      });
      await ir("/caja/cierre-del-dia");
      await titulo("Corrección posterior").waitFor();
      const tarjeta = pagina.getByText("Diferencia de jornada cerrada").locator("xpath=..");
      const texto = await tarjeta.innerText();
      expect(texto).toContain("-$ 2.000,00");
      expect(texto).toContain("Caja del recorrido · Efectivo");
      expect(texto).toContain("Faltante de la jornada cerrada");
      expect(texto).toContain(`Registrado por ${dia.correo}`);
      // La jornada original, intacta: sigue cerrada, con sus cobros y su conciliación, y solo se mira.
      await pagina.getByText("Cerrada", { exact: true }).waitFor();
      // Lo cerrado no se toca: el único botón es «Registrar diferencia», que anota un registro nuevo (DEC-CAJ-142).
      expect(await pagina.getByRole("main").getByRole("button").allInnerTexts()).toEqual([
        "Registrar diferencia",
      ]);
      await pagina.getByText("Cobros", { exact: true }).click();
      await pagina.getByRole("group", { name: "$ 600,00" }).waitFor();
      expect(
        await contar(
          "select count(*) as n from diferencia_de_jornada_cerrada where empresa_id = $1 and id = $2",
          [mundo.empresa, diferenciaId],
        ),
      ).toBe(1);
      await sinViolacionesDeAxe();
      pantallaLimpia();
    });
  },
);
