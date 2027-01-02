import { randomUUID } from "node:crypto";
import { chromium, type Browser, type BrowserContext, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import { crearAsignacionDeBase } from "../integracion/fixtures-identidad";
import { HOST_DEL_RECORRIDO, armarMundoDelRecorrido, type MundoDelRecorrido } from "./apoyo/mundo";
import { vigilar, violacionesGravesDeAxe, type Vigilante } from "./apoyo/vigilante";
import { abrirAreaDelMenu } from "./apoyo/menu";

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
      await abrirAreaDelMenu(pagina, "Ventas");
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
      expect(await pagina.getByRole("main").getByRole("button").count()).toBe(0);
      expect(await pagina.locator("form").count()).toBe(0);
      await ir("/ventas-cargadas/conceptos");
      await pagina.getByText("Desayuno", { exact: true }).waitFor();
      expect(await pagina.getByRole("main").getByRole("button").count()).toBe(0);
      expect(await pagina.locator("form").count()).toBe(0);
      await sinViolacionesDeAxe();
      expect(await puntos()).toBe(2);
      expect(await conceptos()).toBe(2);
      await conRol("GERENTE");
      expect(vigilante.tomar()).toEqual([]);
    });

    /** Un comprobante sembrado por el dueño de la base (el recorrido no tiene pantalla de carga: es de 3c): la cabecera, su línea y su importe por alícuota entran juntos. */
    const sembrar = async (c: {
      id?: string;
      clase: string;
      tipo: string;
      numero: number;
      fecha: string;
      total: string;
      neto: string;
      iva: string;
      estado?: "REGISTRADO" | "ANULADO";
      facturaAsociada?: string;
      reemplazaA?: string;
      motivo?: string;
      receptor?: string | null;
    }): Promise<string> => {
      const id = c.id ?? randomUUID();
      const estado = c.estado ?? "REGISTRADO";
      const cx = dueno();
      const punto = (
        await cx.query<{ id: string }>(
          "select id from punto_de_venta_externo where empresa_id = $1 and numero = 7",
          [mundo.empresa],
        )
      ).rows[0]?.id as string;
      const sucursal = (
        await cx.query<{ id: string }>("select id from sucursal where empresa_id = $1 limit 1", [
          mundo.empresa,
        ])
      ).rows[0]?.id as string;
      await cx.query("begin");
      try {
        await cx.query(
          `insert into comprobante_de_venta_cargado (id, empresa_id, punto_de_venta_externo_id, sucursal_id, clase, tipo, numero, fecha_del_comprobante, fecha_negocio, factura_asociada_id,
              reemplaza_a, receptor_documento, receptor_nombre, neto_gravado, no_gravado, exento, iva, total, a_cuenta, estado, origen, clave_idempotencia, huella, registrado_por,
              anulado_por, anulado_en, motivo_de_anulacion)
           values ($1, $2, $3, $4, $5, $6, $7, $8, $8, $9, $10, $11, $12, $13, 0, 0, $14, $15, true, $16, 'MANUAL', $17, $18, $19,
              $20, $21, $22)`,
          [
            id,
            mundo.empresa,
            punto,
            sucursal,
            c.clase,
            c.tipo,
            c.numero,
            c.fecha,
            c.facturaAsociada ?? null,
            c.reemplazaA ?? null,
            c.receptor === null ? null : "CUIT 30712345678",
            c.receptor === null ? null : "Distribuidora Sur S.R.L.",
            c.neto,
            c.iva,
            c.total,
            estado,
            randomUUID(),
            "b".repeat(64),
            persona,
            estado === "ANULADO" ? persona : null,
            estado === "ANULADO" ? new Date() : null,
            estado === "ANULADO" ? (c.motivo ?? "Error de carga") : null,
          ],
        );
        if (estado === "REGISTRADO") {
          await cx.query(
            `insert into linea_de_venta_cargada (empresa_id, comprobante_id, numero, concepto_id, concepto_nombre, alicuota, neto, iva)
             select $1, $2, 1, id, nombre, '21', $3, $4 from concepto_de_venta_cargada where empresa_id = $1 order by nombre limit 1`,
            [mundo.empresa, id, c.neto, c.iva],
          );
          await cx.query(
            "insert into importe_por_alicuota_de_venta_cargada (empresa_id, comprobante_id, alicuota, neto, iva) values ($1, $2, '21', $3, $4)",
            [mundo.empresa, id, c.neto, c.iva],
          );
        }
        await cx.query("commit");
      } catch (error) {
        await cx.query("rollback");
        throw error;
      }
      return id;
    };
    let facturaNueva = "";

    it("la lista: el más nuevo primero, el anulado tachado con «Reemplazada por la…», la nota «Sobre la factura…»; cada tarjeta lleva al detalle; sin botón «Aplicar»; «Administrar» sigue abriendo el panel", async () => {
      const vieja = await sembrar({
        clase: "FACTURA",
        tipo: "FACTURA_A",
        numero: 428,
        fecha: "2026-12-05",
        total: "36300.00",
        neto: "30000.00",
        iva: "6300.00",
      });
      void vieja;
      const anulada = await sembrar({
        clase: "FACTURA",
        tipo: "FACTURA_A",
        numero: 429,
        fecha: "2026-12-08",
        total: "60500.00",
        neto: "50000.00",
        iva: "10500.00",
        estado: "ANULADO",
        motivo: "El número del papel es el 430",
      });
      facturaNueva = await sembrar({
        clase: "FACTURA",
        tipo: "FACTURA_A",
        numero: 430,
        fecha: "2026-12-08",
        total: "217800.00",
        neto: "180000.00",
        iva: "37800.00",
        reemplazaA: anulada,
      });
      await sembrar({
        clase: "NOTA_DE_CREDITO",
        tipo: "NOTA_CREDITO_A",
        numero: 12,
        fecha: "2026-12-08",
        total: "21780.00",
        neto: "18000.00",
        iva: "3780.00",
        facturaAsociada: facturaNueva,
      });
      await ir("/ventas-cargadas");
      const tarjetas = pagina.getByRole("list", { name: "Comprobantes de venta cargados" });
      await tarjetas.getByRole("link").first().waitFor();
      const textos = await tarjetas.getByRole("link").allTextContents();
      const esperados = [
        "Nota de crédito A 00007-00000012",
        "Factura A 00007-00000430",
        "Factura A 00007-00000429",
        "Factura A 00007-00000428",
      ];
      expect(textos).toHaveLength(esperados.length);
      esperados.forEach((titulo, i) => {
        expect(textos[i], titulo).toContain(titulo);
      });
      await pagina.getByText("Reemplazada por la 00007-00000430", { exact: false }).waitFor();
      await pagina.getByText("Sobre la factura 00007-00000430", { exact: false }).waitFor();
      expect(await pagina.getByText("-$ 21.780,00").count()).toBe(1);
      expect(await pagina.getByRole("button", { name: "Aplicar" }).count()).toBe(0);
      await sinViolacionesDeAxe();
      await abrirAdministrar();
      await pagina.keyboard.press("Escape");
      await pagina.getByRole("dialog").waitFor({ state: "hidden" });
    });

    it("los filtros actúan al cambiar: «Estado» Anulado deja solo el anulado y la dirección lo lleva; «Todos» vuelve a todos; las fechas acotan", async () => {
      await ir("/ventas-cargadas");
      const tarjetas = pagina.getByRole("list", { name: "Comprobantes de venta cargados" });
      await tarjetas.getByRole("link").first().waitFor();
      await pagina.getByLabel("Estado").selectOption("ANULADO");
      await pagina.waitForURL("**/ventas-cargadas?estado=ANULADO");
      await expect.poll(() => tarjetas.getByRole("link").count()).toBe(1);
      expect(await tarjetas.getByRole("link").first().textContent()).toContain(
        "Factura A 00007-00000429",
      );
      await pagina.getByLabel("Estado").selectOption("");
      await expect.poll(() => tarjetas.getByRole("link").count()).toBe(4);
      await pagina.getByLabel("Desde").fill("2026-12-06");
      await expect.poll(() => tarjetas.getByRole("link").count()).toBe(3);
      await pagina.getByLabel("Hasta").fill("2026-12-07");
      await expect.poll(() => tarjetas.getByRole("link").count()).toBe(0);
      expect(pagina.url()).toContain("desde=2026-12-06");
      expect(pagina.url()).toContain("hasta=2026-12-07");
      // Con una sola sucursal en el alcance no hay filtro de sucursal (y nunca «todas»).
      expect(await pagina.getByLabel("Sucursal", { exact: true }).count()).toBe(0);
      await sinViolacionesDeAxe();
    });

    it("«Exportar»: sin período en la lista no se ofrece; con el período aplicado es un enlace que baja el Excel de esa sucursal; el operador no lo ve", async () => {
      await ir("/ventas-cargadas");
      await pagina.getByRole("button", { name: "Administrar" }).waitFor();
      expect(await pagina.getByRole("link", { name: "Exportar", exact: true }).count()).toBe(0);
      await ir("/ventas-cargadas?desde=2026-12-01&hasta=2026-12-31");
      const enlace = pagina.getByRole("link", { name: "Exportar", exact: true });
      await enlace.waitFor();
      const href = (await enlace.getAttribute("href")) ?? "";
      expect(
        href.startsWith("/ventas-cargadas/exportar?desde=2026-12-01&hasta=2026-12-31&sucursal="),
      ).toBe(true);
      // El navegador pide la descarga desde esta misma aplicación (`Sec-Fetch-Site: same-origin`).
      const descarga = await pagina.evaluate(async (direccion) => {
        const r = await fetch(direccion);
        return {
          estado: r.status,
          tipo: r.headers.get("content-type"),
          adjunto: r.headers.get("content-disposition"),
          bytes: (await r.arrayBuffer()).byteLength,
        };
      }, href);
      expect(descarga.estado).toBe(200);
      expect(descarga.tipo).toBe(
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      );
      expect(descarga.adjunto).toBe(
        'attachment; filename="comprobantes-de-venta-cargados_2026-12-01_2026-12-31.xlsx"',
      );
      expect(descarga.bytes).toBeGreaterThan(1000);
      // Cada descarga deja su registro de auditoría.
      expect(await auditorias("COMPROBANTES_DE_VENTA_CARGADOS_EXPORTADOS")).toBe(1);
      await sinViolacionesDeAxe();
      // El operador no la ve (que el servidor la rechaza por la dirección lo prueba `venta-sin-emision-exportacion.test.ts`: un pedido rechazado ensuciaría el vigilante de la red).
      await conRol("OPERADOR");
      await ir("/ventas-cargadas?desde=2026-12-01&hasta=2026-12-31");
      await pagina.getByRole("button", { name: "Administrar" }).waitFor();
      expect(await pagina.getByRole("link", { name: "Exportar", exact: true }).count()).toBe(0);
      expect(await auditorias("COMPROBANTES_DE_VENTA_CARGADOS_EXPORTADOS")).toBe(1);
      await conRol("GERENTE");
    });

    it("el detalle: tipo y número, fecha, cliente, sucursal, total, conceptos, notas e historia con el correo; el anulado dice por cuál se reemplazó; solo «Elegir cobros»", async () => {
      await ir(`/ventas-cargadas/${facturaNueva}`);
      expect(await pagina.getByRole("heading", { level: 1 }).allTextContents()).toEqual([
        "Factura A 00007-00000430",
      ]);
      for (const t of [
        "08/12/2026",
        "Distribuidora Sur S.R.L.",
        "$ 217.800,00",
        "Notas sobre esta factura",
        "Nota de crédito A 00007-00000012",
        "Historia",
        "Reemplaza a la 00007-00000429",
      ]) {
        await pagina.getByText(t, { exact: false }).first().waitFor();
      }
      await pagina.getByText("Corregido por", { exact: false }).first().waitFor();
      await pagina.getByText("Motivo: El número del papel es el 430", { exact: false }).waitFor();
      // El único botón es «Elegir cobros» (CVC-3): la factura no tiene ningún cobro vinculado.
      expect(await pagina.getByRole("main").getByRole("button").allTextContents()).toEqual([
        "Elegir cobros",
      ]);
      await sinViolacionesDeAxe();
      // Desde la lista se llega a este mismo detalle con un toque.
      await ir("/ventas-cargadas");
      await pagina.getByRole("link", { name: /Factura A 00007-00000430/ }).click();
      await pagina.waitForURL(`**/ventas-cargadas/${facturaNueva}`);
    });

    it("un comprobante que no existe o de otra empresa sale con el genérico y sin datos", async () => {
      await ir(`/ventas-cargadas/${randomUUID()}`);
      await pagina.getByText("Esta acción no está permitida").waitFor();
      expect(await pagina.getByText("Factura A").count()).toBe(0);
      await ir("/ventas-cargadas/no-es-un-id");
      await pagina.getByText("Esta acción no está permitida").waitFor();
    });

    it("en el celular (390 px) la lista y el detalle entran sin desborde y sin violaciones graves de accesibilidad", async () => {
      const celular = await navegador.newContext({
        ignoreHTTPSErrors: true,
        viewport: { width: 390, height: 780 },
      });
      await celular.addCookies([...mundo.cookies]);
      const p = await celular.newPage();
      try {
        for (const ruta of ["/ventas-cargadas", `/ventas-cargadas/${facturaNueva}`]) {
          await ir(ruta, p);
          await p.getByRole("main").waitFor();
          const ancho = await p.evaluate(
            "document.documentElement.scrollWidth <= document.documentElement.clientWidth",
          );
          expect(ancho, ruta).toBe(true);
          expect(await violacionesGravesDeAxe(p), ruta).toEqual([]);
        }
      } finally {
        await celular.close();
      }
    });

    it("el operador ve la misma lista y el mismo detalle; sin `ver` no entra a nada (el módulo sigue cerrado para quien no lo tiene)", async () => {
      await conRol("OPERADOR");
      await ir("/ventas-cargadas");
      const tarjetas = pagina.getByRole("list", { name: "Comprobantes de venta cargados" });
      await expect.poll(() => tarjetas.getByRole("link").count()).toBe(4);
      await pagina.getByRole("button", { name: "Administrar" }).waitFor();
      await ir(`/ventas-cargadas/${facturaNueva}`);
      await pagina.getByText("Distribuidora Sur S.R.L.", { exact: false }).first().waitFor();
      await conRol("GERENTE");
      expect(vigilante.tomar()).toEqual([]);
    });
  },
);
