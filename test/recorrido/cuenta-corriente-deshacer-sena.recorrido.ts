import { randomUUID } from "node:crypto";
import { chromium, type Browser, type BrowserContext, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import {
  RUTA_DE_LA_CUENTA_CORRIENTE,
  rutaDeLaFichaDeCuenta,
} from "../../apps/web/ui/plantillas/cuenta-corriente/rutas-de-cuenta-corriente";
import { armarTxDeSaldos } from "../../src/composicion/libro-de-saldos";
import {
  CLASE_DEL_CARGO_DE_FACTURA,
  ORIGEN_DEL_CARGO_DE_FACTURA,
} from "../../src/modulos/cuenta_corriente/publico";
import {
  CLASE_DE_LA_SENA,
  imputarEnTx,
  registrarAsientoEnTx,
} from "../../src/modulos/saldos_de_partes/publico";
import { importeDesdeTexto } from "../../src/primitivas/dinero/importe";
import { ARS } from "../../src/primitivas/dinero/moneda";
import { empresaId, personaId } from "../../src/primitivas/identificadores/marca";
import { comoEmpresa, crearEntornoDePrueba, type TxDePrueba } from "../integracion/entorno";
import { ahoraDeLaCorrida, hoyDeNegocio } from "../integracion/reloj-de-la-corrida";
import { valorDe } from "../integracion/ventas-apoyo";
import { HOST_DEL_RECORRIDO, armarMundoDelRecorrido, type MundoDelRecorrido } from "./apoyo/mundo";
import { sembrarTicketsACuenta, type TicketsACuentaSembrados } from "./apoyo/tickets-a-cuenta";
import { vigilar, violacionesGravesDeAxe, type Vigilante } from "./apoyo/vigilante";

/**
 * «DESHACER UNA SEÑA APLICADA» en la app REAL con un navegador real: de la ficha de la cuenta a «Aplicar saldo a favor», la ventana con el motivo, un motivo que no vale (queda lo escrito), dos
 * pestañas (la segunda se entera de que otra persona ya la cambió) y el DOBLE CLIC, que deshace una sola vez. La seña y el cargo de la factura se asientan con las funciones del libro (la factura de
 * estadía que los crea depende de la tarea que la carga y se prueba en integración), así que el renglón se nombra sin número de factura.
 */
const base = inject("baseDePruebas");

describe.skipIf(base === null)("recorrido: deshacer una seña aplicada", () => {
  let mundo: MundoDelRecorrido;
  let navegador: Browser;
  let contexto: BrowserContext;
  let pagina: Page;
  let vigilante: Vigilante;
  let sembrado: TicketsACuentaSembrados;

  const consulta = async <T extends Record<string, unknown>>(texto: string, p: unknown[] = []) =>
    (await mundo.mundo.dueno.query<T>(texto, p)).rows;
  const imputadoDeLaSena = async () =>
    (
      await consulta<{ v: string }>(
        `select coalesce(sum(i.importe), 0)::text as v from imputacion_de_saldo i join asiento_de_saldo a on a.id = i.saldante_id and a.empresa_id = i.empresa_id
          where a.empresa_id = $1 and a.clase = 'SENA'`,
        [mundo.empresa],
      )
    )[0]?.v;

  /** Una seña de $500 aplicada a una factura a cuenta de $3.000 del cliente sembrado. */
  async function sembrarSenaAplicada(): Promise<void> {
    const [fila] = await consulta<{ persona_id: string }>(
      "select persona_id from membresia where empresa_id = $1 limit 1",
      [mundo.empresa],
    );
    const entorno = crearEntornoDePrueba(mundo.mundo.propia.base, 2, (tx: TxDePrueba) => ({
      ...tx,
      ...armarTxDeSaldos(tx.db),
    }));
    try {
      const ctx = {
        ...comoEmpresa(
          empresaId(mundo.empresa),
          personaId(fila?.persona_id as string),
          mundo.mundo.marcaA,
        ),
        ahora: ahoraDeLaCorrida(),
      };
      const ars = (monto: string) => importeDesdeTexto(ARS, monto);
      const sembrada = await entorno.ejecutar({ contexto: ctx }, async (tx) => {
        const saldos = tx as unknown as Parameters<typeof registrarAsientoEnTx>[0];
        const asentar = async (
          clase: string,
          monto: string,
          origen: Readonly<{ tipo: string; id: string; orden: number }>,
        ) =>
          valorDe(
            await registrarAsientoEnTx(saldos, ctx, {
              parteId: sembrado.clienteId,
              sentido: "A_COBRAR",
              clase,
              importe: ars(monto),
              origen,
              ...(clase === CLASE_DEL_CARGO_DE_FACTURA ? { venceEl: hoyDeNegocio() } : {}),
              clave: randomUUID(),
              hechoEn: ctx.ahora,
              distribucion: [{ centroDeCosto: sembrado.sucursal, importe: ars(monto) }],
            }),
          ).asientoId;
        const cargo = await asentar(CLASE_DEL_CARGO_DE_FACTURA, "3000.00", {
          tipo: ORIGEN_DEL_CARGO_DE_FACTURA,
          id: randomUUID(),
          orden: 1,
        });
        const sena = await asentar(CLASE_DE_LA_SENA, "-500.00", {
          tipo: "recorrido.sena",
          id: randomUUID(),
          orden: 1,
        });
        valorDe(
          await imputarEnTx(saldos, ctx, {
            saldanteId: sena,
            repartos: [{ saldadoId: cargo, importe: ars("500.00") }],
            clave: randomUUID(),
          }),
        );
        return { ok: true as const, valor: null };
      });
      expect(sembrada.ok).toBe(true);
    } finally {
      await entorno.cerrar();
    }
  }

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
    sembrado = await sembrarTicketsACuenta(mundo, { precio: "1000.00", cantidad: 1 });
    await sembrarSenaAplicada();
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

  it("motivo que no vale, deshacer con doble clic (una sola vez) y la segunda pestaña se entera", async () => {
    const c = sembrado.clienteId;
    await pagina.goto(`${mundo.url}${rutaDeLaFichaDeCuenta(c)}`);
    await pagina.waitForLoadState("networkidle");
    await pagina.getByRole("link", { name: "Aplicar saldo a favor", exact: true }).click();
    await pagina.waitForURL(`**${RUTA_DE_LA_CUENTA_CORRIENTE}/${c}/saldo-a-favor`);
    await pagina.waitForLoadState("networkidle");
    await pagina.getByText(/^Seña · \d{2}\/\d{2}\/\d{4}$/).waitFor();
    expect(await violacionesGravesDeAxe(pagina)).toEqual([]);

    const segunda = await contexto.newPage();
    await segunda.goto(`${mundo.url}${RUTA_DE_LA_CUENTA_CORRIENTE}/${c}/saldo-a-favor`);
    await segunda.waitForLoadState("networkidle");
    await segunda.getByRole("button", { name: "Deshacer", exact: true }).click();
    await segunda.getByRole("dialog").getByRole("textbox").fill("La seña era de otra reserva");

    await pagina.setViewportSize({ width: 390, height: 844 });
    await pagina.getByRole("button", { name: "Deshacer", exact: true }).click();
    const ventana = pagina.getByRole("dialog");
    await ventana.getByText(/\$ 500,00$/).waitFor();
    await ventana.getByRole("textbox").fill("123");
    await ventana.getByRole("button", { name: "Deshacer", exact: true }).click();
    await ventana.getByText("El motivo tiene que decir por qué, con palabras.").waitFor();
    expect(await ventana.getByRole("textbox").inputValue()).toBe("123");
    expect(await imputadoDeLaSena()).toBe("500.00");

    await ventana.getByRole("textbox").fill("La seña era de otra reserva");
    await ventana.getByRole("button", { name: "Deshacer", exact: true }).dblclick();
    await expect.poll(imputadoDeLaSena).toBe("0.00");
    await pagina.getByText(/^Seña · \d{2}\/\d{2}\/\d{4}$/).waitFor({ state: "detached" });

    // La segunda pestaña, que tenía la ventana abierta: el aviso queda arriba aunque el renglón ya no esté.
    await segunda
      .getByRole("dialog")
      .getByRole("button", { name: "Deshacer", exact: true })
      .click();
    await segunda
      .getByText("Otra persona ya cambió esta seña. Revisá cómo quedó.")
      .first()
      .waitFor();
    await segunda
      .getByText(/^Seña · \d{2}\/\d{2}\/\d{4}$/)
      .first()
      .waitFor({ state: "hidden" });
    await segunda.close();

    const deshechas = await consulta<{ n: string }>(
      "select count(*)::text as n from auditoria_empresa where empresa_id = $1 and accion = 'SENA_APLICADA_DESHECHA'",
      [mundo.empresa],
    );
    expect(deshechas).toEqual([{ n: "1" }]);
    expect(vigilante.tomar()).toEqual([]);
  });
});
