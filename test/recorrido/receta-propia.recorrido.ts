import { randomUUID } from "node:crypto";
import { chromium, type Browser, type BrowserContext, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import { productoDeBase } from "../integracion/catalogo-apoyo";
import { HOST_DEL_RECORRIDO, armarMundoDelRecorrido, type MundoDelRecorrido } from "./apoyo/mundo";
import { vigilar, violacionesGravesDeAxe, type Vigilante } from "./apoyo/vigilante";

/**
 * RECETA PROPIA POR SUCURSAL, T5.1: la ficha de una receta dice cuál rige en la sucursal, de punta a punta en la app REAL construida y con un navegador real, entrando POR EL MENÚ como lo hace la persona:
 * Catálogo → Recetas → la receta. Sin propia dice «Receta de la central»; cuando la sucursal tiene la suya dice «Receta propia de esta sucursal» y lleva sus ingredientes; cuando la central avanza, «La central
 * cambió». Lo que esta prueba ve y las de componentes y las de integración no: la página en el servidor (la sucursal elegida, los permisos, la lectura de la base), las cabeceras de la app (CSP) y que ningún
 * componente rompa en el navegador (React #441). Las versiones se siembran con SQL del dueño de la base (guardar una propia desde la pantalla llega en el tramo siguiente).
 *
 * Los módulos `catalogo` y `stock` están «en desarrollo» en la app real: SOLO en el proceso de esta prueba se leen como «disponibles» (`apoyo/activar-modulos-en-desarrollo.mjs`).
 */
const base = inject("baseDePruebas");
const CELULAR = { width: 390, height: 844 } as const;

describe.skipIf(base === null)("recorrido de la receta propia por sucursal (ver cuál rige)", () => {
  let mundo: MundoDelRecorrido;
  let navegador: Browser;
  let contexto: BrowserContext;
  let pagina: Page;
  let vigilante: Vigilante;
  let plato = "";
  let queso = "";
  let sucursal = "";
  let persona = "";

  const menu = () => pagina.getByRole("navigation", { name: "Navegación principal" });
  const sql = (consulta: string, parametros: readonly unknown[]) =>
    mundo.mundo.dueno.query<{ id: string }>(consulta, [...parametros]);
  /** Una versión de la receta del plato (central si no se da sucursal) con esos ingredientes, como dueño de la base. */
  const version = async (
    numero: number,
    ingredientes: readonly Readonly<{ articulo: string; cantidad: string }>[],
    propia: Readonly<{ sucursal: string; origen: number }> | null,
  ) => {
    await mundo.mundo.dueno.query("begin");
    const { rows } = await sql(
      `insert into composicion (empresa_id, producto_id, numero, rinde, creada_por, creada_en, sucursal_id, origen_numero)
       values ($1, $2, $3, 1, $4, now(), $5, $6) returning id`,
      [
        mundo.empresa,
        plato,
        numero,
        persona,
        propia?.sucursal ?? null,
        propia === null ? null : propia.origen,
      ],
    );
    let n = 0;
    for (const i of ingredientes) {
      n += 1;
      await sql(
        `insert into componente_de_composicion (empresa_id, composicion_id, numero, articulo_id, cantidad, unidad_id, dimension)
         values ($1, $2, $3, $4, $5, 'KILOGRAMO', 'MASA')`,
        [mundo.empresa, rows[0]?.id, n, i.articulo, i.cantidad],
      );
    }
    await mundo.mundo.dueno.query("commit");
  };
  const articulo = async (nombre: string) => {
    const producto = await productoDeBase(mundo.mundo.dueno, mundo.empresa, {
      nombre,
      clase: "MATERIA_PRIMA",
      unidadBase: "KILOGRAMO",
      dimension: "MASA",
    });
    const id = randomUUID();
    await sql(
      "insert into articulo_de_stock (id, empresa_id, producto_id, unidad_de_stock_id, dimension) values ($1, $2, $3, 'KILOGRAMO', 'MASA')",
      [id, mundo.empresa, producto],
    );
    return { producto, articulo: id };
  };
  /** Catálogo → Recetas desde el menú, y de la lista a la receta (la entrada cuelga de un desplegable: el clic va directo al enlace). */
  const abrirLaRecetaPorElMenu = async () => {
    await pagina.goto(`${mundo.url}/cuenta`);
    await pagina.waitForLoadState("networkidle");
    await menu().getByText("Catálogo", { exact: true }).first().click();
    await menu().locator('a[href="/catalogo/recetas"]').dispatchEvent("click");
    await pagina.waitForURL(/\/catalogo\/recetas$/);
    await pagina.waitForLoadState("networkidle");
    await pagina.getByRole("link", { name: /Pizza/ }).click();
    await pagina.waitForURL(new RegExp(`/catalogo/recetas/${plato}$`));
    await pagina.waitForLoadState("networkidle");
  };

  beforeAll(async () => {
    if (base === null) return;
    mundo = await armarMundoDelRecorrido(base, {
      modulos: ["facturacion", "catalogo", "stock"],
      activarModulosEnDesarrollo: true,
    });
    sucursal = (await sql("select id from sucursal where empresa_id = $1 limit 1", [mundo.empresa]))
      .rows[0]?.id as string;
    persona = (
      await sql("select persona_id as id from membresia where empresa_id = $1 limit 1", [
        mundo.empresa,
      ])
    ).rows[0]?.id as string;
    const harina = await articulo("Harina");
    const queseria = await articulo("Queso");
    queso = queseria.articulo;
    plato = await productoDeBase(mundo.mundo.dueno, mundo.empresa, { nombre: "Pizza" });
    await version(1, [{ articulo: harina.articulo, cantidad: "0.1" }], null);
    const ejecutable = process.env["PEDERNAL_NAVEGADOR"];
    navegador = await chromium.launch({
      ...(ejecutable === undefined || ejecutable === "" ? {} : { executablePath: ejecutable }),
      args: ["--no-proxy-server"],
    });
    contexto = await navegador.newContext({ ignoreHTTPSErrors: true, viewport: CELULAR });
    await contexto.addCookies([...mundo.cookies]);
    pagina = await contexto.newPage();
    vigilante = await vigilar(pagina, HOST_DEL_RECORRIDO);
  });
  afterAll(async () => {
    await navegador?.close();
    await mundo?.cerrar();
  });

  it("por el menú: Catálogo → Recetas → la receta; sin propia dice «Receta de la central»", async () => {
    await abrirLaRecetaPorElMenu();
    await pagina.getByRole("heading", { name: "Receta de la central" }).waitFor();
    expect(await pagina.getByText("Harina").count()).toBeGreaterThan(0);
    expect(await pagina.getByText("La central cambió").count()).toBe(0);
    expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
    expect(vigilante.tomar()).toEqual([]);
  });

  it("con una propia de la sucursal dice «Receta propia de esta sucursal» y lleva sus ingredientes; no ofrece «Editar» sobre ella", async () => {
    await version(1, [{ articulo: queso, cantidad: "0.5" }], { sucursal, origen: 1 });
    await pagina.reload();
    await pagina.waitForLoadState("networkidle");
    await pagina.getByRole("heading", { name: "Receta propia de esta sucursal" }).waitFor();
    expect(await pagina.getByText("Queso").count()).toBeGreaterThan(0);
    expect(await pagina.getByText("Harina").count()).toBe(0);
    expect(await pagina.getByText("La central cambió").count()).toBe(0);
    expect(await pagina.getByRole("link", { name: "Editar", exact: true }).count()).toBe(0);
    expect(vigilante.tomar()).toEqual([]);
  });

  it("cuando la central avanza, la propia sigue rigiendo y la ficha avisa «La central cambió»", async () => {
    const harina = (
      await sql(
        "select a.id from articulo_de_stock a join producto p on p.id = a.producto_id where a.empresa_id = $1 and p.nombre = 'Harina'",
        [mundo.empresa],
      )
    ).rows[0]?.id as string;
    await version(2, [{ articulo: harina, cantidad: "0.2" }], null);
    await pagina.reload();
    await pagina.waitForLoadState("networkidle");
    await pagina.getByText("La central cambió").waitFor();
    await pagina.getByRole("heading", { name: "Receta propia de esta sucursal" }).waitFor();
    expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
    expect(vigilante.tomar()).toEqual([]);
  });
});
