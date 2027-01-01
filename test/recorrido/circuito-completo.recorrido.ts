import { randomUUID } from "node:crypto";
import { chromium, type Browser, type BrowserContext, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import { RUTA_DE_COBRAR_DEUDA } from "../../apps/web/ui/plantillas/cuenta-corriente/rutas-de-cuenta-corriente";
import { crearCasosDeUsoDeTarifas } from "../../src/modulos/tarifas/publico";
import { empresaId, personaId } from "../../src/primitivas/identificadores/marca";
import { sumarDiasCiviles } from "../../src/primitivas/tiempo/fecha-civil";
import { hoyDeNegocio } from "../integracion/reloj-de-la-corrida";
import { precioDeBase, productoDeBase } from "../integracion/catalogo-apoyo";
import { comoEmpresa } from "../integracion/entorno";
import {
  REGLAS_DE_RESERVAS,
  armarCasosDeReservas,
  crearEntornoDeReservas,
} from "../integracion/reservas-apoyo";
import { HOST_DEL_RECORRIDO, armarMundoDelRecorrido, type MundoDelRecorrido } from "./apoyo/mundo";
import { abrirElServicioDelSalon } from "./apoyo/servicio-abierto";
import { fijarElCorteDelRecorrido } from "./apoyo/corte-de-jornada";
import { prepararLaFacturacion } from "./apoyo/preparar-la-facturacion";
import { vigilar, violacionesGravesDeAxe, type Vigilante } from "./apoyo/vigilante";

/**
 * EL CIRCUITO COMPLETO de una estadía, con UNA sola reserva y por las pantallas, en la app REAL construida, con navegador y base reales y en un celular: lo que cada tramo deja es lo que el
 * siguiente encuentra. Tramo 1: cargar la reserva → ponerle precio → seña → entrada → consumo a la habitación → noches a la cuenta → factura de la estadía a una empresa, a cuenta. Tramo 2: cobro de una parte al huésped (solo lo que falta cobrar directo) → salida con saldo, que avisa y deja salir → la reserva y la cuenta dicen por qué sigue abierta → paga la empresa → paga el huésped y queda saldada. En cada paso se mira el saldo en la pantalla y en la base. Lo que mueve plata se toca DOS veces y deja UNA sola cosa.
 */
const valor = <T>(r: { ok: true; valor: T } | { ok: false; error: unknown }): T => {
  if (!r.ok) throw new Error(`se esperaba ok y fue ${JSON.stringify(r.error)}`);
  return r.valor;
};
const base = inject("baseDePruebas");
/** El secreto del proceso programado, solo para esta app descartable: la deuda de la factura la carga él, no la emisión. */
const SECRETO_DEL_CRON = randomUUID().replaceAll("-", "");
const CELULAR = { width: 390, height: 844 } as const;

describe.skipIf(base === null)("recorrido del circuito completo de una estadía", () => {
  let mundo: MundoDelRecorrido;
  let navegador: Browser;
  let contexto: BrowserContext;
  let pagina: Page;
  let vigilante: Vigilante;
  let reserva: string;
  let agencia: string;

  const contar = async (sql: string) =>
    Number((await mundo.mundo.dueno.query<{ n: string }>(sql, [mundo.empresa])).rows[0]?.n);
  const texto = async (sql: string) =>
    (await mundo.mundo.dueno.query<{ v: string }>(sql, [mundo.empresa])).rows[0]?.v;

  /** La habitación «101» con su armado, su cama y su tarifa: es configuración del hotel, no un paso del circuito. */
  const sembrarLaHabitacion = async (): Promise<void> => {
    const { propia } = mundo.mundo;
    const sucursal = (await texto(
      "select id as v from sucursal where empresa_id = $1 order by creado_en limit 1",
    )) as string;
    const persona = (await texto(
      "select persona_id as v from membresia where empresa_id = $1 and rol = 'GERENTE' limit 1",
    )) as string;
    const entorno = crearEntornoDeReservas(propia.base, 2);
    try {
      const casos = armarCasosDeReservas(entorno);
      const ctx = {
        ...comoEmpresa(empresaId(mundo.empresa), personaId(persona), mundo.mundo.marcaA),
        ahora: new Date(),
      };
      const tipo = await casos.crearTipoDeHabitacion(ctx, {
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
      });
      if (!tipo.ok) throw new Error(JSON.stringify(tipo.error));
      const habitacion = await casos.crearHabitacion(ctx, {
        id: randomUUID(),
        sucursalId: sucursal,
        nombre: "101",
        tipoId: tipo.valor.tipo.id,
      });
      if (!habitacion.ok) throw new Error(JSON.stringify(habitacion.error));
      // Sin un armado asignado, y con al menos una cama, «Cargar reserva» no ofrece la habitación.
      const armado = await casos.crearArmado(ctx, {
        id: randomUUID(),
        nombre: "Matrimonial",
        plazas: 2,
      });
      if (!armado.ok) throw new Error(JSON.stringify(armado.error));
      const cama = await casos.crearCama(ctx, {
        id: randomUUID(),
        nombre: "Doble",
        descripcion: "1 cama doble",
      });
      if (!cama.ok) throw new Error(JSON.stringify(cama.error));
      const conCama = await casos.definirCamasDelArmado(ctx, {
        armadoId: armado.valor.armado.id,
        camaIds: [cama.valor.cama.id],
      });
      if (!conCama.ok) throw new Error(JSON.stringify(conCama.error));
      const asignado = await casos.definirArmadosDeLaHabitacion(ctx, {
        habitacionId: habitacion.valor.habitacion.id,
        armadoIds: [armado.valor.armado.id],
      });
      if (!asignado.ok) throw new Error(JSON.stringify(asignado.error));
      // La tarifa del hotel: sin ella no hay con qué poner precio desde la reserva ni desde la cuenta.
      const tarifas = crearCasosDeUsoDeTarifas({
        transacciones: entorno,
        reglas: REGLAS_DE_RESERVAS,
      });
      const alojamiento = await productoDeBase(mundo.mundo.dueno, mundo.empresa, {
        nombre: "Alojamiento",
      });
      const tarifa = valor(
        await tarifas.crearTarifa(ctx, {
          id: randomUUID(),
          sucursalId: sucursal,
          nombre: "Mostrador",
          unidadDeCobro: "UNIDAD_NOCHE",
          redondeo: "100",
          conceptoBase: {
            id: randomUUID(),
            productoId: alojamiento,
            cobro: "POR_CANTIDAD_DE_ADULTOS",
          },
        }),
      ).tarifa;
      const periodo = valor(
        await tarifas.agregarPeriodo(ctx, {
          id: randomUUID(),
          tarifaId: tarifa.id,
          versionEsperada: tarifa.version,
          desde: hoyDeNegocio(),
          hasta: valor(sumarDiasCiviles(hoyDeNegocio(), 30)),
        }),
      );
      valor(
        await tarifas.cargarValores(ctx, {
          tarifaId: tarifa.id,
          versionEsperada: periodo.tarifa.version,
          valores: [
            {
              id: randomUUID(),
              periodoId: periodo.periodo.id,
              categoriaId: tipo.valor.tipo.id,
              productoId: alojamiento,
              clave: "ADULTOS",
              adultos: 2,
              importe: "10000",
            },
          ],
        }),
      );
    } finally {
      await entorno.cerrar();
    }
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
        "cuenta_corriente",
      ],
      perillas: {
        salon: { tipo: "INTERRUPTOR", encendida: true },
        // Sin fecha de corte, la factura a cuenta corriente no suma deuda (DEC-CCL-047).
        cargar_facturas_a_cuenta: { tipo: "INTERRUPTOR", encendida: true },
        corte_de_cargo_de_facturas: { tipo: "LIMITE", limite: 20260101 },
      },
      activarModulosEnDesarrollo: true,
      variables: { CRON_SECRET: SECRETO_DEL_CRON },
    });
    const c = mundo.mundo.dueno;
    const medialuna = await productoDeBase(c, mundo.empresa, { nombre: "Medialuna" });
    await precioDeBase(c, {
      empresa: mundo.empresa,
      producto: medialuna,
      precio: "800.00",
      desde: "2026-01-01T00:00:00.000Z",
    });
    await sembrarLaHabitacion();
    // La empresa a la que se le factura: un cliente del directorio.
    const persona = await texto(
      "select persona_id as v from membresia where empresa_id = $1 and rol = 'GERENTE' limit 1",
    );
    agencia = randomUUID();
    await c.query(
      `insert into parte (id, empresa_id, idempotencia_alta, naturaleza, nombre, creado_por, documento_tipo, documento_numero, condicion_iva)
       values ($1, $2, gen_random_uuid(), 'JURIDICA', 'Agencia Sur SA', $3, 'CUIT', '30712345671', 'RESPONSABLE_INSCRIPTO')`,
      [agencia, mundo.empresa, persona],
    );
    await c.query(
      "insert into parte_rol (empresa_id, parte_id, rol, activo) values ($1, $2, 'CUSTOMER', true)",
      [mundo.empresa, agencia],
    );
    await fijarElCorteDelRecorrido(c, mundo.empresa);
    await c.query(
      "insert into caja (empresa_id, sucursal_id, nombre) select $1, id, 'Caja 1' from sucursal where empresa_id = $1 order by creado_en limit 1",
      [mundo.empresa],
    );
    await c.query(
      "insert into medio_de_pago (empresa_id, tipo) values ($1, 'EFECTIVO') on conflict do nothing",
      [mundo.empresa],
    );
    // El cobro de señas nace apagado: la plataforma lo enciende para la empresa.
    await c.query(
      `insert into ajuste_de_perilla (tenant_id, empresa_id, perilla, numero, valor, vigente_desde, motivo, asignado_por)
       select tenant_id, id, 'cobro_de_senas', 1, '1', now(), 'recorrido', 'recorrido' from empresa where id = $1`,
      [mundo.empresa],
    );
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
    await prepararLaFacturacion(pagina, mundo.url);
    await pagina.goto(`${mundo.url}/caja`);
    await pagina.waitForLoadState("networkidle");
    await pagina.getByRole("button", { name: "Abrir caja" }).first().click();
    await pagina.getByLabel("Fondo inicial").fill("0");
    await pagina.getByRole("button", { name: "Abrir caja" }).last().click();
    await pagina.getByText("Abierta", { exact: true }).first().waitFor({ timeout: 30_000 });
    // La cuenta corriente de la empresa, habilitada por su pantalla.
    await pagina.goto(`${mundo.url}/caja/cuenta-corriente/habilitar`);
    await pagina.waitForLoadState("networkidle");
    await pagina.getByRole("combobox", { name: "Cliente" }).selectOption(agencia);
    await pagina.getByLabel("Plazo", { exact: true }).fill("30");
    await pagina.getByLabel("Límite", { exact: true }).fill("100000");
    await pagina.getByRole("button", { name: "Habilitar", exact: true }).click();
    await pagina.waitForURL(new RegExp(`/caja/cuenta-corriente/${agencia}$`));
  });
  afterAll(async () => {
    await navegador?.close();
    await mundo?.cerrar();
  });

  it("paso 1: «Cargar reserva» con DOBLE toque deja UNA reserva", async () => {
    await pagina.goto(`${mundo.url}/reservas/cargar-reserva`);
    await pagina.waitForLoadState("networkidle");
    const principal = pagina.getByRole("main");
    await principal.getByLabel("Titular", { exact: true }).fill("Gómez, Luz");
    await principal.getByLabel("Tipo de documento").selectOption({ label: "DNI" });
    await principal.getByLabel("Número de documento").fill("30123456");
    await principal
      .getByRole("group", { name: "Habitación 1" })
      .getByLabel("Habitación", { exact: true })
      .selectOption({ label: "101 · Doble" });
    expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
    await principal.getByRole("button", { name: "Guardar" }).dblclick();
    await pagina.waitForURL("**/reservas/calendario");
    expect(await contar("select count(*)::text as n from reserva where empresa_id = $1")).toBe(1);
    expect(vigilante.tomar()).toEqual([]);
  });

  it("paso 2: la reserva recién cargada no tiene precio: se le pone con la tarifa, con DOBLE toque", async () => {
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
    await pagina.waitForURL(/\/reservas\/reserva\?id=/);
    await pagina.waitForLoadState("networkidle");
    reserva = pagina.url();
    await pagina.getByRole("link", { name: "Ver cuenta" }).click();
    await pagina.waitForURL(/\/reservas\/cuenta\?/);
    await pagina.waitForLoadState("networkidle");
    await pagina.getByRole("link", { name: "Poner precio" }).click();
    await pagina.waitForURL(/\/reservas\/reserva\?/);
    await pagina.waitForLoadState("networkidle");
    await pagina.getByRole("button", { name: /^Poner precio/ }).click();
    const ventana = pagina.getByRole("dialog");
    await ventana.waitFor();
    expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
    await pagina.waitForTimeout(600);
    await ventana.getByRole("button", { name: "Guardar" }).dblclick();
    await ventana.waitFor({ state: "hidden" });
    await expect
      .poll(() =>
        texto(
          "select sum(importe)::text as v from renglon_pactado where empresa_id = $1 and estado = 'VIGENTE'",
        ),
      )
      .toBe("20000.00");
  });

  it("paso 3: seña con DOBLE toque, antes de tener ficha: un cobro y el saldo baja", async () => {
    await pagina.goto(reserva);
    await pagina.waitForLoadState("networkidle");
    await pagina.getByRole("link", { name: "Registrar cobro" }).click();
    await pagina.waitForURL(/\/reservas\/cobro\?/);
    await pagina.waitForLoadState("networkidle");
    await pagina.getByLabel("Importe", { exact: true }).fill("5000");
    await pagina.getByRole("button", { name: /^Cobrar \$\s?5\.000,00$/ }).dblclick();
    await pagina.waitForURL(/\/reservas\/cuenta\?/);
    await pagina.getByRole("heading", { name: "Cobros" }).waitFor();
    expect(
      await contar("select count(*)::text as n from cobro_de_reserva where empresa_id = $1"),
    ).toBe(1);
  });

  it("paso 4: entrada con DOBLE toque; queda en la casa y con ficha", async () => {
    await pagina.goto(reserva);
    await pagina.waitForLoadState("networkidle");
    await pagina.getByRole("button", { name: "Registrar entrada" }).click();
    const ventana = pagina.getByRole("dialog");
    await ventana.waitFor();
    await pagina.waitForTimeout(600);
    await ventana.getByRole("button", { name: "Registrar entrada" }).dblclick();
    await ventana.waitFor({ state: "hidden" });
    await expect
      .poll(() => texto("select estado as v from estadia where empresa_id = $1"))
      .toBe("EN_CASA");
    await pagina.waitForLoadState("networkidle");
    expect(
      await contar(
        "select count(*)::text as n from estadia where empresa_id = $1 and parte_id is not null",
      ),
    ).toBe(1);
    expect(vigilante.tomar()).toEqual([]);
  });

  it("paso 5: un consumo del salón se carga a la habitación", async () => {
    await pagina.goto(`${mundo.url}/salon/mesas/nueva`);
    await pagina.waitForLoadState("networkidle");
    await pagina.getByLabel("Número", { exact: true }).fill("7");
    await pagina.getByLabel(/^Columna/).fill("3");
    await pagina.getByLabel(/^Fila/).fill("2");
    await pagina.getByLabel(/^Sillas/).fill("4");
    await pagina.getByRole("button", { name: "Guardar" }).click();
    await pagina.waitForURL("**/salon/mesas");
    await pagina.goto(`${mundo.url}/salon`);
    await pagina.getByRole("link", { name: "Mesa 7" }).click();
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
    await pagina.getByRole("button", { name: "Cargar a la habitación" }).click();
    await pagina.getByRole("button", { name: /101 · Gómez, Luz/ }).click();
    await pagina.getByRole("button", { name: "Cargar a la habitación" }).dblclick();
    await pagina.getByText("Cargado a la habitación 101.").waitFor();
    expect(
      await contar("select count(*)::text as n from cargo_de_folio where empresa_id = $1"),
    ).toBe(1);
    expect(vigilante.tomar()).toEqual([]);
  });

  it("paso 6: las noches se pasan a la cuenta y el saldo es noches + consumo − seña", async () => {
    await pagina.goto(reserva);
    await pagina.waitForLoadState("networkidle");
    await pagina.getByRole("link", { name: "Ver cuenta" }).click();
    await pagina.waitForURL(/\/reservas\/cuenta\?/);
    await pagina.waitForLoadState("networkidle");
    await pagina.getByRole("button", { name: "Pasar las noches a la cuenta" }).dblclick();
    await expect
      .poll(() => contar("select count(*)::text as n from cargo_de_folio where empresa_id = $1"))
      .toBe(2);
    await pagina.reload();
    await pagina.getByText("Se puede pasar desde el").waitFor();
    // Noches $20.000 (una todavía sin pasar) + consumo $800 − seña $5.000.
    await pagina.getByText(/15\.800,00/).waitFor();
    expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
    expect(vigilante.tomar()).toEqual([]);
  });

  it("paso 7: factura de la estadía a una empresa, a cuenta", async () => {
    await pagina.getByRole("link", { name: "Emitir factura" }).click();
    await pagina.waitForURL(/\/reservas\/cuenta\/facturar\?/);
    await pagina.waitForLoadState("networkidle");
    await pagina.getByLabel("Documento", { exact: true }).selectOption({ label: "CUIT" });
    await pagina
      .getByRole("textbox", { name: /^(Número|CUIT|Documento)/ })
      .first()
      .fill("30712345671");
    await pagina.getByLabel("Nombre o razón social").fill("Agencia Sur SA");
    await pagina.getByLabel("Domicilio", { exact: true }).fill("Belgrano 100, Rosario");
    await pagina
      .getByLabel("Condición frente al IVA", { exact: true })
      .selectOption({ label: "IVA Responsable Inscripto" });
    await pagina.getByRole("checkbox", { name: "Cuenta Corriente" }).check();
    await pagina.getByRole("textbox", { name: "Cliente" }).fill("agencia");
    const elegir = pagina.getByRole("combobox", { name: "Cuenta Corriente" });
    await elegir.waitFor();
    await elegir.selectOption({
      label: await elegir.locator("option", { hasText: "Agencia Sur SA" }).innerText(),
    });
    expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
    await pagina.getByRole("button", { name: "Siguiente" }).click();
    await pagina.getByRole("region", { name: "Revisar" }).waitFor();
    await pagina.getByRole("button", { name: "Emitir factura" }).dblclick();
    await pagina.waitForURL(/\/facturacion\/comprobantes\/[0-9a-f-]{36}$/);
    await expect
      .poll(() => texto("select estado as v from comprobante where empresa_id = $1"), {
        timeout: 30_000,
      })
      .toBe("AUTORIZADO");
    expect(await contar("select count(*)::text as n from comprobante where empresa_id = $1")).toBe(
      1,
    );
    // La deuda la carga el proceso programado (en producción, cada 15 minutos de día y cada 2 horas de noche), no la emisión.
    const corrida = await pagina.evaluate<number>(
      `fetch("/api/trabajos/cron", { headers: { authorization: "Bearer ${SECRETO_DEL_CRON}" } }).then((r) => r.status)`,
    );
    expect(corrida).toBe(200);
    // La empresa debe el TOTAL: la seña es del huésped y solo se descuenta al mismo receptor (dueño, 29/12/2026).
    await expect
      .poll(() =>
        texto(
          `select importe::text as v from asiento_de_saldo where empresa_id = $1 and clase = 'CARGO_DE_FACTURA_A_CUENTA' and parte_id = '${agencia}'`,
        ),
      )
      .toBe("10800.00");
    expect(vigilante.tomar()).toEqual([]);
  });

  it("paso 8: el huésped paga solo hasta lo que falta cobrar directo, con DOBLE toque", async () => {
    await pagina.goto(reserva);
    await pagina.waitForLoadState("networkidle");
    await pagina.getByRole("link", { name: "Registrar cobro" }).click();
    await pagina.waitForURL(/\/reservas\/cobro\?/);
    await pagina.waitForLoadState("networkidle");
    const cobros = () =>
      contar("select count(*)::text as n from cobro_de_reserva where empresa_id = $1");
    const importe = pagina.getByLabel("Importe", { exact: true });
    // Saldo $15.800 = $10.800 de la empresa + $5.000 del huésped: la hoja propone solo lo del huésped, y de más en efectivo es vuelto.
    const cobrar5000 = pagina.getByRole("button", { name: /^Cobrar \$\s?5\.000,00$/ });
    await cobrar5000.waitFor();
    await importe.fill("6000");
    await cobrar5000.waitFor();
    expect(await cobros()).toBe(1);
    expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
    await importe.fill("3000");
    await pagina.getByRole("button", { name: /^Cobrar \$\s?3\.000,00$/ }).dblclick();
    await pagina.waitForURL(/\/reservas\/cuenta\?/);
    // Lo del huésped y lo de la empresa van separados.
    await pagina
      .getByText(/2\.000,00/)
      .first()
      .waitFor();
    await pagina
      .getByText(/10\.800,00/)
      .first()
      .waitFor();
    expect(await cobros()).toBe(2);
    vigilante.tomar();
  });

  it("paso 9: registrar la salida con saldo avisa cuánto queda y deja salir igual, con DOBLE toque", async () => {
    await pagina.goto(reserva);
    await pagina.waitForLoadState("networkidle");
    await pagina.getByRole("button", { name: "Registrar salida" }).click();
    const ventana = pagina.getByRole("dialog");
    await ventana.waitFor();
    // Lo que le falta pagar al huésped: lo de la empresa no se le pide.
    await ventana.getByText(/Queda un saldo de \$\s?2\.000,00/).waitFor();
    await ventana.getByRole("link", { name: "Cobrar ahora" }).waitFor();
    expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
    await pagina.waitForTimeout(700);
    await ventana.getByRole("button", { name: "Registrar la salida igual" }).dblclick();
    await ventana.waitFor({ state: "hidden" });
    await expect
      .poll(() => texto("select estado as v from estadia where empresa_id = $1"))
      .toBe("FINALIZADA");
    expect(
      await contar(
        "select count(*)::text as n from auditoria_empresa where empresa_id = $1 and accion = 'ESTADIA_SALIDA_REGISTRADA'",
      ),
    ).toBe(1);
    expect(
      await contar("select count(*)::text as n from cobro_de_reserva where empresa_id = $1"),
    ).toBe(2);
    expect(vigilante.tomar()).toEqual([]);
  });

  // Los importes se buscan en SU renglón (rótulo + importe): sueltos, «2.000,00» también está dentro de otros.
  const renglon = (patron: RegExp) => pagina.locator("p").filter({ hasText: patron });
  const FALTA_DEL_HUESPED = /^Falta cobrar\s*\$\s?2\.000,00$/;
  const PENDIENTE_DE_LA_EMPRESA =
    /^Facturado a Agencia Sur SA, factura \S+: pendiente\s*\$\s?10\.800,00$/;
  const verLaFicha = async () => {
    await pagina.goto(reserva);
    await pagina.waitForLoadState("networkidle");
  };
  const verLaCuenta = async () => {
    await verLaFicha();
    await pagina.getByRole("link", { name: "Ver cuenta", exact: true }).click();
    await pagina.waitForURL(/\/reservas\/cuenta\?/);
    await pagina.waitForLoadState("networkidle");
  };
  let hojaVieja: Page;
  const saldada = () => pagina.getByText("Saldada", { exact: true });
  const cobrosDeReserva = () =>
    contar("select count(*)::text as n from cobro_de_reserva where empresa_id = $1");
  const ingresos = () =>
    contar("select count(*)::text as n from movimiento_de_dinero where empresa_id = $1");
  const deudaDeLaEmpresa = () =>
    texto(
      `select coalesce(sum(s.tope - s.importe_imputado), 0)::numeric(14,2)::text as v
       from saldo_de_asiento s join asiento_de_saldo a on a.id = s.asiento_id
       where a.empresa_id = $1 and a.parte_id = '${agencia}' and a.clase = 'CARGO_DE_FACTURA_A_CUENTA'`,
    );

  it("paso 10: la empresa paga en «Cobrar deuda» con DOBLE toque, con el huésped todavía debiendo lo suyo", async () => {
    // Después de la salida, la ficha y la cuenta dicen por qué sigue abierta.
    await verLaFicha();
    await renglon(FALTA_DEL_HUESPED).waitFor();
    await renglon(PENDIENTE_DE_LA_EMPRESA).waitFor();
    await pagina.getByRole("link", { name: "Ver factura", exact: true }).waitFor();
    expect(await saldada().count()).toBe(0);
    expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
    await verLaCuenta();
    await renglon(FALTA_DEL_HUESPED).waitFor();
    await renglon(PENDIENTE_DE_LA_EMPRESA).waitFor();

    // La hoja propone solo lo del huésped, no el saldo con lo de la empresa. Queda ABIERTA en otra pestaña: es la pantalla vieja del paso 11.
    await verLaFicha();
    const enlace = pagina.getByRole("link", { name: "Registrar cobro", exact: true });
    const direccion = new URL((await enlace.getAttribute("href")) ?? "", pagina.url()).href;
    hojaVieja = await pagina.context().newPage();
    await hojaVieja.goto(direccion);
    await hojaVieja.waitForLoadState("networkidle");
    await hojaVieja.getByRole("button", { name: /^Cobrar \$\s?2\.000,00$/ }).waitFor();

    expect(await deudaDeLaEmpresa()).toBe("10800.00");
    const antes = await ingresos();
    await pagina.goto(new URL(RUTA_DE_COBRAR_DEUDA, reserva).href);
    await pagina.waitForLoadState("networkidle");
    await pagina.getByRole("searchbox", { name: "Buscar cliente" }).fill("agencia");
    await pagina.getByRole("button", { name: "Buscar", exact: true }).click();
    await pagina.getByRole("link", { name: "Agencia Sur SA", exact: true }).click();
    await pagina.getByText("Total que debe", { exact: true }).waitFor();
    await pagina.waitForLoadState("networkidle");
    expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
    await pagina.getByRole("textbox", { name: "Importe" }).fill("10800");
    await pagina.getByRole("button", { name: /^Cobrar \$\s?10\.800,00$/ }).dblclick();
    await pagina.getByText("Cobro registrado", { exact: true }).waitFor();
    expect(await ingresos()).toBe(antes + 1);
    expect(await deudaDeLaEmpresa()).toBe("0.00");
    expect(await cobrosDeReserva()).toBe(2);

    // Lo que pagó la empresa no vuelve a pedírsele al huésped: le faltan sus $2.000 y nada más.
    await verLaCuenta();
    await renglon(/^Saldo\s*\$\s?2\.000,00$/).waitFor();
    expect(await renglon(/^Facturado a /).count()).toBe(0);
    await verLaFicha();
    await renglon(FALTA_DEL_HUESPED).waitFor();
    expect(await renglon(/^Facturado a /).count()).toBe(0);
    expect(await saldada().count()).toBe(0);
    expect(vigilante.tomar()).toEqual([]);
  });

  it("paso 11: el huésped paga lo suyo y la reserva queda saldada; una hoja vieja ya no cobra", async () => {
    await verLaFicha();
    await pagina.getByRole("link", { name: "Registrar cobro", exact: true }).click();
    await pagina.waitForURL(/\/reservas\/cobro\?/);
    await pagina.waitForLoadState("networkidle");
    const importe = pagina.getByLabel("Importe", { exact: true });
    const antes = await ingresos();
    await importe.fill("2000");
    await pagina.getByRole("button", { name: /^Cobrar \$\s?2\.000,00$/ }).dblclick();
    await pagina.waitForURL(/\/reservas\/cuenta\?/);
    await renglon(/^Saldo\s*\$\s?0,00$/).waitFor();
    expect(await cobrosDeReserva()).toBe(3);
    expect(await ingresos()).toBe(antes + 1);
    expect(await deudaDeLaEmpresa()).toBe("0.00");
    vigilante.tomar();

    await verLaFicha();
    await saldada().waitFor();
    expect(await renglon(/^Falta cobrar/).count()).toBe(0);
    expect(await pagina.getByRole("link", { name: "Registrar cobro" }).count()).toBe(0);
    await pagina.getByRole("link", { name: "Ver cuenta", exact: true }).waitFor();

    // La hoja vieja todavía propone $2.000: el servidor rechaza, no cobra y deja ir a la cuenta.
    await hojaVieja.getByRole("button", { name: /^Cobrar \$\s?2\.000,00$/ }).click();
    await hojaVieja.getByText(/Al huésped se le puede cobrar hasta \$\s?0,00/).waitFor();
    await expect
      .poll(() => hojaVieja.getByRole("button", { name: /^Cobrar \$\s?0,00$/ }).isDisabled())
      .toBe(true);
    expect(await hojaVieja.getByText(/^Vuelto/).count()).toBe(0);
    await hojaVieja.getByRole("link", { name: "Ver cuenta", exact: true }).waitFor();
    expect(await violacionesGravesDeAxe(hojaVieja)).toEqual([]);
    expect(await cobrosDeReserva()).toBe(3);
    await hojaVieja.close();
    expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
    expect(vigilante.tomar()).toEqual([]);
  });
});
