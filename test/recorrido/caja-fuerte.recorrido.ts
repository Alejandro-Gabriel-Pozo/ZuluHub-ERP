import { randomUUID } from "node:crypto";
import { chromium, type Browser, type BrowserContext, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import { crearCasosDeUsoDeCaja } from "../../src/modulos/caja/publico";
import { empresaId, personaId, sucursalId } from "../../src/primitivas/identificadores/marca";
import { comoEmpresa, crearEntornoDePrueba } from "../integracion/entorno";
import { ahoraDeLaCorrida } from "../integracion/reloj-de-la-corrida";
import { REGLAS_DE_PRUEBA, valorDe } from "../integracion/ventas-apoyo";
import { HOST_DEL_RECORRIDO, armarMundoDelRecorrido, type MundoDelRecorrido } from "./apoyo/mundo";
import { vigilar, violacionesGravesDeAxe, type Vigilante } from "./apoyo/vigilante";
import { abrirElMenuLateral } from "./apoyo/menu";
import { esperarLaAccion, otraPestana } from "./apoyo/accion";

/**
 * «Caja fuerte» de punta a punta en la app REAL construida, DESDE EL MENÚ (E1b-1): crear una, ponerle el saldo inicial y guardar con DOBLE TOQUE (queda UN solo traspaso: una fila en la fuerte y un egreso en la
 * caja), sacar de más (lo rechaza el servidor y no escribe nada) y dos pestañas sacando a la vez más de la mitad cada una (pasa una sola). La caja se abre por el camino real. Los módulos en desarrollo se leen
 * «disponibles» SOLO en el proceso de la app.
 */
const base = inject("baseDePruebas");

describe.skipIf(base === null)("recorrido de la caja fuerte: del menú a los traspasos", () => {
  let mundo: MundoDelRecorrido;
  let navegador: Browser;
  let contexto: BrowserContext;
  let pagina: Page;
  let vigilante: Vigilante;

  const consulta = async <T extends Record<string, unknown>>(texto: string, p: unknown[] = []) =>
    (await mundo.mundo.dueno.query<T>(texto, p)).rows;
  const totales = async () =>
    (
      await consulta<{ fuerte: string; caja: string; filas: string }>(
        `select (select coalesce(sum(importe), 0)::text from movimiento_de_caja_fuerte where empresa_id = $1) as fuerte,
                (select coalesce(sum(importe), 0)::text from movimiento_caja where empresa_id = $1) as caja,
                (select count(*)::text from movimiento_de_caja_fuerte where empresa_id = $1) as filas`,
        [mundo.empresa],
      )
    )[0];
  /** Sigue en una pestaña nueva para releer lo guardado (`apoyo/accion.ts`). */
  const releerEnOtraPestana = async () => {
    ({ pagina, vigilante } = await otraPestana(contexto, vigilante, HOST_DEL_RECORRIDO));
  };
  const sinViolacionesDeAxe = async () => expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
  const boton = (nombre: string, en: Page = pagina) =>
    en.getByRole("button", { name: nombre, exact: true });
  const cargarTraspaso = async (en: Page, nombreDelBoton: string, importe: string) => {
    await boton(nombreDelBoton, en).click();
    await en.getByRole("textbox", { name: "Importe" }).fill(importe);
    await en.getByLabel("Motivo").fill("Traspaso de prueba");
  };

  beforeAll(async () => {
    if (base === null) return;
    mundo = await armarMundoDelRecorrido(base, {
      modulosAdicionales: ["caja"],
      activarModulosEnDesarrollo: true,
    });
    const sucursal = (
      await consulta<{ id: string }>("select id from sucursal where empresa_id = $1 limit 1", [
        mundo.empresa,
      ])
    )[0]?.id as string;
    const persona = (
      await consulta<{ persona_id: string }>(
        "select persona_id from membresia where empresa_id = $1 limit 1",
        [mundo.empresa],
      )
    )[0]?.persona_id as string;
    const cajaId = (
      await consulta<{ id: string }>(
        "insert into caja (empresa_id, sucursal_id, nombre) values ($1, $2, 'Caja 1') returning id",
        [mundo.empresa, sucursal],
      )
    )[0]?.id as string;
    await mundo.mundo.dueno.query(
      "insert into medio_de_pago (empresa_id, tipo) values ($1, 'EFECTIVO') on conflict do nothing",
      [mundo.empresa],
    );
    const entorno = crearEntornoDePrueba(mundo.mundo.propia.base, 4);
    try {
      const caja = crearCasosDeUsoDeCaja({ transacciones: entorno, reglas: REGLAS_DE_PRUEBA });
      valorDe(
        await caja.abrirSesion(
          {
            ...comoEmpresa(empresaId(mundo.empresa), personaId(persona), mundo.mundo.marcaA),
            ahora: ahoraDeLaCorrida(),
          },
          {
            claveDeIdempotencia: `clave-${randomUUID()}`,
            sucursalId: sucursalId(sucursal),
            cajaId,
            fondoInicial: { moneda: "ARS", monto: "1000.00" },
          },
        ),
      );
    } finally {
      await entorno.cerrar();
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

  it("se llega por el menú, se crea una y se le pone el saldo inicial", async () => {
    await pagina.goto(`${mundo.url}/`);
    await pagina.waitForLoadState("networkidle");
    await abrirElMenuLateral(pagina);
    const entrada = pagina
      .getByRole("navigation", { name: "Navegación principal" })
      .locator('a[href="/caja/caja-fuerte"]');
    await entrada.waitFor({ state: "attached" });
    expect((await entrada.textContent())?.trim()).toBe("Caja fuerte");
    await entrada.dispatchEvent("click");
    await pagina.waitForURL(/\/caja\/caja-fuerte$/);
    await boton("Nueva caja fuerte").click();
    await pagina.getByLabel("Nombre").fill("Principal");
    await boton("Guardar").dblclick();
    await pagina.getByText("Sin arrancar").waitFor();
    expect(
      await consulta("select nombre from caja_fuerte where empresa_id = $1", [mundo.empresa]),
    ).toEqual([{ nombre: "Principal" }]);
    await boton("Saldo inicial").click();
    await pagina.getByRole("textbox", { name: "Importe" }).fill("100");
    await pagina.getByLabel("Motivo").fill("Arranque");
    await sinViolacionesDeAxe();
    await boton("Confirmar").dblclick();
    await boton("Guardar en caja fuerte").waitFor();
    expect(await totales()).toEqual({ fuerte: "100.00", caja: "1000.00", filas: "1" });
    expect(vigilante.tomar()).toEqual([]);
  });

  it("guardar con DOBLE TOQUE es UN solo traspaso; sacar de más se rechaza sin escribir", async () => {
    await cargarTraspaso(pagina, "Guardar en caja fuerte", "400");
    await boton("Guardar en caja fuerte").dblclick();
    await pagina.getByText("$ 500,00").first().waitFor();
    expect(await totales()).toEqual({ fuerte: "500.00", caja: "600.00", filas: "2" });
    await cargarTraspaso(pagina, "Sacar de la caja fuerte", "500,01");
    await boton("Sacar de la caja fuerte").click();
    await pagina.getByText("No hay saldo suficiente en la caja fuerte").waitFor();
    expect(await totales()).toEqual({ fuerte: "500.00", caja: "600.00", filas: "2" });
    await sinViolacionesDeAxe();
    expect(vigilante.tomar()).toEqual([]);
  });

  it("dos pestañas sacando 300 de 500 a la vez: pasa una sola y el saldo no queda negativo", async () => {
    const otra = await contexto.newPage();
    await pagina.goto(`${mundo.url}/caja/caja-fuerte`);
    await otra.goto(`${mundo.url}/caja/caja-fuerte`);
    await Promise.all([
      pagina.waitForLoadState("networkidle"),
      otra.waitForLoadState("networkidle"),
    ]);
    await cargarTraspaso(pagina, "Sacar de la caja fuerte", "300");
    await cargarTraspaso(otra, "Sacar de la caja fuerte", "300");
    await Promise.all([
      esperarLaAccion(pagina, () => boton("Sacar de la caja fuerte").click()),
      esperarLaAccion(otra, () => boton("Sacar de la caja fuerte", otra).click()),
    ]);
    await expect.poll(async () => (await totales())?.filas, { timeout: 20_000 }).toBe("3");
    expect(await totales()).toEqual({ fuerte: "200.00", caja: "900.00", filas: "3" });
    await otra.close();
  });

  it("contar con diferencia asienta un solo ajuste; en el historial se anula un traspaso con DOBLE TOQUE, una sola vez", async () => {
    await releerEnOtraPestana();
    await pagina.goto(`${mundo.url}/caja/caja-fuerte`);
    await pagina.waitForLoadState("networkidle");
    await boton("Contar la caja fuerte").click();
    await pagina.getByText("Saldo del sistema: $ 200,00").waitFor();
    await pagina.getByRole("textbox", { name: "Contado" }).fill("190");
    await pagina.getByText("Diferencia: -$ 10,00").waitFor();
    expect(await boton("Guardar").isDisabled()).toBe(true);
    await pagina.getByLabel("Motivo").fill("Billete roto");
    await sinViolacionesDeAxe();
    await esperarLaAccion(pagina, () => boton("Guardar").dblclick());
    await pagina.getByText("$ 190,00").first().waitFor();
    expect(await totales()).toEqual({ fuerte: "190.00", caja: "900.00", filas: "4" });

    await pagina.getByRole("link", { name: "Historial" }).click();
    await pagina.waitForURL(/\/caja\/caja-fuerte\/[0-9a-f-]+$/);
    await pagina.getByText("Ajuste").waitFor();
    await sinViolacionesDeAxe();
    await boton("Anular").first().click();
    await pagina.getByLabel("Motivo").fill("Error de carga");
    // El de la hoja (envía el motivo); las otras filas siguen ofreciendo «Anular».
    await esperarLaAccion(pagina, () => pagina.locator('form button[type="submit"]').dblclick());
    await pagina.getByText("Anulación").waitFor();
    expect(await totales()).toEqual({ fuerte: "490.00", caja: "600.00", filas: "5" });
    await sinViolacionesDeAxe();
    expect(vigilante.tomar()).toEqual([]);
  });

  it("contar con el saldo cambiado desde otra pestaña: no asienta y pide volver a contar", async () => {
    await releerEnOtraPestana();
    await pagina.goto(`${mundo.url}/caja/caja-fuerte`);
    await pagina.waitForLoadState("networkidle");
    await boton("Contar la caja fuerte").click();
    await pagina.getByRole("textbox", { name: "Contado" }).fill("400");
    await pagina.getByLabel("Motivo").fill("Conteo");
    const otra = await contexto.newPage();
    await otra.goto(`${mundo.url}/caja/caja-fuerte`);
    await otra.waitForLoadState("networkidle");
    await cargarTraspaso(otra, "Sacar de la caja fuerte", "1");
    await boton("Sacar de la caja fuerte", otra).click();
    await expect.poll(async () => (await totales())?.filas, { timeout: 20_000 }).toBe("6");
    await boton("Guardar").click();
    await pagina.getByText("El saldo cambió mientras contabas. Volvé a contar.").waitFor();
    expect((await totales())?.filas).toBe("6");
    await otra.close();
  });
});
