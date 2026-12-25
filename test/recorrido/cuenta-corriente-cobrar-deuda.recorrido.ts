import { chromium, type Browser, type BrowserContext, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import { RUTA_DE_COBRAR_DEUDA } from "../../apps/web/ui/plantillas/cuenta-corriente/rutas-de-cuenta-corriente";
import { crearAsignacionDeBase } from "../integracion/fixtures-identidad";
import { abrirElMenuLateral } from "./apoyo/menu";
import { HOST_DEL_RECORRIDO, armarMundoDelRecorrido, type MundoDelRecorrido } from "./apoyo/mundo";
import { sembrarTicketsACuenta, type TicketsACuentaSembrados } from "./apoyo/tickets-a-cuenta";
import { vigilar, violacionesGravesDeAxe, type Vigilante } from "./apoyo/vigilante";

/**
 * «COBRAR DEUDA» de punta a punta en la app REAL (DEC-CCL-030 a 032), como lo haría el OPERADOR (que no ve la cuenta corriente): menú → «Cobrar deuda» → buscar por nombre → marcar qué se paga →
 * cobrar una parte con DOBLE CLIC (un solo cobro) → cobrar el resto con un billete de más (vuelto, sin saldo a favor).
 */
const base = inject("baseDePruebas");

describe.skipIf(base === null)("recorrido de cuenta corriente: cobrar deuda", () => {
  let mundo: MundoDelRecorrido;
  let navegador: Browser;
  let contexto: BrowserContext;
  let pagina: Page;
  let vigilante: Vigilante;
  let sembrado: TicketsACuentaSembrados;

  const consulta = async <T extends Record<string, unknown>>(texto: string, p: unknown[] = []) =>
    (await mundo.mundo.dueno.query<T>(texto, p)).rows;
  const contar = async (texto: string, p: unknown[]) =>
    Number((await consulta<{ n: string }>(texto, p))[0]?.n);
  const pendientes = async () =>
    (
      await consulta<{ p: string }>(
        `select (s.tope - s.importe_imputado)::text as p from saldo_de_asiento s join asiento_de_saldo a on a.id = s.asiento_id
         where a.parte_id = $1 and a.origen_tipo = 'ventas.ticket' order by a.registrado_en`,
        [sembrado.clienteId],
      )
    ).map((f) => f.p);
  const ingresos = () =>
    contar("select count(*)::text as n from movimiento_de_dinero where empresa_id = $1", [
      mundo.empresa,
    ]);

  beforeAll(async () => {
    if (base === null) return;
    mundo = await armarMundoDelRecorrido(base, {
      modulos: [
        "facturacion",
        "catalogo",
        "caja",
        "cierre",
        "ventas",
        "clientes",
        "cuenta_corriente",
      ],
      activarModulosEnDesarrollo: true,
    });
    sembrado = await sembrarTicketsACuenta(mundo, { precio: "1000.00", cantidad: 2 });
    // Desde acá, la persona del recorrido es OPERADOR de la sucursal.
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
    const c = mundo.mundo.dueno;
    await c.query("begin");
    await c.query("set local session_replication_role = replica");
    await c.query(
      "update membresia set rol = 'OPERADOR' where empresa_id = $1 and persona_id = $2",
      [mundo.empresa, persona],
    );
    await c.query("commit");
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

  const abrirLaDeuda = async () => {
    await pagina.getByRole("searchbox", { name: "Buscar cliente" }).fill("agencia");
    await pagina.getByRole("button", { name: "Buscar", exact: true }).click();
    await pagina.getByRole("link", { name: sembrado.clienteNombre, exact: true }).click();
    await pagina.getByText("Total que debe", { exact: true }).waitFor();
    await pagina.waitForLoadState("networkidle");
  };

  it("del menú a la deuda: marca cuál paga, cobra una parte con doble clic y después el resto con vuelto", async () => {
    await pagina.goto(`${mundo.url}/`);
    await pagina.waitForLoadState("networkidle");
    await abrirElMenuLateral(pagina);
    const entrada = pagina
      .getByRole("navigation", { name: "Navegación principal" })
      .locator(`a[href="${RUTA_DE_COBRAR_DEUDA}"]`);
    await entrada.waitFor({ state: "attached" });
    expect((await entrada.textContent())?.trim()).toBe("Cobrar deuda");
    await entrada.dispatchEvent("click");
    await pagina.waitForURL(/\/caja\/cobrar-deuda$/);
    await abrirLaDeuda();
    expect(await violacionesGravesDeAxe(pagina)).toEqual([]);

    // Arranca marcada la más antigua; se cambia por la segunda.
    const marcas = pagina.getByRole("checkbox");
    expect(await marcas.count()).toBe(2);
    expect([await marcas.nth(0).isChecked(), await marcas.nth(1).isChecked()]).toEqual([
      true,
      false,
    ]);
    await marcas.nth(0).uncheck();
    await marcas.nth(1).check();
    await pagina.getByRole("textbox", { name: "Importe" }).fill("1500");
    const antes = await ingresos();
    await pagina.getByRole("button", { name: "Cobrar $ 1.500,00", exact: true }).dblclick();
    await pagina.getByText("Cobro registrado", { exact: true }).waitFor();
    expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
    expect(await ingresos()).toBe(antes + 1);
    expect(await pendientes()).toEqual(["500.00", "0.00"]);

    // El resto, con $600 en efectivo: se cobran $500 y $100 son vuelto.
    await pagina.getByRole("link", { name: "Cobrar deuda", exact: true }).last().click();
    await pagina.waitForURL(/\/caja\/cobrar-deuda$/);
    await abrirLaDeuda();
    await pagina.getByRole("textbox", { name: "Importe" }).fill("600");
    await pagina.getByText("$ 100,00", { exact: true }).waitFor();
    await pagina.getByRole("button", { name: "Cobrar $ 500,00", exact: true }).click();
    await pagina.getByText("Cobro registrado", { exact: true }).waitFor();
    expect(await ingresos()).toBe(antes + 2);
    expect(await pendientes()).toEqual(["0.00", "0.00"]);
    expect(
      await contar(
        "select count(*)::text as n from asiento_de_saldo where parte_id = $1 and clase = 'CREDITO_A_FAVOR'",
        [sembrado.clienteId],
      ),
    ).toBe(0);
    expect(vigilante.tomar()).toEqual([]);
  });
});
