import { chromium, type Browser, type BrowserContext, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import { precioDeBase, productoDeBase } from "../integracion/catalogo-apoyo";
import { abrirAreaDelMenu } from "./apoyo/menu";
import { HOST_DEL_RECORRIDO, armarMundoDelRecorrido, type MundoDelRecorrido } from "./apoyo/mundo";
import { abrirElServicioDelSalon } from "./apoyo/servicio-abierto";
import { vigilar, violacionesGravesDeAxe, type Vigilante } from "./apoyo/vigilante";
import { fijarElCorteDelRecorrido } from "./apoyo/corte-de-jornada";

/**
 * SAL-D: «Cobrar la mesa» de punta a punta en la app REAL construida, con un navegador real y una base real: con platos sin enviar «Cobrar» está apagado y se enciende al enviar a cocina; abre la hoja de cobro de ESA mesa con el
 * total del servidor; con DOBLE TOQUE en «Cobrar» queda un solo ticket y un solo cobro, el resultado dice «Cobrado» y el número y «Anular», y la mesa queda libre; desde DOS pestañas cobrando la misma mesa a la vez, uno cobra y
 * el otro no (un solo ticket). Lo que esta prueba ve y las de componentes no: la página en el servidor (caja, opciones y total), la acción de servidor, la CSP y que ningún componente rompa en el navegador (React #441).
 * La sesión de caja se siembra en la base (abrirla es otra pantalla).
 */
const base = inject("baseDePruebas");
const DESDE = "2026-01-01T00:00:00.000Z";
const CELULAR = { width: 390, height: 844 } as const;

describe.skipIf(base === null)(
  "recorrido de cobrar la mesa: de la ficha al ticket y la mesa libre",
  () => {
    let mundo: MundoDelRecorrido;
    let navegador: Browser;
    let contexto: BrowserContext;
    let pagina: Page;
    let vigilante: Vigilante;

    const ir = async (p: Page, ruta: string) => {
      const respuesta = await p.goto(`${mundo.url}${ruta}`);
      await p.waitForLoadState("networkidle");
      return respuesta;
    };
    const consulta = async <T extends Record<string, unknown>>(texto: string, p: unknown[] = []) =>
      (await mundo.mundo.dueno.query<T>(texto, p)).rows;
    const contar = async (tabla: string) =>
      Number(
        (
          await consulta<{ n: string }>(
            `select count(*)::text as n from ${tabla} where empresa_id = $1`,
            [mundo.empresa],
          )
        )[0]?.n,
      );
    const cuentasAbiertas = async () =>
      Number(
        (
          await consulta<{ n: string }>(
            "select count(*)::text as n from cuenta_consumo where empresa_id = $1 and estado = 'ABIERTA'",
            [mundo.empresa],
          )
        )[0]?.n,
      );
    /** Una mesa nueva con una medialuna agregada (sin enviar), parado en su ficha. */
    const mesaConPedido = async (numero: number, columna: number, fila = 2) => {
      await ir(pagina, "/salon/mesas/nueva");
      await pagina.getByLabel("Número", { exact: true }).fill(String(numero));
      await pagina.getByLabel(/^Columna/).fill(String(columna));
      await pagina.getByLabel(/^Fila/).fill(String(fila));
      await pagina.getByLabel(/^Sillas/).fill("4");
      await pagina.getByRole("button", { name: "Guardar" }).click();
      await pagina.waitForURL("**/salon/mesas");
      await ir(pagina, "/salon");
      await pagina.getByRole("link", { name: `Mesa ${String(numero)}` }).click();
      await pagina.waitForURL(/\/salon\/cuenta\/[0-9a-f-]{36}$/);
      await pagina.getByLabel("Comensales", { exact: true }).fill("2");
      await pagina.getByRole("button", { name: "Tomar pedido" }).click();
      await pagina.getByText("La mesa no tiene pedido").waitFor();
      await pagina.getByRole("button", { name: /^Medialuna/ }).click();
      await pagina.getByRole("button", { name: /^Agregar( ·|$)/ }).click();
      await pagina.getByRole("heading", { name: "Para enviar" }).waitFor();
    };
    /** Agrega un producto MÁS a una cuenta que ya tiene platos (la guarda del doble toque ya no traga el toque sobre otro producto: lo cubre `salon-mesa.recorrido.ts`). */
    const agregarOtroProducto = async (nombre: RegExp) => {
      await pagina.getByRole("button", { name: nombre }).click();
      await pagina.getByRole("button", { name: /^Agregar( ·|$)/ }).click();
    };
    const enviarYRecargar = async () => {
      await pagina.getByRole("button", { name: "Enviar a cocina" }).click();
      await pagina.getByText("No hay impresora para la comanda de cocina").waitFor();
      await pagina.reload();
      await pagina.getByRole("heading", { name: "Enviadas" }).waitFor();
    };

    beforeAll(async () => {
      if (base === null) return;
      mundo = await armarMundoDelRecorrido(base, {
        modulos: ["facturacion", "catalogo", "caja", "ventas", "comandas", "salon"],
        perillas: { salon: { tipo: "INTERRUPTOR", encendida: true } },
        activarModulosEnDesarrollo: true,
      });
      const c = mundo.mundo.dueno;
      const medialuna = await productoDeBase(c, mundo.empresa, { nombre: "Medialuna" });
      await precioDeBase(c, {
        empresa: mundo.empresa,
        producto: medialuna,
        precio: "800.00",
        desde: DESDE,
      });
      const cafe = await productoDeBase(c, mundo.empresa, { nombre: "Café" });
      await precioDeBase(c, {
        empresa: mundo.empresa,
        producto: cafe,
        precio: "500.00",
        desde: DESDE,
      });
      const cortesia = await productoDeBase(c, mundo.empresa, { nombre: "Cortesía" });
      await precioDeBase(c, {
        empresa: mundo.empresa,
        producto: cortesia,
        precio: "0.00",
        desde: DESDE,
      });
      // La caja con su sesión abierta de hoy (abrirla es otra pantalla) y el efectivo.
      const sucursal = (
        await consulta<{ id: string }>("select id from sucursal where empresa_id = $1 limit 1", [
          mundo.empresa,
        ])
      )[0]?.id;
      const persona = (
        await consulta<{ persona_id: string }>(
          "select persona_id from membresia where empresa_id = $1 limit 1",
          [mundo.empresa],
        )
      )[0]?.persona_id;
      const caja = (
        await consulta<{ id: string }>(
          "insert into caja (empresa_id, sucursal_id, nombre) values ($1, $2, 'Caja 1') returning id",
          [mundo.empresa, sucursal],
        )
      )[0]?.id;
      await c.query(
        "insert into medio_de_pago (empresa_id, tipo) values ($1, 'EFECTIVO') on conflict do nothing",
        [mundo.empresa],
      );
      // Un disparador exige que la sesión la abra la persona del contexto firmado: acá la siembra el dueño de la base, sin disparadores (solo esta transacción).
      const corte = await fijarElCorteDelRecorrido(c, mundo.empresa);
      try {
        await c.query("begin");
        await c.query("set local session_replication_role = replica");
        await c.query(
          `insert into sesion_caja (empresa_id, caja_id, fecha_negocio, hora_de_corte, zona_horaria, abierta_en, abierta_por, clave_idempotencia, huella)
           values ($1, $2, ((now() at time zone 'America/Argentina/Buenos_Aires') - $6::time::interval)::date, $6::time, 'America/Argentina/Buenos_Aires', now(), $3, $4, $5)`,
          [mundo.empresa, caja, persona, `recorrido-${"a".repeat(20)}`, "0".repeat(64), corte],
        );
        await c.query("commit");
      } catch (error) {
        await c.query("rollback");
        throw error;
      }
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

    it("«Cobrar» está apagado con platos sin enviar; enviado, abre la hoja de cobro de la mesa; doble toque en «Cobrar»: un solo ticket, «Cobrado», con «Anular», y la mesa queda libre", async () => {
      await mesaConPedido(7, 3);
      expect(await pagina.getByRole("button", { name: "Cobrar", exact: true }).isDisabled()).toBe(
        true,
      );
      await enviarYRecargar();
      expect(await pagina.getByRole("button", { name: "Cobrar", exact: true }).isDisabled()).toBe(
        false,
      );
      expect(await violacionesGravesDeAxe(pagina)).toEqual([]);

      await pagina.getByRole("button", { name: "Cobrar", exact: true }).click();
      await pagina.waitForURL(/\/salon\/cuenta\/[0-9a-f-]{36}\/cobrar$/);
      await pagina.getByRole("heading", { name: "Cobro", level: 2 }).waitFor();
      await pagina.locator("[data-total-del-cobro]").getByText("$ 800,00").waitFor();
      expect(await pagina.getByText("Propina").count()).toBe(0);
      expect(await violacionesGravesDeAxe(pagina)).toEqual([]);

      await pagina.getByRole("button", { name: "Cobrar", exact: true }).dblclick();
      await pagina.getByText("Cobrado", { exact: true }).waitFor();
      await pagina.getByText("Ticket N.º 1").waitFor();
      expect(await pagina.getByRole("button", { name: "Anular", exact: true }).count()).toBe(1);
      expect(await contar("ticket")).toBe(1);
      expect(await contar("cobranza_de_ticket")).toBe(1);
      expect(await cuentasAbiertas()).toBe(0);
      expect(await violacionesGravesDeAxe(pagina)).toEqual([]);

      // Recargar con el cobro hecho: se ve lo que quedó, no «no permitida», y no hay con qué cobrar de nuevo (DEC-VEN-165).
      await pagina.reload();
      await pagina.getByText("Cobrado", { exact: true }).waitFor();
      await pagina.getByText("Ticket N.º 1").waitFor();
      expect(await pagina.getByRole("button", { name: "Cobrar", exact: true }).count()).toBe(0);
      expect(await contar("ticket")).toBe(1);

      await pagina.getByRole("button", { name: "Volver", exact: true }).click();
      await pagina.waitForURL(`${mundo.url}/salon`);
      await pagina.getByText("Libre", { exact: true }).first().waitFor();
      expect(vigilante.tomar()).toEqual([]);
    });

    it("IMPRIMIR CUENTA: doble toque es UNA precuenta que no cobra ni cierra; al abrir el cobro queda como mostrada y, si se agrega algo, avisa que la cuenta cambió", async () => {
      const antes = await contar("precuenta");
      await mesaConPedido(20, 9, 6);
      await enviarYRecargar();
      await pagina.getByRole("button", { name: "Imprimir cuenta" }).dblclick();
      // Sin impresora de tickets en este mundo: se ofrece verla en pantalla.
      await pagina.getByText("No hay impresoras").waitFor();
      await pagina.getByRole("button", { name: "Ver en pantalla" }).click();
      await pagina.getByText("No válido como factura").first().waitFor();
      expect(await contar("precuenta")).toBe(antes + 1);
      expect(await cuentasAbiertas()).toBeGreaterThan(0);

      await agregarOtroProducto(/^Café/);
      await pagina.getByRole("heading", { name: "Para enviar" }).waitFor();
      await enviarYRecargar();
      await pagina.getByRole("button", { name: "Cobrar", exact: true }).click();
      await pagina.waitForURL(/\/cobrar$/);
      await pagina
        .getByText("La cuenta cambió desde que se imprimió. Imprimila de nuevo antes de cobrar.")
        .waitFor();
      expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
      await pagina.getByRole("button", { name: "Cobrar", exact: true }).click();
      await pagina.getByText("Cobrado", { exact: true }).waitFor();
      expect(vigilante.tomar()).toEqual([]);
    });

    it("DOS PESTAÑAS cobrando la misma mesa a la vez: uno cobra, el otro recibe «No se pudo cobrar»; en la base hay UN solo ticket más", async () => {
      await mesaConPedido(8, 5);
      await enviarYRecargar();
      await pagina.getByRole("button", { name: "Cobrar", exact: true }).click();
      await pagina.waitForURL(/\/cobrar$/);
      const url = pagina.url();
      await pagina.getByRole("heading", { name: "Cobro", level: 2 }).waitFor();
      const otra = await contexto.newPage();
      await otra.goto(url);
      await otra.waitForLoadState("networkidle");
      await otra.getByRole("heading", { name: "Cobro", level: 2 }).waitFor();
      const antes = await contar("ticket");
      await Promise.all([
        pagina.getByRole("button", { name: "Cobrar", exact: true }).click(),
        otra.getByRole("button", { name: "Cobrar", exact: true }).click(),
      ]);
      const termino = async (p: Page) =>
        p
          .getByText(/^(Cobrado|No se pudo cobrar)/)
          .first()
          .waitFor();
      await termino(pagina);
      await termino(otra);
      const cobrados =
        (await pagina.getByText("Cobrado", { exact: true }).count()) +
        (await otra.getByText("Cobrado", { exact: true }).count());
      expect(cobrados).toBe(1);
      expect(await contar("ticket")).toBe(antes + 1);
      await otra.close();
      vigilante.tomar();
    });

    it("UNIR: la mesa 10 se une con la 9 (con «Cuánto queda»), un doble toque pasa los platos UNA vez, el mapa dice «Unida a la mesa 9» y cobrar la 9 libera las dos", async () => {
      await mesaConPedido(9, 7);
      await mesaConPedido(10, 9);
      await pagina.getByRole("button", { name: "Unir con otra mesa" }).click();
      await pagina.getByRole("button", { name: "Mesa 9", exact: true }).click();
      await pagina.getByText("Cuánto queda").waitFor();
      await pagina.getByText("$ 1.600,00").last().waitFor();
      await pagina.getByText(/Esto no se deshace/).waitFor();
      expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
      await pagina.getByRole("button", { name: "Confirmar unión" }).dblclick();
      await pagina.waitForURL(/\/salon\/cuenta\/[0-9a-f-]{36}$/);
      await pagina.getByRole("heading", { name: "Mesa 9" }).first().waitFor();
      expect(await pagina.getByText("1 × Medialuna").count()).toBe(2);
      expect(await contar("union_de_mesas")).toBe(1);

      await ir(pagina, "/salon");
      await pagina.getByRole("list", { name: "Mesas" }).getByText("Unida a la mesa 9").waitFor();
      await ir(pagina, "/salon");
      await pagina.getByRole("link", { name: "Mesa 9" }).click();
      await pagina.waitForURL(/\/salon\/cuenta\/[0-9a-f-]{36}$/);
      await enviarYRecargar();
      await pagina.getByRole("button", { name: "Cobrar", exact: true }).click();
      await pagina.getByRole("button", { name: "Cobrar", exact: true }).waitFor();
      await pagina.locator("[data-total-del-cobro]").getByText("$ 1.600,00").waitFor();
      await pagina.getByRole("button", { name: "Cobrar", exact: true }).click();
      await pagina.getByText("Cobrado", { exact: true }).waitFor();
      expect(await cuentasAbiertas()).toBe(0);
      vigilante.tomar();
    });
    it("ANULAR el cobro de la mesa: sin motivo no deja; con motivo queda «Anulado», no se reabre la mesa y se devuelve el dinero en la caja", async () => {
      await mesaConPedido(12, 13);
      await enviarYRecargar();
      await pagina.getByRole("button", { name: "Cobrar", exact: true }).click();
      await pagina.waitForURL(/\/cobrar$/);
      await pagina.getByRole("heading", { name: "Cobro", level: 2 }).waitFor();
      await pagina.getByRole("button", { name: "Cobrar", exact: true }).click();
      await pagina.getByText("Cobrado", { exact: true }).waitFor();
      const movimientos = await contar("movimiento_caja");
      await pagina.getByRole("button", { name: "Anular", exact: true }).click();
      const cuadro = pagina.getByRole("dialog");
      // Antes de confirmar se avisa que la mesa no se vuelve a abrir (DEC-VEN-156).
      await cuadro
        .getByText("Si anulás este cobro, la mesa no se vuelve a abrir.", { exact: false })
        .waitFor();
      await cuadro
        .getByRole("button", { name: "Anular y devolver el dinero", exact: true })
        .click();
      await pagina.getByText("Escribí el motivo").waitFor();
      expect(await contar("ticket_correccion")).toBe(0);
      expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
      await cuadro.getByRole("textbox", { name: /Motivo/ }).fill("Se cobró de más");
      await cuadro
        .getByRole("button", { name: "Anular y devolver el dinero", exact: true })
        .dblclick();
      await pagina.getByText("Anulado", { exact: true }).first().waitFor();
      expect(await contar("ticket_correccion")).toBe(1);
      expect(await contar("movimiento_caja")).toBe(movimientos + 1); // anular el cobro devuelve el dinero: un solo egreso
      expect(await cuentasAbiertas()).toBe(0);
      await pagina.getByRole("button", { name: "Volver", exact: true }).click();
      await pagina.waitForURL(`${mundo.url}/salon`);
      expect(vigilante.tomar()).toEqual([]);
    });
    it("DIVIDIR: la mesa 11 con dos platos se divide por ítems (doble toque en «Confirmar división»: UNA división y dos cuentas), cada cuenta se cobra sola y al cobrar la última dice «Mesa cobrada» y la mesa queda libre", async () => {
      await mesaConPedido(11, 11);
      await pagina.waitForLoadState("networkidle");
      await agregarOtroProducto(/^Café/);
      await pagina.getByText("1 × Café").waitFor();
      await enviarYRecargar();
      await pagina.getByRole("button", { name: "Dividir la cuenta" }).click();
      const hoja = pagina.getByRole("dialog");
      await hoja.getByText("Falta asignar").first().waitFor();
      expect(await hoja.getByRole("button", { name: "Confirmar división" }).isDisabled()).toBe(
        true,
      );
      expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
      const linea = (nombre: string) => hoja.getByRole("listitem").filter({ hasText: nombre });
      await linea("Medialuna").getByRole("button", { name: "Entero" }).click();
      await linea("Medialuna").getByRole("button", { name: "Cuenta 1" }).click();
      await linea("Café").getByRole("button", { name: "Entero" }).click();
      await linea("Café").getByRole("button", { name: "Cuenta 2" }).click();
      await hoja.getByText("Cuenta 1 · $ 800,00").waitFor();
      await hoja.getByText("Cuenta 2 · $ 500,00").waitFor();
      await hoja.getByRole("button", { name: "Confirmar división" }).dblclick();
      await pagina.getByText("Cuenta 1 · $ 800,00 · Pendiente").waitFor();
      await pagina.getByText("Cuenta 2 · $ 500,00 · Pendiente").waitFor();
      // H11: cada cuenta dice qué lleva (la mesa dividida ocultaba el detalle).
      await pagina
        .getByText(/Medialuna/)
        .first()
        .waitFor();
      await pagina.getByText(/Café/).first().waitFor();
      expect(await contar("division_de_cuenta")).toBe(1);
      expect(await contar("parte_de_division")).toBe(2);
      expect(await violacionesGravesDeAxe(pagina)).toEqual([]);

      // Cobrar la Cuenta 1: «Volver a las cuentas» y la mesa sigue ocupada.
      await pagina.getByRole("button", { name: "Cobrar", exact: true }).first().click();
      await pagina.waitForURL(/\/cobrar\?cuenta=[0-9a-f-]{36}$/);
      await pagina.locator("[data-total-del-cobro]").getByText("$ 800,00").waitFor();
      await pagina.getByRole("button", { name: "Cobrar", exact: true }).click();
      await pagina.getByText("Cobrado", { exact: true }).waitFor();
      expect(await pagina.getByText("Mesa cobrada").count()).toBe(0);
      // Recargar la parte recién cobrada: sigue su ticket y no se ofrece cobrarla de nuevo; la otra parte sigue pendiente (DEC-VEN-165).
      await pagina.reload();
      await pagina.getByText("Cobrado", { exact: true }).waitFor();
      expect(await pagina.getByRole("button", { name: "Cobrar", exact: true }).count()).toBe(0);
      // Anular una parte avisa antes de confirmar (DEC-VEN-156); se cancela y no se anula nada.
      await pagina.getByRole("button", { name: "Anular", exact: true }).click();
      await pagina
        .getByRole("dialog")
        .getByText("Es una parte de una mesa dividida.", { exact: false })
        .waitFor();
      await pagina.getByRole("dialog").getByRole("button", { name: "Cancelar" }).click();
      await pagina.getByRole("button", { name: "Volver a las cuentas", exact: true }).click();
      await pagina.getByText("Cuenta 1 · $ 800,00 · Cobrada").waitFor();
      await pagina.getByText("Cuenta 2 · $ 500,00 · Pendiente").waitFor();
      expect(await pagina.getByRole("button", { name: "Cobrar", exact: true }).count()).toBe(1);

      // Cobrar la última: «Mesa cobrada» y la mesa queda libre.
      await pagina.getByRole("button", { name: "Cobrar", exact: true }).click();
      await pagina.waitForURL(/\/cobrar\?cuenta=[0-9a-f-]{36}$/);
      await pagina.getByRole("heading", { name: "Cobro", level: 2 }).waitFor();
      await pagina.locator("[data-total-del-cobro]").getByText("$ 500,00").waitFor();
      await pagina.getByRole("button", { name: "Cobrar", exact: true }).click();
      await pagina.getByText("Mesa cobrada").waitFor();
      expect(await cuentasAbiertas()).toBe(0);
      await pagina.getByRole("button", { name: "Volver", exact: true }).click();
      await pagina.waitForURL(`${mundo.url}/salon`);
      expect(vigilante.tomar()).toEqual([]);
    });
    it("MESA EN $ 0 (DEC-VEN-192): tocar el plato gratis avisa; confirmado, se envía, «Cobrar» avisa y con doble toque en «Confirmar» queda un ticket de cortesía y la mesa libre", async () => {
      await ir(pagina, "/salon/mesas/nueva");
      await pagina.getByLabel("Número", { exact: true }).fill("30");
      await pagina.getByLabel(/^Columna/).fill("13");
      await pagina.getByLabel(/^Fila/).fill("6");
      await pagina.getByLabel(/^Sillas/).fill("4");
      await pagina.getByRole("button", { name: "Guardar" }).click();
      await pagina.waitForURL("**/salon/mesas");
      await ir(pagina, "/salon");
      await pagina.getByRole("link", { name: "Mesa 30" }).click();
      await pagina.waitForURL(/\/salon\/cuenta\/[0-9a-f-]{36}$/);
      await pagina.getByLabel("Comensales", { exact: true }).fill("2");
      await pagina.getByRole("button", { name: "Tomar pedido" }).click();
      await pagina.getByText("La mesa no tiene pedido").waitFor();
      await pagina.getByRole("button", { name: /^Cortesía/ }).click();
      await pagina.getByRole("button", { name: /^Agregar( ·|$)/ }).click();
      // El toque rápido no confirma lo que nadie leyó: la espera del aviso.
      await pagina.waitForTimeout(600);
      await pagina.getByRole("button", { name: "Confirmar", exact: true }).click();
      await pagina.getByRole("heading", { name: "Para enviar" }).waitFor();
      await enviarYRecargar();
      const tickets = await contar("ticket");
      const cobros = await contar("cobro");
      await pagina.getByRole("button", { name: "Cobrar", exact: true }).click();
      await pagina.waitForURL(/\/cobrar$/);
      await pagina.getByRole("button", { name: "Cobrar", exact: true }).click();
      await pagina.getByRole("button", { name: "Confirmar", exact: true }).dblclick();
      await pagina.getByRole("heading", { name: "Resultado", level: 2 }).waitFor();
      expect(await contar("ticket")).toBe(tickets + 1);
      expect(await contar("cobro")).toBe(cobros);
      expect(await cuentasAbiertas()).toBe(0);
    });

    it("POR PORCENTAJE: la mesa 13 se cobra dividiendo la cuenta en dos partes: «Usar en el cobro» carga dos filas con medios distintos, un doble toque en «Cobrar» deja UN ticket con DOS cobros y la mesa queda libre", async () => {
      // Un segundo medio para que cada parte pueda llevar el suyo (la hoja de cobro lo lee del servidor al abrirse).
      await mundo.mundo.dueno.query(
        "insert into medio_de_pago (empresa_id, tipo) values ($1, 'TRANSFERENCIA') on conflict do nothing",
        [mundo.empresa],
      );
      await mesaConPedido(13, 1);
      await enviarYRecargar();
      await pagina.getByRole("button", { name: "Cobrar", exact: true }).click();
      await pagina.waitForURL(/\/salon\/cuenta\/[0-9a-f-]{36}\/cobrar$/);
      await pagina.getByRole("heading", { name: "Cobro", level: 2 }).waitFor();
      await pagina.getByRole("button", { name: "Dividir la cuenta" }).click();
      await pagina.getByRole("heading", { name: "Por porcentaje" }).waitFor();
      expect(await pagina.getByRole("button", { name: "Usar en el cobro" }).isDisabled()).toBe(
        true,
      );
      await pagina.getByRole("button", { name: "Agregar parte" }).click();
      await pagina.getByText("50 %").first().waitFor();
      expect(await pagina.getByRole("button", { name: "Usar en el cobro" }).isDisabled()).toBe(
        false,
      );
      expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
      await pagina.getByRole("button", { name: "Usar en el cobro" }).click();
      await pagina.getByText("Cobro completo").waitFor();
      const importes = pagina.getByRole("textbox", { name: "Importe" });
      expect(await importes.count()).toBe(2);
      expect(await importes.nth(0).inputValue()).toBe("400,00");
      expect(await importes.nth(1).inputValue()).toBe("400,00");
      expect(await violacionesGravesDeAxe(pagina)).toEqual([]);

      const tickets = await contar("ticket");
      const cobros = await contar("cobro");
      await pagina.getByRole("button", { name: "Cobrar", exact: true }).dblclick();
      await pagina.getByText("Cobrado", { exact: true }).waitFor();
      expect(await contar("ticket")).toBe(tickets + 1);
      expect(await contar("cobro")).toBe(cobros + 2);
      expect(await cuentasAbiertas()).toBe(0);
      expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
      await pagina.getByRole("button", { name: "Volver", exact: true }).click();
      await pagina.waitForURL(`${mundo.url}/salon`);
      expect(vigilante.tomar()).toEqual([]);
    });
    // Va último: saca la sesión de caja de la que dependen las pruebas de arriba.
    it("AGREGAR A UNA CUENTA DIVIDIDA (DEC-SAL-016): se elige la Cuenta 2, un doble toque en «Agregar» suma UN café, «Cobrar» queda apagado hasta enviarlo, y la Cuenta 1 no cambia", async () => {
      await mesaConPedido(15, 5, 6);
      await pagina.waitForLoadState("networkidle");
      await agregarOtroProducto(/^Café/);
      await pagina.getByText("1 × Café").waitFor();
      await enviarYRecargar();
      await pagina.getByRole("button", { name: "Dividir la cuenta" }).click();
      const hoja = pagina.getByRole("dialog");
      const linea = (nombre: string) => hoja.getByRole("listitem").filter({ hasText: nombre });
      await linea("Medialuna").getByRole("button", { name: "Entero" }).click();
      await linea("Medialuna").getByRole("button", { name: "Cuenta 1" }).click();
      await linea("Café").getByRole("button", { name: "Entero" }).click();
      await linea("Café").getByRole("button", { name: "Cuenta 2" }).click();
      await hoja.getByRole("button", { name: "Confirmar división" }).click();
      await pagina.getByText("Cuenta 2 · $ 500,00 · Pendiente").waitFor();

      const lineas = await contar("linea_cuenta");
      await pagina.getByRole("button", { name: "Cuenta 2", exact: true }).click();
      await pagina.getByRole("button", { name: /^Café/ }).click();
      await pagina.getByRole("button", { name: /^Agregar( ·|$)/ }).dblclick();
      await pagina.getByText("Cuenta 2 · $ 1.000,00 · Pendiente").waitFor();
      await pagina.getByText("Cuenta 1 · $ 800,00 · Pendiente").waitFor();
      expect(await contar("linea_cuenta")).toBe(lineas + 1);
      // La Cuenta 2 no se puede cobrar hasta enviar; la 1 sí.
      await pagina
        .getByText("Hay productos sin enviar. Envialos o sacalos para poder cobrar.")
        .waitFor();
      const cobrar = pagina.getByRole("button", { name: "Cobrar", exact: true });
      expect(await cobrar.nth(0).isEnabled()).toBe(true);
      expect(await cobrar.nth(1).isDisabled()).toBe(true);
      // Dejado para después, «Cobrar» sigue apagado y lo que se lee es otra cosa (DEC-SAL-020); vuelve a «Sale ahora».
      await pagina.getByRole("button", { name: /^Sale ahora\./ }).click();
      await pagina
        .getByText("Hay platos en espera. Pedí que salgan o sacalos para poder cobrar.")
        .waitFor();
      expect(await cobrar.nth(1).isDisabled()).toBe(true);
      await pagina.getByRole("button", { name: /^Sale después\./ }).click();
      await pagina.getByRole("button", { name: /^Sale ahora\./ }).waitFor();
      for (const tamano of [CELULAR, { width: 1280, height: 900 }]) {
        await pagina.setViewportSize(tamano);
        await pagina.getByRole("button", { name: "Enviar a cocina" }).waitFor();
        expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
      }
      await pagina.getByRole("button", { name: "Enviar a cocina" }).click();
      await pagina.getByText("No hay impresora para la comanda de cocina").waitFor();
      await pagina.reload();
      await pagina.getByText("Cuenta 2 · $ 1.000,00 · Pendiente").waitFor();
      await cobrar.nth(1).click();
      await pagina.waitForURL(/\/cobrar\?cuenta=[0-9a-f-]{36}$/);
      await pagina.locator("[data-total-del-cobro]").getByText("$ 1.000,00").waitFor();
      await cobrar.click();
      await pagina.getByText("Cobrado", { exact: true }).waitFor();
      await pagina.getByRole("button", { name: "Volver a las cuentas", exact: true }).click();
      await pagina.getByText("Cuenta 2 · $ 1.000,00 · Cobrada").waitFor();
      await pagina.getByText("Cuenta 1 · $ 800,00 · Pendiente").waitFor();

      // El único plato de la Cuenta 1 no se anula (DEC-SAL-023): se dice qué hacer y la cuenta queda igual.
      await pagina.getByRole("button", { name: "Anular" }).click();
      const anular = pagina.getByRole("dialog");
      await anular.getByLabel("Motivo", { exact: true }).fill("Se arrepintió");
      await anular.getByRole("radio", { name: "Volvió al stock o no se preparó" }).check();
      await anular.getByRole("button", { name: "Anular" }).click();
      await anular
        .getByText(
          "Es el único plato de esta cuenta. Cargá primero el correcto y después anulá este. Si no hay nada para cobrar, pedile a alguien con el permiso «Cerrar cuenta sin consumo».",
        )
        .waitFor();
      await anular.getByRole("button", { name: "Cancelar" }).click();
      await pagina.getByText("Cuenta 1 · $ 800,00 · Pendiente").waitFor();

      // La salida (DEC-SAL-021): «Cerrar cuenta sin consumo», con motivo. Un doble toque deja UN registro; el aviso a cocina sale y la mesa queda libre.
      const registros = await contar("cuenta_cerrada_sin_consumo");
      await pagina.getByRole("button", { name: "Cerrar cuenta sin consumo" }).click();
      const cierre = pagina.getByRole("dialog");
      await cierre.getByText("Se anulan los platos de esta cuenta y no se cobra nada.").waitFor();
      // Lo que volvió mal del «Anular» de recién no se arrastra a esta confirmación.
      expect(await cierre.getByText(/Es el único plato/).count()).toBe(0);
      const confirmar = cierre.getByRole("button", { name: "Cerrar sin cobrar" });
      expect(await confirmar.isDisabled()).toBe(true);
      await cierre.getByLabel("Motivo", { exact: true }).fill("Se fueron sin comer");
      // El plato ya fue a cocina: hay que decir qué pasó (como al anular uno).
      expect(await confirmar.isDisabled()).toBe(true);
      await cierre.getByRole("radio", { name: "Volvió al stock o no se preparó" }).check();
      await expect.poll(() => confirmar.isDisabled()).toBe(false);
      for (const tamano of [CELULAR, { width: 1280, height: 900 }]) {
        await pagina.setViewportSize(tamano);
        expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
      }
      await pagina.setViewportSize(CELULAR);
      await confirmar.dblclick();
      await pagina.getByText("No hay impresora para la comanda de cocina").waitFor();
      // El aviso a cocina queda a la vista de quien cerró.
      const caja = await pagina
        .getByText("No hay impresora para la comanda de cocina")
        .boundingBox();
      expect(caja?.y).toBeGreaterThanOrEqual(0);
      expect(caja?.y).toBeLessThan(CELULAR.height);
      await pagina
        .getByText("Libre", { exact: true })
        .or(pagina.getByText("Mesa libre"))
        .first()
        .waitFor();
      expect(await contar("cuenta_cerrada_sin_consumo")).toBe(registros + 1);
      expect(await cuentasAbiertas()).toBe(0);

      // El reporte (por jornada y persona) se abre desde el menú y muestra la que se acaba de cerrar.
      await ir(pagina, "/salon");
      const menu = await abrirAreaDelMenu(pagina, "Ventas");
      await menu.getByRole("link", { name: "Cerrar cuenta sin consumo" }).click();
      await pagina.waitForURL(`${mundo.url}/salon/cerradas-sin-consumo`);
      const tabla = pagina.getByRole("table");
      await tabla.waitFor();
      expect(await tabla.getByRole("row").count()).toBeGreaterThanOrEqual(2);
      // «Desde» posterior a «Hasta»: se dice, el filtro queda y corrigiendo la fecha vuelve el reporte (DEC-PAN-138).
      const desdeBueno = await pagina.getByLabel("Desde", { exact: true }).inputValue();
      await pagina.getByLabel("Desde", { exact: true }).fill("2099-01-01");
      await pagina.getByRole("button", { name: "Aplicar filtros" }).click();
      await pagina.getByText("La fecha «desde» es posterior a «hasta».").waitFor();
      await pagina.getByLabel("Desde", { exact: true }).fill(desdeBueno);
      await pagina.getByRole("button", { name: "Aplicar filtros" }).click();
      await tabla.waitFor();
      for (const tamano of [CELULAR, { width: 1280, height: 900 }]) {
        await pagina.setViewportSize(tamano);
        expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
      }
      await pagina.setViewportSize(CELULAR);
      expect(vigilante.tomar()).toEqual([]);
    });

    it("COMPARTIDO (DEC-SAL-027): la parte de un plato compartido se anula desde una cuenta, avisando que queda sin cobrar; no sale papel a cocina y la otra parte sigue", async () => {
      await mesaConPedido(16, 7, 6);
      await pagina.waitForLoadState("networkidle");
      await agregarOtroProducto(/^Café/);
      await pagina.getByText("1 × Café").waitFor();
      await agregarOtroProducto(/^Medialuna/);
      await enviarYRecargar();
      await pagina.getByRole("button", { name: "Dividir la cuenta" }).click();
      const hoja = pagina.getByRole("dialog");
      const linea = (nombre: string) => hoja.getByRole("listitem").filter({ hasText: nombre });
      await linea("Medialuna").first().getByRole("button", { name: "Compartido" }).click();
      await linea("Medialuna").first().getByRole("button", { name: "Cuenta 1" }).click();
      await linea("Medialuna").first().getByRole("button", { name: "Cuenta 2" }).click();
      await linea("Café").getByRole("button", { name: "Entero" }).click();
      await linea("Café").getByRole("button", { name: "Cuenta 1" }).click();
      await linea("Medialuna").nth(1).getByRole("button", { name: "Entero" }).click();
      await linea("Medialuna").nth(1).getByRole("button", { name: "Cuenta 2" }).click();
      await hoja.getByRole("button", { name: "Confirmar división" }).click();
      await pagina.getByText("Cuenta 1 · $ 900,00 · Pendiente").waitFor();
      const avisosAntes = await contar("aviso_de_anulacion");
      await pagina.getByRole("button", { name: "Cuenta 1", exact: true }).click();
      // El orden de la cuenta es el de la división: la parte compartida primero.
      await pagina.getByRole("button", { name: "Anular" }).first().click();
      const anular = pagina.getByRole("dialog");
      await anular.getByText("Esta parte queda sin cobrar: no la paga ninguna cuenta.").waitFor();
      await anular.getByLabel("Motivo", { exact: true }).fill("Se arrepintió");
      for (const tamano of [CELULAR, { width: 1280, height: 900 }]) {
        await pagina.setViewportSize(tamano);
        expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
      }
      await pagina.setViewportSize(CELULAR);
      await anular.getByRole("button", { name: "Anular" }).dblclick();
      await pagina.getByText("Cuenta 1 · $ 500,00 · Pendiente").waitFor();
      await pagina.getByText("Cuenta 2 · $ 1.200,00 · Pendiente").waitFor();
      expect(await contar("aviso_de_anulacion")).toBe(avisosAntes);
      await pagina.getByRole("button", { name: "Cuenta 2", exact: true }).click();
      await pagina.getByRole("button", { name: "Cerrar cuenta sin consumo" }).click();
      const cierre = pagina.getByRole("dialog");
      await cierre.getByText("Esta parte queda sin cobrar: no la paga ninguna cuenta.").waitFor();
      for (const tamano of [CELULAR, { width: 1280, height: 900 }]) {
        await pagina.setViewportSize(tamano);
        expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
      }
      await cierre.getByRole("button", { name: "Cancelar" }).click();
      await pagina.setViewportSize(CELULAR);
      vigilante.tomar();
    });

    it("SIN CAJA ABIERTA: al cobrar la mesa dice «Abrí la caja para cobrar» con el enlace a Caja, y «Cobrar» queda apagado", async () => {
      await mesaConPedido(14, 3, 6);
      await enviarYRecargar();
      // Cerrar la caja es otra pantalla: acá se saca la sesión sembrada, sin disparadores (solo esta transacción).
      const c = mundo.mundo.dueno;
      await c.query("begin");
      await c.query("set local session_replication_role = replica");
      await c.query("delete from sesion_caja where empresa_id = $1", [mundo.empresa]);
      await c.query("commit");
      await pagina.getByRole("button", { name: "Cobrar", exact: true }).click();
      await pagina.waitForURL(/\/cobrar$/);
      await pagina.getByText("Abrí la caja para cobrar").waitFor();
      // En el celular y en la computadora.
      for (const tamano of [CELULAR, { width: 1280, height: 900 }]) {
        await pagina.setViewportSize(tamano);
        await pagina.getByText("Abrí la caja para cobrar").waitFor();
        await pagina.getByRole("link", { name: "Abrir caja" }).waitFor();
        expect(await pagina.getByRole("button", { name: "Cobrar", exact: true }).isDisabled()).toBe(
          true,
        );
        expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
      }
      vigilante.tomar();
    });
  },
);
