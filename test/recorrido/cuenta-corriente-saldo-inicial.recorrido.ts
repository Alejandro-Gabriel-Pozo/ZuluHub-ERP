import { chromium, type Browser, type BrowserContext, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import {
  RUTA_DE_LA_CUENTA_CORRIENTE,
  rutaDeLaFichaDeCuenta,
} from "../../apps/web/ui/plantillas/cuenta-corriente/rutas-de-cuenta-corriente";
import { HOST_DEL_RECORRIDO, armarMundoDelRecorrido, type MundoDelRecorrido } from "./apoyo/mundo";
import { sembrarTicketsACuenta, type TicketsACuentaSembrados } from "./apoyo/tickets-a-cuenta";
import { vigilar, violacionesGravesDeAxe, type Vigilante } from "./apoyo/vigilante";

/**
 * «SALDO INICIAL» (0277) en la app REAL con un navegador real: desde la ficha, cargar con DOBLE CLIC (un solo cargo) y anular con motivo (espejo en el libro, nada se borra).
 */
const base = inject("baseDePruebas");

describe.skipIf(base === null)("recorrido de cuenta corriente: saldo inicial", () => {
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

  it("ficha → «Saldo inicial»: se carga una vez aunque haya doble clic y se anula con motivo", async () => {
    const c = sembrado.clienteId;
    const movimientos = () =>
      consulta<{ naturaleza: string; importe: string }>(
        `select naturaleza, importe::text from asiento_de_saldo where empresa_id = $1 and parte_id = $2 and clase = 'SALDO_INICIAL' order by registrado_en, id`,
        [mundo.empresa, c],
      );
    await ir(rutaDeLaFichaDeCuenta(c));
    await pagina.getByRole("link", { name: "Saldo inicial", exact: true }).click();
    await pagina.waitForURL(`**${RUTA_DE_LA_CUENTA_CORRIENTE}/${c}/saldo-inicial`);
    await pagina.waitForLoadState("networkidle");
    await pagina.getByRole("textbox", { name: "Importe" }).fill("12500");
    expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
    await pagina.getByRole("button", { name: "Cargar saldo inicial", exact: true }).dblclick();
    await pagina.getByText("Saldo inicial $ 12.500,00", { exact: false }).waitFor();
    expect(await movimientos()).toEqual([{ naturaleza: "ORIGINAL", importe: "12500.00" }]);
    await pagina.getByRole("textbox", { name: /Motivo/ }).fill("Importe mal cargado");
    await pagina.getByRole("button", { name: "Anular saldo inicial", exact: true }).click();
    await pagina.getByRole("button", { name: "Cargar saldo inicial", exact: true }).waitFor();
    expect((await movimientos()).map((m) => m.naturaleza)).toEqual(["ORIGINAL", "ANULACION"]);
    expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
    // La dirección escrita entera: así la lee la regla de recorrido por pantalla.
    await ir(`${RUTA_DE_LA_CUENTA_CORRIENTE}/${c}/saldo-inicial`);
    expect(vigilante.tomar()).toEqual([]);
  });
});
