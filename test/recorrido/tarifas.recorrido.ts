import { randomUUID } from "node:crypto";
import { empresaId, personaId } from "../../src/primitivas/identificadores/marca";
import { armarCasosDeReservas, crearEntornoDeReservas } from "../integracion/reservas-apoyo";
import { chromium, type Browser, type BrowserContext, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import { productoDeBase } from "../integracion/catalogo-apoyo";
import { comoEmpresa } from "../integracion/entorno";
import { abrirAreaDelMenu } from "./apoyo/menu";
import { HOST_DEL_RECORRIDO, armarMundoDelRecorrido, type MundoDelRecorrido } from "./apoyo/mundo";
import { vigilar, violacionesGravesDeAxe, type Vigilante } from "./apoyo/vigilante";
import { esperarLaAccion, otraPestana } from "./apoyo/accion";

/**
 * «Tarifas» (DEC-RES-077) de punta a punta, con la app real construida, un navegador y una base: el gerente entra por el menú, agrega una tarifa con un DOBLE toque en «Guardar» (queda UNA),
 * la abre, la edita, la pausa y la reactiva; una pestaña que quedó vieja recibe «Otra persona cambió esta tarifa» y no pisa nada.
 */
const base = inject("baseDePruebas");

describe.skipIf(base === null)("recorrido de tarifas", () => {
  let mundo: MundoDelRecorrido;
  let navegador: Browser;
  let contexto: BrowserContext;
  let pagina: Page;
  let vigilante: Vigilante;

  const contar = async (sql: string, parametros: unknown[]) =>
    Number((await mundo.mundo.dueno.query<{ n: string }>(sql, parametros)).rows[0]?.n);

  beforeAll(async () => {
    if (base === null) return;
    mundo = await armarMundoDelRecorrido(base, {
      modulos: ["facturacion", "reservas", "catalogo"],
      activarModulosEnDesarrollo: true,
    });
    await productoDeBase(mundo.mundo.dueno, mundo.empresa, { nombre: "Alojamiento" });
    await productoDeBase(mundo.mundo.dueno, mundo.empresa, { nombre: "Desayuno" });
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

  it("desde el menú: sin tarifas lo dice; agregar con doble toque deja UNA", async () => {
    await pagina.goto(`${mundo.url}/reservas/habitaciones`);
    await pagina.waitForLoadState("networkidle");
    const menu = await abrirAreaDelMenu(pagina, "Ventas");
    await menu.getByRole("link", { name: "Tarifas", exact: true }).click();
    await pagina.waitForURL("**/reservas/tarifas");
    await pagina.waitForLoadState("networkidle");
    await pagina.getByText("Todavía no hay tarifas.").waitFor();
    await pagina.goto(`${mundo.url}/reservas/tarifas`);
    await pagina.waitForLoadState("networkidle");

    await pagina.getByRole("button", { name: "Agregar tarifa" }).click();
    const alta = pagina.getByRole("dialog");
    await alta.getByLabel("Nombre", { exact: true }).fill("Rack");
    await alta.getByLabel("Concepto base").selectOption({ label: "Alojamiento" });
    await alta.getByLabel("Se cobra").selectOption({ label: "Por armado" });
    await alta.getByLabel("Redondeo").selectOption("100");
    expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
    const respuesta = pagina.waitForResponse((r) => r.request().method() === "POST");
    await alta.getByRole("button", { name: "Guardar" }).dblclick();
    await respuesta;
    await pagina.getByRole("main").getByRole("link", { name: "Rack", exact: true }).waitFor();
    expect(
      await contar("select count(*)::text as n from tarifa where empresa_id = $1", [mundo.empresa]),
    ).toBe(1);
    expect(vigilante.tomar()).toEqual([]);
  });

  it("la ficha: editar, pausar y reactivar; la pestaña vieja no pisa nada", async () => {
    const { rows } = await mundo.mundo.dueno.query<{ id: string }>(
      "select id from tarifa where empresa_id = $1",
      [mundo.empresa],
    );
    const ficha = `${mundo.url}/reservas/tarifas/tarifa?id=${rows[0]?.id as string}`;
    await pagina.getByRole("main").getByRole("link", { name: "Rack", exact: true }).click();
    await pagina.waitForURL(ficha);
    await pagina.goto(`${mundo.url}/reservas/tarifas/tarifa?id=${rows[0]?.id as string}`);
    await pagina.waitForLoadState("networkidle");
    const vieja = pagina;

    ({ pagina, vigilante } = await otraPestana(contexto, vigilante, HOST_DEL_RECORRIDO));
    await pagina.goto(ficha);
    await pagina.waitForLoadState("networkidle");
    await pagina.getByRole("button", { name: "Editar", exact: true }).click();
    await pagina.getByRole("dialog").getByLabel("Nombre", { exact: true }).fill("Rack 2027");
    await esperarLaAccion(pagina, () =>
      pagina.getByRole("dialog").getByRole("button", { name: "Guardar" }).click(),
    );
    await pagina.getByRole("heading", { name: "Rack 2027" }).waitFor();

    await vieja.getByRole("button", { name: "Editar", exact: true }).click();
    await vieja.getByRole("dialog").getByLabel("Nombre", { exact: true }).fill("Pisada");
    await esperarLaAccion(vieja, () =>
      vieja.getByRole("dialog").getByRole("button", { name: "Guardar" }).click(),
    );
    await vieja.getByText("Otra persona cambió esta tarifa. Volvé a abrirla.").waitFor();

    for (const [boton, despues] of [
      ["Pausar", "Reactivar"],
      ["Reactivar", "Pausar"],
    ] as const) {
      await pagina.getByRole("button", { name: boton, exact: true }).click();
      await esperarLaAccion(pagina, () =>
        pagina.getByRole("dialog").getByRole("button", { name: boton, exact: true }).click(),
      );
      await pagina.getByRole("button", { name: despues, exact: true }).waitFor();
    }
    expect(
      await contar(
        "select count(*)::text as n from tarifa where empresa_id = $1 and nombre = 'Rack 2027' and estado = 'ACTIVA' and version = 4",
        [mundo.empresa],
      ),
    ).toBe(1);
    expect(vigilante.tomar()).toEqual([]);
  });

  it("conceptos: agregar «Desayuno» incluido, repetir avisa y quitarlo", async () => {
    await pagina.reload();
    await pagina.waitForLoadState("networkidle");
    const agregar = async () => {
      await pagina.getByRole("button", { name: "Agregar concepto" }).click();
      const alta = pagina.getByRole("dialog");
      await alta.getByLabel("Concepto", { exact: true }).selectOption({ label: "Desayuno" });
      await alta.getByLabel("Rol").selectOption({ label: "Adicional" });
      await alta.getByLabel("Se cobra").selectOption({ label: "Por persona adulta" });
      await alta.getByLabel("Incluido").check();
      expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
      await esperarLaAccion(pagina, () => alta.getByRole("button", { name: "Guardar" }).click());
    };
    await agregar();
    await pagina.getByRole("main").getByText("Incluido").waitFor();
    await agregar();
    await pagina.getByText("Ese concepto ya está en la tarifa.").waitFor();
    await pagina.getByRole("dialog").getByRole("button", { name: "Cancelar" }).click();

    const fila = pagina.getByRole("listitem").filter({ hasText: "Desayuno" });
    await fila.getByRole("button", { name: "Quitar" }).click();
    await pagina.getByText("Se quitan sus precios y reglas.").waitFor();
    await esperarLaAccion(pagina, () =>
      pagina.getByRole("dialog").getByRole("button", { name: "Quitar" }).click(),
    );
    await expect.poll(() => fila.count()).toBe(0);
    expect(
      await contar(
        "select count(*)::text as n from concepto_de_tarifa where empresa_id = $1 and vigente",
        [mundo.empresa],
      ),
    ).toBe(1);
    expect(vigilante.tomar()).toEqual([]);
  });

  it("temporadas: agregar muestra la última noche, una cruzada avisa y dar de baja la saca", async () => {
    await pagina.reload();
    await pagina.waitForLoadState("networkidle");
    await pagina.getByText("Todavía no hay temporadas.").waitFor();
    const agregar = async (desde: string, hasta: string, ultima: string) => {
      await pagina.getByRole("button", { name: "Agregar temporada" }).click();
      const alta = pagina.getByRole("dialog");
      await alta.getByLabel("Desde").fill(desde);
      await alta.getByLabel("Hasta").fill(hasta);
      await alta.getByText(`Última noche: ${ultima}`).waitFor();
      expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
      await esperarLaAccion(pagina, () => alta.getByRole("button", { name: "Guardar" }).click());
    };
    await agregar("2027-01-01", "2027-03-01", "28/02/2027");
    await pagina.getByText("Del 01/01/2027 al 01/03/2027 · 59 noches").waitFor();
    await agregar("2027-02-01", "2027-04-01", "31/03/2027");
    await pagina.getByText("Las fechas se cruzan con otra temporada.").waitFor();
    await pagina.getByRole("dialog").getByRole("button", { name: "Cancelar" }).click();

    await pagina.getByRole("button", { name: "Dar de baja" }).click();
    await esperarLaAccion(pagina, () =>
      pagina.getByRole("dialog").getByRole("button", { name: "Dar de baja" }).click(),
    );
    await pagina.getByText("Todavía no hay temporadas.").waitFor();
    expect(
      await contar(
        "select count(*)::text as n from periodo_de_tarifa where empresa_id = $1 and not vigente",
        [mundo.empresa],
      ),
    ).toBe(1);
    expect(vigilante.tomar()).toEqual([]);
  });

  it("precios: avisa que faltan, «70000» se lee setenta mil, un doble toque guarda una vez", async () => {
    await pagina.goto(`${mundo.url}/reservas/tipos-de-habitacion`);
    await pagina.waitForLoadState("networkidle");
    await pagina.getByRole("button", { name: "Agregar tipo de habitación" }).click();
    const tipo = pagina.getByRole("dialog");
    await tipo.getByLabel("Nombre", { exact: true }).fill("Doble");
    await tipo.getByLabel("Hospedaje", { exact: true }).check();
    await tipo.getByLabel("Adultos como máximo").fill("2");
    await tipo.getByLabel("Menores como máximo").fill("0");
    await tipo.getByLabel("Plazas", { exact: true }).fill("2");
    await tipo.getByLabel("Plazas en cama compartida").fill("2");
    await tipo.getByLabel("Camas extra como máximo").fill("0");
    await tipo.getByLabel("Cunas como máximo").fill("0");
    await esperarLaAccion(pagina, () => tipo.getByRole("button", { name: "Guardar" }).click());

    await pagina.goto(`${mundo.url}/reservas/tarifas`);
    await pagina.waitForLoadState("networkidle");
    await pagina.getByRole("button", { name: "Agregar tarifa" }).click();
    const alta = pagina.getByRole("dialog");
    await alta.getByLabel("Nombre", { exact: true }).fill("Por adultos");
    await alta.getByLabel("Concepto base").selectOption({ label: "Alojamiento" });
    await alta.getByLabel("Se cobra").selectOption({ label: "Por cantidad de adultos" });
    await alta.getByLabel("Redondeo").selectOption("100");
    await esperarLaAccion(pagina, () => alta.getByRole("button", { name: "Guardar" }).click());
    await pagina.getByRole("main").getByRole("link", { name: "Por adultos", exact: true }).click();
    await pagina.waitForURL("**/reservas/tarifas/tarifa?id=*");
    await pagina.waitForLoadState("networkidle");

    await pagina.getByRole("button", { name: "Agregar temporada" }).click();
    const temporada = pagina.getByRole("dialog");
    await temporada.getByLabel("Desde").fill("2027-01-01");
    await temporada.getByLabel("Hasta").fill("2027-03-01");
    await esperarLaAccion(pagina, () => temporada.getByRole("button", { name: "Guardar" }).click());
    await pagina.getByText("Faltan precios: Doble").waitFor();

    await pagina.getByRole("button", { name: "Precios", exact: true }).click();
    const grilla = pagina.getByRole("dialog");
    await grilla.getByLabel("1 adulto").pressSequentially("70000");
    await grilla.getByLabel("2 adultos").pressSequentially("0");
    await grilla.getByLabel("2 adultos").blur();
    await grilla.getByText("Sin cargo").waitFor();
    expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
    const respuesta = pagina.waitForResponse((r) => r.request().method() === "POST");
    await grilla.getByRole("button", { name: "Guardar" }).dblclick();
    await respuesta;
    await expect.poll(() => pagina.getByText("Faltan precios: Doble").count()).toBe(0);
    const { rows } = await mundo.mundo.dueno.query<{ importe: string }>(
      "select importe::text as importe from valor_de_tarifa where empresa_id = $1 order by importe",
      [mundo.empresa],
    );
    expect(rows.map((r) => r.importe)).toEqual(["0.00", "70000.00"]);

    await pagina.getByRole("button", { name: "Precios", exact: true }).click();
    expect(await pagina.getByRole("dialog").getByLabel("1 adulto").inputValue()).toBe("70.000,00");
    expect(vigilante.tomar()).toEqual([]);
  });

  it("feriados: doble toque deja UNO, la misma fecha avisa y dar de baja lo saca", async () => {
    await pagina.goto(`${mundo.url}/reservas/tarifas`);
    await pagina.waitForLoadState("networkidle");
    await pagina.getByText("Todavía no hay feriados.").waitFor();
    const abrir = async (nombre: string) => {
      await pagina.getByRole("button", { name: "Agregar feriado" }).click();
      const alta = pagina.getByRole("dialog");
      await alta.getByLabel("Fecha").fill("2027-05-25");
      await alta.getByLabel("Nombre", { exact: true }).fill(nombre);
      return alta;
    };
    const alta = await abrir("Revolución de Mayo");
    expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
    const respuesta = pagina.waitForResponse((r) => r.request().method() === "POST");
    await alta.getByRole("button", { name: "Guardar" }).dblclick();
    await respuesta;
    await pagina.getByRole("main").getByText("25/05/2027 · Revolución de Mayo").first().waitFor();

    const repetido = await abrir("Otro");
    await esperarLaAccion(pagina, () => repetido.getByRole("button", { name: "Guardar" }).click());
    await pagina.getByText("Ya hay un feriado en esa fecha.").waitFor();
    await repetido.getByRole("button", { name: "Cancelar" }).click();

    await pagina.getByRole("button", { name: "Dar de baja" }).click();
    await esperarLaAccion(pagina, () =>
      pagina.getByRole("dialog").getByRole("button", { name: "Dar de baja" }).click(),
    );
    await pagina.getByText("Todavía no hay feriados.").waitFor();
    expect(
      await contar("select count(*)::text as n from feriado where empresa_id = $1", [
        mundo.empresa,
      ]),
    ).toBe(1);
    expect(vigilante.tomar()).toEqual([]);
  });

  it("reglas: un descuento con «-», un doble toque deja UNA y «Quitar» la saca", async () => {
    const { rows } = await mundo.mundo.dueno.query<{ id: string }>(
      "select id from tarifa where empresa_id = $1 and nombre = 'Por adultos'",
      [mundo.empresa],
    );
    await pagina.goto(`${mundo.url}/reservas/tarifas/tarifa?id=${rows[0]?.id as string}`);
    await pagina.waitForLoadState("networkidle");
    await pagina.getByRole("button", { name: "Agregar regla" }).click();
    const alta = pagina.getByRole("dialog");
    await alta.getByLabel("Cuándo").selectOption({ label: "Día de la semana" });
    await alta.getByLabel("Día", { exact: true }).selectOption({ label: "Sábado" });
    await alta.getByLabel("Concepto", { exact: true }).selectOption({ label: "Alojamiento" });
    await alta.getByLabel("Tipo", { exact: true }).selectOption({ label: "Monto fijo" });
    await alta.getByLabel("Valor").pressSequentially("-1000");
    expect(await alta.getByLabel("Valor").inputValue()).toBe("-1.000");
    expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
    const respuesta = pagina.waitForResponse((r) => r.request().method() === "POST");
    await alta.getByRole("button", { name: "Guardar" }).dblclick();
    await respuesta;
    await pagina.getByText("Sábado, Alojamiento").waitFor();
    await pagina
      .getByText("Todos los tipos, Todas las ocupaciones. Monto fijo -$ 1.000,00")
      .waitFor();
    const reglas = () =>
      contar("select count(*)::text as n from regla_de_tarifa where empresa_id = $1", [
        mundo.empresa,
      ]);
    expect(await reglas()).toBe(1);

    const fila = pagina.getByRole("listitem").filter({ hasText: "Sábado, Alojamiento" }).last();
    await fila.getByRole("button", { name: "Quitar" }).click();
    await esperarLaAccion(pagina, () =>
      pagina.getByRole("dialog").getByRole("button", { name: "Quitar" }).click(),
    );
    await expect.poll(() => pagina.getByText("Sábado, Alojamiento").count()).toBe(0);
    expect(await reglas()).toBe(2);
    expect(vigilante.tomar()).toEqual([]);
  });

  it("sucursales vinculadas: del menú a «Vincular», con doble toque queda UNA; avisa qué falta y desvincular deja cada una con lo suyo", async () => {
    await sembrarDosSucursales();
    await pagina.goto(`${mundo.url}/reservas/habitaciones`);
    await pagina.waitForLoadState("networkidle");
    const menu = await abrirAreaDelMenu(pagina, "Ventas");
    await menu.getByRole("link", { name: "Tarifas", exact: true }).click();
    await pagina.waitForURL("**/reservas/tarifas");
    await pagina.waitForLoadState("networkidle");
    // Con dos sucursales abiertas la persona elige con cuál trabaja.
    await pagina.getByRole("button", { name: "Elegí una sucursal" }).click();
    await pagina.getByText("Casa central", { exact: true }).last().click();
    await pagina
      .getByRole("main")
      .getByRole("link", { name: "Por adultos", exact: true })
      .waitFor();
    await pagina.getByRole("main").getByRole("link", { name: "Por adultos", exact: true }).click();
    await pagina.waitForURL("**/reservas/tarifas/tarifa?id=*");
    await pagina.waitForLoadState("networkidle");
    await pagina.getByRole("heading", { name: "Sucursales vinculadas" }).waitFor();

    await pagina.getByRole("button", { name: "Vincular sucursales" }).click();
    const ventana = pagina.getByRole("dialog");
    await ventana.getByLabel("Lago").check();
    expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
    const respuesta = pagina.waitForResponse((r) => r.request().method() === "POST");
    await ventana.getByRole("button", { name: "Vincular", exact: true }).dblclick();
    await respuesta;
    await pagina.getByText("Faltan precios: Lago: Triple").waitFor();
    expect(
      await contar(
        "select count(*)::text as n from tarifa where empresa_id = $1 and compartida_id is not null",
        [mundo.empresa],
      ),
    ).toBe(2);
    expect(await violacionesGravesDeAxe(pagina)).toEqual([]);

    await pagina.getByRole("button", { name: "Editar", exact: true }).click();
    await pagina.getByRole("dialog").getByText("Se aplica a 2 sucursales.").waitFor();
    await pagina.getByRole("dialog").getByRole("button", { name: "Cancelar" }).click();
    await pagina.goto(`${mundo.url}/reservas/tarifas`);
    await pagina.waitForLoadState("networkidle");
    await pagina.getByRole("main").getByText("Compartida").first().waitFor();
    await pagina.getByRole("main").getByRole("link", { name: "Por adultos", exact: true }).click();
    await pagina.waitForLoadState("networkidle");

    const fila = pagina.getByRole("listitem").filter({ hasText: "Lago" }).first();
    await fila.getByRole("button", { name: "Desvincular" }).click();
    await pagina.getByText("Queda como está y se edita por separado.").waitFor();
    await esperarLaAccion(pagina, () =>
      pagina.getByRole("dialog").getByRole("button", { name: "Desvincular" }).click(),
    );
    await expect.poll(() => pagina.getByText("Faltan precios: Lago: Triple").count()).toBe(0);
    expect(
      await contar(
        "select count(*)::text as n from valor_de_tarifa v join tarifa t on t.id = v.tarifa_id join sucursal s on s.id = t.sucursal_id where t.empresa_id = $1 and s.nombre = 'Lago'",
        [mundo.empresa],
      ),
    ).toBe(2);
    expect(vigilante.tomar()).toEqual([]);
  });

  /** «Lago», con «Doble» y «Triple»; y «Doble» de la sucursal principal asignado al mismo tipo de la empresa. */
  const sembrarDosSucursales = async (): Promise<void> => {
    const { dueno, propia } = mundo.mundo;
    const una = async (sql: string) =>
      (await dueno.query<{ v: string }>(sql, [mundo.empresa])).rows[0]?.v as string;
    const persona = await una(
      "select persona_id as v from membresia where empresa_id = $1 and rol = 'GERENTE' limit 1",
    );
    const lago = await una(
      "insert into sucursal (empresa_id, nombre) values ($1, 'Lago') returning id as v",
    );
    const entorno = crearEntornoDeReservas(propia.base, 2);
    try {
      const casos = armarCasosDeReservas(entorno);
      const ctx = {
        ...comoEmpresa(empresaId(mundo.empresa), personaId(persona), mundo.mundo.marcaA),
        ahora: new Date(),
      };
      const valor = <T>(r: { ok: true; valor: T } | { ok: false; error: unknown }): T => {
        if (!r.ok) throw new Error(`se esperaba ok y fue ${JSON.stringify(r.error)}`);
        return r.valor;
      };
      const capacidad = {
        maximoAdultos: 2,
        maximoMenores: 0,
        plazas: 2,
        plazasEnCamaCompartida: 2,
        maximoCamasExtra: 0,
        maximoCunas: 0,
      };
      const deEmpresa = async (nombre: string) =>
        valor(await casos.crearTipoDeEmpresa(ctx, { id: randomUUID(), nombre })).tipo.id;
      const doble = await deEmpresa("Doble");
      const triple = await deEmpresa("Triple");
      const principal = (
        await dueno.query<{ id: string; version: number; sucursal_id: string }>(
          "select id, version, sucursal_id from categoria_de_recurso where empresa_id = $1 and nombre = 'Doble'",
          [mundo.empresa],
        )
      ).rows[0]!;
      valor(
        await casos.editarTipoDeHabitacion(ctx, {
          tipoId: principal.id,
          versionEsperada: principal.version,
          nombre: "Doble",
          encuadre: "HOSPEDAJE",
          tipoDeEmpresaId: doble,
        }),
      );
      for (const [nombre, tipoDeEmpresaId] of [
        ["Doble", doble],
        ["Triple", triple],
      ] as const) {
        const tipo = valor(
          await casos.crearTipoDeHabitacion(ctx, {
            id: randomUUID(),
            sucursalId: lago,
            nombre,
            encuadre: "HOSPEDAJE",
            capacidad,
          }),
        ).tipo;
        valor(
          await casos.editarTipoDeHabitacion(ctx, {
            tipoId: tipo.id,
            versionEsperada: tipo.version,
            nombre,
            encuadre: "HOSPEDAJE",
            tipoDeEmpresaId,
          }),
        );
      }
    } finally {
      await entorno.cerrar();
    }
  };
});
