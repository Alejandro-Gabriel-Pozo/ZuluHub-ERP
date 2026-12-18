import { chromium, type Browser, type BrowserContext, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import { CATALOGO_DE_MODULOS } from "../../src/capacidades/modulos/catalogo";
import { productoDeBase } from "../integracion/catalogo-apoyo";
import { HOST_DEL_RECORRIDO, armarMundoDelRecorrido, type MundoDelRecorrido } from "./apoyo/mundo";
import { vigilar, violacionesGravesDeAxe, type Vigilante } from "./apoyo/vigilante";

/**
 * «Códigos de producto», de punta a punta en la app REAL construida y con un navegador real (17/12/2026): el gerente parte de la lista de Productos, toca «Códigos de producto», ve SOLO los productos
 * sin código, escribe dos y guarda con un DOBLE toque (cada producto queda con su código y UNA sola auditoría); un código que ya usa otro producto (aunque con otras mayúsculas) deja la fila marcada y no
 * escribe; con el último código la lista queda vacía («Sin resultados»). Lo que esta prueba ve y las de componentes no: la página en el servidor (permisos, módulo), la acción de servidor, la lista que se vuelve a
 * leer y las cabeceras de la app (CSP). Lo que queda escrito lo comprueba contra la base.
 */
const base = inject("baseDePruebas");
const abierto = (CATALOGO_DE_MODULOS.catalogo.estado as string) === "disponible";

describe.skipIf(base === null || !abierto)("recorrido de los códigos de producto", () => {
  let mundo: MundoDelRecorrido;
  let navegador: Browser;
  let contexto: BrowserContext;
  let pagina: Page;
  let vigilante: Vigilante;
  let tres: Readonly<{ pan: string; medialuna: string; cafe: string; yaTenia: string }>;

  const codigoDe = async (id: string) =>
    (
      await mundo.mundo.dueno.query<{ codigo: string | null }>(
        "select codigo from producto where id = $1",
        [id],
      )
    ).rows[0]?.codigo;
  const auditoriasDe = async (id: string) =>
    Number(
      (
        await mundo.mundo.dueno.query<{ n: string }>(
          "select count(*)::text as n from auditoria_empresa where empresa_id = $1 and entidad_id = $2 and accion = 'PRODUCTO_CODIGO_ASIGNADO'",
          [mundo.empresa, id],
        )
      ).rows[0]?.n,
    );
  const campos = () => pagina.getByLabel("Código interno", { exact: true });

  beforeAll(async () => {
    if (base === null) return;
    mundo = await armarMundoDelRecorrido(base, {
      modulos: ["facturacion", "catalogo"],
      activarModulosEnDesarrollo: true,
    });
    const dueno = mundo.mundo.dueno;
    tres = {
      pan: await productoDeBase(dueno, mundo.empresa, { nombre: "Pan de campo" }),
      medialuna: await productoDeBase(dueno, mundo.empresa, { nombre: "Medialuna" }),
      cafe: await productoDeBase(dueno, mundo.empresa, { nombre: "Café" }),
      yaTenia: await productoDeBase(dueno, mundo.empresa, { nombre: "Tostado" }),
    };
    await dueno.query("update producto set codigo = 'YA-1' where id = $1", [tres.yaTenia]);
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

  it("desde Productos, «Códigos de producto» abre la lista de los que no tienen código; el que ya lo tiene no está; ningún componente rompe", async () => {
    const r = await pagina.goto(`${mundo.url}/catalogo/productos`);
    await pagina.waitForLoadState("networkidle");
    expect(r?.status()).toBe(200);
    await pagina.getByRole("link", { name: "Códigos de producto", exact: true }).click();
    await pagina.getByRole("button", { name: "Guardar", exact: true }).waitFor();
    expect(pagina.url()).toContain("/catalogo/productos/codigos");
    expect(await campos().count()).toBe(3);
    expect(await pagina.getByText("Tostado", { exact: true }).count()).toBe(0);
    expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
    expect(vigilante.tomar()).toEqual([]);
  });

  it("escribe dos códigos y guarda con DOBLE toque: cada producto queda con su código y UNA auditoría; los guardados salen y el tercero sigue", async () => {
    await pagina
      .getByRole("group", { name: "Pan de campo" })
      .getByLabel("Código interno")
      .fill("PAN-1");
    await pagina
      .getByRole("group", { name: "Medialuna" })
      .getByLabel("Código interno")
      .fill("MED-2");
    // Se espera la respuesta de la acción antes de seguir: si no, la base se lee antes de que se escriba.
    const respuesta = pagina.waitForResponse((r) => r.request().method() === "POST");
    await pagina.getByRole("button", { name: "Guardar", exact: true }).dblclick();
    await respuesta;
    await pagina.waitForLoadState("networkidle");
    expect(await codigoDe(tres.pan)).toBe("PAN-1");
    expect(await codigoDe(tres.medialuna)).toBe("MED-2");
    expect(await codigoDe(tres.cafe)).toBeNull();
    expect(await auditoriasDe(tres.pan)).toBe(1);
    expect(await auditoriasDe(tres.medialuna)).toBe(1);
    // La lista se vuelve a leer en el servidor al terminar la acción: quedan solo los que siguen sin código.
    await expect.poll(() => campos().count()).toBe(1);
    await pagina.getByRole("group", { name: "Café" }).waitFor();
    expect(vigilante.tomar()).toEqual([]);
  });

  it("un código que ya usa otro producto (con otras mayúsculas) deja la fila marcada con lo escrito y no escribe nada", async () => {
    await campos().fill("pan-1");
    await pagina.getByRole("button", { name: "Guardar", exact: true }).click();
    await pagina.getByText("Ya existe un producto con ese código").waitFor();
    expect(await campos().inputValue()).toBe("pan-1");
    expect(await codigoDe(tres.cafe)).toBeNull();
    expect(await auditoriasDe(tres.cafe)).toBe(0);
    expect(vigilante.tomar()).toEqual([]);
  });

  it("con el último código la lista queda vacía: «Sin resultados», y repetir el guardado no cambia nada", async () => {
    await campos().fill("CAF-3");
    await pagina.getByRole("button", { name: "Guardar", exact: true }).click();
    await pagina.getByText("Sin resultados", { exact: true }).waitFor();
    expect(await codigoDe(tres.cafe)).toBe("CAF-3");
    expect(await auditoriasDe(tres.cafe)).toBe(1);
    await pagina.reload();
    await pagina.getByText("Sin resultados", { exact: true }).waitFor();
    expect(await campos().count()).toBe(0);
    expect(await codigoDe(tres.yaTenia)).toBe("YA-1");
    expect(vigilante.tomar()).toEqual([]);
  });
});
