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
    deProducto: string = plato,
  ) => {
    await mundo.mundo.dueno.query("begin");
    const { rows } = await sql(
      `insert into composicion (empresa_id, producto_id, numero, rinde, creada_por, creada_en, sucursal_id, origen_numero)
       values ($1, $2, $3, 1, $4, now(), $5, $6) returning id`,
      [
        mundo.empresa,
        deProducto,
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
  const abrirLaRecetaPorElMenu = async (nombre: RegExp = /Pizza/, id: string = plato) => {
    await pagina.goto(`${mundo.url}/cuenta`);
    await pagina.waitForLoadState("networkidle");
    await menu().getByText("Catálogo", { exact: true }).first().click();
    await menu().locator('a[href="/catalogo/recetas"]').dispatchEvent("click");
    await pagina.waitForURL(/\/catalogo\/recetas$/);
    await pagina.waitForLoadState("networkidle");
    await pagina.getByRole("link", { name: nombre }).click();
    await pagina.waitForURL(new RegExp(`/catalogo/recetas/${id}$`));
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

  it("con una propia de la sucursal dice «Receta propia de esta sucursal» y lleva sus ingredientes; ofrece «Editar» y «Volver a la central»", async () => {
    await version(1, [{ articulo: queso, cantidad: "0.5" }], { sucursal, origen: 1 });
    await pagina.reload();
    await pagina.waitForLoadState("networkidle");
    await pagina.getByRole("heading", { name: "Receta propia de esta sucursal" }).waitFor();
    expect(await pagina.getByText("Queso").count()).toBeGreaterThan(0);
    expect(await pagina.getByText("Harina").count()).toBe(0);
    expect(await pagina.getByText("La central cambió").count()).toBe(0);
    expect(await pagina.getByRole("link", { name: "Editar", exact: true }).count()).toBe(1);
    await pagina.getByRole("button", { name: "Volver a la central", exact: true }).waitFor();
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

  it("desde la ficha: «Ficha de cocina» imprime la receta PROPIA de la sucursal (cantidades brutas, sin costos), no la de la central", async () => {
    await pagina.goto(`${mundo.url}/catalogo/recetas/${plato}`);
    await pagina.waitForLoadState("networkidle");
    await pagina.getByRole("link", { name: "Ficha de cocina", exact: true }).click();
    await pagina.waitForURL(new RegExp(`/catalogo/recetas/${plato}/cocina$`));
    await pagina.waitForLoadState("networkidle");
    await pagina.getByText("Queso").first().waitFor();
    expect(await pagina.getByText("Harina").count()).toBe(0);
    expect(await pagina.getByText("$").count()).toBe(0);
    expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
    expect(vigilante.tomar()).toEqual([]);
  });

  it("desde la ficha: Editar → «Guardar como receta propia» (con DOBLE toque) crea UNA propia de la sucursal; la central no se toca; «Volver a la central» (doble toque) la deja de usar", async () => {
    const harina = (
      await sql(
        "select a.id from articulo_de_stock a join producto p on p.id = a.producto_id where a.empresa_id = $1 and p.nombre = 'Harina'",
        [mundo.empresa],
      )
    ).rows[0]?.id as string;
    const tarta = await productoDeBase(mundo.mundo.dueno, mundo.empresa, { nombre: "Tarta" });
    await version(1, [{ articulo: harina, cantidad: "0.1" }], null, tarta);
    const contar = async (consulta: string) =>
      Number((await sql(consulta, [mundo.empresa, tarta])).rows[0]?.id);
    await abrirLaRecetaPorElMenu(/Tarta/, tarta);
    await pagina.getByRole("link", { name: "Editar", exact: true }).click();
    await pagina.waitForURL(new RegExp(`/catalogo/recetas/${tarta}/editar$`));
    await pagina.waitForLoadState("networkidle");
    await pagina.getByLabel("Bruto (Kilogramo)").fill("0,3");
    await pagina.getByRole("button", { name: "Guardar", exact: true }).click();
    // Dos guardados explícitos: la central (con alcance total) y la propia.
    await pagina.getByRole("button", { name: /Guardar como versión/ }).waitFor();
    const respuesta = pagina.waitForResponse((r) => r.request().method() === "POST");
    await pagina
      .getByRole("button", { name: "Guardar como receta propia", exact: true })
      .dblclick();
    await respuesta;
    await pagina.waitForURL(new RegExp(`/catalogo/recetas/${tarta}$`));
    await pagina.getByRole("heading", { name: "Receta propia de esta sucursal" }).waitFor();
    expect(await pagina.getByText(/0,3/).count()).toBeGreaterThan(0);
    expect(
      await contar(
        "select count(*)::text as id from composicion where empresa_id = $1 and producto_id = $2 and sucursal_id is not null",
      ),
    ).toBe(1);
    expect(
      await contar(
        "select count(*)::text as id from composicion where empresa_id = $1 and producto_id = $2 and sucursal_id is null",
      ),
    ).toBe(1);
    expect(
      await contar(
        "select count(*)::text as id from auditoria_empresa a join composicion c on c.id::text = a.entidad_id::text where a.empresa_id = $1 and c.producto_id = $2 and a.accion = 'COMPOSICION_PROPIA_GUARDADA'",
      ),
    ).toBe(1);
    expect(await violacionesGravesDeAxe(pagina)).toEqual([]);

    const vuelta = pagina.waitForResponse((r) => r.request().method() === "POST");
    await pagina.getByRole("button", { name: "Volver a la central", exact: true }).dblclick();
    await vuelta;
    await pagina.getByRole("heading", { name: "Receta de la central" }).waitFor();
    expect(
      await contar(
        "select count(*)::text as id from composicion c where c.empresa_id = $1 and c.producto_id = $2 and c.sucursal_id is not null and not exists (select 1 from componente_de_composicion k where k.composicion_id = c.id)",
      ),
    ).toBe(1);
    expect(
      await contar(
        "select count(*)::text as id from auditoria_empresa a join composicion c on c.id::text = a.entidad_id::text where a.empresa_id = $1 and c.producto_id = $2 and a.accion = 'COMPOSICION_VUELTA_A_LA_CENTRAL'",
      ),
    ).toBe(1);
    expect(vigilante.tomar()).toEqual([]);
  });
});
