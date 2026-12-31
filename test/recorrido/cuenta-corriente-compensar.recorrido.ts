import { randomUUID } from "node:crypto";
import { chromium, type Browser, type BrowserContext, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import {
  RUTA_DE_LA_CUENTA_CORRIENTE,
  rutaDeLaFichaDeCuenta,
} from "../../apps/web/ui/plantillas/cuenta-corriente/rutas-de-cuenta-corriente";
import { armarTxDeSaldos } from "../../src/composicion/libro-de-saldos";
import { crearRepositoriosDeCuentaCorriente } from "../../src/modulos/cuenta_corriente/publico";
import { registrarAsientoEnTx } from "../../src/modulos/saldos_de_partes/publico";
import { importeDesdeTexto } from "../../src/primitivas/dinero/importe";
import { ARS } from "../../src/primitivas/dinero/moneda";
import { empresaId, personaId } from "../../src/primitivas/identificadores/marca";
import { comoEmpresa, crearEntornoDePrueba, type TxDePrueba } from "../integracion/entorno";
import { crearEscenario } from "../integracion/facturacion-apoyo";
import { ahoraDeLaCorrida } from "../integracion/reloj-de-la-corrida";
import { HOST_DEL_RECORRIDO, armarMundoDelRecorrido, type MundoDelRecorrido } from "./apoyo/mundo";
import { sembrarTicketsACuenta, type TicketsACuentaSembrados } from "./apoyo/tickets-a-cuenta";
import { vigilar, violacionesGravesDeAxe, type Vigilante } from "./apoyo/vigilante";

/**
 * «COMPENSAR CUENTAS» de punta a punta en la app REAL con un navegador real (D). Un cliente que también es proveedor: un ticket de $1.000 a cuenta (lo que nos debe) y una factura de $600 que le debemos
 * (cargada al libro). Desde la ficha: «Compensar cuentas» → $600 de cada lado, con DOBLE CLIC en «Compensar» (una sola compensación: dos asientos) → «Anular» con motivo y doble clic (un solo par de espejos y las
 * dos deudas vuelven a quedar abiertas). Lo que no ven las pruebas de componentes ni las de servidor: las páginas y acciones reales, la relectura de la página y que ningún componente rompa en el navegador.
 */
const base = inject("baseDePruebas");

describe.skipIf(base === null)("recorrido de cuenta corriente: compensar cuentas", () => {
  let mundo: MundoDelRecorrido;
  let navegador: Browser;
  let contexto: BrowserContext;
  let pagina: Page;
  let vigilante: Vigilante;
  let sembrado: TicketsACuentaSembrados;

  const ir = async (ruta: string) => {
    await pagina.goto(`${mundo.url}${ruta}`);
    await pagina.waitForLoadState("networkidle");
  };
  const consulta = async <T extends Record<string, unknown>>(texto: string, p: unknown[] = []) =>
    (await mundo.mundo.dueno.query<T>(texto, p)).rows;
  const asientos = async (donde: string) =>
    (
      await consulta<{ n: string }>(
        `select count(*)::text as n from asiento_de_saldo where empresa_id = $1 and parte_id = $2 and clase = 'COMPENSACION' and ${donde}`,
        [mundo.empresa, sembrado.clienteId],
      )
    )[0]?.n;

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
    // Datos fiscales y punto de venta, como en `facturacion-ticket.recorrido.ts`: la venta se factura antes de compensarla.
    const fila = async <T extends Record<string, unknown>>(texto: string): Promise<T> =>
      (await consulta<T>(texto, [mundo.empresa]))[0] as T;
    const { cuit, tenant_id: tenant } = await fila<{ cuit: string; tenant_id: string }>(
      "select cuit, tenant_id from empresa where id = $1",
    );
    await crearEscenario(mundo.mundo.dueno, {
      mundo: {
        tenant,
        empresa: mundo.empresa,
        cuit,
        sucursal: (await fila<{ id: string }>("select id from sucursal where empresa_id = $1")).id,
        persona: (
          await fila<{ persona_id: string }>(
            "select persona_id from membresia where empresa_id = $1",
          )
        ).persona_id,
        emisor: (
          await fila<{ id: string }>("select id from emisor where empresa_id = $1 and es_principal")
        ).id,
      },
      razonSocial: "Panadería Zulú SA",
    });
    sembrado = await sembrarTicketsACuenta(mundo, { precio: "1000.00", cantidad: 1 });
    // El mismo cliente es también proveedor, con una factura de $600 que le debemos (un cargo A_PAGAR del libro).
    const dueno = mundo.mundo.dueno;
    const persona = (
      await dueno.query<{ persona_id: string }>(
        "select persona_id from membresia where empresa_id = $1 limit 1",
        [mundo.empresa],
      )
    ).rows[0]?.persona_id as string;
    const sucursal = (
      await dueno.query<{ id: string }>("select id from sucursal where empresa_id = $1 limit 1", [
        mundo.empresa,
      ])
    ).rows[0]?.id as string;
    await dueno.query(
      "insert into parte_rol (empresa_id, parte_id, rol, activo) values ($1, $2, 'PROVEEDOR', true)",
      [mundo.empresa, sembrado.clienteId],
    );
    const entorno = crearEntornoDePrueba(mundo.mundo.propia.base, 2, (tx: TxDePrueba) => {
      const { asientos: a, imputaciones, saldos } = armarTxDeSaldos(tx.db);
      return {
        ...tx,
        ...crearRepositoriosDeCuentaCorriente(tx.db),
        asientos: a,
        imputaciones,
        saldos,
      } as TxDePrueba;
    });
    try {
      const ctx = {
        ...comoEmpresa(empresaId(mundo.empresa), personaId(persona), mundo.mundo.marcaA),
        ahora: ahoraDeLaCorrida(),
      };
      const importe = importeDesdeTexto(ARS, "600.00");
      const r = await entorno.ejecutar({ contexto: ctx }, async (tx) =>
        registrarAsientoEnTx(tx as never, ctx as never, {
          parteId: sembrado.clienteId,
          sentido: "A_PAGAR",
          clase: "CARGO_DE_FACTURA_DE_COMPRA",
          importe,
          origen: { tipo: "pruebas.cargo", id: randomUUID(), orden: 1 },
          venceEl: null,
          clave: randomUUID(),
          hechoEn: ctx.ahora,
          distribucion: [{ centroDeCosto: sucursal, importe }],
        }),
      );
      if (!r.ok) throw new Error(`no se pudo cargar la factura: ${JSON.stringify(r.error)}`);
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

  it("compensar $600 de cada lado (doble clic) y anularlo (doble clic): un solo par de asientos y de espejos", async () => {
    const c = sembrado.clienteId;
    await ir(rutaDeLaFichaDeCuenta(c));
    await pagina.getByRole("link", { name: "Compensar cuentas", exact: true }).click();
    await pagina.waitForURL(`**${RUTA_DE_LA_CUENTA_CORRIENTE}/${c}/compensar`);
    await pagina.waitForLoadState("networkidle");
    expect(await violacionesGravesDeAxe(pagina)).toEqual([]);

    await pagina.getByText(/^Cliente: /).waitFor();
    await pagina.getByRole("heading", { name: "Resultado" }).waitFor();
    const importes = pagina.getByRole("textbox", { name: /^Importe a compensar/ });
    await importes.nth(0).fill("600");
    await importes.nth(1).fill("500");
    await pagina.getByText("Los dos lados tienen que sumar lo mismo", { exact: true }).waitFor();
    expect(await pagina.getByRole("button", { name: "Compensar", exact: true }).isDisabled()).toBe(
      true,
    );
    await importes.nth(1).fill("600");
    await pagina.getByRole("textbox", { name: "Referencia", exact: true }).fill("Acuerdo del mes");

    // La venta todavía no tiene factura (A-78): el servidor no escribe nada y lo dice. En el celular, el segundo toque de un doble toque no puede caer en «Facturar».
    const escritorio = pagina.viewportSize() ?? { width: 1280, height: 720 };
    const compensar = () => pagina.getByRole("button", { name: "Compensar", exact: true });
    for (const ancho of [390, 360, 412]) {
      await pagina.setViewportSize({ width: ancho, height: 844 });
      // [demora entre toques, a qué altura del botón se toca]: arriba, al medio y abajo, que es donde caía otro enlace.
      for (const [demora, alto] of [
        [100, 0.2],
        [150, 0.9],
        [200, 0.5],
        [300, 0.9],
        [450, 0.2],
        [700, 0.9],
      ] as const) {
        // Cada intento arranca con la hoja recién abierta, sin aviso: es cuando el aviso nuevo corre lo que hay debajo del dedo.
        await ir(`${RUTA_DE_LA_CUENTA_CORRIENTE}/${c}/compensar`);
        await importes.nth(0).fill("600");
        await importes.nth(1).fill("600");
        await compensar().scrollIntoViewIfNeeded();
        const caja = await compensar().boundingBox();
        expect(caja).not.toBeNull();
        const x = (caja?.x ?? 0) + (caja?.width ?? 0) / 2;
        const y = (caja?.y ?? 0) + (caja?.height ?? 0) * alto;
        await pagina.mouse.click(x, y);
        await pagina.waitForTimeout(demora);
        await pagina.mouse.click(x, y);
        await pagina.getByText(/Facturá primero esta venta\. Después compensala\./).waitFor();
        await pagina.getByRole("link", { name: "Facturar", exact: true }).waitFor();
        // Si el segundo toque cayó en un enlace, la navegación tarda un momento: se la espera antes de mirar dónde quedó.
        await pagina.waitForTimeout(1_000);
        await pagina.waitForLoadState("networkidle");
        expect(pagina.url()).toContain(`/${c}/compensar`);
        expect(await importes.nth(0).inputValue()).not.toBe("");
      }
    }
    expect(await asientos("anula_a is null")).toBe("0");
    // Desde el aviso se llega directo a facturar esa venta (A-78, cita 3, punto 7); ARCA (simulada) la autoriza y recién ahí se compensa.
    await pagina.setViewportSize(escritorio);
    await pagina.getByRole("link", { name: "Facturar", exact: true }).click();
    await pagina.waitForURL(
      `**/facturacion/comprobantes/emitir/venta/${sembrado.tickets[0]?.ticketId}`,
    );
    await pagina.waitForLoadState("networkidle");
    // El cliente de la venta viene propuesto; a su ficha le faltan el domicilio y la condición de IVA.
    await pagina.getByRole("textbox", { name: "Domicilio" }).fill("Belgrano 100, Neuquén");
    await pagina
      .getByRole("combobox", { name: "Condición frente al IVA" })
      .selectOption({ label: "IVA Responsable Inscripto" });
    await pagina.getByRole("checkbox", { name: "Contado" }).check();
    await pagina.getByRole("button", { name: "Siguiente" }).click();
    await pagina.getByRole("button", { name: "Emitir factura" }).click();
    await pagina.waitForURL(/\/facturacion\/comprobantes\/[0-9a-f-]{36}$/);
    await expect
      .poll(
        async () =>
          (
            await consulta<{ estado: string }>(
              "select estado from comprobante where empresa_id = $1",
              [mundo.empresa],
            )
          ).map((r) => r.estado),
        { timeout: 30_000 },
      )
      .toEqual(["AUTORIZADO"]);
    await ir(`${RUTA_DE_LA_CUENTA_CORRIENTE}/${c}/compensar`);
    await importes.nth(0).fill("600");
    await importes.nth(1).fill("600");
    await pagina.getByRole("textbox", { name: "Referencia", exact: true }).fill("Acuerdo del mes");
    await compensar().dblclick();
    // La página se relee: la lista de compensaciones hechas dice que ya es la hoja nueva.
    await pagina.getByRole("heading", { name: "Compensaciones hechas" }).waitFor();
    expect(await asientos("anula_a is null")).toBe("2");
    expect(await violacionesGravesDeAxe(pagina)).toEqual([]);

    // En el celular la compensación hecha es un bloque: el motivo y «Anular» quedan dentro de la pantalla.
    const tamano = pagina.viewportSize() ?? { width: 1280, height: 720 };
    await pagina.setViewportSize({ width: 390, height: 844 });
    for (const control of [
      pagina.getByRole("textbox", { name: "Motivo de la anulación (obligatorio)" }),
      pagina.getByRole("button", { name: "Anular", exact: true }),
    ]) {
      const caja = await control.boundingBox();
      expect(caja).not.toBeNull();
      expect((caja?.x ?? 0) + (caja?.width ?? 0)).toBeLessThanOrEqual(390);
    }
    await pagina.setViewportSize(tamano);

    await pagina
      .getByRole("textbox", { name: "Motivo de la anulación (obligatorio)" })
      .fill("Se cargó por error");
    await pagina.getByRole("button", { name: "Anular", exact: true }).dblclick();
    await pagina
      .getByRole("heading", { name: "Compensaciones hechas" })
      .waitFor({ state: "detached" });
    expect(await asientos("anula_a is not null")).toBe("2");
    const abierto = await consulta<{ v: string }>(
      `select coalesce(sum(s.tope - s.importe_imputado), 0)::text as v from saldo_de_asiento s join asiento_de_saldo a on a.id = s.asiento_id and a.empresa_id = s.empresa_id
        where a.empresa_id = $1 and a.parte_id = $2 and a.clase in ('CARGO_DE_VENTA_A_CUENTA', 'CARGO_DE_FACTURA_DE_COMPRA')`,
      [mundo.empresa, c],
    );
    // Las dos deudas vuelven a quedar abiertas: $1.000 que nos debe y $600 que le debemos.
    expect(abierto).toEqual([{ v: "1600.00" }]);
    // En el celular la página no se desplaza hacia el costado: las tablas anchas lo hacen dentro de su caja.
    await pagina.setViewportSize({ width: 390, height: 844 });
    await ir(`${RUTA_DE_LA_CUENTA_CORRIENTE}/${c}/compensar`);
    await pagina.waitForLoadState("networkidle");
    expect(
      await pagina.evaluate<number>("document.documentElement.scrollWidth"),
    ).toBeLessThanOrEqual(390);
    // Cada movimiento es un bloque: el campo termina dentro de la pantalla, sin deslizar ninguna caja.
    for (const campo of await pagina.getByRole("textbox", { name: /^Importe a compensar/ }).all()) {
      const caja = await campo.boundingBox();
      expect((caja?.x ?? 0) + (caja?.width ?? 0)).toBeLessThanOrEqual(390);
      expect(caja?.x ?? -1).toBeGreaterThanOrEqual(0);
    }
    const despues = await pagina.getByRole("rowheader", { name: "Saldo después" }).boundingBox();
    expect(despues).not.toBeNull();
    expect((despues?.x ?? 0) + (despues?.width ?? 0)).toBeLessThanOrEqual(390);
    expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
    // La dirección escrita entera (constante y plantilla): así la lee la regla de recorrido por pantalla.
    await ir(`${RUTA_DE_LA_CUENTA_CORRIENTE}/${c}/compensar`);
    expect(vigilante.tomar()).toEqual([]);
  });

  it("«Configuración»: desde Cuenta, «Facturar antes de cobrar» viene encendida con el plan y se apaga con doble toque (un solo cambio)", async () => {
    await ir("/cuenta");
    await pagina.getByRole("link", { name: "Configuración", exact: true }).first().click();
    await pagina.waitForURL(`${mundo.url}/configuracion`);
    await pagina.waitForLoadState("networkidle");
    const fila = pagina
      .getByRole("main")
      .getByRole("listitem")
      .filter({ has: pagina.getByRole("heading", { name: "Facturar antes de cobrar" }) });
    // Sin el plan no se puede encender; con el plan rige sin que el negocio toque nada.
    expect(await fila.getByRole("button", { name: "Encender" }).isDisabled()).toBe(true);
    await mundo.mundo.dueno.query(
      `insert into ajuste_de_perilla (tenant_id, empresa_id, perilla, numero, valor, vigente_desde, motivo, asignado_por, creado_en)
       select tenant_id, id, 'facturar_antes_de_cobrar', 1, '1', $2, 'prueba', 'prueba', $2 from empresa where id = $1`,
      [mundo.empresa, "2020-01-01T00:00:00Z"],
    );
    await pagina.reload();
    await pagina.waitForLoadState("networkidle");
    await fila.getByText("Encendido", { exact: true }).waitFor();
    await fila.getByRole("button", { name: "Apagar" }).dblclick();
    await fila.getByText("Apagado", { exact: true }).waitFor();
    expect(
      await consulta<{ n: string }>(
        "select count(*)::text as n from interruptor_de_empresa where empresa_id = $1 and clave = 'facturar_antes_de_cobrar'",
        [mundo.empresa],
      ),
    ).toEqual([{ n: "1" }]);
    expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
    expect(vigilante.tomar()).toEqual([]);
  });
});
