import { chromium, type Browser, type BrowserContext, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import { precioDeBase, productoDeBase } from "../integracion/catalogo-apoyo";
import { abrirAreaDelMenu } from "./apoyo/menu";
import { HOST_DEL_RECORRIDO, armarMundoDelRecorrido, type MundoDelRecorrido } from "./apoyo/mundo";
import { vigilar, violacionesGravesDeAxe, type Vigilante } from "./apoyo/vigilante";

/**
 * «Nueva promoción», de punta a punta en la app REAL construida y con un navegador real (E8-T10; maqueta «Armar promoción por secciones», aprobada por el dueño el 15/12/2026): la persona entra
 * por la fila «Promociones» del menú de Catálogo, marca una sección entera y un plato suelto de otra, ve «Así queda», escribe el nombre y el precio y guarda con un DOBLE toque: queda UNA
 * promoción con UNA versión y sus dos lugares (el doble toque no duplica). Lo que esta prueba ve y las de componentes no: la página en el servidor (permisos, módulo, perilla `conjuntos`), la
 * lectura de lo que se ofrece en la sucursal, la acción de servidor, las cabeceras de la app (CSP) y que ningún componente rompa en el navegador. Lo que queda escrito lo comprueba contra la base.
 */
const base = inject("baseDePruebas");
const DESDE = "2026-01-01T00:00:00.000Z";

describe.skipIf(base === null)("recorrido de «Nueva promoción»: del menú al guardado", () => {
  let mundo: MundoDelRecorrido;
  let navegador: Browser;
  let contexto: BrowserContext;
  let pagina: Page;
  let vigilante: Vigilante;
  /** Un servicio (0426) en la misma sección que los platos: no se ofrece para armar una promoción. */
  let corte: string;

  const contar = async (sql: string, parametros: unknown[]) =>
    Number((await mundo.mundo.dueno.query<{ n: string }>(sql, parametros)).rows[0]?.n);

  beforeAll(async () => {
    if (base === null) return;
    mundo = await armarMundoDelRecorrido(base, {
      modulosAdicionales: ["catalogo", "caja", "ventas"],
      perillas: { conjuntos: { tipo: "INTERRUPTOR", encendida: true } },
      activarModulosEnDesarrollo: true,
    });
    const c = mundo.mundo.dueno;
    const seccion = async (nombre: string, orden: number) =>
      (
        await c.query<{ id: string }>(
          "insert into seccion_de_vidriera (empresa_id, nombre, nombre_clave, orden) values ($1, $2, $3, $4) returning id",
          [mundo.empresa, nombre, nombre.toLowerCase(), orden],
        )
      ).rows[0]?.id;
    const plato = async (nombre: string, seccionId: string | undefined, precio: string) => {
      const id = await productoDeBase(c, mundo.empresa, { nombre });
      await c.query("update producto set seccion_de_vidriera_id = $1 where id = $2", [
        seccionId,
        id,
      ]);
      await precioDeBase(c, { empresa: mundo.empresa, producto: id, precio, desde: DESDE });
    };
    const bebidas = await seccion("Bebidas", 1);
    const peluqueria = await seccion("Peluquería", 3);
    const platos = await seccion("Platos", 2);
    await plato("Gaseosa", bebidas, "2200.00");
    await plato("Agua", bebidas, "1800.00");
    await plato("Milanesa", platos, "8500.00");
    await plato("Pechuga", platos, "9500.00");
    corte = await productoDeBase(c, mundo.empresa, { nombre: "Corte", tipo: "SERVICIO" });
    await c.query("update producto set seccion_de_vidriera_id = $1 where id = $2", [platos, corte]);
    await precioDeBase(c, {
      empresa: mundo.empresa,
      producto: corte,
      precio: "7000.00",
      desde: DESDE,
    });
    const barba = await productoDeBase(c, mundo.empresa, { nombre: "Barba", tipo: "SERVICIO" });
    await c.query("update producto set seccion_de_vidriera_id = $1 where id = $2", [
      peluqueria,
      barba,
    ]);
    await precioDeBase(c, {
      empresa: mundo.empresa,
      producto: barba,
      precio: "3000.00",
      desde: DESDE,
    });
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

  it("desde el menú de Catálogo, «Promociones» abre la lista (vacía) y «Nueva promoción» abre el armado; ningún componente rompe", async () => {
    const r = await pagina.goto(`${mundo.url}/catalogo/productos`);
    await pagina.waitForLoadState("networkidle");
    expect(r?.status()).toBe(200);
    const menu = await abrirAreaDelMenu(pagina, "Catálogo");
    await menu.getByRole("link", { name: "Promociones", exact: true }).click();
    await pagina.getByText("Todavía no hay promociones.", { exact: true }).waitFor();
    expect(pagina.url()).toMatch(/\/catalogo\/promociones$/);
    expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
    await pagina.getByRole("link", { name: "Nueva promoción", exact: true }).click();
    await pagina.getByRole("heading", { name: "Qué lleva", exact: true }).waitFor();
    expect(pagina.url()).toContain("/catalogo/promociones/nueva");
    expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
    expect(vigilante.tomar()).toEqual([]);
  });

  it("marca una sección entera y un plato suelto, ve «Así queda» y guarda con DOBLE toque: queda UNA promoción con dos lugares", async () => {
    await pagina.getByRole("checkbox", { name: "Bebidas", exact: true }).check();
    await pagina.getByRole("button", { name: "Platos", exact: true }).click();
    await pagina.getByRole("checkbox", { name: "Milanesa", exact: true }).check();
    expect(await pagina.getByRole("checkbox", { name: "Corte", exact: true }).count()).toBe(0);
    // La sección entera de un plato con servicios avisa que no entran.
    await pagina.getByRole("checkbox", { name: "Platos", exact: true }).check();
    await pagina.getByText("Los servicios de esta sección no entran.").waitFor();
    await pagina.getByRole("checkbox", { name: "Platos", exact: true }).uncheck();
    await pagina.getByRole("checkbox", { name: "Milanesa", exact: true }).check();
    const asiQueda = pagina.getByRole("complementary");
    expect(await asiQueda.getByText("Toda la sección").count()).toBeGreaterThan(0);
    expect(await asiQueda.getByText("Milanesa").count()).toBeGreaterThan(0);
    await pagina.getByLabel("Nombre", { exact: true }).fill("Menú ejecutivo");
    await pagina.getByLabel("Precio", { exact: true }).fill("11000");
    const guardar = pagina.getByRole("button", { name: "Guardar versión", exact: true });
    expect(await guardar.isEnabled()).toBe(true);
    // Se espera la respuesta de la acción antes de seguir: si no, la base se lee antes de que se escriba.
    const respuesta = pagina.waitForResponse((x) => x.request().method() === "POST");
    await guardar.dblclick();
    await respuesta;
    // Vuelve a la lista: «Guardado» una vez y la fila nueva resaltada.
    await pagina.getByRole("status").getByText("Guardado", { exact: true }).waitFor();
    expect(pagina.url()).toContain("/catalogo/promociones");
    expect(pagina.url()).not.toContain("/nueva");
    expect(
      await pagina.getByRole("row", { name: /Menú ejecutivo/ }).getAttribute("data-resaltada"),
    ).toBe("true");
    expect(
      await contar(
        "select count(*)::text as n from producto where empresa_id = $1 and nombre = $2 and clase_de_uso = 'CONJUNTO'",
        [mundo.empresa, "Menú ejecutivo"],
      ),
    ).toBe(1);
    expect(
      await contar(
        `select count(*)::text as n from version_de_conjunto v join producto p on p.id = v.producto_id
          where v.empresa_id = $1 and p.nombre = $2`,
        [mundo.empresa, "Menú ejecutivo"],
      ),
    ).toBe(1);
    expect(
      await contar(
        `select count(*)::text as n from componente_de_conjunto c join version_de_conjunto v on v.id = c.version_id
           join producto p on p.id = v.producto_id where c.empresa_id = $1 and p.nombre = $2`,
        [mundo.empresa, "Menú ejecutivo"],
      ),
    ).toBe(2);
    expect(vigilante.tomar()).toEqual([]);
  });

  it("con el mismo nombre otra vez, el servidor lo rechaza y no crea otra promoción", async () => {
    await pagina.getByRole("link", { name: "Nueva promoción", exact: true }).click();
    await pagina.getByRole("heading", { name: "Qué lleva", exact: true }).waitFor();
    await pagina.getByRole("checkbox", { name: "Bebidas", exact: true }).check();
    await pagina.getByLabel("Nombre", { exact: true }).fill("Menú ejecutivo");
    await pagina.getByLabel("Precio", { exact: true }).fill("9000");
    await pagina.getByRole("button", { name: "Guardar versión", exact: true }).click();
    await pagina.getByRole("alert").waitFor();
    expect(
      await contar(
        "select count(*)::text as n from producto where empresa_id = $1 and nombre = $2 and clase_de_uso = 'CONJUNTO'",
        [mundo.empresa, "Menú ejecutivo"],
      ),
    ).toBe(1);
    expect(vigilante.tomar()).toEqual([]);
  });

  it("la lista muestra la promoción con su precio y sus lugares; «Desactivar» con DOBLE toque la desactiva una sola vez y «Reactivar» la vuelve a activar", async () => {
    await pagina.goto(`${mundo.url}/catalogo/promociones`);
    const fila = pagina.getByRole("row", { name: /Menú ejecutivo/ });
    await fila.waitFor();
    expect(await fila.innerText()).toContain("$ 11.000,00");
    expect(await fila.getByRole("cell").nth(1).innerText()).toBe("2");
    expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
    const estado = () =>
      contar(
        "select count(*)::text as n from producto where empresa_id = $1 and nombre = $2 and clase_de_uso = 'CONJUNTO' and activo",
        [mundo.empresa, "Menú ejecutivo"],
      );
    expect(await estado()).toBe(1);

    const respuesta = pagina.waitForResponse((x) => x.request().method() === "POST");
    await fila.getByRole("button", { name: "Desactivar", exact: true }).dblclick();
    await respuesta;
    await pagina.getByText("Desactivado", { exact: true }).waitFor();
    expect(await estado()).toBe(0);
    expect(
      await contar(
        "select count(*)::text as n from auditoria_empresa where empresa_id = $1 and accion = 'CONJUNTO_PAUSADO'",
        [mundo.empresa],
      ),
    ).toBe(1);

    const otra = pagina.waitForResponse((x) => x.request().method() === "POST");
    await fila.getByRole("button", { name: "Reactivar", exact: true }).click();
    await otra;
    await pagina.getByRole("button", { name: "Desactivar", exact: true }).waitFor();
    expect(await estado()).toBe(1);
    expect(vigilante.tomar()).toEqual([]);
  });

  it("«Agregar lugar a elegir»: platos de dos secciones distintas; con uno solo el servidor dice que no está completo, con dos guarda un lugar sin sección", async () => {
    await pagina.goto(`${mundo.url}/catalogo/promociones/nueva`);
    await pagina.getByRole("heading", { name: "Qué lleva", exact: true }).waitFor();
    await pagina.getByLabel("Nombre", { exact: true }).fill("Combo a elegir");
    await pagina.getByLabel("Precio", { exact: true }).fill("9000");
    await pagina.getByRole("button", { name: "Agregar lugar a elegir", exact: true }).click();
    await pagina.getByRole("checkbox", { name: "Gaseosa", exact: true }).check();
    await pagina.getByRole("button", { name: "Guardar versión", exact: true }).click();
    await pagina.getByRole("alert").getByText("no está completo").waitFor();
    expect(
      await contar(
        "select count(*)::text as n from producto where empresa_id = $1 and nombre = $2",
        [mundo.empresa, "Combo a elegir"],
      ),
    ).toBe(0);
    await pagina.getByRole("checkbox", { name: "Milanesa", exact: true }).check();
    const respuesta = pagina.waitForResponse((x) => x.request().method() === "POST");
    await pagina.getByRole("button", { name: "Guardar versión", exact: true }).click();
    await respuesta;
    await pagina.getByRole("status").getByText("Guardado", { exact: true }).waitFor();
    expect(
      await contar(
        `select count(*)::text as n from componente_de_conjunto c join version_de_conjunto v on v.id = c.version_id
           join producto p on p.id = v.producto_id
          where c.empresa_id = $1 and p.nombre = $2 and c.tipo = 'ELECCION_EN_LISTA' and c.seccion_de_vidriera_id is null and c.candidatos = 2`,
        [mundo.empresa, "Combo a elegir"],
      ),
    ).toBe(1);
    expect(vigilante.tomar()).toEqual([]);
  });

  it("«Editar» desde la lista: se cambian el precio y «Qué lleva» juntos y queda una versión nueva con una fila de precio nueva; otra persona que guardó antes lo frena sin escribir", async () => {
    await pagina.goto(`${mundo.url}/catalogo/promociones`);
    const fila = pagina.getByRole("row", { name: /Menú ejecutivo/ });
    await fila.getByRole("link", { name: "Editar", exact: true }).click();
    await pagina.getByRole("heading", { name: "Menú ejecutivo", exact: true }).waitFor();
    expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
    expect(await pagina.getByLabel("Nombre", { exact: true }).isDisabled()).toBe(false);
    expect(await pagina.getByLabel("Precio", { exact: true }).isDisabled()).toBe(false);
    expect(await pagina.getByLabel("Precio", { exact: true }).inputValue()).toMatch(/11[.,]?000/);
    const versiones = () =>
      contar(
        `select count(*)::text as n from version_de_conjunto v join producto p on p.id = v.producto_id
          where v.empresa_id = $1 and p.nombre = $2`,
        [mundo.empresa, "Menú ejecutivo"],
      );
    expect(await versiones()).toBe(1);
    const preciosDelCombo = () =>
      contar(
        `select count(*)::text as n from precio_de_venta pr join producto p on p.id = pr.producto_id
          where pr.empresa_id = $1 and p.nombre = $2`,
        [mundo.empresa, "Menú ejecutivo"],
      );
    expect(await preciosDelCombo()).toBe(1);

    // Otra persona abre la misma promoción antes de que esta guarde.
    const otraPagina = await contexto.newPage();
    await otraPagina.goto(pagina.url());
    await otraPagina.getByRole("heading", { name: "Qué lleva", exact: true }).waitFor();

    await pagina.getByRole("button", { name: "Platos", exact: true }).click();
    await pagina.getByRole("checkbox", { name: "Pechuga", exact: true }).check();
    await pagina.getByLabel("Precio", { exact: true }).fill("12000");
    const respuesta = pagina.waitForResponse((x) => x.request().method() === "POST");
    await pagina.getByRole("button", { name: "Guardar versión", exact: true }).dblclick();
    await respuesta;
    await pagina.getByRole("status").getByText("Guardado", { exact: true }).waitFor();
    expect(await versiones()).toBe(2);
    // El doble clic de arriba no duplica la fila de precio: una sola nueva, y la anterior queda como historial.
    expect(await preciosDelCombo()).toBe(2);

    await otraPagina.getByRole("button", { name: "Bebidas", exact: true }).click();
    await otraPagina.getByRole("checkbox", { name: "Gaseosa", exact: true }).check();
    await otraPagina.getByRole("button", { name: "Guardar versión", exact: true }).click();
    await otraPagina
      .getByRole("alert")
      .getByText("Otra persona guardó esta promoción antes. Volvé a abrirla para ver los cambios.")
      .waitFor();
    expect(await versiones()).toBe(2);
    expect(await preciosDelCombo()).toBe(2);
    await otraPagina.close();
    expect(vigilante.tomar()).toEqual([]);
  });

  it("una sección de solo servicios marcada entera no se guarda y dice por qué", async () => {
    await pagina.goto(`${mundo.url}/catalogo/promociones/nueva`);
    await pagina.getByRole("heading", { name: "Qué lleva", exact: true }).waitFor();
    await pagina.getByRole("checkbox", { name: "Peluquería", exact: true }).check();
    await pagina.getByLabel("Nombre", { exact: true }).fill("Solo cortes");
    await pagina.getByLabel("Precio", { exact: true }).fill("5000");
    await pagina.getByRole("button", { name: "Guardar versión", exact: true }).click();
    await pagina
      .getByText("«Peluquería» tiene solo servicios. Elegí otra sección.")
      .first()
      .waitFor();
    // Sin bienes en la sección no se repite el aviso del paquete.
    expect(await pagina.getByText("Los servicios de esta sección no entran.").count()).toBe(0);
    expect(
      await contar(
        "select count(*)::text as n from producto where empresa_id = $1 and nombre = $2",
        [mundo.empresa, "Solo cortes"],
      ),
    ).toBe(0);
    vigilante.tomar();
  });

  it("la ficha de un servicio dice «Tipo: Servicio» y no ofrece cambiarlo", async () => {
    await pagina.goto(`${mundo.url}/catalogo/productos/${corte}`);
    await pagina.waitForLoadState("networkidle");
    await pagina.getByText("Servicio", { exact: true }).first().waitFor();
    expect(await pagina.getByRole("checkbox", { name: "Es un servicio" }).count()).toBe(0);
    expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
    expect(vigilante.tomar()).toEqual([]);
  });
});
