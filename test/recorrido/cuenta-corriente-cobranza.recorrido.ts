import { chromium, type Browser, type BrowserContext, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import {
  RUTA_DE_LA_CUENTA_CORRIENTE,
  rutaDeCobranzaACuenta,
  rutaDeLaFichaDeCuenta,
} from "../../apps/web/ui/plantillas/cuenta-corriente/rutas-de-cuenta-corriente";
import { HOST_DEL_RECORRIDO, armarMundoDelRecorrido, type MundoDelRecorrido } from "./apoyo/mundo";
import { sembrarTicketsACuenta, type TicketsACuentaSembrados } from "./apoyo/tickets-a-cuenta";
import { vigilar, violacionesGravesDeAxe, type Vigilante } from "./apoyo/vigilante";

/**
 * «COBRAR A CUENTA» de punta a punta en la app REAL con un navegador real (T1b-2a): desde la ficha del cliente, «Cobrar a cuenta» abre la hoja con su saldo; al escribir el importe, el SERVIDOR
 * muestra cómo se reparte (lo más antiguo primero) y cuánto queda a favor; con DOBLE CLIC en «Cobrar» queda UN solo ingreso en la caja y UN asiento por clase en el libro (cobranza y saldo a favor).
 * Lo que no ven las pruebas de componentes ni las de servidor: la página y las acciones de servidor reales, la sucursal de la barra, el turno de caja y que ningún componente rompa en el navegador.
 */
const base = inject("baseDePruebas");

describe.skipIf(base === null)("recorrido de cuenta corriente: cobrar a cuenta", () => {
  let mundo: MundoDelRecorrido;
  let navegador: Browser;
  let contexto: BrowserContext;
  let pagina: Page;
  let vigilante: Vigilante;
  let sembrado: TicketsACuentaSembrados;

  const ir = async (ruta: string) => {
    const respuesta = await pagina.goto(`${mundo.url}${ruta}`);
    await pagina.waitForLoadState("networkidle");
    return respuesta;
  };
  const consulta = async <T extends Record<string, unknown>>(texto: string, p: unknown[] = []) =>
    (await mundo.mundo.dueno.query<T>(texto, p)).rows;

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

  it("de la ficha al cobro: el reparto del servidor, doble clic = un solo ingreso y el excedente a favor", async () => {
    const [primero, segundo] = sembrado.tickets as [
      { ticketId: string; numero: string },
      { ticketId: string; numero: string },
    ];
    await ir(rutaDeLaFichaDeCuenta(sembrado.clienteId));
    await pagina.getByRole("link", { name: "Cobrar a cuenta", exact: true }).click();
    await pagina.waitForURL(`**${rutaDeCobranzaACuenta(sembrado.clienteId)}`);
    await pagina.waitForLoadState("networkidle");
    await pagina.getByText(sembrado.clienteNombre).first().waitFor();
    await pagina.getByText("$ 2.000,00", { exact: true }).first().waitFor();
    expect(await violacionesGravesDeAxe(pagina)).toEqual([]);

    // El importe: el servidor reparte a las dos deudas (lo más antiguo primero) y deja 500 a favor.
    await pagina.getByRole("textbox", { name: "Importe" }).fill("2500");
    await pagina.getByText(new RegExp(`^${primero.numero} · Mostrador · `)).waitFor();
    await pagina.getByText(new RegExp(`^${segundo.numero} · Mostrador · `)).waitFor();
    await pagina.getByText("$ 500,00", { exact: true }).waitFor();
    expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
    // En el celular la tabla se desliza sola: la página no se corre hacia el costado.
    await pagina.setViewportSize({ width: 390, height: 844 });
    expect(
      await pagina.evaluate<number>("document.documentElement.scrollWidth"),
    ).toBeLessThanOrEqual(390);
    await pagina.setViewportSize({ width: 1280, height: 720 });

    // Doble clic: un solo cobro.
    await pagina.getByRole("button", { name: "Cobrar $ 2.500,00", exact: true }).dblclick();
    await pagina.getByText("Cobro registrado", { exact: true }).waitFor();
    expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
    const ingresos = await consulta<{ n: string }>(
      "select count(*)::text as n from movimiento_de_dinero where empresa_id = $1 and sentido = 'ENTRADA'",
      [mundo.empresa],
    );
    expect(ingresos).toEqual([{ n: "1" }]);
    const asientos = await consulta<{ clase: string; n: string }>(
      `select clase, count(*)::text as n from asiento_de_saldo
        where empresa_id = $1 and parte_id = $2 and origen_tipo = 'caja.movimiento_de_dinero' and naturaleza = 'ORIGINAL'
        group by clase order by clase`,
      [mundo.empresa, sembrado.clienteId],
    );
    expect(asientos).toEqual([
      { clase: "COBRANZA", n: "1" },
      { clase: "CREDITO_A_FAVOR", n: "1" },
    ]);

    // «Ver la cuenta del cliente»: la ficha, con el saldo a favor.
    await pagina.getByRole("link", { name: "Ver la cuenta del cliente", exact: true }).click();
    await pagina.waitForURL(`**${rutaDeLaFichaDeCuenta(sembrado.clienteId)}`);
    // La ficha dice qué cubrió el cobro (con enlace a cada ticket) y lo que quedó a favor.
    await pagina.getByText("Cubre:", { exact: true }).first().waitFor();
    await pagina.getByText(/^Quedó a favor \$/).waitFor();
    await pagina
      .getByRole("link", { name: /^Ticket N\.º \d+$/ })
      .first()
      .waitFor();
    expect(await violacionesGravesDeAxe(pagina)).toEqual([]);

    // Como desde una factura: se llega a la fila del cobro, que recibe el foco, y «Volver» regresa a donde se estaba.
    const [cobranza] = await consulta<{ id: string }>(
      "select id from asiento_de_saldo where empresa_id = $1 and parte_id = $2 and clase = 'COBRANZA' and origen_tipo = 'caja.movimiento_de_dinero'",
      [mundo.empresa, sembrado.clienteId],
    );
    const factura = "0b9f6a1e-2c3d-4e5f-8a7b-9c0d1e2f3a4b";
    const destino = `${rutaDeLaFichaDeCuenta(sembrado.clienteId)}?factura=${factura}#mov-${cobranza?.id ?? ""}`;
    for (const [ancho, letra] of [
      [390, 16],
      [360, 28],
    ] as const) {
      await pagina.setViewportSize({ width: ancho, height: 800 });
      await ir(destino);
      await pagina.evaluate(`document.documentElement.style.fontSize = "${String(letra)}px"`);
      await expect
        .poll(() => pagina.evaluate<string>("document.activeElement?.id ?? ''"))
        .toBe(`mov-${cobranza?.id ?? ""}`);
      expect(
        await pagina.evaluate<number>(
          "document.documentElement.scrollWidth - document.documentElement.clientWidth",
        ),
      ).toBeLessThanOrEqual(0);
      // La letra se agrandó después de llegar: se vuelve a la fila para mirarla.
      await pagina.locator(`#mov-${cobranza?.id ?? ""}`).scrollIntoViewIfNeeded();
      await pagina.screenshot({
        path: `${process.env["PEDERNAL_CAPTURAS"] ?? "test-results"}/ficha-${ancho}-${letra}.png`,
      });
      // Un solo «Volver», el del título, y regresa a la factura.
      const volver = pagina.getByRole("link", { name: "Volver", exact: true });
      expect(await volver.count()).toBe(1);
      expect(await volver.getAttribute("href")).toBe(`/facturacion/comprobantes/${factura}`);
      expect(await pagina.getByRole("button", { name: "Volver", exact: true }).count()).toBe(0);
      const anular = pagina.getByRole("link", { name: "Anular cobranza", exact: true });
      expect((await anular.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(48);
      await pagina.evaluate('document.documentElement.style.fontSize = ""');
    }
    await pagina.setViewportSize({ width: 1280, height: 720 });
    expect(vigilante.tomar()).toEqual([]);
  });

  it("un cliente ajeno o inexistente: el genérico y no cobra nada", async () => {
    const ajeno = `00000000-0000-4000-8000-${"0".repeat(12)}`;
    // La dirección escrita entera (constante y plantilla): así la lee la regla de recorrido por pantalla.
    await ir(`${RUTA_DE_LA_CUENTA_CORRIENTE}/${ajeno}/cobrar-a-cuenta`);
    await pagina.getByText("Esta acción no está permitida", { exact: false }).first().waitFor();
    expect(vigilante.tomar()).toEqual([]);
  });
});
