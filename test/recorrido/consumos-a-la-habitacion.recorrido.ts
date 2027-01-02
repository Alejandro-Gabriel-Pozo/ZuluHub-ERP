import { randomUUID } from "node:crypto";
import { chromium, type Browser, type BrowserContext, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import { empresaId, personaId } from "../../src/primitivas/identificadores/marca";
import { sumarDiasCiviles } from "../../src/primitivas/tiempo/fecha-civil";
import { precioDeBase, productoDeBase } from "../integracion/catalogo-apoyo";
import { comoEmpresa } from "../integracion/entorno";
import { hoyDeNegocio } from "../integracion/reloj-de-la-corrida";
import { armarCasosDeReservas, crearEntornoDeReservas } from "../integracion/reservas-apoyo";
import { HOST_DEL_RECORRIDO, armarMundoDelRecorrido, type MundoDelRecorrido } from "./apoyo/mundo";
import { abrirElServicioDelSalon } from "./apoyo/servicio-abierto";
import { fijarElCorteDelRecorrido } from "./apoyo/corte-de-jornada";
import { abrirAreaDelMenu } from "./apoyo/menu";
import { prepararLaFacturacion } from "./apoyo/preparar-la-facturacion";
import { vigilar, violacionesGravesDeAxe, type Vigilante } from "./apoyo/vigilante";

/**
 * Consumos a la habitación (DEC-RES-101 a 112) en la app REAL construida, con navegador y base reales: con un huésped en la casa, la mesa se carga a su habitación desde el cobro (habitación y titular a la
 * vista; DOBLE TOQUE: un ticket y un cargo), sin abrir la caja; el ticket impreso lleva la firma; y en la ficha de la reserva el «sí o no» se apaga y la habitación pasa a mostrarse sin poder cargar. Lo que
 * las de componentes no ven: las páginas en el servidor (permisos, módulo, sucursal), las acciones de servidor y la CSP. Al final, desde el menú hasta la cuenta, se emite la factura de la estadía
 * (la noche y el consumo) con DOBLE TOQUE y queda UNA sola, autorizada por la ARCA simulada.
 */
const base = inject("baseDePruebas");
const CELULAR = { width: 390, height: 844 } as const;

describe.skipIf(base === null)("recorrido de cargar consumos a la habitación", () => {
  let mundo: MundoDelRecorrido;
  let navegador: Browser;
  let contexto: BrowserContext;
  let pagina: Page;
  let vigilante: Vigilante;
  let reservaId: string;

  const contar = async (sql: string) =>
    Number((await mundo.mundo.dueno.query<{ n: string }>(sql, [mundo.empresa])).rows[0]?.n);

  /** Un huésped con ficha, en la casa desde hoy, sembrado con los casos de uso. */
  const sembrarHuesped = async (): Promise<string> => {
    const { dueno, propia } = mundo.mundo;
    const una = async (sql: string) =>
      (await dueno.query<{ v: string }>(sql, [mundo.empresa])).rows[0]?.v as string;
    const sucursal = await una(
      "select id as v from sucursal where empresa_id = $1 order by creado_en limit 1",
    );
    const persona = await una(
      "select persona_id as v from membresia where empresa_id = $1 and rol = 'GERENTE' limit 1",
    );
    const parte = randomUUID();
    await dueno.query(
      `insert into parte (id, empresa_id, idempotencia_alta, naturaleza, nombre, creado_por, documento_tipo, documento_numero)
       values ($1, $2, gen_random_uuid(), 'HUMANA', 'Gómez, Luz', $3, 'DNI', '30123456')`,
      [parte, mundo.empresa, persona],
    );
    await dueno.query(
      "insert into parte_rol (empresa_id, parte_id, rol, activo) values ($1, $2, 'CUSTOMER', true)",
      [mundo.empresa, parte],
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
      const tipoId = valor(
        await casos.crearTipoDeHabitacion(ctx, {
          id: randomUUID(),
          sucursalId: sucursal,
          nombre: "Doble",
          encuadre: "HOSPEDAJE",
          capacidad: {
            maximoAdultos: 2,
            maximoMenores: 0,
            plazas: 2,
            plazasEnCamaCompartida: 0,
            maximoCamasExtra: 0,
            maximoCunas: 0,
          },
        }),
      ).tipo.id;
      const habitacionId = valor(
        await casos.crearHabitacion(ctx, {
          id: randomUUID(),
          sucursalId: sucursal,
          nombre: "101",
          tipoId,
        }),
      ).habitacion.id;
      const estadiaId = randomUUID();
      const { reserva } = valor(
        await casos.crearReserva(ctx, {
          id: randomUUID(),
          habitaciones: [
            {
              id: estadiaId,
              habitacionId,
              entrada: hoyDeNegocio(),
              salida: valor(sumarDiasCiviles(hoyDeNegocio(), 2)),
              titular: "Gómez, Luz",
              adultos: 2,
              menores: 0,
              precio: {
                id: randomUUID(),
                productoId: await una(
                  "select id as v from producto where empresa_id = $1 and se_vende and clase_de_uso = 'VENDIBLE' order by nombre limit 1",
                ),
                total: "2000",
              },
            },
          ],
        }),
      );
      valor(await casos.vincularEstadiaConCliente(ctx, { estadiaId, parteId: parte }));
      valor(await casos.registrarEntrada(ctx, { estadiaId }));
      return reserva.id;
    } finally {
      await entorno.cerrar();
    }
  };

  /** Una mesa nueva con una medialuna enviada a cocina, parado en su cobro. */
  const mesaEnElCobro = async (numero: number, columna: number) => {
    await pagina.goto(`${mundo.url}/salon/mesas/nueva`);
    await pagina.waitForLoadState("networkidle");
    await pagina.getByLabel("Número", { exact: true }).fill(String(numero));
    await pagina.getByLabel(/^Columna/).fill(String(columna));
    await pagina.getByLabel(/^Fila/).fill("2");
    await pagina.getByLabel(/^Sillas/).fill("4");
    await pagina.getByRole("button", { name: "Guardar" }).click();
    await pagina.waitForURL("**/salon/mesas");
    await pagina.goto(`${mundo.url}/salon`);
    await pagina.getByRole("link", { name: `Mesa ${String(numero)}` }).click();
    await pagina.waitForURL(/\/salon\/cuenta\/[0-9a-f-]{36}$/);
    await pagina.getByLabel("Comensales", { exact: true }).fill("2");
    await pagina.getByRole("button", { name: "Tomar pedido" }).click();
    await pagina.getByText("La mesa no tiene pedido").waitFor();
    await pagina.getByRole("button", { name: /^Medialuna/ }).click();
    await pagina.getByRole("button", { name: /^Agregar( ·|$)/ }).click();
    await pagina.getByRole("heading", { name: "Para enviar" }).waitFor();
    await pagina.getByRole("button", { name: "Enviar a cocina" }).click();
    await pagina.getByText("No hay impresora para la comanda de cocina").waitFor();
    await pagina.reload();
    await pagina.getByRole("heading", { name: "Enviadas" }).waitFor();
    await pagina.getByRole("button", { name: "Cobrar", exact: true }).click();
    await pagina.waitForURL(/\/cobrar$/);
    await pagina.getByRole("heading", { name: "Cobro", level: 2 }).waitFor();
  };

  beforeAll(async () => {
    if (base === null) return;
    mundo = await armarMundoDelRecorrido(base, {
      modulos: [
        "facturacion",
        "catalogo",
        "caja",
        "ventas",
        "comandas",
        "salon",
        "reservas",
        "clientes",
      ],
      perillas: { salon: { tipo: "INTERRUPTOR", encendida: true } },
      activarModulosEnDesarrollo: true,
    });
    const c = mundo.mundo.dueno;
    const medialuna = await productoDeBase(c, mundo.empresa, { nombre: "Medialuna" });
    await precioDeBase(c, {
      empresa: mundo.empresa,
      producto: medialuna,
      precio: "800.00",
      desde: "2026-01-01T00:00:00.000Z",
    });
    reservaId = await sembrarHuesped();
    const ejecutable = process.env["PEDERNAL_NAVEGADOR"];
    navegador = await chromium.launch({
      ...(ejecutable === undefined || ejecutable === "" ? {} : { executablePath: ejecutable }),
      args: ["--no-proxy-server"],
    });
    contexto = await navegador.newContext({ ignoreHTTPSErrors: true, viewport: CELULAR });
    await contexto.addCookies([...mundo.cookies]);
    pagina = await contexto.newPage();
    vigilante = await vigilar(pagina, HOST_DEL_RECORRIDO);
    await abrirElServicioDelSalon(pagina, mundo.url);
  });
  afterAll(async () => {
    await navegador?.close();
    await mundo?.cerrar();
  });

  it("la mesa se carga a la habitación con doble toque: un ticket, un cargo y ninguna cobranza, y el ticket lleva la firma", async () => {
    await mesaEnElCobro(7, 3);
    await pagina.getByRole("button", { name: "Cargar a la habitación" }).click();
    await pagina.getByRole("heading", { name: "Elegí la habitación" }).waitFor();
    await pagina.getByRole("button", { name: /101 · Gómez, Luz/ }).click();
    expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
    await pagina.getByRole("button", { name: "Cargar a la habitación" }).dblclick();
    await pagina.getByText("Cargado a la habitación 101.").waitFor();
    expect(await contar("select count(*)::text as n from ticket where empresa_id = $1")).toBe(1);
    expect(
      await contar("select count(*)::text as n from cargo_de_folio where empresa_id = $1"),
    ).toBe(1);
    expect(
      await contar("select count(*)::text as n from cobranza_de_ticket where empresa_id = $1"),
    ).toBe(0);
    await pagina.getByRole("button", { name: "Imprimir ticket" }).click();
    await pagina.getByText("Firma", { exact: true }).waitFor();
    expect(vigilante.tomar()).toEqual([]);
  });

  it("en la ficha de la reserva el «sí o no» se apaga, y la habitación queda sin poder cargar", async () => {
    await pagina.goto(`${mundo.url}/reservas/reserva?id=${reservaId}`);
    await pagina.waitForLoadState("networkidle");
    const casilla = pagina.getByRole("checkbox", {
      name: "Permite cargar consumos a la habitación",
    });
    expect(await casilla.isChecked()).toBe(true);
    await casilla.click();
    await pagina
      .getByRole("checkbox", { name: "Permite cargar consumos a la habitación", checked: false })
      .waitFor();
    expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
    await mesaEnElCobro(8, 5);
    await pagina.getByRole("button", { name: "Cargar a la habitación" }).click();
    expect(await pagina.getByRole("button", { name: /101 · Gómez, Luz/ }).isDisabled()).toBe(true);
    await pagina
      .getByText(
        "Esta habitación no permite cargar consumos. Cobralo en el momento o avisá a Recepción.",
      )
      .waitFor();
    expect(vigilante.tomar()).toEqual([]);
  });

  it("desde el menú, «Política de cancelación»: se precarga la de fábrica y «Guardar» con doble toque deja UNA versión", async () => {
    await pagina.goto(`${mundo.url}/salon`);
    await pagina.waitForLoadState("networkidle");
    const menu = await abrirAreaDelMenu(pagina, "Ventas");
    await menu.getByRole("link", { name: "Política de cancelación", exact: true }).click();
    await pagina.waitForURL(`${mundo.url}/reservas/politica-de-cancelacion`);
    await pagina.waitForLoadState("networkidle");
    const dias = pagina.getByRole("textbox", { name: "Días antes de la entrada" });
    expect(await dias.first().inputValue()).toBe("2");
    await dias.first().fill("15");
    await pagina
      .getByRole("textbox", { name: "Texto para mostrar" })
      .fill("• Con 3 días, se pierde.");
    expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
    await pagina.getByRole("button", { name: "Guardar" }).dblclick();
    await pagina.getByText("Guardado").waitFor();
    expect(
      await contar("select count(*)::text as n from politica_de_cancelacion where empresa_id = $1"),
    ).toBe(1);
    expect(vigilante.tomar()).toEqual([]);
  });

  it("desde la reserva se ve la cuenta y la noche se pasa con doble toque: un solo cargo", async () => {
    await pagina.goto(`${mundo.url}/reservas/reserva?id=${reservaId}`);
    await pagina.waitForLoadState("networkidle");
    await pagina.getByRole("link", { name: "Ver cuenta" }).click();
    await pagina.getByRole("heading", { name: "Noches sin pasar a la cuenta" }).waitFor();
    const cargos = () =>
      contar(
        "select count(*)::text as n from cargo_de_folio where empresa_id = $1 and origen = 'NOCHE_LIQUIDADA'",
      );
    expect(await cargos()).toBe(0);
    expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
    // «Se puede pasar desde el…» ya está antes del toque (la segunda noche): se espera la respuesta de la acción, no ese texto.
    const paso = pagina.waitForResponse((r) => r.request().method() === "POST");
    await pagina.getByRole("button", { name: "Pasar las noches a la cuenta" }).dblclick();
    await paso;
    await pagina.waitForLoadState("networkidle");
    await expect.poll(cargos).toBe(1);
    await pagina.reload();
    await pagina.getByText("Se puede pasar desde el").waitFor();
    expect(await cargos()).toBe(1);
    expect(vigilante.tomar()).toEqual([]);
  });

  it("desde el menú hasta la cuenta, «Emitir factura»: elegir, ver la vista previa y emitir con doble toque deja UNA factura autorizada con la noche y el consumo", async () => {
    await prepararLaFacturacion(pagina, mundo.url);
    await pagina.goto(`${mundo.url}/salon`);
    await pagina.waitForLoadState("networkidle");
    const menu = await abrirAreaDelMenu(pagina, "Ventas");
    await menu.getByRole("link", { name: "Calendario", exact: true }).click();
    await pagina.waitForURL("**/reservas/calendario");
    await pagina.waitForLoadState("networkidle");
    await pagina
      .getByRole("main")
      .getByRole("region", { name: "Calendario" })
      .getByRole("button", { name: /^Gómez, Luz/ })
      .first()
      .click();
    await pagina
      .getByRole("dialog", { name: "Gómez, Luz" })
      .getByRole("link", { name: "Ver reserva" })
      .click();
    await pagina.getByRole("link", { name: "Ver cuenta" }).click();
    await pagina.getByRole("link", { name: "Emitir factura" }).waitFor();
    // Desde el menú hasta «Pendientes de facturar»: la estadía está en la lista y de su fila se llega a facturarla (o a su cuenta si quedan noches sin pasar).
    await pagina.goto(`${mundo.url}/facturacion/comprobantes`);
    await pagina.waitForLoadState("networkidle");
    await pagina.getByRole("link", { name: "Pendientes de facturar" }).click();
    await pagina.waitForURL(/\/facturacion\/comprobantes\/pendientes$/);
    await pagina.waitForLoadState("networkidle");
    expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
    await pagina.getByRole("link", { name: /Gómez, Luz.*Lista para facturar/ }).click();
    await pagina.waitForURL(/\/reservas\/cuenta\/facturar\?/);
    await pagina.waitForLoadState("networkidle");
    // Una casilla por la noche pasada y otra por el consumo, las dos marcadas de entrada.
    const elegibles = pagina.getByRole("group", { name: "Renglones" }).getByRole("checkbox");
    expect(await elegibles.count()).toBe(2);
    for (const casilla of await elegibles.all()) expect(await casilla.isChecked()).toBe(true);
    await pagina.getByRole("checkbox", { name: "Contado" }).check();
    expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
    await pagina.getByRole("button", { name: "Siguiente" }).click();
    await pagina.getByRole("region", { name: "Revisar" }).waitFor();
    expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
    await pagina.getByRole("button", { name: "Emitir factura" }).dblclick();
    await pagina.waitForURL(/\/facturacion\/comprobantes\/[0-9a-f-]{36}$/);
    expect(await contar("select count(*)::text as n from comprobante where empresa_id = $1")).toBe(
      1,
    );
    expect(
      await contar("select count(*)::text as n from cargo_facturado where empresa_id = $1"),
    ).toBe(2);
    await expect
      .poll(
        () =>
          contar(
            "select count(*)::text as n from comprobante where empresa_id = $1 and estado = 'AUTORIZADO'",
          ),
        { timeout: 30_000 },
      )
      .toBe(1);
    // Con todo facturado, la cuenta ya no ofrece «Emitir factura» y la dirección de facturar vuelve a la cuenta.
    await pagina.goto(`${mundo.url}/reservas/reserva?id=${reservaId}`);
    await pagina.getByRole("link", { name: "Ver cuenta" }).click();
    await pagina.waitForURL(/\/reservas\/cuenta\?estadia=/);
    await pagina.waitForLoadState("networkidle");
    expect(await pagina.getByRole("link", { name: "Emitir factura" }).count()).toBe(0);
    const estadia = new URL(pagina.url()).searchParams.get("estadia") ?? "";
    await pagina.goto(
      `${mundo.url}/reservas/cuenta/facturar?estadia=${estadia}&reserva=${reservaId}`,
    );
    await pagina.waitForURL(/\/reservas\/cuenta\?estadia=/);
    expect(vigilante.tomar()).toEqual([]);
  });

  it("sin caja, Venta rápida igual carga a la habitación con doble toque y con el importe cambiado; «Cobrar» sigue pidiendo la caja", async () => {
    const c = mundo.mundo.dueno;
    // La prueba de la ficha dejó la habitación sin consumos.
    await c.query("update estadia set permite_consumos = true where empresa_id = $1", [
      mundo.empresa,
    ]);
    const cuantos = (tabla: "cargo_de_folio" | "cobranza_de_ticket" | "caja") =>
      contar(`select count(*)::text as n from ${tabla} where empresa_id = $1`);
    expect(await cuantos("caja")).toBe(0);
    const antes = await cuantos("cargo_de_folio");
    const cobranzas = await cuantos("cobranza_de_ticket");
    await pagina.goto(`${mundo.url}/ventas/venta-rapida`);
    await pagina.waitForLoadState("networkidle");
    await pagina.getByRole("button", { name: /^Medialuna/ }).click();
    await pagina.getByRole("button", { name: "Cobrar", exact: true }).click();
    // En la vista de cobro no se puede cobrar (se dice por qué) y sí cargar.
    await pagina.getByText("Todavía no hay una caja en esta sucursal.").waitFor();
    expect(await pagina.getByRole("button", { name: /^Cobrar/ }).isDisabled()).toBe(true);
    expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
    await pagina.getByRole("button", { name: "Cargar a la habitación" }).click();
    await pagina.getByRole("button", { name: /101 · Gómez, Luz/ }).click();
    // El importe cambiado (DEC-VEN-196): con letra grande en 360 px entra y no tiene faltas de accesibilidad.
    await pagina.getByRole("textbox", { name: /^Medialuna/ }).fill("650,50");
    await pagina.getByText("$ 650,50", { exact: true }).waitFor();
    await pagina.setViewportSize({ width: 360, height: 740 });
    await pagina.evaluate(`document.documentElement.style.fontSize = "28px"`);
    expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
    // También a 320: con otra tipografía (la del CI es más ancha) el título no entraba al lado de «Volver».
    for (const width of [320, 360]) {
      await pagina.setViewportSize({ width, height: 740 });
      expect(await pagina.evaluate("document.documentElement.scrollWidth")).toBeLessThanOrEqual(
        width,
      );
    }
    await pagina.getByRole("textbox", { name: /^Medialuna/ }).scrollIntoViewIfNeeded();
    if (process.env["CAPTURA_DEL_IMPORTE"]) {
      await pagina.screenshot({ path: process.env["CAPTURA_DEL_IMPORTE"] });
    }
    await pagina.evaluate(`document.documentElement.style.fontSize = ""`);
    await pagina.setViewportSize(CELULAR);
    await pagina.getByRole("button", { name: "Cargar a la habitación" }).dblclick();
    await pagina.getByText("Cargado a la habitación 101.").waitFor();
    expect(await cuantos("cargo_de_folio")).toBe(antes + 1);
    expect(await cuantos("cobranza_de_ticket")).toBe(cobranzas);
    expect(
      await contar(
        "select count(*)::text as n from cargo_de_folio f join ticket t on t.empresa_id = f.empresa_id and t.id = f.ticket_id where f.empresa_id = $1 and t.total = 650.50",
      ),
    ).toBe(1);
    expect(
      await contar(
        "select count(*)::text as n from auditoria_empresa where empresa_id = $1 and accion = 'IMPORTE_CAMBIADO_AL_CARGAR'",
      ),
    ).toBe(1);
    vigilante.tomar();
  });

  it("desde el menú, «Calendario» → «Ver reserva» → «Registrar cobro»: con la caja abierta, cobrar una parte con doble toque deja UN cobro y se ve en la cuenta", async () => {
    await fijarElCorteDelRecorrido(mundo.mundo.dueno, mundo.empresa);
    // La sucursal del recorrido no tiene caja: se crea una con su efectivo y se abre por pantalla.
    await mundo.mundo.dueno.query(
      "insert into caja (empresa_id, sucursal_id, nombre) select $1, id, 'Caja 1' from sucursal where empresa_id = $1 order by creado_en limit 1",
      [mundo.empresa],
    );
    await mundo.mundo.dueno.query(
      "insert into medio_de_pago (empresa_id, tipo) values ($1, 'EFECTIVO') on conflict do nothing",
      [mundo.empresa],
    );
    // El cobro de señas nace apagado: la plataforma lo enciende para la empresa.
    await mundo.mundo.dueno.query(
      `insert into ajuste_de_perilla (tenant_id, empresa_id, perilla, numero, valor, vigente_desde, motivo, asignado_por)
       select tenant_id, id, 'cobro_de_senas', 1, '1', now(), 'recorrido', 'recorrido' from empresa where id = $1`,
      [mundo.empresa],
    );
    await pagina.goto(`${mundo.url}/caja`);
    await pagina.waitForLoadState("networkidle");
    await pagina.getByRole("button", { name: "Abrir caja" }).first().click();
    await pagina.getByLabel("Fondo inicial").fill("0");
    await pagina.getByRole("button", { name: "Abrir caja" }).last().click();
    await pagina.getByText("Abierta", { exact: true }).first().waitFor({ timeout: 30_000 });
    // De acá en adelante cobra RECEPCIÓN (operador), sin permisos de Cuenta corriente: la misma persona con otro rol, como lo dejaría un traspaso (lo cambia el dueño de la base).
    const c = mundo.mundo.dueno;
    await c.query("begin");
    await c.query("set local session_replication_role = replica");
    await c.query("update membresia set rol = 'OPERADOR' where empresa_id = $1", [mundo.empresa]);
    await c.query("commit");
    await c.query(
      `insert into asignacion_sucursal (empresa_id, persona_id, sucursal_id, activa)
       select m.empresa_id, m.persona_id, s.id, true from membresia m, sucursal s
        where m.empresa_id = $1 and s.id = (select sucursal_id from caja where empresa_id = $1 limit 1)
       on conflict do nothing`,
      [mundo.empresa],
    );
    const sucursal = (
      await c.query<{ nombre: string }>(
        "select s.nombre from sucursal s join caja k on k.sucursal_id = s.id where k.empresa_id = $1 limit 1",
        [mundo.empresa],
      )
    ).rows[0]?.nombre as string;
    const menu = await abrirAreaDelMenu(pagina, "Ventas");
    await menu.getByRole("link", { name: "Calendario", exact: true }).click();
    await pagina.waitForURL("**/reservas/calendario");
    await pagina.waitForLoadState("networkidle");
    await pagina
      .getByRole("main")
      .getByRole("region", { name: "Calendario" })
      .getByRole("button", { name: /^Gómez, Luz/ })
      .first()
      .click();
    await pagina
      .getByRole("dialog", { name: "Gómez, Luz" })
      .getByRole("link", { name: "Ver reserva" })
      .click();
    await pagina.waitForURL(/\/reservas\/reserva\?id=[0-9a-f-]{36}$/);
    await pagina.getByRole("link", { name: "Registrar cobro" }).click();
    await pagina.waitForURL(`${mundo.url}/reservas/cobro?**`);
    await pagina.getByRole("heading", { name: "Registrar cobro" }).waitFor();
    // El nombre de la sucursal en la caja se lee también sin permisos de Cuenta corriente.
    await pagina
      .getByText(`Caja 1 · ${sucursal} · sesión abierta hoy`)
      .first()
      .waitFor({ state: "attached" });
    await pagina.getByLabel("Importe", { exact: true }).fill("500");
    expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
    await pagina.getByRole("button", { name: /^Cobrar \$\s?500,00$/ }).dblclick();
    await pagina.waitForURL(/\/reservas\/cuenta\?/);
    await pagina.getByRole("heading", { name: "Cobros" }).waitFor();
    expect(
      await contar("select count(*)::text as n from cobro_de_reserva where empresa_id = $1"),
    ).toBe(1);
    expect(
      await contar(
        "select count(*)::text as n from movimiento_de_dinero where empresa_id = $1 and sentido = 'ENTRADA'",
      ),
    ).toBe(1);
    expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
    expect(vigilante.tomar()).toEqual([]);

    // La gerencia anula esa seña mal cargada desde la cuenta: queda «Anulado» y el saldo vuelve.
    await c.query("begin");
    await c.query("set local session_replication_role = replica");
    await c.query("update membresia set rol = 'GERENTE' where empresa_id = $1", [mundo.empresa]);
    await c.query("commit");
    await pagina.reload();
    await pagina.getByRole("button", { name: "Anular" }).click();
    await pagina.getByRole("dialog").getByLabel("Motivo").fill("Se cargo mal el importe");
    expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
    await pagina.getByRole("dialog").getByRole("button", { name: "Anular" }).dblclick();
    await pagina.getByText("Anulado").waitFor({ timeout: 30_000 });
    expect(
      await contar(
        "select count(*)::text as n from anulacion_de_cobro_de_reserva where empresa_id = $1",
      ),
    ).toBe(1);
  });

  it("una seña cobrada se factura desde «Pendientes de facturar»: de su fila, con doble toque, queda UNA factura de la seña", async () => {
    await pagina.goto(`${mundo.url}/reservas/reserva?id=${reservaId}`);
    await pagina.getByRole("link", { name: "Registrar cobro" }).click();
    await pagina.getByRole("heading", { name: "Registrar cobro" }).waitFor();
    await pagina.getByLabel("Importe", { exact: true }).fill("100");
    await pagina.getByRole("button", { name: /^Cobrar \$\s?100,00$/ }).dblclick();
    await pagina.waitForURL(/\/reservas\/cuenta\?/);
    await pagina.goto(`${mundo.url}/facturacion/comprobantes`);
    await pagina.waitForLoadState("networkidle");
    await pagina.getByRole("link", { name: "Pendientes de facturar" }).click();
    await pagina.waitForURL(/\/facturacion\/comprobantes\/pendientes$/);
    await pagina.getByRole("link", { name: /Gómez, Luz.*Seña sin facturar/ }).click();
    await pagina.waitForURL(/\/facturacion\/comprobantes\/pendientes\/sena\?/);
    await pagina.waitForLoadState("networkidle");
    await pagina.getByRole("combobox", { name: "IVA", exact: true }).selectOption("21");
    await pagina.getByRole("checkbox", { name: "Contado" }).check();
    expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
    await pagina.getByRole("button", { name: "Siguiente" }).click();
    await pagina.getByRole("region", { name: "Revisar" }).waitFor();
    await pagina.getByRole("button", { name: "Emitir factura" }).dblclick();
    await pagina.waitForURL(/\/facturacion\/comprobantes\/[0-9a-f-]{36}$/);
    expect(
      await contar("select count(*)::text as n from factura_de_sena where empresa_id = $1"),
    ).toBe(1);
    expect(vigilante.tomar()).toEqual([]);
  });

  it("salida tarde: desde la ventana de la salida se carga el recargo con el precio del catálogo; doble toque, UN cargo, y el saldo sube", async () => {
    const c = mundo.mundo.dueno;
    const recargo = await productoDeBase(c, mundo.empresa, { nombre: "Late Checkout" });
    await precioDeBase(c, {
      empresa: mundo.empresa,
      producto: recargo,
      precio: "5000.00",
      desde: "2026-01-01T00:00:00.000Z",
    });
    // La salida es HOY y la hora ya pasó: se corre la estadía un día (datos de prueba; ninguna pantalla deja hacerlo).
    await c.query("update recurso set hora_salida = '00:01' where empresa_id = $1", [
      mundo.empresa,
    ]);
    await c.query("begin");
    await c.query("set local session_replication_role = replica");
    await c.query(
      "update estadia set entrada = $2::date - 1, salida = $2::date where empresa_id = $1",
      [mundo.empresa, hoyDeNegocio()],
    );
    await c.query("commit");
    const cargado = async () =>
      (
        await c.query<{ v: string }>(
          "select coalesce(sum(importe), 0)::numeric(14,2)::text as v from cargo_de_folio where empresa_id = $1",
          [mundo.empresa],
        )
      ).rows[0]?.v as string;
    const antes = Number(await cargado());
    await c.query("begin");
    await c.query("set local session_replication_role = replica");
    await c.query("update estadia set permite_consumos = false where empresa_id = $1", [
      mundo.empresa,
    ]);
    await c.query("commit");
    await pagina.goto(`${mundo.url}/reservas/reserva?id=${reservaId}`);
    await pagina.waitForLoadState("networkidle");
    await pagina.getByRole("button", { name: "Registrar salida" }).click();
    const ventana = pagina.getByRole("dialog");
    await ventana.getByText("Salida tarde: la salida era a las 00:01.").waitFor();
    // Con la habitación sin consumos el enlace sale apagado y dice por qué.
    await ventana
      .getByText(
        "Esta habitación no permite cargar consumos. Cobralo en el momento o avisá a Recepción.",
      )
      .waitFor();
    expect(await ventana.getByRole("link", { name: "Cargar a la habitación" }).count()).toBe(0);
    await c.query("begin");
    await c.query("set local session_replication_role = replica");
    await c.query("update estadia set permite_consumos = true where empresa_id = $1", [
      mundo.empresa,
    ]);
    await c.query("commit");
    await pagina.goto(`${mundo.url}/reservas/reserva?id=${reservaId}`);
    await pagina.waitForLoadState("networkidle");
    await pagina.getByRole("button", { name: "Registrar salida" }).click();
    await ventana.getByRole("link", { name: "Ver cuenta", exact: true }).waitFor();
    expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
    await ventana.getByRole("link", { name: "Cargar a la habitación" }).click();
    await pagina.waitForURL(/\/ventas\/venta-rapida\?estadia=/);
    await pagina.waitForLoadState("networkidle");
    await pagina.getByRole("button", { name: /^Late Checkout/ }).click();
    await pagina.getByRole("button", { name: "Cobrar", exact: true }).click();
    await pagina.getByRole("button", { name: "Cargar a la habitación" }).click();
    await pagina.getByRole("heading", { name: "Elegí la habitación" }).waitFor();
    // La habitación de la que se vino ya está elegida, con su titular a la vista.
    const elegida = pagina.getByRole("button", { name: /101 · Gómez, Luz/ });
    expect(await elegida.getAttribute("aria-pressed")).toBe("true");
    await pagina.getByRole("button", { name: "Cargar a la habitación" }).dblclick();
    await pagina.getByText("Cargado a la habitación 101.").waitFor();
    expect(Number(await cargado())).toBe(antes + 5000);
    // La venta SIGUIENTE no hereda la habitación: si no, un toque le carga a este huésped el consumo de otro.
    await pagina.getByRole("button", { name: "Nueva venta" }).click();
    await pagina.getByRole("button", { name: /^Medialuna/ }).click();
    await pagina.getByRole("button", { name: "Cobrar", exact: true }).click();
    await pagina.getByRole("button", { name: "Cargar a la habitación" }).click();
    await pagina.getByRole("heading", { name: "Elegí la habitación" }).waitFor();
    expect(await elegida.getAttribute("aria-pressed")).not.toBe("true");
    expect(Number(await cargado())).toBe(antes + 5000);
    await pagina.getByRole("link", { name: "Volver" }).first().click();
    await pagina.waitForURL(`${mundo.url}/reservas/reserva?id=${reservaId}`);
    await pagina.waitForLoadState("networkidle");
    vigilante.tomar();
    // Se devuelven las fechas para las pruebas que siguen.
    await c.query("begin");
    await c.query("set local session_replication_role = replica");
    await c.query(
      "update estadia set entrada = $2::date, salida = $2::date + 2 where empresa_id = $1",
      [mundo.empresa, hoyDeNegocio()],
    );
    await c.query("commit");
    await c.query("update recurso set hora_salida = '10:00' where empresa_id = $1", [
      mundo.empresa,
    ]);
  });

  it("con saldo sin cobrar, «Registrar salida» avisa, lleva a «Cobrar ahora» y deja salir igual: con doble toque, UNA salida con el saldo anotado", async () => {
    await pagina.goto(`${mundo.url}/reservas/reserva?id=${reservaId}`);
    await pagina.waitForLoadState("networkidle");
    await pagina.getByRole("button", { name: "Registrar salida" }).click();
    const ventana = pagina.getByRole("dialog");
    await ventana.getByText(/^Queda un saldo de \$/).waitFor();
    expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
    await ventana.getByRole("link", { name: "Cobrar ahora" }).click();
    await pagina.waitForURL(`${mundo.url}/reservas/cobro?**`);
    await pagina.getByRole("heading", { name: "Registrar cobro" }).waitFor();
    await pagina.goto(`${mundo.url}/reservas/reserva?id=${reservaId}`);
    await pagina.waitForLoadState("networkidle");
    await pagina.getByRole("button", { name: "Registrar salida" }).click();
    const salir = ventana.getByRole("button", { name: "Registrar la salida igual" });
    // Recién abierta la ventana no confirma (decisión 171).
    await pagina.waitForTimeout(1_000);
    await salir.dblclick();
    await ventana.waitFor({ state: "hidden" });
    expect(
      await contar(
        "select count(*)::text as n from auditoria_empresa where empresa_id = $1 and accion = 'ESTADIA_SALIDA_REGISTRADA' and despues ? 'saldoPendiente'",
      ),
    ).toBe(1);
    expect(vigilante.tomar()).toEqual([]);
  });

  it("dos pestañas: si en otra se cambia de sucursal, «Guardar» en esta no guarda en la otra y dice qué hacer", async () => {
    const c = mundo.mundo.dueno;
    const primera = (
      await c.query<{ nombre: string }>(
        "select nombre from sucursal where empresa_id = $1 order by creado_en limit 1",
        [mundo.empresa],
      )
    ).rows[0]?.nombre as string;
    await c.query("insert into sucursal (empresa_id, nombre) values ($1, 'Sucursal Norte')", [
      mundo.empresa,
    ]);
    const elegir = async (otra: typeof pagina, actual: string | RegExp, nueva: string) => {
      await otra.goto(`${mundo.url}/cuenta`);
      await otra.waitForLoadState("networkidle");
      await otra.getByRole("banner").getByRole("button", { name: actual }).click();
      // La elección la escribe el servidor: se espera su respuesta antes de navegar.
      await Promise.all([
        otra.waitForResponse((r) => r.request().method() === "POST"),
        otra.getByRole("dialog").getByRole("button", { name: nueva }).click(),
      ]);
      await otra.getByRole("banner").getByRole("button", { name: nueva }).waitFor();
    };
    await elegir(pagina, "Elegí una sucursal", primera);
    await pagina.goto(`${mundo.url}/reservas/politica-de-cancelacion`);
    await pagina.waitForLoadState("networkidle");
    const segunda = await pagina.context().newPage();
    await elegir(segunda, primera, "Sucursal Norte");
    const versiones = () =>
      contar("select count(*)::text as n from politica_de_cancelacion where empresa_id = $1");
    const antes = await versiones();
    await pagina.getByRole("textbox", { name: "Texto para mostrar" }).fill("Cambio de prueba");
    await pagina.getByRole("button", { name: "Guardar" }).click();
    await pagina.getByText(/Cambiaste de sucursal/).waitFor();
    expect(await versiones()).toBe(antes);
    await elegir(segunda, "Sucursal Norte", primera);
    await pagina.getByRole("button", { name: "Guardar" }).click();
    await pagina.getByText("Guardado").waitFor();
    expect(await versiones()).toBe(antes + 1);
    await segunda.close();
  });
});
