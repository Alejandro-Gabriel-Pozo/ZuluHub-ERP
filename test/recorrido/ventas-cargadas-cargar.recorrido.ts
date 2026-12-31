import { chromium, type Browser, type BrowserContext, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import { cuitUnico } from "../integracion/unicos";
import { confirmarDatosFiscales } from "../integracion/venta-sin-emision-casos-apoyo";
import { HOST_DEL_RECORRIDO, armarMundoDelRecorrido, type MundoDelRecorrido } from "./apoyo/mundo";
import { vigilar, violacionesGravesDeAxe, type Vigilante } from "./apoyo/vigilante";
import { abrirAreaDelMenu } from "./apoyo/menu";

/**
 * «CARGAR COMPROBANTE» (CVC-3c-2) de punta a punta en la app REAL con un navegador real y un Postgres real. El GERENTE llega por el MENÚ de Ventas a la lista, toca «Cargar comprobante» y, sin puntos de venta externos,
 * ve por qué no puede cargar; con un punto y un concepto carga una factura A (tocar «Guardar» dos veces seguidas deja UN comprobante y UNA auditoría), ve «Comprobante guardado» y «Cargar otro» abre el formulario con el
 * número siguiente sugerido; repetir el mismo número dice «Ese número ya está cargado en este punto de venta. Revisá el número de tu papel.» y deja uno solo.
 */
const base = inject("baseDePruebas");
/** Un CUIT válido: la letra A exige el del receptor. */
const CUIT_DEL_RECEPTOR = cuitUnico();

describe.skipIf(base === null)("recorrido de «Cargar comprobante»", () => {
  let mundo: MundoDelRecorrido;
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
  const comprobantes = () =>
    contar("select count(*)::text as n from comprobante_de_venta_cargado where empresa_id = $1", [
      mundo.empresa,
    ]);
  const auditorias = () =>
    contar(
      "select count(*)::text as n from auditoria_empresa where empresa_id = $1 and accion = 'COMPROBANTE_DE_VENTA_CARGADO_CREADO'",
      [mundo.empresa],
    );

  beforeAll(async () => {
    if (base === null) return;
    mundo = await armarMundoDelRecorrido(base, {
      modulosAdicionales: ["clientes", "venta_sin_emision"],
      activarModulosEnDesarrollo: true,
    });
    const c = dueno();
    const { persona_id: persona } = (
      await c.query<{ persona_id: string }>(
        "select persona_id from membresia where empresa_id = $1 limit 1",
        [mundo.empresa],
      )
    ).rows[0] as { persona_id: string };
    const { id: emisor } = (
      await c.query<{ id: string }>(
        "select id from emisor where empresa_id = $1 and es_principal",
        [mundo.empresa],
      )
    ).rows[0] as { id: string };
    // La empresa del recorrido nace sin datos fiscales: sin la condición del emisor no hay letra que ofrecer (falla cerrado).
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

  it("el gerente llega desde el menú de Ventas, toca «Cargar comprobante» y, sin puntos de venta externos, ve por qué no puede cargar", async () => {
    await ir("/ventas/tickets-del-dia");
    await abrirAreaDelMenu(pagina, "Ventas");
    await pagina
      .getByRole("navigation", { name: "Navegación principal" })
      .getByRole("link", { name: "Comprobantes de venta cargados", exact: true })
      .click();
    await pagina.waitForURL("**/ventas-cargadas");
    await pagina.getByRole("link", { name: "Cargar comprobante" }).click();
    await pagina.waitForURL("**/ventas-cargadas/cargar");
    await pagina.getByText("Todavía no hay puntos de venta externos en esta sucursal.").waitFor();
    expect(await pagina.getByRole("button", { name: "Guardar" }).count()).toBe(0);
    await sinViolacionesDeAxe();
  });

  it("con un punto y un concepto: carga una factura A; el doble clic deja UN comprobante y UNA auditoría; «Cargar otro» sugiere el número siguiente y repetir el número lo rechaza con su texto", async () => {
    await ir("/ventas-cargadas/puntos-de-venta");
    await pagina.getByLabel("Número del punto de venta externo").fill("7");
    await pagina.getByLabel("Sucursal", { exact: true }).selectOption({ index: 1 });
    await pagina.getByRole("button", { name: "Guardar" }).click();
    await pagina.getByText("00007", { exact: true }).waitFor();
    await ir("/ventas-cargadas/conceptos");
    await pagina.getByLabel("Nuevo concepto").fill("Alojamiento");
    await pagina.getByRole("button", { name: "Guardar" }).click();
    await pagina.getByText("Alojamiento", { exact: true }).waitFor();

    await ir("/ventas-cargadas/cargar");
    await pagina.getByLabel("Número", { exact: true }).fill("434");
    await pagina.getByLabel("Importe", { exact: true }).fill("100000");
    await pagina.getByLabel("Medio de pago").selectOption("PENDIENTE");
    await pagina.getByLabel("Número de documento").fill(CUIT_DEL_RECEPTOR);
    await pagina.getByText("Total: $ 121.000,00").waitFor();
    await sinViolacionesDeAxe();
    await pagina.getByRole("button", { name: "Guardar" }).dblclick();
    await pagina.getByText("Comprobante guardado").waitFor();
    expect(await comprobantes()).toBe(1);
    expect(await auditorias()).toBe(1);

    await pagina.getByRole("link", { name: "Cargar otro" }).click();
    await pagina.waitForURL("**/ventas-cargadas/cargar");
    await pagina.getByLabel("Número", { exact: true }).waitFor();
    expect(await pagina.getByLabel("Número", { exact: true }).inputValue()).toBe("435");
    await pagina.getByLabel("Número", { exact: true }).fill("434");
    await pagina.getByLabel("Importe", { exact: true }).fill("100000");
    await pagina.getByLabel("Medio de pago").selectOption("PENDIENTE");
    await pagina.getByLabel("Número de documento").fill(CUIT_DEL_RECEPTOR);
    await pagina.getByRole("button", { name: "Guardar" }).click();
    await pagina
      .getByText("Ese número ya está cargado en este punto de venta. Revisá el número de tu papel.")
      .waitFor();
    expect(await comprobantes()).toBe(1);
    expect(await auditorias()).toBe(1);
    expect(vigilante.tomar()).toEqual([]);
  });

  it("una nota de crédito: busca la factura por su número, la elige, ve cuánto se puede acreditar, hereda su letra y se guarda sobre ella (UNA nota aunque se toque dos veces)", async () => {
    await ir("/ventas-cargadas/cargar");
    await pagina.getByRole("radio", { name: "Nota de crédito" }).check();
    await pagina.getByLabel("Factura que corrige").fill("434");
    const factura = pagina.getByRole("radio", { name: /Factura A 00007-00000434/ });
    await factura.waitFor();
    await factura.check();
    await pagina.getByText("Se puede acreditar todavía: $ 121.000,00").waitFor();
    expect(await pagina.getByLabel("Letra").inputValue()).toBe("A");
    await pagina.getByLabel("Número", { exact: true }).fill("1");
    await pagina.getByLabel("Importe", { exact: true }).fill("50000");
    await pagina.getByLabel("Medio de pago").selectOption("PENDIENTE");
    await pagina.getByLabel("Número de documento").fill(CUIT_DEL_RECEPTOR);
    await pagina.getByText("Total: $ 60.500,00").waitFor();
    await sinViolacionesDeAxe();
    await pagina.getByRole("button", { name: "Guardar" }).dblclick();
    await pagina.getByText("Comprobante guardado").waitFor();
    expect(await comprobantes()).toBe(2);
    expect(
      await contar(
        "select count(*)::text as n from comprobante_de_venta_cargado where empresa_id = $1 and tipo = 'NOTA_CREDITO_A' and factura_asociada_id is not null",
        [mundo.empresa],
      ),
    ).toBe(1);
    expect(await auditorias()).toBe(2);
    expect(vigilante.tomar()).toEqual([]);
  });

  it("anular: la factura con una nota vigente no se anula (dice por qué y no ofrece «Anular»); anulada la nota, sí; tocar «Anular» dos veces deja UNA anulación", async () => {
    const idDe = async (tipo: string) =>
      (
        await dueno().query<{ id: string }>(
          "select id from comprobante_de_venta_cargado where empresa_id = $1 and tipo = $2 and estado <> 'ANULADO' order by registrado_en limit 1",
          [mundo.empresa, tipo],
        )
      ).rows[0]?.id as string;
    const anulaciones = () =>
      contar(
        "select count(*)::text as n from auditoria_empresa where empresa_id = $1 and accion = 'COMPROBANTE_DE_VENTA_CARGADO_ANULADO'",
        [mundo.empresa],
      );
    const factura = await idDe("FACTURA_A");
    const nota = await idDe("NOTA_CREDITO_A");
    await ir(`/ventas-cargadas/${factura}`);
    await pagina.getByRole("link", { name: "Anular" }).click();
    await pagina.waitForURL(`**/ventas-cargadas/${factura}/anular`);
    await pagina.getByText("No se puede anular: tiene notas vigentes.").waitFor();
    await pagina.getByText("Primero se anula la nota.").waitFor();
    expect(await pagina.getByRole("button", { name: "Anular" }).count()).toBe(0);
    await sinViolacionesDeAxe();
    await ir(`/ventas-cargadas/${nota}/anular`);
    expect(await pagina.getByRole("button", { name: "Anular" }).isDisabled()).toBe(true);
    await pagina.getByLabel("Motivo").fill("Error de carga");
    await sinViolacionesDeAxe();
    await pagina.getByRole("button", { name: "Anular" }).dblclick();
    await pagina.waitForURL(`**/ventas-cargadas/${nota}`);
    await pagina.getByText("Anulado").first().waitFor();
    expect(await anulaciones()).toBe(1);
    await ir(`/ventas-cargadas/${factura}/anular`);
    await pagina.getByLabel("Motivo").fill("Error de carga");
    await pagina.getByRole("button", { name: "Anular" }).click();
    await pagina.waitForURL(`**/ventas-cargadas/${factura}`);
    expect(await anulaciones()).toBe(2);
    expect(await pagina.getByRole("link", { name: "Anular" }).count()).toBe(0);
    expect(vigilante.tomar()).toEqual([]);
  });

  it("corregir: el gerente abre «Corregir» desde el detalle de una factura, la ve precargada, cambia el importe con su motivo y tocar «Guardar» dos veces deja UNA corrección (la anterior anulada y reemplazada)", async () => {
    await ir("/ventas-cargadas/cargar");
    await pagina.getByLabel("Número", { exact: true }).fill("436");
    await pagina.getByLabel("Importe", { exact: true }).fill("100000");
    await pagina.getByLabel("Medio de pago").selectOption("PENDIENTE");
    await pagina.getByLabel("Número de documento").fill(CUIT_DEL_RECEPTOR);
    await pagina.getByRole("button", { name: "Guardar" }).click();
    await pagina.getByText("Comprobante guardado").waitFor();
    const original = (
      await dueno().query<{ id: string }>(
        "select id from comprobante_de_venta_cargado where empresa_id = $1 and tipo = 'FACTURA_A' and numero = 436",
        [mundo.empresa],
      )
    ).rows[0]?.id as string;
    const reemplazos = () =>
      contar(
        "select count(*)::text as n from comprobante_de_venta_cargado where empresa_id = $1 and reemplaza_a is not null",
        [mundo.empresa],
      );
    const antes = await comprobantes();

    await ir(`/ventas-cargadas/${original}`);
    expect(await pagina.getByRole("link", { name: "Corregir" }).getAttribute("href")).toBe(
      `/ventas-cargadas/${original}/corregir`,
    );
    await ir(`/ventas-cargadas/${original}/corregir`);
    expect(await pagina.getByLabel("Número", { exact: true }).inputValue()).toBe("436");
    expect(await pagina.getByLabel("Importe", { exact: true }).inputValue()).toBe("100.000,00");
    expect(await pagina.getByRole("button", { name: "Guardar" }).isDisabled()).toBe(true);
    await pagina
      .getByText(
        "Queda registrado quién, cuándo y por qué. El número anterior queda anulado y libre.",
      )
      .waitFor();
    await pagina.getByLabel("Motivo").fill("Importe mal cargado");
    await pagina.getByLabel("Importe", { exact: true }).fill("200000");
    await pagina.getByText("Total: $ 242.000,00").waitFor();
    await sinViolacionesDeAxe();
    await pagina.getByRole("button", { name: "Guardar" }).dblclick();
    await pagina.waitForURL((url) => !url.pathname.endsWith(`/${original}/corregir`));
    await pagina.waitForLoadState("networkidle");
    expect(await comprobantes()).toBe(antes + 1);
    expect(await reemplazos()).toBe(1);
    expect(
      await contar(
        "select count(*)::text as n from comprobante_de_venta_cargado where id = $1 and estado = 'ANULADO'",
        [original],
      ),
    ).toBe(1);
    await ir(`/ventas-cargadas/${original}`);
    expect(await pagina.getByRole("link", { name: "Corregir" }).count()).toBe(0);
    expect(vigilante.tomar()).toEqual([]);
  });

  it("con «Pendiente de cobro» se elige el cliente con cuenta habilitada y queda registrado en la factura", async () => {
    const c = dueno();
    const { persona_id: persona } = (
      await c.query<{ persona_id: string }>(
        "select persona_id from membresia where empresa_id = $1 limit 1",
        [mundo.empresa],
      )
    ).rows[0] as { persona_id: string };
    const { id: clienteId } = (
      await c.query<{ id: string }>(
        `insert into parte (empresa_id, idempotencia_alta, naturaleza, nombre, documento_tipo, documento_numero, creado_por)
         values ($1, gen_random_uuid(), 'JURIDICA', 'Organismo Inventado', 'CUIT', $2, $3) returning id`,
        [mundo.empresa, cuitUnico(), persona],
      )
    ).rows[0] as { id: string };
    await c.query("insert into parte_rol (empresa_id, parte_id, rol) values ($1, $2, 'CUSTOMER')", [
      mundo.empresa,
      clienteId,
    ]);
    await c.query(
      `insert into cuenta_del_cliente (empresa_id, parte_id, plazo_dias, limite, estado, clave_idempotencia, huella, habilitada_por)
       values ($1, $2, 30, '100000.00', 'HABILITADA', gen_random_uuid()::text, $3, $4)`,
      [mundo.empresa, clienteId, "a".repeat(64), persona],
    );
    await ir("/ventas-cargadas/cargar");
    await pagina.getByLabel("Número", { exact: true }).fill("500");
    await pagina.getByLabel("Importe", { exact: true }).fill("100000");
    await pagina.getByLabel("Medio de pago").selectOption("PENDIENTE");
    await pagina.getByLabel("Cliente", { exact: true }).fill("Inventado");
    const opcion = pagina.getByRole("radio", { name: /Organismo Inventado/ });
    await opcion.waitFor();
    await opcion.check();
    await pagina.getByLabel("Número de documento").fill(CUIT_DEL_RECEPTOR);
    await pagina.getByText("Total: $ 121.000,00").waitFor();
    await sinViolacionesDeAxe();
    await pagina.getByRole("button", { name: "Guardar" }).dblclick();
    await pagina.getByText("Comprobante guardado").waitFor();
    expect(
      await contar(
        "select count(*)::text as n from comprobante_de_venta_cargado where empresa_id = $1 and numero = 500 and cliente_id = $2",
        [mundo.empresa, clienteId],
      ),
    ).toBe(1);
    expect(vigilante.tomar()).toEqual([]);
  });
});
