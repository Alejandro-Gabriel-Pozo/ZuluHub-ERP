import { chromium, type Browser, type BrowserContext, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import { asignarPlan, crearPlanPublicado } from "../integracion/marcas-apoyo";
import { cuitUnico } from "../integracion/unicos";
import { confirmarDatosFiscales } from "../integracion/venta-sin-emision-casos-apoyo";
import { HOST_DEL_RECORRIDO, armarMundoDelRecorrido, type MundoDelRecorrido } from "./apoyo/mundo";
import { sembrarTicketCobrado, type TicketSembrado } from "./apoyo/ticket-cobrado";
import { vigilar, violacionesGravesDeAxe, type Vigilante } from "./apoyo/vigilante";

/**
 * EL SELECTOR DE COBROS (CVC-3) de punta a punta en la app REAL: un ticket cobrado de verdad; el GERENTE carga la factura que hizo afuera, elige ese cobro buscándolo por su número y guarda (tocar dos veces
 * deja UN comprobante y UN vínculo); otra factura no lo puede tomar; corrigiendo la primera lo suelta; desde el detalle de la segunda lo vincula (UN vínculo aunque toque dos veces) y lo desvincula con motivo.
 */
const base = inject("baseDePruebas");
const CUIT_DEL_RECEPTOR = cuitUnico();

describe.skipIf(base === null)("recorrido del selector de cobros", () => {
  let mundo: MundoDelRecorrido;
  let ticket: TicketSembrado;
  let navegador: Browser;
  let contexto: BrowserContext;
  let pagina: Page;
  let vigilante: Vigilante;

  const dueno = () => mundo.mundo.dueno;
  const ir = async (ruta: string) => {
    await pagina.goto(`${mundo.url}${ruta}`);
    await pagina.waitForLoadState("networkidle");
  };
  const sinViolacionesDeAxe = async () => expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
  const contar = async (sql: string, parametros: unknown[]) =>
    Number((await dueno().query<{ n: string }>(sql, parametros)).rows[0]?.n);
  const vinculos = (vigente: boolean) =>
    contar(
      "select count(*)::text as n from vinculo_de_cobro_de_venta_cargada where empresa_id = $1 and vigente = $2",
      [mundo.empresa, vigente],
    );
  const idDeLaFactura = async (numero: number) =>
    (
      await dueno().query<{ id: string }>(
        "select id from comprobante_de_venta_cargado where empresa_id = $1 and numero = $2 and estado <> 'ANULADO'",
        [mundo.empresa, numero],
      )
    ).rows[0]?.id as string;
  const completarLaFactura = async (numero: string) => {
    await ir("/ventas-cargadas/cargar");
    await pagina.getByLabel("Número", { exact: true }).fill(numero);
    await pagina.getByLabel("Importe", { exact: true }).fill("100000");
    await pagina.getByLabel("Número de documento").fill(CUIT_DEL_RECEPTOR);
  };
  const marcarElTicket = async () => {
    await pagina.getByLabel("Buscar por número o importe").fill(ticket.numero);
    await pagina.getByRole("checkbox", { name: new RegExp(`Ticket ${ticket.numero} ·`) }).check();
  };

  beforeAll(async () => {
    if (base === null) return;
    mundo = await armarMundoDelRecorrido(base, {
      modulosAdicionales: ["clientes", "venta_sin_emision"],
      activarModulosEnDesarrollo: true,
    });
    ticket = await sembrarTicketCobrado(mundo, { precio: "121000.00" });
    const c = dueno();
    const fila = async <T extends object>(texto: string) =>
      (await c.query<T>(texto, [mundo.empresa])).rows[0] as T;
    const { persona_id: persona } = await fila<{ persona_id: string }>(
      "select persona_id from membresia where empresa_id = $1 limit 1",
    );
    const { id: emisor } = await fila<{ id: string }>(
      "select id from emisor where empresa_id = $1 and es_principal",
    );
    // La siembra del ticket asignó su plan: la empresa vuelve a tener además los comprobantes cargados.
    const { tenant_id: tenant } = await fila<{ tenant_id: string }>(
      "select tenant_id from empresa where id = $1",
    );
    const { version } = await crearPlanPublicado(c, {
      modulos: [
        "facturacion",
        "catalogo",
        "caja",
        "cierre",
        "ventas",
        "clientes",
        "venta_sin_emision",
      ],
    });
    await asignarPlan(c, tenant, version);
    await confirmarDatosFiscales(
      c,
      mundo.empresa,
      emisor,
      persona,
      1,
      "RESPONSABLE_INSCRIPTO",
      "2020-01-01T03:00:00Z",
    );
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

  it("carga la factura eligiendo el cobro del ticket: sale de él el medio y «Guardar» dos veces deja un comprobante y un vínculo", async () => {
    await ir("/ventas-cargadas/puntos-de-venta");
    await pagina.getByLabel("Número del punto de venta externo").fill("7");
    await pagina.getByLabel("Sucursal", { exact: true }).selectOption({ index: 1 });
    await pagina.getByRole("button", { name: "Guardar" }).click();
    await pagina.getByText("00007", { exact: true }).waitFor();
    await ir("/ventas-cargadas/conceptos");
    await pagina.getByLabel("Nuevo concepto").fill("Alojamiento");
    await pagina.getByRole("button", { name: "Guardar" }).click();
    await pagina.getByText("Alojamiento", { exact: true }).waitFor();

    await completarLaFactura("1");
    await pagina.getByRole("button", { name: "Elegir cobros" }).click();
    await marcarElTicket();
    await sinViolacionesDeAxe();
    await pagina.getByRole("button", { name: "Vincular" }).click();
    await pagina.getByText("Sale de los cobros vinculados.").waitFor();
    await sinViolacionesDeAxe();
    await pagina.getByRole("button", { name: "Guardar" }).dblclick();
    await pagina.getByText("Comprobante guardado").waitFor();
    expect(await vinculos(true)).toBe(1);
    expect(
      await contar(
        "select count(*)::text as n from comprobante_de_venta_cargado where empresa_id = $1",
        [mundo.empresa],
      ),
    ).toBe(1);

    await ir(`/ventas-cargadas/${await idDeLaFactura(1)}`);
    await pagina.getByText("Cobros vinculados").waitFor();
    await pagina.getByText("Para cambiar el único cobro, corregí la factura.").waitFor();
    expect(await pagina.getByRole("button", { name: "Desvincular" }).count()).toBe(0);
    await sinViolacionesDeAxe();
    expect(vigilante.tomar()).toEqual([]);
  });

  it("otra factura no puede tomar el mismo cobro; corrigiendo la primera se suelta y la segunda lo vincula y lo desvincula desde su detalle", async () => {
    await completarLaFactura("2");
    await pagina.getByLabel("Medio de pago").selectOption("PENDIENTE");
    await pagina.getByRole("button", { name: "Guardar" }).click();
    await pagina.getByText("Comprobante guardado").waitFor();
    const segunda = await idDeLaFactura(2);
    await ir("/ventas-cargadas");
    await pagina.getByText("Sin cobro vinculado").waitFor();

    await ir(`/ventas-cargadas/${segunda}`);
    await pagina.getByRole("button", { name: "Elegir cobros" }).click();
    await pagina.getByText("Ya está en la factura 00007-00000001").waitFor();
    expect(await pagina.getByRole("checkbox").first().isDisabled()).toBe(true);

    await ir(`/ventas-cargadas/${await idDeLaFactura(1)}/corregir`);
    await pagina.getByRole("button", { name: "Quitar" }).first().click();
    await pagina.getByLabel("Medio de pago").selectOption("PENDIENTE");
    await pagina.getByLabel("Motivo").fill("El cobro era de otra factura");
    await pagina.getByRole("button", { name: "Guardar" }).dblclick();
    await pagina.waitForURL((url) => !url.pathname.endsWith("/corregir"));
    await pagina.waitForLoadState("networkidle");
    expect(await vinculos(true)).toBe(0);

    await ir(`/ventas-cargadas/${segunda}`);
    await pagina.getByRole("button", { name: "Elegir cobros" }).click();
    await marcarElTicket();
    await pagina.getByRole("button", { name: "Vincular" }).dblclick();
    await pagina.getByText("Suma de cobros: $ 121.000,00").waitFor();
    expect(await vinculos(true)).toBe(1);

    // La segunda nació «Pendiente de cobro»: su medio no depende del cobro y se puede desvincular.
    await pagina.getByRole("button", { name: "Desvincular" }).click();
    const confirmar = pagina.getByRole("button", { name: "Desvincular" });
    expect(await confirmar.isDisabled()).toBe(true);
    await pagina.getByLabel("Motivo").fill("Ticket mal elegido");
    await sinViolacionesDeAxe();
    await confirmar.dblclick();
    await pagina.getByText("Sin cobro vinculado").waitFor();
    expect(await vinculos(true)).toBe(0);
    expect(
      await contar(
        "select count(*)::text as n from auditoria_empresa where empresa_id = $1 and accion = 'COBRO_DESVINCULADO_DE_COMPROBANTE_DE_VENTA_CARGADO'",
        [mundo.empresa],
      ),
    ).toBe(1);
    expect(vigilante.tomar()).toEqual([]);
  });
});
