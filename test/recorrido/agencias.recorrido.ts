import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { chromium, type Browser, type BrowserContext, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { empresaId, marcaComercialId, personaId } from "../../src/primitivas/identificadores/marca";
import { productoDeBase } from "../integracion/catalogo-apoyo";
import { comoEmpresa } from "../integracion/entorno";
import { crearCliente } from "../integracion/presupuestos-apoyo";
import {
  armarCasosDeReservas,
  crearEntornoDeReservas,
  salirIgual,
} from "../integracion/reservas-apoyo";
import { HOST_DEL_RECORRIDO, armarMundoDelRecorrido, type MundoDelRecorrido } from "./apoyo/mundo";
import { desbordeHorizontal } from "./apoyo/ancho";
import { abrirAreaDelMenu } from "./apoyo/menu";
import { vigilar, violacionesGravesDeAxe, type Vigilante } from "./apoyo/vigilante";

/**
 * «AGENCIAS Y COMISIONES» de punta a punta en la app REAL (DEC-RES-221): el gerente llega por el MENÚ, carga una agencia (doble toque = una), la pone en una reserva que ya salió, liquida (doble toque = una)
 * y anula. En cada paso: sin violaciones graves de accesibilidad y sin correrse de costado a 390 y 360 px ni con la letra en 28 px. El módulo está en desarrollo: se lee «disponible» SOLO en el proceso de
 * esta app. Con `PEDERNAL_CAPTURAS=<carpeta>` guarda las capturas.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 180_000 });
const CAPTURAS = process.env["PEDERNAL_CAPTURAS"] ?? "";

describe.skipIf(base === null)("recorrido de «Agencias y comisiones»", () => {
  let mundo: MundoDelRecorrido;
  let navegador: Browser;
  let contexto: BrowserContext;
  let pagina: Page;
  let vigilante: Vigilante;
  let reserva = "";
  let cliente = "";

  const contar = async (sql: string) =>
    Number((await mundo.mundo.dueno.query<{ n: string }>(sql, [mundo.empresa])).rows[0]?.n ?? "0");
  const agencias = () => contar("select count(*)::text as n from agencia where empresa_id = $1");
  const vigentes = () =>
    contar(
      "select count(*)::text as n from liquidacion_de_agencia where empresa_id = $1 and anulada_en is null",
    );

  /** Mira la pantalla en celular (390 y 360), con letra de 28 px y en escritorio. */
  const mirar = async (nombre: string) => {
    for (const [ancho, letra] of [
      [390, ""],
      [360, ""],
      [390, "28px"],
      [1280, ""],
    ] as const) {
      await pagina.setViewportSize({ width: ancho, height: 800 });
      await pagina.evaluate(`document.documentElement.style.fontSize = "${letra}"`);
      expect(await desbordeHorizontal(pagina), `${nombre} ${ancho} ${letra}`).toBeLessThanOrEqual(
        0,
      );
      if (CAPTURAS !== "") {
        mkdirSync(CAPTURAS, { recursive: true });
        await pagina.screenshot({
          path: join(CAPTURAS, `${nombre}-${ancho}${letra === "" ? "" : "-letra28"}.png`),
          fullPage: true,
        });
      }
    }
    expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
  };
  const dobleToque = async (nombre: string) => {
    const respuesta = pagina.waitForResponse((r) => r.request().method() === "POST");
    await pagina.getByRole("main").getByRole("button", { name: nombre, exact: true }).dblclick();
    await respuesta;
    await pagina.waitForLoadState("networkidle");
  };
  const porElMenu = async (destino: string) => {
    const menu = await abrirAreaDelMenu(pagina, "Ventas");
    await menu.getByRole("link", { name: destino, exact: true }).click();
    await pagina.getByRole("heading", { level: 1, name: destino }).waitFor();
    await pagina.waitForLoadState("networkidle");
  };

  beforeAll(async () => {
    if (base === null) return;
    mundo = await armarMundoDelRecorrido(base, {
      modulos: ["facturacion", "reservas", "clientes", "agencias"],
      activarModulosEnDesarrollo: true,
    });
    const { dueno, propia } = mundo.mundo;
    const persona = (
      await dueno.query<{ persona_id: string }>(
        "select persona_id from membresia where empresa_id = $1 limit 1",
        [mundo.empresa],
      )
    ).rows[0]?.persona_id as string;
    const sucursal = (
      await dueno.query<{ id: string }>(
        "select id from sucursal where empresa_id = $1 order by creado_en limit 1",
        [mundo.empresa],
      )
    ).rows[0]?.id as string;
    await crearCliente(dueno, { empresa: mundo.empresa, persona });
    cliente = (
      await dueno.query<{ nombre: string }>("select nombre from parte where empresa_id = $1", [
        mundo.empresa,
      ])
    ).rows[0]?.nombre as string;

    // La reserva de un huésped que ya entró, tiene precio y ya salió: por los casos de uso, como en la casa.
    const entorno = crearEntornoDeReservas(propia.base);
    const casos = armarCasosDeReservas(entorno);
    const marca = marcaComercialId(mundo.mundo.marcaA);
    const ctx = () => ({
      ...comoEmpresa(empresaId(mundo.empresa), personaId(persona), marca),
      ahora: new Date(),
    });
    const valor = <T>(r: { ok: boolean; valor?: T; error?: unknown }): T => {
      if (!r.ok) throw new Error(JSON.stringify(r.error));
      return r.valor as T;
    };
    const tipo = valor(
      await casos.crearTipoDeHabitacion(ctx(), {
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
      await casos.crearHabitacion(ctx(), {
        id: randomUUID(),
        sucursalId: sucursal,
        nombre: "101",
        tipoId: tipo,
      }),
    ).habitacion.id;
    // La fecha de hoy en Argentina.
    const dia = (n: number) =>
      new Date(Date.now() - 3 * 3_600_000 + n * 86_400_000).toISOString().slice(0, 10);
    const estadiaId = randomUUID();
    reserva = randomUUID();
    valor(
      await casos.crearReserva(ctx(), {
        id: reserva,
        habitaciones: [
          {
            id: estadiaId,
            habitacionId,
            entrada: dia(0),
            salida: dia(2),
            titular: "Ana Pérez",
            adultos: 2,
            menores: 0,
          },
        ],
      }),
    );
    const producto = await productoDeBase(dueno, mundo.empresa, { nombre: "Alojamiento" });
    valor(
      await casos.pactarPrecio(ctx(), {
        id: randomUUID(),
        estadiaId,
        productoId: producto,
        total: "100000.00",
      }),
    );
    valor(await casos.registrarEntrada(ctx(), { estadiaId }));
    valor(await salirIgual(casos, ctx(), estadiaId));
    await entorno.cerrar();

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

  it("carga una agencia desde el menú: doble toque en «Guardar» deja una", async () => {
    await pagina.goto(`${mundo.url}/`);
    await porElMenu("Agencias");
    await mirar("1-agencias-vacia");
    await pagina.getByLabel("Cliente").selectOption({ label: cliente });
    await pagina.getByLabel("Comisión (%)").fill("10");
    await dobleToque("Guardar");
    await pagina.getByText("Comisión (%): 10,00 %").waitFor();
    expect(await agencias()).toBe(1);
    await mirar("2-agencias");
    expect(vigilante.tomar()).toEqual([]);
  });

  it("la pone en la reserva con doble toque y muestra la comisión estimada", async () => {
    await pagina.goto(`${mundo.url}/reservas/reserva?id=${reserva}`);
    await pagina.waitForLoadState("networkidle");
    const bloque = pagina.getByRole("region", { name: "Agencia" });
    await bloque.getByLabel("Agencia").selectOption({ label: cliente });
    await dobleToque("Agregar agencia");
    await bloque.getByText("Comisión estimada: $ 10.000,00 (10,00 %)").waitFor();
    expect(
      await contar("select count(*)::text as n from agencia_en_reserva where empresa_id = $1"),
    ).toBe(1);
    await mirar("3-reserva-con-agencia");
    expect(vigilante.tomar()).toEqual([]);
  });

  it("elige y liquida con doble toque: queda una y lo dice; después la anula y vuelve a la lista", async () => {
    await porElMenu("Liquidaciones de agencias");
    await pagina.getByRole("main").getByRole("link", { name: cliente }).click();
    // Nace sin nada tildado.
    await pagina.getByText("Comisión calculada (0): $ 0,00").waitFor();
    await pagina.getByRole("checkbox", { name: "Todas" }).check();
    await pagina.getByText("Comisión calculada (1): $ 10.000,00").waitFor();
    await mirar("4-liquidar");
    await dobleToque("Liquidar");
    await pagina.getByText("No hay habitaciones para liquidar.").waitFor();
    await pagina.getByText("Liquidación anotada.").waitFor();
    expect(await vigentes()).toBe(1);
    await mirar("5-liquidada");
    await pagina.getByText("Anular liquidación", { exact: true }).first().click();
    await pagina.getByLabel("Motivo").fill("Se cargó mal");
    await dobleToque("Anular liquidación");
    await pagina.getByText("Se cargó mal").waitFor();
    await pagina.getByText("Comisión calculada (0): $ 0,00").waitFor();
    expect(await vigentes()).toBe(0);
    await mirar("6-anulada");
    expect(vigilante.tomar()).toEqual([]);
  });
});
