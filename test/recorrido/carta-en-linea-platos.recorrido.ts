import { randomUUID } from "node:crypto";
import { chromium, type Browser, type BrowserContext, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import { HOST_DEL_RECORRIDO, armarMundoDelRecorrido, type MundoDelRecorrido } from "./apoyo/mundo";
import { vigilar, violacionesGravesDeAxe, type Vigilante } from "./apoyo/vigilante";
import { precioDeBase, productoDeBase } from "../integracion/catalogo-apoyo";

/**
 * Los platos de «CARTA EN LÍNEA» por secciones (DEC-CAT-048), de punta a punta en la app REAL construida y con un navegador real: desde la Portada se toca el chip de una sección (menú → función), se ve su
 * lista con el precio de la sucursal y «Sin precio», se mueve un plato con ↓ tocándolo DOS veces seguidas (un solo movimiento y una sola auditoría: la segunda llega con la misma vista y es «ya estaba»),
 * y se abre la hoja de un plato para «Ocultar» (queda «Oculto», sin confirmación). Lo que esta prueba ve y las de componentes no: la página en el servidor (permisos, sucursal, lectura de la base), las
 * acciones de servidor con su `bind` cifrado, la CSP y que ningún componente rompa en el navegador.
 */
const base = inject("baseDePruebas");
/** El botón que abre cada plato, en las filas de la lista (las que llevan ↑/↓; el menú también tiene botones). */
const FILAS = 'li:has(button[aria-label^="Subir "]) > button[type=button]';

describe.skipIf(base === null)(
  "recorrido de Carta en línea por secciones: de la Portada al orden de los platos",
  () => {
    let mundo: MundoDelRecorrido;
    let navegador: Browser;
    let contexto: BrowserContext;
    let pagina: Page;
    let vigilante: Vigilante;
    const seccion = randomUUID();

    const auditorias = async (accion: string) =>
      Number(
        (
          await mundo.mundo.dueno.query<{ n: string }>(
            "select count(*)::text as n from auditoria_empresa where empresa_id = $1 and accion = $2",
            [mundo.empresa, accion],
          )
        ).rows[0]?.n,
      );
    const nombresDeLaLista = async () =>
      (await pagina.locator(FILAS).allInnerTexts()).map((t) => t.split("\n")[0]?.trim() ?? "");

    beforeAll(async () => {
      if (base === null) return;
      mundo = await armarMundoDelRecorrido(base, {
        modulosAdicionales: ["catalogo", "vidriera"],
        activarModulosEnDesarrollo: true,
      });
      const { dueno } = mundo.mundo;
      await dueno.query(
        "insert into seccion_de_carta (id, empresa_id, nombre, nombre_clave, orden) values ($1, $2, 'Entradas', 'entradas', 0)",
        [seccion, mundo.empresa],
      );
      for (const nombre of ["Empanada", "Provoleta", "Rabas"]) {
        const id = await productoDeBase(dueno, mundo.empresa, { nombre });
        await dueno.query("update producto set seccion_de_carta_id = $2 where id = $1", [
          id,
          seccion,
        ]);
        if (nombre !== "Rabas")
          await precioDeBase(dueno, {
            empresa: mundo.empresa,
            producto: id,
            precio: nombre === "Empanada" ? "4500" : "6800",
            desde: "2020-01-01T00:00:00Z",
          });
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

    it("desde la Portada, el chip de la sección abre su lista en orden alfabético con el precio y «Sin precio»; ningún componente rompe", async () => {
      const r = await pagina.goto(`${mundo.url}/catalogo/carta-en-linea`);
      expect(r?.status()).toBe(200);
      await pagina.getByRole("link", { name: "Portada", exact: true }).waitFor();
      await pagina.getByRole("link", { name: "Entradas 3", exact: true }).click();
      await pagina.waitForURL(/seccion=/);
      await pagina.getByText("Provoleta", { exact: true }).waitFor();
      expect(await nombresDeLaLista()).toEqual(["Empanada", "Provoleta", "Rabas"]);
      await pagina.getByText("$ 6.800").waitFor();
      await pagina.getByText("Sin precio", { exact: true }).waitFor();
      expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
      expect(vigilante.tomar()).toEqual([]);
    });

    it("↓ con DOBLE TOQUE: el plato baja UN lugar y queda UNA auditoría del orden", async () => {
      await pagina.getByRole("button", { name: "Bajar Empanada", exact: true }).dblclick();
      await pagina.waitForFunction((filas) => {
        const primero = document.querySelector(filas);
        return primero?.textContent?.startsWith("Provoleta") === true;
      }, FILAS);
      await pagina.waitForLoadState("networkidle");
      expect(await nombresDeLaLista()).toEqual(["Provoleta", "Empanada", "Rabas"]);
      expect(await auditorias("ORDEN_DE_CARTA_CAMBIADO")).toBe(1);
      expect(vigilante.tomar()).toEqual([]);
    });

    it("la hoja de un plato: «Ocultar» sin confirmación y el plato queda «Oculto»", async () => {
      await pagina.getByRole("button", { name: /^Rabas/ }).click();
      const hoja = pagina.getByRole("dialog", { name: "Rabas" });
      await hoja.waitFor();
      await hoja.getByLabel("Dirección de la imagen").waitFor();
      await hoja.getByRole("button", { name: "Ocultar", exact: true }).click();
      await hoja.waitFor({ state: "hidden" });
      await pagina.getByText("Oculto", { exact: true }).waitFor();
      const ocultos = await mundo.mundo.dueno.query<{ nombre: string; sucursal_id: string | null }>(
        `select p.nombre, d.sucursal_id from disponibilidad_de_producto d
           join producto p on p.id = d.producto_id and p.empresa_id = d.empresa_id
          where d.empresa_id = $1 and d.oculto`,
        [mundo.empresa],
      );
      // En este local (la sucursal de la carta), no en toda la empresa.
      expect(ocultos.rows.map((f) => f.nombre)).toEqual(["Rabas"]);
      expect(ocultos.rows[0]?.sucursal_id).not.toBeNull();
      expect(vigilante.tomar()).toEqual([]);
    });
  },
);
