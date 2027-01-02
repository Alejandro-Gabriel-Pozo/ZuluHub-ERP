import {
  crearCobranzaACuenta,
  crearConsultasDeLaCobranzaACuenta,
  crearLecturasDeSenasAplicadas,
} from "../../src/composicion/cobranza-a-cuenta";
import { deshacerLaSena, hojaDelSaldoAFavor } from "../../src/composicion/saldo-a-favor-web";
import { armarDeshacerSenaAplicada } from "../../src/modulos/cuenta_corriente/casos-de-uso/deshacer-sena-aplicada";
import { crearCasosDeUsoDeFacturacion } from "../../src/modulos/fiscal/publico";
import { facturaManual } from "./facturacion-casos-apoyo";
import { PERMISOS_DE_EMPRESA } from "../../src/capacidades/permisos/empresa";
import { ticketsPorCobranzaDeLaComposicion } from "../../src/composicion/cierre-de-caja";
import { armarConsultasDeReservas, salirIgual } from "./reservas-apoyo";
import { crearConsultasDeCaja } from "../../src/modulos/caja/publico";
import { crearDevolucionDeCobroDeReservas } from "../../src/composicion/devolucion-de-cobro-de-reservas";
import { crearAnulacionDeCobroDeReservas } from "../../src/composicion/anulacion-de-cobro-de-reservas";
import { verFacturaDeEstadia } from "../../src/composicion/factura-de-estadia-web";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import {
  puntoDeVentaId,
  type ComprobanteId,
  type EntradaDeFacturaDeOrigen,
} from "../../src/modulos/fiscal/publico";
import { cantidadDesdeTexto } from "../../src/primitivas/cantidad/cantidad";
import { ARS } from "../../src/primitivas/dinero/moneda";
import { precioUnitarioDesdeTexto } from "../../src/primitivas/dinero/precio-unitario";
import { sucursalId } from "../../src/primitivas/identificadores/marca";
import { fechaCivilDesdeTexto, sumarDiasCiviles } from "../../src/primitivas/tiempo/fecha-civil";
import { EmisionFalsa } from "../utilidades/emision-falsa";
import { consumidorFinal, receptorInscripto, renglon } from "../utilidades/facturacion";
import { crearBaseAparte } from "./entorno";
import { crearComprobante } from "./facturacion-apoyo";
import {
  RelojDePrueba,
  casosDeFacturacion,
  crearEntornoDeFacturacion,
  crearEscenarioDeCasos,
  notaManual,
  type EscenarioDeCasos,
} from "./facturacion-casos-apoyo";
import {
  emitirFacturaDeEstadia,
  type EntradaDeFacturaDeEstadia,
} from "../../src/composicion/factura-de-estadia";
import { previsualizarFacturaDeEstadia } from "../../src/composicion/vista-previa-de-la-factura-de-estadia";
import type { TxDeApp } from "../../src/composicion/conexiones";
import type { ContextoOperativo } from "../../src/contexto/contexto";
import type { Transacciones } from "../../src/puertos/transacciones";
import { ayudantesDeHabitaciones } from "./consumos-apoyo";
import { ahoraDeLaCorrida } from "./reloj-de-la-corrida";
import { montarSalon, type MundoDeSalon } from "./salon-apoyo";
import { escenarioFacturable, receptorConsumidorFinal } from "./ventas-facturar-apoyo";
import { crearCobroDeReservas } from "../../src/composicion/cobro-de-reservas";
import { importeATexto, importeDesdeTexto } from "../../src/primitivas/dinero/importe";
import { crearVerElFolio } from "../../src/composicion/folio-de-la-estadia";
import { REGLAS_DE_PRUEBA_CON_CUENTA_CORRIENTE } from "./ventas-apoyo";
import { verLosFoliosDeLasEstadias } from "../../src/composicion/folio-de-la-estadia-web";
import { verLoACuentaAlSalir } from "../../src/composicion/salida-de-la-reserva-web";
import { facturasACuentaPendientesEnTx } from "../../src/composicion/facturas-a-cuenta-de-la-estadia";
import { emitirFacturaDeSena } from "../../src/composicion/factura-de-sena";
import {
  emitirFacturaDeRetencion,
  verRetencionPorFacturar,
} from "../../src/composicion/factura-de-retencion";
import { personaConRolPropio } from "./roles-propios-apoyo";
import { crearResolucionDeSenaDeReservas } from "../../src/composicion/resolucion-de-sena-de-reservas";
import { listarEstadiasPendientes } from "../../src/composicion/estadias-pendientes-de-facturar";
import { emitirDesdeSena, verSenaAFacturar } from "../../src/composicion/factura-de-sena-web";
import { crearManejadorDeCargarFacturaACuenta } from "../../src/composicion/facturas-a-cuenta";
import { crearVerLasCuentasAbiertas } from "../../src/composicion/cuentas-abiertas";
import { folioDeLasDosManeras } from "./folio-en-lote-apoyo";
import { armarConexiones, type Conexiones } from "../../src/composicion/conexiones";
import { encolarFacturasACuenta } from "../../src/composicion/facturas-a-cuenta";
import { TRABAJO_CARGAR_FACTURA_A_CUENTA } from "../../src/composicion/barrido-de-facturas-a-cuenta";
import {
  TRABAJO_APLICAR_NOTA_DE_CREDITO,
  crearManejadorDeAplicarNotaDeCredito,
  encolarNotasDeCredito,
} from "../../src/composicion/notas-de-credito-a-cuenta";
import { crearConsultasDeRevision } from "../../src/modulos/revision/publico";
import type { EmpresaId } from "../../src/primitivas/identificadores/marca";
import { comoEmpresa } from "./entorno";
import { asignarPlan, crearPlanPublicado } from "./marcas-apoyo";
import { FECHA_DE_NEGOCIO, nuevoId, valorDe } from "./ventas-apoyo";

/**
 * La factura del alojamiento de una estadía (PR 1): la puerta de «un documento ajeno» con origen `RESERVA`, concepto SERVICIOS y su período. Con la base real, el rol limitado de la
 * aplicación y ARCA siempre falsa. Cubre: A y B con $200.000 en 3 noches (IVA incluido: la suma da exacta), dos a la vez sobre la misma estadía (una sola factura), repetir, el período
 * obligatorio para la estadía y prohibido para los demás orígenes, el origen desconocido que la base sigue rechazando, ARCA sin respuesta (ni se libera ni toma otro número por
 * antigüedad: la «guarda de 10 días») y el rechazo (la reemisión usa otro origen y sale una sola); la reversión frena con datos.
 */

const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 120_000 });

const fecha = (texto: string) => {
  const r = fechaCivilDesdeTexto(texto);
  if (!r.ok) throw new Error(r.error);
  return r.valor;
};
const exito = <T>(r: { ok: true; valor: T } | { ok: false; error: unknown }): T => {
  if (!r.ok) throw new Error(`tenía que ser un éxito: ${JSON.stringify(r.error)}`);
  return r.valor;
};

describe.skipIf(base === null)("factura del alojamiento de una estadía", () => {
  let propia: Awaited<ReturnType<typeof crearBaseAparte>>;
  let dueno: pg.Client;
  let entorno: ReturnType<typeof crearEntornoDeFacturacion>;

  beforeAll(async () => {
    if (base === null) return;
    propia = await crearBaseAparte(base);
    entorno = crearEntornoDeFacturacion(propia.base, 16);
    dueno = new pg.Client({ connectionString: propia.base.dueno });
    await dueno.connect();
  });
  afterAll(async () => {
    await dueno.end();
    await entorno.cerrar();
    await propia.destruir();
  });

  async function preparar() {
    const e = await crearEscenarioDeCasos(dueno, propia.base);
    const reloj = new RelojDePrueba(new Date());
    const falsa = new EmisionFalsa();
    const casos = casosDeFacturacion(
      entorno,
      { HOMOLOGACION: falsa, PRODUCCION: new EmisionFalsa() },
      reloj,
    );
    const como = () => e.como(reloj.ahora());
    const validar = (id: ComprobanteId) =>
      casos.validarComprobante(e.sistema(reloj.ahora()), { comprobanteId: id });
    const reconciliar = () => casos.reconciliarComprobantes(e.sistema(reloj.ahora()));
    return { e, reloj, falsa, casos, como, validar, reconciliar };
  }

  /** $200.000,00 en 3 noches con IVA incluido (21 %): el reparto de centavos da 66.666,67 + 66.666,67 + 66.666,66. */
  const noches = ["66666.67", "66666.67", "66666.66"];
  const deEstadia = (
    e: EscenarioDeCasos,
    cambios: Partial<EntradaDeFacturaDeOrigen> = {},
  ): EntradaDeFacturaDeOrigen => ({
    condicionDeVenta: ["CONTADO"],
    origen: { tipo: "RESERVA", id: randomUUID() },
    comprobanteId: randomUUID(),
    puntoDeVentaId: puntoDeVentaId(e.pv),
    sucursalEsperadaId: sucursalId(e.sucursal),
    receptor: consumidorFinal,
    renglones: noches.map((precio, i) => ({
      descripcion: `Alojamiento, noche ${i + 1}`,
      cantidad: cantidadDesdeTexto("1"),
      unidad: null,
      codigo: null,
      precioUnitario: precioUnitarioDesdeTexto(precio),
      alicuota: "21",
    })),
    totalEsperado: importeDesdeTexto(ARS, "200000.00"),
    servicio: {
      desde: fecha("2026-12-01"),
      hasta: fecha("2026-12-04"),
      vencimientoDePago: fecha("2099-12-31"),
    },
    ...cambios,
  });

  const delOrigen = async (e: EscenarioDeCasos, id: string) =>
    (
      await dueno.query<{ id: string; estado: string }>(
        "select id, estado from comprobante where empresa_id = $1 and origen_tipo = 'RESERVA' and origen_id = $2 order by creado_en",
        [e.empresa, id],
      )
    ).rows;

  it.each([
    ["B", consumidorFinal, "FACTURA_B"],
    ["A", receptorInscripto, "FACTURA_A"],
  ] as const)(
    "letra %s: nace como servicio con su período y la suma da exacta ($200.000 en 3 noches)",
    async (_letra, receptor, tipo) => {
      const p = await preparar();
      const entrada = deEstadia(p.e, { receptor });
      const salida = exito(await p.casos.emitirFacturaDeOrigen(p.como(), entrada));
      expect(salida).toMatchObject({ tipo, total: "200000.00", yaExistia: false });
      const fila = (
        await dueno.query<Record<string, string>>(
          `select concepto, modo_de_precio, to_char(servicio_desde, 'YYYY-MM-DD') as desde, to_char(servicio_hasta, 'YYYY-MM-DD') as hasta,
                  (neto_gravado + iva)::text as neto_mas_iva, total::text as total,
                  (select sum(importe)::text from comprobante_linea l where l.comprobante_id = c.id) as lineas
             from comprobante c where id = $1`,
          [entrada.comprobanteId],
        )
      ).rows[0];
      expect(fila).toEqual({
        concepto: "SERVICIOS",
        modo_de_precio: "IVA_INCLUIDO",
        desde: "2026-12-01",
        hasta: "2026-12-04",
        neto_mas_iva: "200000.00",
        total: "200000.00",
        lineas: "200000.00",
      });
    },
  );

  it("dos personas facturan la misma estadía a la vez (con ids distintos): una sola factura y las dos reciben la misma", async () => {
    for (let ronda = 0; ronda < 15; ronda += 1) {
      const p = await preparar();
      const entrada = deEstadia(p.e);
      const [uno, dos] = await Promise.all([
        p.casos.emitirFacturaDeOrigen(p.como(), entrada),
        p.casos.emitirFacturaDeOrigen(p.como(), { ...entrada, comprobanteId: randomUUID() }),
      ]);
      expect(exito(uno).comprobanteId).toBe(exito(dos).comprobanteId);
      expect(await delOrigen(p.e, entrada.origen.id)).toHaveLength(1);
    }
  });

  it("repetir el mismo pedido da yaExistia sin escribir; con otro período, CLAVE_REUTILIZADA", async () => {
    const p = await preparar();
    const entrada = deEstadia(p.e);
    exito(await p.casos.emitirFacturaDeOrigen(p.como(), entrada));
    expect(exito(await p.casos.emitirFacturaDeOrigen(p.como(), entrada)).yaExistia).toBe(true);
    expect(
      await p.casos.emitirFacturaDeOrigen(p.como(), {
        ...entrada,
        servicio: {
          desde: fecha("2026-12-01"),
          hasta: fecha("2026-12-05"),
          vencimientoDePago: fecha("2099-12-31"),
        },
      }),
    ).toEqual({ ok: false, error: "CLAVE_REUTILIZADA" });
    expect(await delOrigen(p.e, entrada.origen.id)).toHaveLength(1);
  });

  it("la estadía exige período, y sin período no se puede pedir «productos y servicios»: ORIGEN_INVALIDO sin escribir", async () => {
    const p = await preparar();
    const conPeriodo = deEstadia(p.e);
    const sinPeriodo: EntradaDeFacturaDeOrigen = {
      origen: conPeriodo.origen,
      comprobanteId: conPeriodo.comprobanteId,
      puntoDeVentaId: conPeriodo.puntoDeVentaId,
      sucursalEsperadaId: conPeriodo.sucursalEsperadaId,
      receptor: conPeriodo.receptor,
      renglones: conPeriodo.renglones,
      condicionDeVenta: conPeriodo.condicionDeVenta,
      totalEsperado: conPeriodo.totalEsperado,
    };
    // Un ticket sí admite período desde 0426 (venta de servicios: `ventas-facturar-servicios.test.ts`), pero no la mezcla sin él.
    const ticketMezclaSinPeriodo: EntradaDeFacturaDeOrigen = {
      ...sinPeriodo,
      origen: { tipo: "EJEMPLAR_DE_TICKET", id: randomUUID() },
      incluyeProductos: true,
    };
    // Los demás orígenes que son servicio siguen exigiéndolo, uno por uno.
    const serviciosSinPeriodo = (
      [
        "REEMISION_DE_RESERVA",
        "SENA_DE_ESTADIA",
        "REEMISION_DE_SENA_DE_ESTADIA",
        "RETENCION_DE_SENA",
      ] as const
    ).map((tipo) => ({ ...sinPeriodo, origen: { tipo, id: randomUUID() } }));
    for (const entrada of [sinPeriodo, ...serviciosSinPeriodo, ticketMezclaSinPeriodo]) {
      expect(await p.casos.emitirFacturaDeOrigen(p.como(), entrada)).toEqual({
        ok: false,
        error: "ORIGEN_INVALIDO",
      });
    }
    expect(await delOrigen(p.e, sinPeriodo.origen.id)).toEqual([]);
  });

  it("la base sigue rechazando un origen que no está en la lista", async () => {
    const p = await preparar();
    await expect(crearComprobante(dueno, p.e, { origen_tipo: "ESTADIA" })).rejects.toThrow(
      /comprobante_origen_tipo_ck/,
    );
  });

  it("ARCA sin respuesta: queda confirmando y NADA lo libera ni toma otro número por antigüedad (11 días)", async () => {
    const p = await preparar();
    const entrada = deEstadia(p.e);
    exito(await p.casos.emitirFacturaDeOrigen(p.como(), entrada));
    p.falsa.programar("INCIERTO");
    p.falsa.consultaCaida = true;
    await p.validar(entrada.comprobanteId as ComprobanteId);
    const [antes] = await delOrigen(p.e, entrada.origen.id);
    expect(antes?.estado).toBe("INCIERTO");
    p.reloj.avanzar(11 * 24 * 60);
    await p.reconciliar();
    expect(await delOrigen(p.e, entrada.origen.id)).toEqual([antes]);
    // La repetición del cobro devuelve la misma, y otra estadía de la misma serie no puede pedir número mientras esta esté en vuelo.
    expect(exito(await p.casos.emitirFacturaDeOrigen(p.como(), entrada)).yaExistia).toBe(true);
    const otra = deEstadia(p.e);
    exito(await p.casos.emitirFacturaDeOrigen(p.como(), otra));
    await p.validar(otra.comprobanteId as ComprobanteId);
    expect((await delOrigen(p.e, otra.origen.id))[0]?.estado).toBe("PENDIENTE");
    expect(p.falsa.pedidos).toHaveLength(1);
  });

  it("ARCA rechaza: ese origen queda con su rechazada; la reemisión usa otro origen y sale UNA sola, también de a dos", async () => {
    const p = await preparar();
    const entrada = deEstadia(p.e);
    exito(await p.casos.emitirFacturaDeOrigen(p.como(), entrada));
    p.falsa.programar("RECHAZA");
    await p.validar(entrada.comprobanteId as ComprobanteId);
    expect((await delOrigen(p.e, entrada.origen.id))[0]?.estado).toBe("RECHAZADO");
    // El mismo origen no crea otra: devuelve la rechazada.
    const repetida = exito(
      await p.casos.emitirFacturaDeOrigen(p.como(), { ...entrada, comprobanteId: randomUUID() }),
    );
    expect(repetida).toMatchObject({ yaExistia: true, estado: "RECHAZADO" });
    const reemision = {
      ...entrada,
      origen: { tipo: "REEMISION_DE_RESERVA" as const, id: randomUUID() },
      comprobanteId: randomUUID(),
    };
    const [uno, dos] = await Promise.all([
      p.casos.emitirFacturaDeOrigen(p.como(), reemision),
      p.casos.emitirFacturaDeOrigen(p.como(), { ...reemision, comprobanteId: randomUUID() }),
    ]);
    expect(exito(uno).comprobanteId).toBe(exito(dos).comprobanteId);
    const todas = await dueno.query<{ origen_tipo: string; estado: string }>(
      "select origen_tipo, estado from comprobante where empresa_id = $1 order by creado_en",
      [p.e.empresa],
    );
    expect(todas.rows).toEqual([
      { origen_tipo: "RESERVA", estado: "RECHAZADO" },
      { origen_tipo: "REEMISION_DE_RESERVA", estado: "PENDIENTE" },
    ]);
  });

  it("la reversión de 0300 frena si hay facturas de estadía", async () => {
    const p = await preparar();
    exito(await p.casos.emitirFacturaDeOrigen(p.como(), deEstadia(p.e)));
    // Antes que 0300 se revierte 0364, y esa frena con facturas: no se llega a tocar el origen.
    const sql = readFileSync(
      "migraciones/reversiones/0364_revertir_renombrar_estadia_a_reserva.sql",
      "utf8",
    );
    await dueno.query("begin");
    await expect(dueno.query(sql)).rejects.toThrow(/0364 no se revierte/);
    await dueno.query("rollback");
  });
});

/** La emisión desde la cuenta (P2): previene una noche o un consumo en dos facturas, una factura que no dice lo de la cuenta y facturar la estadía de otra empresa. */
const error = (r: Readonly<{ ok: boolean; error?: unknown }>) => (r.ok ? null : r.error);
const dia = (n: number): string => {
  const r = sumarDiasCiviles(FECHA_DE_NEGOCIO as never, n);
  if (!r.ok) throw new Error(r.error);
  return r.valor;
};

describe.skipIf(base === null)("emitir la factura de una estadía (noches y consumos)", () => {
  let m: MundoDeSalon;
  let h: ReturnType<typeof ayudantesDeHabitaciones>;

  beforeAll(async () => {
    if (base === null) return;
    m = await montarSalon(base, {
      conexiones: 16,
      cuentaCorriente: true,
      habitaciones: true,
      facturacion: true,
    });
    h = ayudantesDeHabitaciones(m);
  });
  afterAll(async () => {
    if (base !== null) await m.cerrar();
  });

  /** Una estadía de dos noches de $1000, en la casa, con las dos noches pasadas a la cuenta y un consumo de $1000. */
  async function preparar(
    precioDeLasDosNoches = "2000",
    condicionIva?: "MONOTRIBUTO",
    alicuotaDelConsumo?: "10.5",
    nochesALaCuenta = 2,
    conReserva = false,
  ) {
    const e = await escenarioFacturable(m, condicionIva);
    const habitacionId = await h.habitacion(e.gerente, e.sucursal);
    const estadiaId = randomUUID();
    const alta = {
      id: estadiaId,
      habitacionId,
      entrada: FECHA_DE_NEGOCIO,
      salida: dia(2),
      titular: "Ana Pérez",
      adultos: 2,
      menores: 0,
      precio: {
        id: randomUUID(),
        productoId: e.producto,
        total: precioDeLasDosNoches,
        ...(precioDeLasDosNoches === "0" ? { motivoDeCortesia: "Atención" } : {}),
      },
    };
    const reservaId = conReserva ? randomUUID() : null;
    if (reservaId === null) valorDe(await h.casos.crearEstadia(e.gerente, alta));
    else valorDe(await h.casos.crearReserva(e.gerente, { id: reservaId, habitaciones: [alta] }));
    const parte = await m.dueno.query<{ id: string }>(
      `insert into parte (id, empresa_id, idempotencia_alta, naturaleza, nombre, creado_por, documento_tipo, documento_numero)
       values (gen_random_uuid(), $1, gen_random_uuid(), 'HUMANA', 'Huésped', $2, 'DNI', $3) returning id`,
      [
        e.empresa,
        e.gerente.personaId,
        String(200_000_000 + Math.floor(ahoraDeLaCorrida().getTime() % 1_000_000)),
      ],
    );
    await m.dueno.query(
      "insert into parte_rol (empresa_id, parte_id, rol, activo) values ($1, $2, 'CUSTOMER', true)",
      [e.empresa, parte.rows[0]?.id],
    );
    valorDe(
      await h.casos.vincularEstadiaConCliente(e.gerente, {
        estadiaId,
        parteId: parte.rows[0]?.id as string,
      }),
    );
    valorDe(await h.casos.registrarEntrada(e.gerente, { estadiaId }));
    // El mismo producto cambia de alícuota solo mientras se vende: el ticket la guarda y las noches salen al 21.
    const conAlicuota = (alicuota: string) =>
      m.dueno.query("update producto set alicuota_iva = $2 where id = $1", [e.producto, alicuota]);
    if (alicuotaDelConsumo !== undefined) await conAlicuota(alicuotaDelConsumo);
    const venta = valorDe(
      await m.casos.venderALaHabitacion(e.gerente, {
        cuentaId: nuevoId(),
        ejemplarId: nuevoId(),
        sucursalId: e.sucursal,
        lineas: [{ lineaId: nuevoId(), productoId: e.producto, opcionIds: [], cantidad: "1" }],
        totalEsperado: { moneda: "ARS", monto: "1000.00" },
        estadiaId,
      }),
    );
    if (alicuotaDelConsumo !== undefined) await conAlicuota("21");
    // Pasados dos días se pueden pasar las dos noches.
    const luego: ContextoOperativo = {
      ...e.gerente,
      ahora: new Date(e.gerente.ahora.getTime() + 2 * 86_400_000),
    };
    const precio = valorDe(await h.consultas.precioDeLaEstadia(luego, { estadiaId }));
    valorDe(
      await h.casos.pasarNochesALaCuenta(luego, {
        id: randomUUID(),
        estadiaId,
        renglonIds: precio.renglones.slice(0, nochesALaCuenta).map((r) => r.id),
      }),
    );
    const cargos = await m.filas(
      "select id, origen from cargo_de_folio where estadia_id = $1 and anula_cargo_id is null order by origen",
      [estadiaId],
    );
    const consumo = cargos.find((c) => c["origen"] === "CONSUMO")?.["id"] as string;
    const entrada = (
      cambios: Partial<EntradaDeFacturaDeEstadia> = {},
    ): EntradaDeFacturaDeEstadia => ({
      facturacionId: randomUUID(),
      estadiaId,
      sucursalId: e.sucursal,
      puntoDeVentaId: e.pv,
      receptor: receptorConsumidorFinal(),
      condicionDeVenta: ["CONTADO"],
      noches: [FECHA_DE_NEGOCIO, dia(1)],
      consumos: [consumo],
      // La estadía tiene un cliente con documento: sin él se factura solo confirmándolo.
      sinElClientePropuesto: true,
      ...cambios,
    });
    // Facturar es después de que rigen los datos fiscales del escenario.
    const alFacturar: ContextoOperativo = {
      ...e.gerente,
      ahora: new Date(ahoraDeLaCorrida().getTime() + 60_000),
    };
    return { e, estadiaId, reservaId, consumo, venta, entrada, alFacturar };
  }

  const emitir = (contexto: ContextoOperativo, entrada: EntradaDeFacturaDeEstadia) =>
    emitirFacturaDeEstadia(
      { transacciones: m.entorno as unknown as Transacciones<TxDeApp>, reglas: m.reglas },
      contexto,
      entrada,
    );
  const comprobantesDe = (empresa: string) =>
    m.contar("select count(*) as n from comprobante where empresa_id = $1", [empresa]);

  const dependencias = () => ({
    transacciones: m.entorno as unknown as Transacciones<TxDeApp>,
    reglas: m.reglas,
  });
  type Preparada = Awaited<ReturnType<typeof preparar>>;

  /** Cobra una seña en caja y devuelve el id del cobro. */
  async function cobrarSena(p: Preparada, monto: string): Promise<string> {
    // El cobro de señas nace apagado por empresa (#1515): la prueba lo enciende, fechado antes del reloj de las pruebas.
    await m.dueno.query(
      `insert into ajuste_de_perilla (tenant_id, empresa_id, perilla, numero, valor, vigente_desde, motivo, asignado_por, creado_en)
       select tenant_id, id, 'cobro_de_senas', 1, '1', $2, 'prueba', 'prueba', $2 from empresa where id = $1
         and not exists (select 1 from ajuste_de_perilla x where x.empresa_id = $1 and x.perilla = 'cobro_de_senas')`,
      [p.e.empresa, "2020-01-01T00:00:00Z"],
    );
    const caja = await m.cajaAbierta(p.e, { fondo: "0.00" });
    return valorDe(
      await crearCobroDeReservas(dependencias()).registrarCobroDeEstadia(p.e.gerente, {
        id: randomUUID(),
        estadiaId: p.estadiaId,
        cajaId: caja.cajaId,
        cobros: [
          {
            medioDePagoId: caja.medios.EFECTIVO as string,
            cuentaDeCobroId: null,
            importe: { moneda: "ARS", monto },
          },
        ],
      }),
    ).cobroId;
  }
  const facturarSena = (
    p: Preparada,
    cobroId: string,
    cambios: Partial<Parameters<typeof emitirFacturaDeSena>[2]> = {},
  ) =>
    emitirFacturaDeSena(dependencias(), p.alFacturar, {
      facturacionId: randomUUID(),
      estadiaId: p.estadiaId,
      sucursalId: p.e.sucursal,
      cobroId,
      puntoDeVentaId: p.e.pv,
      receptor: receptorConsumidorFinal(),
      condicionDeVenta: ["CONTADO"],
      alicuota: "21",
      ...cambios,
    });

  /** Una ARCA falsa por escenario: recuerda lo que ya autorizó, así el segundo comprobante de una serie sigue su número. */
  const arcaDe = new WeakMap<Preparada, EmisionFalsa>();

  /** La ARCA falsa autoriza ese comprobante. */
  async function autorizar(p: Preparada, comprobanteId: string): Promise<void> {
    const falsa = arcaDe.get(p) ?? new EmisionFalsa();
    arcaDe.set(p, falsa);
    const entornoFiscal = crearEntornoDeFacturacion(m.propia.base, 2);
    try {
      const casos = casosDeFacturacion(
        entornoFiscal,
        { HOMOLOGACION: falsa, PRODUCCION: falsa },
        new RelojDePrueba(p.alFacturar.ahora),
      );
      await casos.validarComprobante(
        {
          ...comoEmpresa(p.e.gerente.empresaId, null),
          personaId: null,
          marcaDeEntrada: null,
          ahora: p.alFacturar.ahora,
        },
        { comprobanteId: comprobanteId as ComprobanteId },
      );
    } finally {
      await entornoFiscal.cerrar();
    }
    const [c] = await m.filas("select estado from comprobante where id = $1", [comprobanteId]);
    expect(c?.["estado"]).toBe("AUTORIZADO");
  }

  /** Una seña cobrada, facturada y autorizada. */
  async function senaFacturada(p: Preparada, monto: string) {
    const cobroId = await cobrarSena(p, monto);
    const factura = valorDe(await facturarSena(p, cobroId));
    await autorizar(p, factura.comprobanteId);
    return { cobroId, comprobanteId: factura.comprobanteId };
  }

  const descontado = async (p: Preparada) =>
    (
      await m.filas(
        "select coalesce(sum(importe), 0)::numeric(18,2)::text as t from sena_descontada where empresa_id = $1",
        [p.e.empresa],
      )
    )[0]?.["t"];

  it("de la factura se vuelve a la reserva solo quien puede verla y en su empresa; otro comprobante no la tiene", async () => {
    const p = await preparar("2000", undefined, undefined, 2, true);
    const emitida = valorDe(await emitir(p.alFacturar, p.entrada()));
    const comprobanteId = emitida.comprobanteId as string;
    const ver = (contexto: ContextoOperativo, id = comprobanteId) =>
      h.consultas.reservaDeUnaFactura(contexto, { comprobanteId: id });
    expect(valorDe(await ver(p.e.gerente))).toMatchObject({
      reservaId: p.reservaId,
      sucursalId: p.e.sucursal,
    });
    expect(valorDe(await ver(p.e.gerente, randomUUID()))).toBeNull();
    const otra = await escenarioFacturable(m);
    expect(valorDe(await ver(otra.gerente))).toBeNull();
    const sinVerReservas = await personaConRolPropio(m.dueno, {
      empresa: p.e.empresa,
      sucursal: p.e.sucursal,
      acciones: ["comprobantes.ver"],
      ahora: p.alFacturar.ahora,
    });
    expect(await ver(sinVerReservas)).toEqual({ ok: false, error: "SIN_PERMISO" });
  });

  it("la seña aparece en la lista de ingresos de Caja marcada como de reserva: desde ahí no se anula ni se devuelve", async () => {
    const p = await preparar();
    await cobrarSena(p, "500.00");
    const [sesion] = await m.filas("select id from sesion_caja where empresa_id = $1", [
      p.e.empresa,
    ]);
    const lista = valorDe(
      await crearConsultasDeCaja({
        ...dependencias(),
        tickets: ticketsPorCobranzaDeLaComposicion,
      }).ingresosDeLaSesion(p.e.gerente, { sesionId: String(sesion?.["id"]) }),
    );
    expect(lista.ingresos.map((i) => [i.importe.monto, i.deReserva])).toEqual([["500.00", true]]);
  });

  describe("a cuenta corriente: lo cobrado se descuenta en la misma transacción que el cargo (0276)", () => {
    const huesped = async (p: Preparada) =>
      (
        await m.filas(
          "select id from parte where empresa_id = $1 and nombre = 'Huésped' order by creado_en desc limit 1",
          [p.e.empresa],
        )
      )[0]?.["id"] as string;
    const habilitar = async (
      p: Preparada,
      parteId: string,
      plazoDias = 30,
      perillas: Record<string, unknown> = {},
    ) => {
      // El trabajo autoriza con las reglas reales: la empresa necesita el módulo en su plan.
      const modulos = ["cuenta_corriente", "facturacion", "reservas", "caja", "ventas", "clientes"];
      const { version } = await crearPlanPublicado(m.dueno, { modulos, perillas });
      const [empresa] = await m.filas("select tenant_id from empresa where id = $1", [p.e.empresa]);
      await asignarPlan(m.dueno, empresa?.["tenant_id"] as string, version, { desdeSegundos: -1 });
      for (const modulo of modulos) {
        await m.dueno.query(
          "insert into modulo_de_empresa (empresa_id, modulo) values ($1, $2) on conflict do nothing",
          [p.e.empresa, modulo],
        );
      }
      // La carga encendida y con fecha de corte: sin eso la factura a cuenta no suma deuda y no se descuenta.
      await m.dueno.query(
        `insert into ajuste_de_perilla (tenant_id, empresa_id, perilla, numero, valor, vigente_desde, motivo, asignado_por, creado_en)
         select tenant_id, id, x.perilla, 1, x.valor, $2, 'prueba', 'prueba', $2
           from empresa, (values ('cargar_facturas_a_cuenta', '1'), ('corte_de_cargo_de_facturas', '20200101')) x(perilla, valor) where id = $1
           on conflict do nothing`,
        [p.e.empresa, "2020-01-01T00:00:00Z"],
      );
      await m.dueno.query("begin");
      await m.dueno.query("set local session_replication_role = replica");
      await m.dueno.query(
        `insert into cuenta_del_cliente (empresa_id, parte_id, plazo_dias, limite, clave_idempotencia, huella, habilitada_por)
         values ($1, $2, $4, '1000000.00', gen_random_uuid(), repeat('a', 64), $3)`,
        [p.e.empresa, parteId, p.e.gerente.personaId, plazoDias],
      );
      await m.dueno.query("commit");
    };
    const empresaCliente = async (p: Preparada) => {
      const { rows } = await m.dueno.query<{ id: string }>(
        `insert into parte (id, empresa_id, idempotencia_alta, naturaleza, nombre, creado_por)
         values (gen_random_uuid(), $1, gen_random_uuid(), 'JURIDICA', 'Agencia', $2) returning id`,
        [p.e.empresa, p.e.gerente.personaId],
      );
      const id = rows[0]?.id as string;
      await m.dueno.query(
        "insert into parte_rol (empresa_id, parte_id, rol, activo) values ($1, $2, 'CUSTOMER', true)",
        [p.e.empresa, id],
      );
      return id;
    };
    const aCuenta = (p: Preparada, receptorParteId: string) =>
      p.entrada({ condicionDeVenta: ["CUENTA_CORRIENTE"], receptorParteId });
    let conexiones: Conexiones | undefined;
    const delApp = (): Conexiones => {
      const fuente = {
        PEDERNAL_CLAVE_CONTEXTO: `${m.propia.base.clave.kid}:${m.propia.base.clave.secreto.toString("hex")}`,
        PEDERNAL_DB_APP: m.propia.base.app,
        PEDERNAL_DB_TRABAJOS: m.propia.base.trabajos,
      };
      conexiones ??= armarConexiones({ fuente: () => fuente, registrar: () => undefined });
      return conexiones;
    };
    const cargar = (p: Preparada, comprobanteId: string) =>
      crearManejadorDeCargarFacturaACuenta(delApp())(
        { empresaId: p.e.empresa, datos: { comprobanteId } } as unknown as Parameters<
          ReturnType<typeof crearManejadorDeCargarFacturaACuenta>
        >[0],
        p.alFacturar.ahora,
      );
    const cargoYSena = async (parteId: string) =>
      await m.filas(
        `select a.clase, s.tope::text, s.importe_imputado::text as aplicado
           from asiento_de_saldo a join saldo_de_asiento s on s.asiento_id = a.id
          where a.parte_id = $1 and a.clase in ('CARGO_DE_FACTURA_A_CUENTA', 'SENA') order by a.clase`,
        [parteId],
      );
    const emitida = async (p: Preparada, entrada: EntradaDeFacturaDeEstadia) => {
      const { comprobanteId } = valorDe(await emitir(p.alFacturar, entrada));
      await autorizar(p, comprobanteId as string);
      return comprobanteId as string;
    };

    it("a quien dejó la seña: el cargo es por el total y la seña se aplica una sola vez, aunque el trabajo corra dos veces a la vez", async () => {
      const p = await preparar();
      await cobrarSena(p, "500.00");
      const parte = await huesped(p);
      await habilitar(p, parte);
      const factura = await emitida(p, aCuenta(p, parte));
      await Promise.all([cargar(p, factura), cargar(p, factura)]);
      await cargar(p, factura);
      expect(await cargoYSena(parte)).toEqual([
        { clase: "CARGO_DE_FACTURA_A_CUENTA", tope: "3000.00", aplicado: "500.00" },
        { clase: "SENA", tope: "500.00", aplicado: "500.00" },
      ]);
      // La seña ya aplicada baja lo que falta de esa factura.
      expect(await debeLaEmpresa(p)).toEqual([[factura, parte, "2500.00"]]);
    });

    /** La empresa carga sola sus facturas a la cuenta (perilla y corte, como el hotel). */
    const CARGA_ENCENDIDA = {
      cargar_facturas_a_cuenta: { tipo: "INTERRUPTOR", encendida: true },
      corte_de_cargo_de_facturas: { tipo: "LIMITE", limite: 20260101 },
    };
    /** Todo lo que emitir escribe: nada de esto se mueve cuando se rechaza. */
    const escrito = async (p: Preparada) =>
      await m.filas(
        `select (select count(*) from comprobante where empresa_id = $1)::int as comprobantes,
                (select count(*) from facturacion_de_estadia where empresa_id = $1)::int as facturaciones,
                (select count(*) from trabajo where empresa_id = $1)::int as trabajos`,
        [p.e.empresa],
      );
    const conCarga = async () => {
      const p = await preparar();
      const agencia = await empresaCliente(p);
      // El huésped habilitado trae el plan y los módulos; la agencia queda SIN cuenta.
      await habilitar(p, await huesped(p), 30, CARGA_ENCENDIDA);
      return { p, agencia };
    };
    const habilitarCuentaDe = async (p: Preparada, parteId: string, estado = "HABILITADA") => {
      await m.dueno.query("begin");
      await m.dueno.query("set local session_replication_role = replica");
      await m.dueno.query(
        `insert into cuenta_del_cliente (empresa_id, parte_id, plazo_dias, limite, estado, motivo_de_suspension, clave_idempotencia, huella, habilitada_por)
         values ($1, $2, 30, '1000000.00', $4, case when $4 = 'HABILITADA' then null else 'prueba' end, gen_random_uuid(), repeat('a', 64), $3)`,
        [p.e.empresa, parteId, p.e.gerente.personaId, estado],
      );
      await m.dueno.query("commit");
    };

    const trabajosDe = async (p: Preparada, tipo: string) =>
      await m.filas(
        "select clave_idempotencia as clave, estado from trabajo where empresa_id = $1 and tipo = $2 order by clave_idempotencia",
        [p.e.empresa, tipo],
      );
    /** La base solo deja fallar un trabajo tomado: PENDIENTE pasa por EN_CURSO. */
    const fallarTrabajos = async (p: Preparada, error: string | null = null) => {
      for (const [de, a] of [
        ["PENDIENTE", "EN_CURSO"],
        ["EN_CURSO", "FALLIDO"],
      ]) {
        await m.dueno.query(
          "update trabajo set estado = $3, ultimo_error = $4 where empresa_id = $1 and estado = $2",
          [p.e.empresa, de, a, error],
        );
      }
    };
    const ponerCuenta = async (p: Preparada, parteId: string, estado: string) => {
      await m.dueno.query("begin");
      await m.dueno.query("set local session_replication_role = replica");
      await m.dueno.query(
        `update cuenta_del_cliente set estado = $3, motivo_de_suspension = case when $3 = 'HABILITADA' then null else 'prueba' end
          where empresa_id = $1 and parte_id = $2`,
        [p.e.empresa, parteId, estado],
      );
      await m.dueno.query("commit");
    };
    const barrer = (p: Preparada) =>
      encolarFacturasACuenta(delApp(), [p.e.empresa as EmpresaId], p.alFacturar.ahora);
    const paraRevisar = async (p: Preparada) =>
      valorDe(
        await crearConsultasDeRevision({
          transacciones: m.entorno,
          reglas: m.reglas,
        }).paraRevisar(p.e.gerente, { sucursalId: p.e.sucursal }),
      ).filas.filter((f) => f.tipo === "FACTURA_SIN_CARGAR");

    it("la carga que quedó fallida se reintenta una vez por día y sale UNA vez en «Para revisar», solo en su empresa, hasta que se carga", async () => {
      const { p, agencia } = await conCarga();
      const otra = await conCarga();
      await habilitarCuentaDe(p, agencia);
      const factura = await emitida(p, aCuenta(p, agencia));
      await ponerCuenta(p, agencia, "SUSPENDIDA");
      await barrer(p);
      expect((await cargar(p, factura)).tipo).toBe("ERROR");
      // Mientras el trabajo sigue vivo no se reintenta ni se avisa.
      await barrer(p);
      expect(await trabajosDe(p, TRABAJO_CARGAR_FACTURA_A_CUENTA)).toHaveLength(1);
      expect(await paraRevisar(p)).toEqual([]);
      await fallarTrabajos(p, "CUENTA_SUSPENDIDA");
      await Promise.all([barrer(p), barrer(p)]);
      await barrer(p);
      expect(await trabajosDe(p, TRABAJO_CARGAR_FACTURA_A_CUENTA)).toHaveLength(2);
      // El reintento de hoy también falla: no hay otro en el mismo día ni otra fila.
      await fallarTrabajos(p, "CUENTA_SUSPENDIDA");
      await barrer(p);
      expect(await trabajosDe(p, TRABAJO_CARGAR_FACTURA_A_CUENTA)).toHaveLength(2);
      expect(await paraRevisar(p)).toEqual([
        expect.objectContaining({
          importe: "3000.00",
          actorPersonaId: null,
          detalle: "CUENTA_SUSPENDIDA",
        }),
      ]);
      expect((await paraRevisar(p))[0]?.comprobante?.tipo).toMatch(/^FACTURA_/);
      expect(await paraRevisar(otra.p)).toEqual([]);
      await ponerCuenta(p, agencia, "HABILITADA");
      await cargar(p, factura);
      expect(await paraRevisar(p)).toEqual([]);
      expect(await cargoYSena(agencia)).toHaveLength(1);
    });

    it("quien la emitió ya no puede: la fila dice el motivo y se va al anularla entera con nota de crédito, sin deber nada", async () => {
      const { p, agencia } = await conCarga();
      await habilitarCuentaDe(p, agencia);
      const factura = await emitida(p, aCuenta(p, agencia));
      await barrer(p);
      await fallarTrabajos(p, "ACTOR_SIN_ACCESO");
      await barrer(p);
      expect((await paraRevisar(p)).map((f) => f.detalle)).toEqual(["ACTOR_SIN_ACCESO"]);
      // Una nota parcial no alcanza: queda por cargar.
      await autorizar(p, valorDe(await acreditar(p, factura, "100.00")).comprobanteId);
      expect(await paraRevisar(p)).toHaveLength(1);
      await autorizar(p, valorDe(await acreditar(p, factura, "2900.00")).comprobanteId);
      expect(await paraRevisar(p)).toEqual([]);
      expect(await cargoYSena(agencia)).toEqual([]);
    });

    it("nota de crédito sobre una factura que nunca se cargó: cuando la factura entra, la nota entra en la misma transacción y la cuenta no queda debiendo", async () => {
      const { p, agencia } = await conCarga();
      await habilitarCuentaDe(p, agencia);
      const factura = await emitida(p, aCuenta(p, agencia));
      await ponerCuenta(p, agencia, "SUSPENDIDA");
      const nota = valorDe(await acreditar(p, factura, "3000.00")).comprobanteId as string;
      await autorizar(p, nota);
      const barrerNotas = () =>
        encolarNotasDeCredito(delApp(), [p.e.empresa as EmpresaId], p.alFacturar.ahora);
      const aplicar = () =>
        crearManejadorDeAplicarNotaDeCredito(delApp())(
          { empresaId: p.e.empresa, datos: { comprobanteId: nota } } as unknown as Parameters<
            ReturnType<typeof crearManejadorDeAplicarNotaDeCredito>
          >[0],
          p.alFacturar.ahora,
        );
      await barrerNotas();
      expect(await aplicar()).toMatchObject({ error: "FACTURA_TODAVIA_NO_CARGADA" });
      await fallarTrabajos(p);
      // Sin la factura cargada, la nota no se reintenta.
      await barrerNotas();
      expect(await trabajosDe(p, TRABAJO_APLICAR_NOTA_DE_CREDITO)).toHaveLength(1);
      await ponerCuenta(p, agencia, "HABILITADA");
      expect(await cargar(p, factura)).toMatchObject({ tipo: "HECHO", nota: "CARGADA" });
      // Ya marcada: el barrido no la reencola y el trabajo repetido no escribe nada.
      await Promise.all([barrerNotas(), barrerNotas()]);
      expect(await trabajosDe(p, TRABAJO_APLICAR_NOTA_DE_CREDITO)).toHaveLength(1);
      await Promise.all([aplicar(), aplicar()]);
      expect(
        await m.filas("select clase from asiento_de_saldo where parte_id = $1 order by clase", [
          agencia,
        ]),
      ).toEqual([{ clase: "CARGO_DE_FACTURA_A_CUENTA" }, { clase: "NOTA_DE_CREDITO_DE_VENTA" }]);
    });

    it("sin cliente o con un cliente sin cuenta no se emite: cada motivo, y nada queda escrito", async () => {
      const { p, agencia } = await conCarga();
      const antes = await escrito(p);
      const sinCliente = p.entrada({ condicionDeVenta: ["CUENTA_CORRIENTE"] });
      expect(error(await emitir(p.alFacturar, sinCliente))).toBe("CUENTA_CORRIENTE_SIN_CLIENTE");
      expect(error(await emitir(p.alFacturar, aCuenta(p, agencia)))).toBe(
        "CUENTA_CORRIENTE_SIN_CUENTA",
      );
      expect(await escrito(p)).toEqual(antes);
    });

    it("con la cuenta suspendida (la carga también la rechaza) no se emite", async () => {
      const { p, agencia } = await conCarga();
      await habilitarCuentaDe(p, agencia, "SUSPENDIDA");
      expect(error(await emitir(p.alFacturar, aCuenta(p, agencia)))).toBe(
        "CUENTA_CORRIENTE_SUSPENDIDA",
      );
      expect(await comprobantesDe(p.e.empresa)).toBe(0);
    });

    it("quien no puede cargar a la cuenta no emite a cuenta", async () => {
      const { p, agencia } = await conCarga();
      await habilitarCuentaDe(p, agencia);
      const acciones = Object.entries(PERMISOS_DE_EMPRESA)
        .filter(
          ([a, roles]) =>
            (roles as readonly string[]).includes("OPERADOR") &&
            a !== "cuenta_corriente.cargar_a_cuenta" &&
            !a.startsWith("permisos.") &&
            !a.startsWith("gerencia."),
        )
        .map(([a]) => a);
      const sinPermiso = await personaConRolPropio(m.dueno, {
        empresa: p.e.empresa,
        sucursal: p.e.sucursal,
        acciones,
        ahora: p.alFacturar.ahora,
      });
      const antes = await escrito(p);
      expect(error(await emitir(sinPermiso, aCuenta(p, agencia)))).toBe(
        "CUENTA_CORRIENTE_SIN_PERMISO",
      );
      expect(await escrito(p)).toEqual(antes);
    });

    it("sin la carga a la cuenta encendida, «Cuenta Corriente» es solo la condición de venta y se emite", async () => {
      const p = await preparar();
      const r = await emitir(p.alFacturar, p.entrada({ condicionDeVenta: ["CUENTA_CORRIENTE"] }));
      expect(r.ok).toBe(true);
    });

    it("habilitar la cuenta mientras se emite no deja una a medias: o se rechaza sin escribir o sale la factura", async () => {
      const { p, agencia } = await conCarga();
      const [r] = await Promise.all([
        emitir(p.alFacturar, aCuenta(p, agencia)),
        habilitarCuentaDe(p, agencia),
      ]);
      if (!r.ok) expect(error(r)).toBe("CUENTA_CORRIENTE_SIN_CUENTA");
      expect(await comprobantesDe(p.e.empresa)).toBe(r.ok ? 1 : 0);
    });

    it("DOBLE TOQUE y DOS FACTURADORES con la cuenta habilitada: una sola factura", async () => {
      const { p, agencia } = await conCarga();
      await habilitarCuentaDe(p, agencia);
      const entrada = aCuenta(p, agencia);
      const otra = { ...entrada, facturacionId: randomUUID() };
      const resultados = await Promise.all([
        emitir(p.alFacturar, entrada),
        emitir(p.alFacturar, entrada),
        emitir(p.alFacturar, otra),
      ]);
      expect(resultados.some((x) => x.ok)).toBe(true);
      expect(await comprobantesDe(p.e.empresa)).toBe(1);
    });

    it("A MANO rige la misma regla, con la transacción de la aplicación: sin cliente no se emite; con un cliente habilitado, sí", async () => {
      const { p, agencia } = await conCarga();
      const manual = crearCasosDeUsoDeFacturacion({
        transacciones: delApp().transaccionesDeApp(),
        reglas: m.reglas,
        emision: {} as never,
        reloj: { ahora: () => p.alFacturar.ahora },
      });
      const pedido = (receptorParteId?: string) =>
        manual.emitirComprobanteManual(
          p.alFacturar,
          facturaManual(p.e, {
            condicionDeVenta: ["CUENTA_CORRIENTE"],
            ...(receptorParteId === undefined ? {} : { receptorParteId }),
          }),
        );
      expect(error(await pedido())).toBe("CUENTA_CORRIENTE_SIN_CLIENTE");
      expect(await comprobantesDe(p.e.empresa)).toBe(0);
      await habilitarCuentaDe(p, agencia);
      expect(error(await pedido(agencia))).toBeNull();
      expect(await comprobantesDe(p.e.empresa)).toBe(1);
    });

    /** Anular con nota de crédito con la transacción de la aplicación (la regla real): la nota hereda «Cuenta Corriente» y no lleva cliente elegido. */
    const notasReales = (p: Preparada) =>
      crearCasosDeUsoDeFacturacion({
        transacciones: delApp().transaccionesDeApp(),
        reglas: m.reglas,
        emision: {} as never,
        reloj: { ahora: () => p.alFacturar.ahora },
      });
    const notaACuenta = (
      p: Preparada,
      factura: string,
      monto: string,
      deEstadia: boolean,
      clave = randomUUID(),
    ) =>
      notasReales(p).emitirNotaDeCredito(
        p.alFacturar,
        notaManual(factura as ComprobanteId, {
          clave,
          condicionDeVenta: ["CUENTA_CORRIENTE"],
          renglones: [renglon(monto, "1", "21")],
          ...(deEstadia
            ? {
                concepto: "SERVICIOS" as const,
                servicio: {
                  desde: fecha(FECHA_DE_NEGOCIO),
                  hasta: fecha(dia(2)),
                  vencimientoDePago: fecha("2099-12-31"),
                },
              }
            : {}),
        }),
      );
    const aplicarNotaDe = (p: Preparada, comprobanteId: string) =>
      crearManejadorDeAplicarNotaDeCredito(delApp())(
        { empresaId: p.e.empresa, datos: { comprobanteId } } as unknown as Parameters<
          ReturnType<typeof crearManejadorDeAplicarNotaDeCredito>
        >[0],
        p.alFacturar.ahora,
      );
    const asientos = async (parteId: string) =>
      await m.filas(
        "select a.clase, a.importe::text as importe from asiento_de_saldo a where a.parte_id = $1 order by a.clase, a.importe",
        [parteId],
      );

    it.each([
      ["de estadía", true],
      ["a mano", false],
    ] as const)(
      "factura %s a cuenta: la nota de crédito parcial y la del resto se emiten y bajan la deuda una sola vez (doble toque y dos a la vez)",
      async (_n, deEstadia) => {
        const { p, agencia } = await conCarga();
        await habilitarCuentaDe(p, agencia);
        let factura: string;
        if (deEstadia) factura = await emitida(p, aCuenta(p, agencia));
        else {
          factura = valorDe(
            await notasReales(p).emitirComprobanteManual(
              p.alFacturar,
              facturaManual(p.e, {
                condicionDeVenta: ["CUENTA_CORRIENTE"],
                receptorParteId: agencia,
              }),
            ),
          ).comprobanteId;
          await autorizar(p, factura);
        }
        await cargar(p, factura);
        const total = (await asientos(agencia))[0]?.["importe"] as string;
        const resto = (Number(total) - 21).toFixed(2);

        // Doble toque: la misma clave dos veces a la vez deja una sola nota.
        const clave = randomUUID();
        const dos = await Promise.all([
          notaACuenta(p, factura, "21.00", deEstadia, clave),
          notaACuenta(p, factura, "21.00", deEstadia, clave),
        ]);
        const parcial = valorDe(dos.find((r) => r.ok) ?? dos[0]).comprobanteId;
        await autorizar(p, parcial);
        await Promise.all([aplicarNotaDe(p, parcial), aplicarNotaDe(p, parcial)]);
        await aplicarNotaDe(p, parcial);

        // Dos a la vez por todo el resto: entra una sola.
        const otras = await Promise.all([
          notaACuenta(p, factura, resto, deEstadia),
          notaACuenta(p, factura, resto, deEstadia),
        ]);
        const aceptadas = otras.filter((r) => r.ok);
        expect(aceptadas).toHaveLength(1);
        const total2 = valorDe(aceptadas[0] as (typeof otras)[number]).comprobanteId;
        await autorizar(p, total2);
        await aplicarNotaDe(p, total2);

        expect(await asientos(agencia)).toEqual([
          { clase: "CARGO_DE_FACTURA_A_CUENTA", importe: total },
          { clase: "NOTA_DE_CREDITO_DE_VENTA", importe: `-${resto}` },
          { clase: "NOTA_DE_CREDITO_DE_VENTA", importe: "-21.00" },
        ]);
      },
    );

    it("AISLAMIENTO: la cuenta habilitada de un cliente de otra empresa no sirve", async () => {
      const { p } = await conCarga();
      const otra = await conCarga();
      await habilitarCuentaDe(otra.p, otra.agencia);
      expect(error(await emitir(p.alFacturar, aCuenta(p, otra.agencia)))).not.toBeNull();
      expect(await comprobantesDe(p.e.empresa)).toBe(0);
    });

    const debeLaEmpresa = async (p: Preparada, estadiaId = p.estadiaId) =>
      valorDe(
        await delApp()
          .transaccionesDeApp()
          .ejecutar({ contexto: p.e.gerente }, async (tx) => ({
            ok: true as const,
            valor: (await facturasACuentaPendientesEnTx(tx, p.e.gerente, estadiaId)).map((f) => [
              f.comprobanteId,
              f.clienteId,
              importeATexto(f.pendiente),
            ]),
          })),
      );

    it("la factura a cuenta figura pendiente desde que se emite, cargada o no, y lee igual dos veces; otra empresa no la ve", async () => {
      const p = await preparar();
      const agencia = await empresaCliente(p);
      await habilitar(p, agencia);
      const factura = await emitida(p, aCuenta(p, agencia));
      const esperado = [[factura, agencia, "3000.00"]];
      expect(await debeLaEmpresa(p)).toEqual(esperado);
      await cargar(p, factura);
      expect(await debeLaEmpresa(p)).toEqual(esperado);
      expect(await debeLaEmpresa(p)).toEqual(esperado);
      expect(await debeLaEmpresa(await preparar(), p.estadiaId)).toEqual([]);
    });

    it("el folio: con los permisos dice quién debe y qué factura; sin verlas, solo que el resto está a cuenta; otra sucursal no lo ve", async () => {
      const p = await preparar();
      const agencia = await empresaCliente(p);
      await habilitar(p, agencia);
      const factura = await emitida(p, aCuenta(p, agencia));
      const ver = (contexto: ContextoOperativo, sucursalId: string = p.e.sucursal) =>
        crearVerElFolio({
          transacciones: () => delApp().transaccionesDeApp(),
          reglas: m.reglas,
        })(contexto, { estadiaId: p.estadiaId, sucursalId });

      const todo = valorDe(await ver(p.e.gerente));
      expect(todo.cerrado).toBe(false);
      const numero = todo.lineas.flatMap((l) => (l.tipo === "A_CUENTA" ? [l.numero ?? ""] : []))[0];
      expect(numero).toMatch(/^\d+-\d+$/);
      expect(todo.lineas).toEqual([
        {
          tipo: "A_CUENTA",
          cliente: "Agencia",
          numero,
          importe: "3000.00",
          comprobanteId: factura,
        },
      ]);
      expect(valorDe(await ver(p.e.gerente))).toEqual(todo);
      expect(valorDe(await ver(p.e.operador)).lineas).toEqual([{ tipo: "RESTO_A_CUENTA" }]);
      expect((await ver(p.e.gerente, randomUUID())).ok).toBe(false);

      // La ficha de la reserva pide varios juntos: lo que no se puede leer no sale, y nunca como saldada.
      const deLaFicha = (contexto: ContextoOperativo, sucursalId: string = p.e.sucursal) =>
        verLosFoliosDeLasEstadias(
          {
            respuesta: { registrar: () => undefined },
            folioDeLaEstadia: () =>
              crearVerElFolio({
                transacciones: () => delApp().transaccionesDeApp(),
                reglas: m.reglas,
              }),
          },
          contexto,
          sucursalId,
          [p.estadiaId],
        );
      expect(await deLaFicha(p.e.gerente)).toEqual({ [p.estadiaId]: todo });
      expect((await deLaFicha(p.e.operador))[p.estadiaId]?.lineas).toEqual([
        { tipo: "RESTO_A_CUENTA" },
      ]);
      expect(await deLaFicha(p.e.gerente, randomUUID())).toEqual({});
      expect(await deLaFicha(p.e.gerente, "")).toEqual({});
      expect(await deLaFicha((await preparar()).e.gerente)).toEqual({});
      const sinFolios = await personaConRolPropio(m.dueno, {
        empresa: p.e.empresa,
        sucursal: p.e.sucursal,
        acciones: ["estadias.ver"],
        ahora: p.e.gerente.ahora,
      });
      expect(await deLaFicha(sinFolios)).toEqual({});

      // Una cancelada o no presentada por la que nunca pasó plata no tiene nada que dar por saldado.
      const sinPlata = await h.estadia(p.e.gerente, p.e.sucursal, { entrar: false });
      valorDe(
        await h.casos.cancelarEstadia(p.e.gerente, { estadiaId: sinPlata, motivo: "No viaja" }),
      );
      const deLaCancelada = await crearVerElFolio({
        transacciones: () => delApp().transaccionesDeApp(),
        reglas: m.reglas,
      })(p.e.gerente, { estadiaId: sinPlata, sucursalId: p.e.sucursal });
      expect(valorDe(deLaCancelada)).toEqual({ cerrado: true, lineas: [], nuncaTuvoPlata: true });

      const noVino = await h.estadia(p.e.gerente, p.e.sucursal, { entrar: false });
      valorDe(await h.casos.marcarNoShow(p.e.gerente, { estadiaId: noVino }));
      const deLaQueNoVino = await crearVerElFolio({
        transacciones: () => delApp().transaccionesDeApp(),
        reglas: m.reglas,
      })(p.e.gerente, { estadiaId: noVino, sucursalId: p.e.sucursal });
      expect(valorDe(deLaQueNoVino)).toEqual({ cerrado: true, lineas: [], nuncaTuvoPlata: true });
    });

    it("cuentas abiertas: la que salió con lo suyo a cuenta figura; sin ver cuentas corrientes no dice quién, qué factura ni cuánto", async () => {
      const p = await preparar();
      const agencia = await empresaCliente(p);
      await habilitar(p, agencia);
      const factura = await emitida(p, aCuenta(p, agencia));
      valorDe(await h.casos.registrarSalida(p.e.gerente, { estadiaId: p.estadiaId }));
      const motivos = async (contexto: ContextoOperativo) =>
        valorDe(
          await crearVerLasCuentasAbiertas({
            transacciones: () => delApp().transaccionesDeApp(),
            reglas: m.reglas,
          })(contexto, { sucursalId: p.e.sucursal }),
        ).cuentas.find((c) => c.estadiaId === p.estadiaId)?.motivos;
      expect(await motivos(p.e.gerente)).toMatchObject([
        { tipo: "A_CUENTA", cliente: "Agencia", importe: "3000.00", comprobanteId: factura },
      ]);
      expect(await motivos(p.e.operador)).toEqual([{ tipo: "RESTO_A_CUENTA" }]);
    });

    it.each([
      ["entera", undefined, "3000.00", "0.00"],
      ["en parte", "2000.00", "2000.00", "1000.00"],
    ] as const)(
      "facturada %s a la empresa y pagada por ella, la cuenta pide solo lo del huésped",
      async (_, aCuentaDe, paga, debeElHuesped) => {
        const p = await preparar();
        const agencia = await empresaCliente(p);
        await habilitar(p, agencia);
        const factura = await emitida(p, {
          ...aCuenta(p, agencia),
          ...(aCuentaDe === undefined ? {} : { importeACuenta: aCuentaDe }),
        });
        await cargar(p, factura);
        const caja = await m.cajaAbierta(p.e, { fondo: "0.00" });
        valorDe(
          await crearCobranzaACuenta({
            transacciones: delApp().transaccionesDeApp(),
            reglas: REGLAS_DE_PRUEBA_CON_CUENTA_CORRIENTE,
          }).cobrarACuenta(p.alFacturar, {
            claveDeIdempotencia: randomUUID(),
            clienteId: agencia,
            cajaId: caja.cajaId,
            cobros: [
              {
                medioDePagoId: caja.medios.EFECTIVO as string,
                cuentaDeCobroId: null,
                importe: { moneda: "ARS", monto: paga },
              },
            ],
          }),
        );
        const folio = valorDe(
          await crearVerElFolio({
            transacciones: () => delApp().transaccionesDeApp(),
            reglas: m.reglas,
          })(p.e.gerente, { estadiaId: p.estadiaId, sucursalId: p.e.sucursal }),
        );
        expect(folio.lineas).toEqual(
          debeElHuesped === "0.00" ? [] : [{ tipo: "FALTA_COBRAR", importe: debeElHuesped }],
        );
      },
    );

    it("la lectura de una factura y la de un movimiento de dinero funcionan sueltas, sin su repositorio", async () => {
      const p = await preparar();
      await cobrarSena(p, "500.00");
      const factura = await emitida(p, p.entrada());
      const { rows } = await m.dueno.query<{ ingreso_id: string }>(
        "select ingreso_id from cobro_de_reserva where estadia_id = $1",
        [p.estadiaId],
      );
      const ingreso = rows[0]?.ingreso_id as string;
      const leido = valorDe(
        await delApp()
          .transaccionesDeApp()
          .ejecutar({ contexto: p.e.gerente }, async (tx) => {
            const { deLaFactura } = tx.lecturasDeFacturasParaCargar;
            const { obtener } = tx.movimientosDeDinero;
            const valor = [
              (await deLaFactura(p.e.gerente.empresaId, factura))?.id,
              (await obtener(p.e.gerente.empresaId, ingreso))?.id,
            ];
            return { ok: true as const, valor };
          }),
      );
      expect(leido).toEqual([factura, ingreso]);
    });

    it("salida: la línea a cuenta suma las facturas pendientes; sin ver cuentas corrientes va sin importe, sin ver la cuenta o si la lectura falla no sale", async () => {
      const p = await preparar();
      const agencia = await empresaCliente(p);
      await habilitar(p, agencia);
      const folio = () =>
        crearVerElFolio({
          transacciones: () => delApp().transaccionesDeApp(),
          reglas: m.reglas,
        });
      const ver = (
        contexto: ContextoOperativo = p.e.gerente,
        folioDeLaEstadia: () => ReturnType<typeof crearVerElFolio> = folio,
      ) =>
        verLoACuentaAlSalir(
          { respuesta: { registrar: () => undefined }, folioDeLaEstadia },
          contexto,
          p.e.sucursal,
          [p.estadiaId],
        );
      // Sin nada a cuenta no hay línea (y nunca un «$ 0»).
      expect(await ver()).toEqual({});
      await emitida(p, { ...aCuenta(p, agencia), consumos: [] });
      const noches = await ver();
      // Debe la empresa las noches y el huésped el consumo.
      expect(
        valorDe(await h.consultas.avisoDeSalida(p.e.gerente, { estadiaId: p.estadiaId })),
      ).toEqual({ saldo: "1000.00" });
      await emitida(p, { ...aCuenta(p, agencia), noches: [] });
      expect(noches[p.estadiaId]).toEqual({ importe: "2000.00" });
      expect(await ver()).toEqual({ [p.estadiaId]: { importe: "3000.00" } });
      expect(await ver(p.e.operador)).toEqual({ [p.estadiaId]: { importe: null } });
      const sinFolios = await personaConRolPropio(m.dueno, {
        empresa: p.e.empresa,
        sucursal: p.e.sucursal,
        acciones: ["estadias.ver", "estadias.registrar_salida"],
        ahora: p.alFacturar.ahora,
      });
      expect(await ver(sinFolios)).toEqual({});
      expect(
        await ver(p.e.gerente, () => () => Promise.reject(new Error("la lectura falló"))),
      ).toEqual({});
    });

    it("una factura de contado no figura", async () => {
      const p = await preparar();
      await emitida(p, p.entrada());
      expect(await debeLaEmpresa(p)).toEqual([]);
    });

    it("salida: lo facturado a la cuenta de una empresa no se le reclama al huésped; con una nota de crédito parcial avisa lo acreditado", async () => {
      const p = await preparar();
      const agencia = await empresaCliente(p);
      await habilitar(p, agencia);
      const aviso = async () =>
        valorDe(await h.consultas.avisoDeSalida(p.e.gerente, { estadiaId: p.estadiaId }));
      expect(await aviso()).toEqual({ saldo: "3000.00" });
      const factura = await emitida(p, aCuenta(p, agencia));
      // Todavía sin cargar en la cuenta (el trabajo no corrió): ya es deuda de la empresa.
      expect(await aviso()).toBeNull();
      await cargar(p, factura);
      expect(await aviso()).toBeNull();
      await autorizar(p, valorDe(await acreditar(p, factura, "100.00")).comprobanteId);
      expect(await aviso()).toEqual({ saldo: "100.00" });
      expect(await h.casos.registrarSalida(p.e.gerente, { estadiaId: p.estadiaId })).toEqual({
        ok: false,
        error: { codigo: "SALIDA_CON_SALDO", saldo: "100.00" },
      });
    });

    it("salida: facturada y todavía sin cobrar, sin ser a cuenta (facturar antes de cobrar), sí avisa el saldo", async () => {
      const p = await preparar();
      await emitida(p, p.entrada());
      expect(
        valorDe(await h.consultas.avisoDeSalida(p.e.gerente, { estadiaId: p.estadiaId })),
      ).toEqual({ saldo: "3000.00" });
      expect(await h.casos.registrarSalida(p.e.gerente, { estadiaId: p.estadiaId })).toEqual({
        ok: false,
        error: { codigo: "SALIDA_CON_SALDO", saldo: "3000.00" },
      });
    });

    describe("tope del cobro con parte facturada a la empresa (lo que paga la empresa no se cobra dos veces)", () => {
      const conEmpresa = async () => {
        const p = await preparar();
        const agencia = await empresaCliente(p);
        await habilitar(p, agencia);
        // El plan que asigna `habilitar` no trae el cobro: se enciende para esta empresa.
        await m.dueno.query(
          `insert into ajuste_de_perilla (tenant_id, empresa_id, perilla, numero, valor, vigente_desde, motivo, asignado_por, creado_en)
           select tenant_id, id, 'cobro_de_senas', 1, '1', $2, 'prueba', 'prueba', $2 from empresa where id = $1`,
          [p.e.empresa, "2020-01-01T00:00:00Z"],
        );
        const caja = await m.cajaAbierta(p.e, { fondo: "0.00" });
        const cobro = crearCobroDeReservas({
          transacciones: m.entorno as unknown as Transacciones<TxDeApp>,
          reglas: m.reglas,
        });
        const cobrar = (monto: string, id = randomUUID()) =>
          cobro.registrarCobroDeEstadia(p.e.gerente, {
            id,
            estadiaId: p.estadiaId,
            cajaId: caja.cajaId,
            cobros: [
              {
                medioDePagoId: caja.medios.EFECTIVO as string,
                cuentaDeCobroId: null,
                importe: { moneda: "ARS", monto },
              },
            ],
          });
        const cobrado = () =>
          m.contar("select count(*) as n from cobro_de_reserva where estadia_id = $1", [
            p.estadiaId,
          ]);
        return { p, agencia, cobrar, cobrado };
      };
      const carga = (p: Preparada, numero: number, valor: string) =>
        m.dueno.query(
          `insert into ajuste_de_perilla (tenant_id, empresa_id, perilla, numero, valor, vigente_desde, motivo, asignado_por, creado_en)
           select tenant_id, id, 'cargar_facturas_a_cuenta', $2::int, $3, $4, 'prueba', 'prueba', $4 from empresa where id = $1`,
          [p.e.empresa, numero, valor, `2020-01-0${String(numero)}T00:00:00Z`],
        );
      const supera = (directo: string) => ({
        ok: false,
        error: { codigo: "COBRO_SUPERA_LO_DIRECTO", directo },
      });

      it("una factura «a cuenta» sin cliente no suma deuda en ninguna cuenta: no se descuenta, la salida la avisa entera y se cobra", async () => {
        const { p, cobrar, cobrado } = await conEmpresa();
        // Emitida con la carga apagada (así se puede sin cliente) y encendida después.
        await carga(p, 2, "0");
        await emitida(p, p.entrada({ condicionDeVenta: ["CUENTA_CORRIENTE"] }));
        await carga(p, 3, "1");
        expect(
          valorDe(await h.consultas.avisoDeSalida(p.e.gerente, { estadiaId: p.estadiaId })),
        ).toEqual({ saldo: "3000.00" });
        const id = randomUUID();
        const dos = await Promise.all([cobrar("3000.00", id), cobrar("3000.00", id)]);
        expect(dos.map((r) => valorDe(r).yaEstaba).sort()).toEqual([false, true]);
        expect(await cobrado()).toBe(1);
      });

      it("con la cuenta de la empresa suspendida la deuda sigue siendo suya (la carga la va a asentar): no se le cobra al huésped", async () => {
        const { p, agencia, cobrar } = await conEmpresa();
        await emitida(p, aCuenta(p, agencia));
        const estado = async (valor: string) => {
          await m.dueno.query("begin");
          await m.dueno.query("set local session_replication_role = replica");
          await m.dueno.query(
            "update cuenta_del_cliente set estado = $3, motivo_de_suspension = case when $3 = 'SUSPENDIDA' then 'Mora' end where empresa_id = $1 and parte_id = $2",
            [p.e.empresa, agencia, valor],
          );
          await m.dueno.query("commit");
        };
        const aviso = async () =>
          valorDe(await h.consultas.avisoDeSalida(p.e.gerente, { estadiaId: p.estadiaId }));
        expect(await aviso()).toBeNull();
        await estado("SUSPENDIDA");
        expect(await aviso()).toBeNull();
        expect(await cobrar("3000.00")).toEqual(supera("0.00"));
        await estado("HABILITADA");
        expect(await cobrar("3000.00")).toEqual(supera("0.00"));
      });

      it("cuentas abiertas con la cuenta de la empresa suspendida: una sola línea, de la empresa; acreditada y cobrada al huésped, la estadía sale de la lista", async () => {
        const { p, agencia, cobrar } = await conEmpresa();
        const factura = await emitida(p, aCuenta(p, agencia));
        await m.dueno.query("begin");
        await m.dueno.query("set local session_replication_role = replica");
        await m.dueno.query(
          "update cuenta_del_cliente set estado = 'SUSPENDIDA', motivo_de_suspension = 'Mora' where empresa_id = $1 and parte_id = $2",
          [p.e.empresa, agencia],
        );
        await m.dueno.query("commit");
        valorDe(await h.casos.registrarSalida(p.e.gerente, { estadiaId: p.estadiaId }));
        const motivos = async () =>
          valorDe(
            await crearVerLasCuentasAbiertas({
              transacciones: () => delApp().transaccionesDeApp(),
              reglas: m.reglas,
            })(p.e.gerente, { sucursalId: p.e.sucursal }),
          ).cuentas.find((c) => c.estadiaId === p.estadiaId)?.motivos;
        expect(await motivos()).toMatchObject([
          { tipo: "A_CUENTA", importe: "3000.00", comprobanteId: factura },
        ]);
        expect(await cobrar("3000.00")).toEqual(supera("0.00"));
        await autorizar(p, valorDe(await acreditar(p, factura, "3000.00")).comprobanteId);
        expect(await motivos()).toEqual([{ tipo: "FALTA_COBRAR", importe: "3000.00" }]);
        valorDe(await cobrar("3000.00"));
        expect(await motivos()).toBeUndefined();
      });

      it.each(["DEBE", "A_CUENTA", "SUSPENDIDA", "SIN_CLIENTE"] as const)(
        "en lote y de a uno dicen lo mismo, y sin ver cuentas corrientes sigue recortado: %s",
        async (caso) => {
          const { p, agencia } = await conEmpresa();
          if (caso === "SIN_CLIENTE") {
            await carga(p, 2, "0");
            await emitida(p, p.entrada({ condicionDeVenta: ["CUENTA_CORRIENTE"] }));
            await carga(p, 3, "1");
          } else if (caso !== "DEBE") {
            await emitida(p, aCuenta(p, agencia));
            if (caso === "SUSPENDIDA") {
              await m.dueno.query("begin");
              await m.dueno.query("set local session_replication_role = replica");
              await m.dueno.query(
                "update cuenta_del_cliente set estado = 'SUSPENDIDA', motivo_de_suspension = 'Mora' where empresa_id = $1 and parte_id = $2",
                [p.e.empresa, agencia],
              );
              await m.dueno.query("commit");
            }
          }
          const { deAUna, enLote } = await folioDeLasDosManeras(
            delApp().transaccionesDeApp(),
            p.e.gerente,
            p.e.sucursal,
            [p.estadiaId],
          );
          expect(enLote).toEqual(deAUna);
          // Suspendida también suma deuda: es de la empresa, como habilitada.
          const deLaEmpresa = caso === "A_CUENTA" || caso === "SUSPENDIDA";
          expect(deAUna[0]?.motivos.map((motivo) => motivo.tipo)).toEqual([
            deLaEmpresa ? "A_CUENTA" : "FALTA_COBRAR",
          ]);

          valorDe(
            await h.casos.registrarSalida(p.e.gerente, {
              estadiaId: p.estadiaId,
              ...(deLaEmpresa ? {} : { saldoVisto: "3000.00" }),
            }),
          );
          const delOperador = async (deAUnaPorVez: boolean) =>
            valorDe(
              await crearVerLasCuentasAbiertas({
                transacciones: () => delApp().transaccionesDeApp(),
                reglas: m.reglas,
                ...(deAUnaPorVez ? { precargar: (tx: TxDeApp) => Promise.resolve(tx) } : {}),
              })(p.e.operador, { sucursalId: p.e.sucursal, limite: 50 }),
            ).cuentas.find((c) => c.estadiaId === p.estadiaId)?.motivos;
          const enLoteRecortado = await delOperador(false);
          expect(enLoteRecortado).toEqual(await delOperador(true));
          expect(enLoteRecortado).toEqual(
            deLaEmpresa
              ? [{ tipo: "RESTO_A_CUENTA" }]
              : [{ tipo: "FALTA_COBRAR", importe: "3000.00" }],
          );
        },
      );

      const folio = async (p: Preparada) =>
        valorDe(
          await crearVerElFolio({
            transacciones: () => delApp().transaccionesDeApp(),
            reglas: m.reglas,
          })(p.e.gerente, { estadiaId: p.estadiaId, sucursalId: p.e.sucursal }),
        ).lineas;

      it.each([
        ["sin fecha de corte", "SIN_CORTE"],
        ["sin cliente", "SIN_CLIENTE"],
      ] as const)(
        "el folio %s dice una sola vez la plata y, cobrada al huésped, ya no queda nada de ella",
        async (_, caso) => {
          const { p, agencia, cobrar } = await conEmpresa();
          if (caso === "SIN_CLIENTE") {
            await carga(p, 2, "0");
            await emitida(p, p.entrada({ condicionDeVenta: ["CUENTA_CORRIENTE"] }));
            await carga(p, 3, "1");
          } else {
            if (caso === "SIN_CORTE") {
              await m.dueno.query(
                `insert into ajuste_de_perilla (tenant_id, empresa_id, perilla, numero, valor, vigente_desde, motivo, asignado_por, creado_en)
                 select tenant_id, id, 'corte_de_cargo_de_facturas', 2, '0', $2, 'prueba', 'prueba', $2 from empresa where id = $1`,
                [p.e.empresa, "2020-01-02T00:00:00Z"],
              );
            }
            await emitida(p, aCuenta(p, agencia));
          }
          const antes = [{ tipo: "FALTA_COBRAR", importe: "3000.00" }];
          expect(await Promise.all([folio(p), folio(p)])).toEqual([antes, antes]);
          valorDe(await cobrar("3000.00"));
          expect(await folio(p)).toEqual([]);
        },
      );

      it("con la cuenta de la empresa suspendida el folio la sigue dando por deuda de la empresa, sin pedírsela al huésped", async () => {
        const { p, agencia } = await conEmpresa();
        await emitida(p, aCuenta(p, agencia));
        await m.dueno.query("begin");
        await m.dueno.query("set local session_replication_role = replica");
        await m.dueno.query(
          "update cuenta_del_cliente set estado = 'SUSPENDIDA', motivo_de_suspension = 'Mora' where empresa_id = $1 and parte_id = $2",
          [p.e.empresa, agencia],
        );
        await m.dueno.query("commit");
        expect(await folio(p)).toEqual([
          expect.objectContaining({ tipo: "A_CUENTA", importe: "3000.00" }),
        ]);
      });

      it("la cuenta de la estadía da el mismo número que el tope: sin lo facturado a la empresa, sin pedir permiso de cuenta corriente, y vuelve con la nota de crédito", async () => {
        const { p, agencia, cobrar } = await conEmpresa();
        const consultas = armarConsultasDeReservas(
          m.entorno as unknown as Parameters<typeof armarConsultasDeReservas>[0],
          m.reglas,
        );
        const leer = async (contexto: ContextoOperativo = p.e.gerente) => {
          const { saldo, faltaCobrarDirecto } = valorDe(
            await consultas.cuentaDeLaEstadia(contexto, { estadiaId: p.estadiaId }),
          );
          return { saldo, faltaCobrarDirecto };
        };
        const factura = await emitida(p, { ...aCuenta(p, agencia), importeACuenta: "2000.00" });
        await cargar(p, factura);
        expect(await leer()).toEqual({ saldo: "3000.00", faltaCobrarDirecto: "1000.00" });
        expect(await leer(p.e.operador)).toEqual(await leer());
        valorDe(await cobrar("1000.00"));
        expect(await leer()).toEqual({ saldo: "2000.00", faltaCobrarDirecto: "0.00" });
        await autorizar(p, valorDe(await acreditar(p, factura, "100.00")).comprobanteId);
        expect((await leer()).faltaCobrarDirecto).toBe("100.00");
      });

      it("sin fecha de corte la carga no la asienta: no se descuenta", async () => {
        const { p, agencia, cobrar } = await conEmpresa();
        await m.dueno.query(
          `insert into ajuste_de_perilla (tenant_id, empresa_id, perilla, numero, valor, vigente_desde, motivo, asignado_por, creado_en)
           select tenant_id, id, 'corte_de_cargo_de_facturas', 2, '0', $2, 'prueba', 'prueba', $2 from empresa where id = $1`,
          [p.e.empresa, "2020-01-02T00:00:00Z"],
        );
        await emitida(p, aCuenta(p, agencia));
        valorDe(await cobrar("3000.00"));
      });

      it("facturada entera a la empresa: cobrarle al huésped se rechaza y no escribe nada; con la nota de crédito de la factura se vuelve a poder", async () => {
        const { p, agencia, cobrar, cobrado } = await conEmpresa();
        const factura = await emitida(p, aCuenta(p, agencia));
        expect(await cobrar("3000.00")).toEqual(supera("0.00"));
        await cargar(p, factura);
        expect(await cobrar("0.01")).toEqual(supera("0.00"));
        expect(await cobrado()).toBe(0);
        await autorizar(p, valorDe(await acreditar(p, factura, "100.00")).comprobanteId);
        expect(await cobrar("100.01")).toEqual(supera("100.00"));
        valorDe(await cobrar("100.00"));
        expect(await cobrado()).toBe(1);
      });

      it("parte a cuenta: al huésped solo el resto; dos cobros a la vez entra uno; el doble toque no cobra dos veces", async () => {
        const { p, agencia, cobrar, cobrado } = await conEmpresa();
        const factura = await emitida(p, { ...aCuenta(p, agencia), importeACuenta: "2000.00" });
        await cargar(p, factura);
        expect(await cobrar("1000.01")).toEqual(supera("1000.00"));
        const dos = await Promise.all([cobrar("1000.00"), cobrar("1000.00")]);
        expect(dos.filter((r) => r.ok)).toHaveLength(1);
        expect(await cobrado()).toBe(1);
        const id = randomUUID();
        const nueva = await conEmpresa();
        await cargar(
          nueva.p,
          await emitida(nueva.p, { ...aCuenta(nueva.p, nueva.agencia), importeACuenta: "2000.00" }),
        );
        const repetido = await Promise.all([
          nueva.cobrar("500.00", id),
          nueva.cobrar("500.00", id),
        ]);
        expect(repetido.map((r) => valorDe(r).yaEstaba).sort()).toEqual([false, true]);
        expect(await nueva.cobrado()).toBe(1);
      });
    });

    /** Seña de 500 aplicada a la factura de 3000 del huésped: lo que hace falta para deshacerla. */
    async function senaAplicada() {
      const p = await preparar();
      const cobroId = await cobrarSena(p, "500.00");
      const parte = await huesped(p);
      await habilitar(p, parte);
      const factura = await emitida(p, aCuenta(p, parte));
      await cargar(p, factura);
      const ids = await m.filas(
        "select id, clase from asiento_de_saldo where parte_id = $1 and clase in ('SENA', 'CARGO_DE_FACTURA_A_CUENTA')",
        [parte],
      );
      const de = (clase: string) => ids.find((f) => f["clase"] === clase)?.["id"] as string;
      const pedido = {
        claveDeIdempotencia: randomUUID(),
        senaId: de("SENA"),
        cargoId: de("CARGO_DE_FACTURA_A_CUENTA"),
        importe: { moneda: "ARS", monto: "500.00" },
        motivo: "La seña era de otra reserva",
      };
      return { p, parte, factura, pedido, cobroId };
    }
    const deshacer = () =>
      armarDeshacerSenaAplicada({
        transacciones: delApp().transaccionesDeApp(),
        reglas: m.reglas,
        caja: undefined as never,
      });
    const deshechas = (empresa: string) =>
      m.contar(
        "select count(*) as n from auditoria_empresa where empresa_id = $1 and accion = 'SENA_APLICADA_DESHECHA'",
        [empresa],
      );

    it("repetir o tocar dos veces a la vez deshace una sola vez; el mismo identificador con otros datos se rechaza", async () => {
      const { p, parte, pedido } = await senaAplicada();
      const dos = await Promise.all([
        deshacer()(p.alFacturar, pedido),
        deshacer()(p.alFacturar, pedido),
      ]);
      expect(dos.map((r) => r.ok)).toEqual([true, true]);
      expect(valorDe(await deshacer()(p.alFacturar, pedido)).yaExistia).toBe(true);
      expect(await cargoYSena(parte)).toEqual([
        { clase: "CARGO_DE_FACTURA_A_CUENTA", tope: "3000.00", aplicado: "0.00" },
        { clase: "SENA", tope: "500.00", aplicado: "0.00" },
      ]);
      expect(await deshechas(p.e.empresa)).toBe(1);
      expect(
        error(
          await deshacer()(p.alFacturar, { ...pedido, importe: { moneda: "ARS", monto: "1.00" } }),
        ),
      ).toBe("CLAVE_REUTILIZADA");
    });

    it("dos personas a la vez (claves distintas): se deshace una sola vez", async () => {
      const { p, parte, pedido } = await senaAplicada();
      const dos = await Promise.all([
        deshacer()(p.alFacturar, pedido),
        deshacer()(p.alFacturar, { ...pedido, claveDeIdempotencia: randomUUID() }),
      ]);
      expect(dos.filter((r) => r.ok)).toHaveLength(1);
      expect((await cargoYSena(parte)).map((f) => f["aplicado"])).toEqual(["0.00", "0.00"]);
      expect(await deshechas(p.e.empresa)).toBe(1);
    });

    it("desde la pantalla: la hoja trae la seña con su factura, solo a quien ve la cuenta, y cada rechazo sale con su texto", async () => {
      const { p, parte, factura, pedido } = await senaAplicada();
      const transacciones = delApp().transaccionesDeApp();
      const reglas = m.reglas;
      const web = {
        cobranza: () => crearCobranzaACuenta({ transacciones, reglas }),
        consultasDeLaCobranza: () => crearConsultasDeLaCobranzaACuenta({ transacciones, reglas }),
        lecturasDeSenas: () => crearLecturasDeSenasAplicadas({ transacciones, reglas }),
        respuesta: { registrar: () => undefined },
      };
      const hoja = async (quien = p.alFacturar) => {
        const r = await hojaDelSaldoAFavor(web, quien, { parteId: parte });
        if (!r.ok) throw new Error(r.error.codigo);
        return r.dato.senas;
      };
      expect(await hoja()).toEqual([
        expect.objectContaining({
          senaId: pedido.senaId,
          cargoId: pedido.cargoId,
          importe: pedido.importe,
          factura: expect.objectContaining({ tipo: "FACTURA_DE_VENTA" }) as unknown,
          conNotaDeCredito: false,
        }),
      ]);
      const soloAplica = await personaConRolPropio(m.dueno, {
        empresa: p.e.empresa,
        sucursal: p.e.sucursal,
        acciones: ["cuenta_corriente.aplicar_saldo_a_favor"],
        ahora: p.alFacturar.ahora,
      });
      expect(await hoja({ ...p.alFacturar, personaId: soloAplica.personaId })).toEqual([]);

      const mandar = async (cambios: Record<string, unknown>) => {
        const r = await deshacerLaSena(web, p.alFacturar, {
          claveIdempotencia: randomUUID(),
          senaId: pedido.senaId,
          cargoId: pedido.cargoId,
          monto: "500.00",
          motivo: pedido.motivo,
          ...cambios,
        });
        return r.ok ? "HECHO" : r.error.codigo;
      };
      expect(await mandar({ motivo: "123" })).toBe("RESERVAS_SENA_APLICADA_MOTIVO");
      expect(await mandar({ monto: "499.00" })).toBe("RESERVAS_SENA_APLICADA_CAMBIO");
      expect(await mandar({})).toBe("HECHO");
      expect(await mandar({})).toBe("RESERVAS_SENA_APLICADA_CAMBIO");
      expect(await hoja()).toEqual([]);

      const nota = valorDe(await acreditar(p, factura, "3000.00"));
      await autorizar(p, nota.comprobanteId);
      await crearManejadorDeAplicarNotaDeCredito(delApp())(
        { empresaId: p.e.empresa, datos: { comprobanteId: nota.comprobanteId } } as never,
        p.alFacturar.ahora,
      );
      expect(await mandar({})).toBe("RESERVAS_SENA_APLICADA_CON_NOTA");
    });

    it("deshecha, la seña se puede devolver (una sola vez) y la factura anular; no vuelve a descontarse de esa factura", async () => {
      const { p, parte, factura, pedido, cobroId } = await senaAplicada();
      valorDe(await deshacer()(p.alFacturar, pedido));
      const sinDescontar = async () => {
        await cargar(p, factura);
        expect((await cargoYSena(parte))[0]?.["aplicado"]).toBe("0.00");
      };
      await sinDescontar();

      // Devolver la seña: el mismo pedido dos veces a la vez, y una tercera, es UNA devolución.
      const caja = await m.cajaAbierta(p.e, { fondo: "500.00" });
      const casos = crearDevolucionDeCobroDeReservas({
        transacciones: m.entorno as unknown as Transacciones<TxDeApp>,
        reglas: m.reglas,
      });
      const devolucion = {
        id: randomUUID(),
        estadiaId: p.estadiaId,
        cobroId,
        cajaId: caja.cajaId,
        medioDePagoId: caja.medios.EFECTIVO as string,
        cuentaDeCobroId: null,
        importe: { moneda: "ARS", monto: "500.00" },
        motivo: "Se devuelve",
      };
      const dos = await Promise.all([
        casos.devolverCobroDeEstadia(p.alFacturar, devolucion),
        casos.devolverCobroDeEstadia(p.alFacturar, devolucion),
      ]);
      expect(dos.some((r) => r.ok)).toBe(true);
      valorDe(await casos.devolverCobroDeEstadia(p.alFacturar, devolucion));

      // La caja: UNA salida de $500 por ese cobro. El libro: UN cargo de devolución, contra la seña; la factura sigue debiendo entera.
      expect(
        await m.filas(
          "select count(*)::int as n, coalesce(sum(mv.importe), 0)::text as total from devolucion_de_cobro_de_reserva d join movimiento_de_dinero mv on mv.id = d.movimiento_de_dinero_id and mv.empresa_id = d.empresa_id where d.cobro_id = $1 and mv.sentido = 'SALIDA'",
          [cobroId],
        ),
      ).toEqual([{ n: 1, total: "500.00" }]);
      expect(
        await m.filas(
          "select count(*)::int as n, coalesce(sum(importe), 0)::text as total from asiento_de_saldo where parte_id = $1 and clase = 'DEVOLUCION_DE_SENA'",
          [parte],
        ),
      ).toEqual([{ n: 1, total: "500.00" }]);
      expect(await cargoYSena(parte)).toEqual([
        { clase: "CARGO_DE_FACTURA_A_CUENTA", tope: "3000.00", aplicado: "0.00" },
        { clase: "SENA", tope: "500.00", aplicado: "500.00" },
      ]);

      // Anular la factura (nota de crédito por el total) funciona y salda el cargo entero.
      const nota = valorDe(await acreditar(p, factura, "3000.00"));
      await autorizar(p, nota.comprobanteId);
      await crearManejadorDeAplicarNotaDeCredito(delApp())(
        { empresaId: p.e.empresa, datos: { comprobanteId: nota.comprobanteId } } as never,
        p.alFacturar.ahora,
      );
      await cargar(p, factura);
      expect((await cargoYSena(parte))[0]?.["aplicado"]).toBe("3000.00");
    });

    it("deshecha, la factura se puede anular sin devolver la seña: la seña queda libre", async () => {
      const { p, parte, factura, pedido } = await senaAplicada();
      valorDe(await deshacer()(p.alFacturar, pedido));
      const nota = valorDe(await acreditar(p, factura, "3000.00"));
      await autorizar(p, nota.comprobanteId);
      await crearManejadorDeAplicarNotaDeCredito(delApp())(
        { empresaId: p.e.empresa, datos: { comprobanteId: nota.comprobanteId } } as never,
        p.alFacturar.ahora,
      );
      await cargar(p, factura);
      expect(await cargoYSena(parte)).toEqual([
        { clase: "CARGO_DE_FACTURA_A_CUENTA", tope: "3000.00", aplicado: "3000.00" },
        { clase: "SENA", tope: "500.00", aplicado: "0.00" },
      ]);
    });

    describe("el tope del cobro usa lo que la seña cubre HOY de la factura", () => {
      /** Estadía de 3000, seña de 500 y una factura de 1000 (una noche) a la cuenta del mismo huésped, que descontó la seña: al huésped le faltan 2000. */
      async function conFacturaParcial() {
        const p = await preparar();
        const cobroId = await cobrarSena(p, "500.00");
        const parte = await huesped(p);
        await habilitar(p, parte);
        const factura = await emitida(p, {
          ...aCuenta(p, parte),
          noches: [FECHA_DE_NEGOCIO],
          consumos: [],
        });
        await cargar(p, factura);
        const ids = await m.filas(
          "select id, clase from asiento_de_saldo where parte_id = $1 and clase in ('SENA', 'CARGO_DE_FACTURA_A_CUENTA')",
          [parte],
        );
        const de = (clase: string) => ids.find((f) => f["clase"] === clase)?.["id"] as string;
        const deshacerLaSena = () =>
          deshacer()(p.alFacturar, {
            claveDeIdempotencia: randomUUID(),
            senaId: de("SENA"),
            cargoId: de("CARGO_DE_FACTURA_A_CUENTA"),
            importe: { moneda: "ARS", monto: "500.00" },
            motivo: "La seña era de otra reserva",
          });
        const caja = await m.cajaAbierta(p.e, { fondo: "500.00" });
        const cobrar = (monto: string, id = randomUUID(), quien = p.alFacturar) =>
          crearCobroDeReservas(dependencias()).registrarCobroDeEstadia(quien, {
            id,
            estadiaId: p.estadiaId,
            cajaId: caja.cajaId,
            cobros: [
              {
                medioDePagoId: caja.medios.EFECTIVO as string,
                cuentaDeCobroId: null,
                importe: { moneda: "ARS", monto },
              },
            ],
          });
        const avisar = (quien: ContextoOperativo = p.alFacturar) =>
          armarConsultasDeReservas(
            m.entorno as unknown as Parameters<typeof armarConsultasDeReservas>[0],
            m.reglas,
          ).avisoDeSalida(quien, { estadiaId: p.estadiaId });
        // El número que avisa la salida: el mismo cálculo que el tope.
        const faltaCobrar = async () => valorDe(await avisar())?.saldo ?? "0.00";
        const cobrado = () =>
          m.contar("select count(*) as n from cobro_de_reserva where estadia_id = $1", [
            p.estadiaId,
          ]);
        return { p, cobroId, factura, deshacerLaSena, cobrar, avisar, faltaCobrar, cobrado };
      }
      const supera = (directo: string) => ({
        ok: false,
        error: { codigo: "COBRO_SUPERA_LO_DIRECTO", directo },
      });

      it("con la seña aplicada falta el resto; deshecha y sin devolver, falta menos y cobrando todo se junta el total de la estadía", async () => {
        const { deshacerLaSena, cobrar, faltaCobrar } = await conFacturaParcial();
        expect(await faltaCobrar()).toBe("2000.00");
        valorDe(await deshacerLaSena());
        // 3000 = 500 de seña + 1000 de la factura + 1500.
        expect(await faltaCobrar()).toBe("1500.00");
        expect(await cobrar("1500.01")).toEqual(supera("1500.00"));
        valorDe(await cobrar("1500.00"));
        expect(await faltaCobrar()).toBe("0.00");
        expect(await cobrar("0.01")).toEqual(supera("0.00"));
      });

      it("cuentas abiertas, en lote, con la seña deshecha y sin devolver dice lo mismo que la salida y el tope del cobro", async () => {
        const { p, deshacerLaSena, faltaCobrar } = await conFacturaParcial();
        valorDe(await deshacerLaSena());
        expect(await faltaCobrar()).toBe("1500.00");
        const { deAUna, enLote } = await folioDeLasDosManeras(
          delApp().transaccionesDeApp(),
          p.alFacturar,
          p.e.sucursal,
          [p.estadiaId],
        );
        expect(enLote).toEqual(deAUna);
        valorDe(
          await h.casos.registrarSalida(p.alFacturar, {
            estadiaId: p.estadiaId,
            saldoVisto: "1500.00",
          }),
        );
        const motivos = valorDe(
          await crearVerLasCuentasAbiertas({
            transacciones: () => delApp().transaccionesDeApp(),
            reglas: m.reglas,
          })(p.alFacturar, { sucursalId: p.e.sucursal }),
        ).cuentas.find((c) => c.estadiaId === p.estadiaId)?.motivos;
        expect(motivos).toContainEqual({ tipo: "FALTA_COBRAR", importe: "1500.00" });
      });

      it("deshecha y devuelta, la seña no cuenta: falta lo que no está facturado", async () => {
        const { p, cobroId, deshacerLaSena, faltaCobrar } = await conFacturaParcial();
        valorDe(await deshacerLaSena());
        valorDe(await devolver(p, cobroId, "500.00"));
        expect(await faltaCobrar()).toBe("2000.00");
      });

      it("deshecha y con la factura anulada por nota de crédito, falta todo lo que no cubre la seña", async () => {
        const { p, factura, deshacerLaSena, faltaCobrar } = await conFacturaParcial();
        valorDe(await deshacerLaSena());
        await autorizar(p, valorDe(await acreditar(p, factura, "1000.00")).comprobanteId);
        expect(await faltaCobrar()).toBe("2500.00");
      });

      it("el doble toque cobra una vez y de dos personas a la vez entra una sola", async () => {
        const { deshacerLaSena, cobrar, faltaCobrar } = await conFacturaParcial();
        valorDe(await deshacerLaSena());
        const id = randomUUID();
        const repetido = await Promise.all([cobrar("700.00", id), cobrar("700.00", id)]);
        expect(repetido.map((r) => valorDe(r).yaEstaba).sort()).toEqual([false, true]);
        const dos = await Promise.all([cobrar("800.00"), cobrar("800.00")]);
        expect(dos.filter((r) => r.ok)).toHaveLength(1);
        expect(await faltaCobrar()).toBe("0.00");
      });

      it("deshacer y cobrar a la vez no junta más que el total", async () => {
        const { deshacerLaSena, cobrar, faltaCobrar, cobrado } = await conFacturaParcial();
        const [deshecha, cobro] = await Promise.all([deshacerLaSena(), cobrar("1500.00")]);
        expect([deshecha.ok, cobro.ok]).toEqual([true, true]);
        expect(await faltaCobrar()).toBe("0.00");
        // La seña y este cobro, una vez cada uno.
        expect(await cobrado()).toBe(2);
      });

      it("desde otra empresa no se lee ni se cobra la estadía", async () => {
        const { avisar, cobrar } = await conFacturaParcial();
        const ajena = await preparar();
        expect((await avisar(ajena.alFacturar)).ok).toBe(false);
        expect((await cobrar("1.00", randomUUID(), ajena.alFacturar)).ok).toBe(false);
      });
    });

    it("sin motivo, sin permiso, desde otra empresa o con nota de crédito en la factura no se deshace nada", async () => {
      const { p, parte, factura, pedido } = await senaAplicada();
      const ajena = await preparar();
      await habilitar(ajena, await huesped(ajena));
      expect(error(await deshacer()(p.alFacturar, { ...pedido, motivo: "  " }))).toBe(
        "MOTIVO_INVALIDO",
      );
      expect(error(await deshacer()(ajena.alFacturar, pedido))).toBe("CARGO_NO_ENCONTRADO");
      const sinPermiso = await personaConRolPropio(m.dueno, {
        empresa: p.e.empresa,
        sucursal: p.e.sucursal,
        acciones: ["cuenta_corriente.deshacer_saldo_a_favor"],
        ahora: p.alFacturar.ahora,
      });
      expect(
        error(await deshacer()({ ...p.alFacturar, personaId: sinPermiso.personaId }, pedido)),
      ).toBe("SIN_PERMISO");
      expect(await deshechas(p.e.empresa)).toBe(0);

      const nota = valorDe(await acreditar(p, factura, "3000.00"));
      await autorizar(p, nota.comprobanteId);
      await crearManejadorDeAplicarNotaDeCredito(delApp())(
        { empresaId: p.e.empresa, datos: { comprobanteId: nota.comprobanteId } } as never,
        p.alFacturar.ahora,
      );
      expect(error(await deshacer()(p.alFacturar, pedido))).toBe("FACTURA_CON_NOTA_DE_CREDITO");
      expect((await cargoYSena(parte)).find((f) => f["clase"] === "SENA")?.["aplicado"]).toBe(
        "500.00",
      );
    });

    it("paga otro (una empresa): debe el total y la seña sigue siendo del huésped", async () => {
      const p = await preparar();
      await cobrarSena(p, "500.00");
      const agencia = await empresaCliente(p);
      await habilitar(p, agencia);
      await cargar(p, await emitida(p, aCuenta(p, agencia)));

      expect(await cargoYSena(agencia)).toEqual([
        { clase: "CARGO_DE_FACTURA_A_CUENTA", tope: "3000.00", aplicado: "0.00" },
      ]);
      expect(await cargoYSena(await huesped(p))).toEqual([
        { clase: "SENA", tope: "500.00", aplicado: "0.00" },
      ]);
    });

    it("devolver la seña y cargar la factura a la vez: la plata se usa una sola vez", async () => {
      const p = await preparar();
      const cobroId = await cobrarSena(p, "500.00");
      const parte = await huesped(p);
      await habilitar(p, parte);
      const factura = await emitida(p, aCuenta(p, parte));
      const caja = await m.cajaAbierta(p.e, { fondo: "500.00" });
      const [, devolucion] = await Promise.all([
        cargar(p, factura),
        crearDevolucionDeCobroDeReservas({
          transacciones: m.entorno as unknown as Transacciones<TxDeApp>,
          reglas: m.reglas,
        }).devolverCobroDeEstadia(p.alFacturar, {
          id: randomUUID(),
          estadiaId: p.estadiaId,
          cobroId,
          cajaId: caja.cajaId,
          medioDePagoId: caja.medios.EFECTIVO as string,
          cuentaDeCobroId: null,
          importe: { moneda: "ARS", monto: "500.00" },
          motivo: "Se devuelve",
        }),
      ]);
      await cargar(p, factura);
      // La plata se usa UNA vez: o baja la deuda de la factura o se devuelve, nunca las dos.
      expect(await cargoYSena(parte)).toEqual([
        {
          clase: "CARGO_DE_FACTURA_A_CUENTA",
          tope: "3000.00",
          aplicado: devolucion.ok ? "0.00" : "500.00",
        },
        { clase: "SENA", tope: "500.00", aplicado: "500.00" },
      ]);
    });

    const devolver = async (p: Preparada, cobroId: string, monto: string) => {
      const caja = await m.cajaAbierta(p.e, { fondo: "500.00" });
      return await crearDevolucionDeCobroDeReservas({
        transacciones: m.entorno as unknown as Transacciones<TxDeApp>,
        reglas: m.reglas,
      }).devolverCobroDeEstadia(p.alFacturar, {
        id: randomUUID(),
        estadiaId: p.estadiaId,
        cobroId,
        cajaId: caja.cajaId,
        medioDePagoId: caja.medios.EFECTIVO as string,
        cuentaDeCobroId: null,
        importe: { moneda: "ARS", monto },
        motivo: "Se devuelve",
      });
    };

    it("lo cobrado al salir (un PAGO) se descuenta como cualquier cobro", async () => {
      const p = await preparar();
      valorDe(await salirIgual(h.casos, p.e.gerente, p.estadiaId));
      const cobroId = await cobrarSena(p, "500.00");
      const [cobro] = await m.filas("select tipo from cobro_de_reserva where id = $1", [cobroId]);
      expect(cobro?.["tipo"]).toBe("PAGO");
      const parte = await huesped(p);
      await habilitar(p, parte);
      await cargar(p, await emitida(p, aCuenta(p, parte)));
      expect(await cargoYSena(parte)).toEqual([
        { clase: "CARGO_DE_FACTURA_A_CUENTA", tope: "3000.00", aplicado: "500.00" },
        { clase: "SENA", tope: "500.00", aplicado: "500.00" },
      ]);
    });

    it("una seña con devolución parcial no se descuenta y la factura se carga igual, por el total", async () => {
      const p = await preparar();
      const cobroId = await cobrarSena(p, "500.00");
      expect(await devolver(p, cobroId, "200.00")).toMatchObject({ ok: true });
      const parte = await huesped(p);
      await habilitar(p, parte);
      await cargar(p, await emitida(p, aCuenta(p, parte)));
      expect(await cargoYSena(parte)).toEqual([
        { clase: "CARGO_DE_FACTURA_A_CUENTA", tope: "3000.00", aplicado: "0.00" },
        { clase: "SENA", tope: "500.00", aplicado: "200.00" },
      ]);
    });

    it("devolver una seña ya descontada de la factura dice por qué no se puede y no mueve la caja", async () => {
      const p = await preparar();
      const cobroId = await cobrarSena(p, "500.00");
      const parte = await huesped(p);
      await habilitar(p, parte);
      await cargar(p, await emitida(p, aCuenta(p, parte)));
      // Descontada, la cuenta de la estadía ya no la ofrece anular.
      const cuenta = valorDe(
        await h.consultas.cuentaDeLaEstadia(p.e.gerente, { estadiaId: p.estadiaId }),
      );
      expect(cuenta.cobros.map((c) => c.sePuedeAnular)).toEqual([false]);
      expect(await devolver(p, cobroId, "500.00")).toEqual({
        ok: false,
        error: "COBRO_YA_DESCONTADO",
      });
      expect(
        await m.filas(
          "select count(*)::int as n from devolucion_de_cobro_de_reserva where cobro_id = $1",
          [cobroId],
        ),
      ).toEqual([{ n: 0 }]);
    });

    it.each([1, 30])(
      "en la cuenta la factura vence a los %i días del plazo del cliente, no el día que se emite",
      async (plazo) => {
        const p = await preparar();
        const parte = await huesped(p);
        await habilitar(p, parte, plazo);
        const comprobante = await emitida(p, aCuenta(p, parte));
        await cargar(p, comprobante);
        expect(
          await m.filas(
            `select (a.vence_el - coalesce(c.fecha_emision, (c.creado_en at time zone 'America/Argentina/Buenos_Aires')::date))::int as dias
               from asiento_de_saldo a
               join comprobante c on c.id = $2 where a.parte_id = $1 and a.clase = 'CARGO_DE_FACTURA_A_CUENTA'`,
            [parte, comprobante],
          ),
        ).toEqual([{ dias: plazo }]);
      },
    );

    it("con un cobro registrado no se puede declarar un importe a cuenta", async () => {
      const p = await preparar();
      await cobrarSena(p, "500.00");
      const parte = await huesped(p);
      const r = await emitir(p.alFacturar, { ...aCuenta(p, parte), importeACuenta: "100.00" });
      expect(r).toMatchObject({ ok: false, error: { codigo: "IMPORTE_A_CUENTA_INVALIDO" } });
    });
  });

  it("la seña se factura una sola vez por lo cobrado; mientras ARCA no la autoriza la final espera, salvo que se la deje afuera", async () => {
    const p = await preparar();
    const cobroId = await cobrarSena(p, "500.00");
    const clave = randomUUID();
    const [uno, dos] = await Promise.all([
      facturarSena(p, cobroId, { facturacionId: clave }),
      facturarSena(p, cobroId, { facturacionId: clave }),
    ]);
    expect(valorDe(uno).comprobanteId).toBe(valorDe(dos).comprobanteId);
    expect(error(await facturarSena(p, cobroId))).toBe("SENA_YA_FACTURADA");
    const [c] = await m.filas(
      "select total::text as total, concepto, origen_tipo from comprobante where id = $1",
      [valorDe(uno).comprobanteId],
    );
    expect(c).toEqual({ total: "500.00", concepto: "SERVICIOS", origen_tipo: "SENA_DE_ESTADIA" });
    expect(error(await emitir(p.alFacturar, p.entrada()))).toBe("SENA_EN_TRAMITE");
    // En la pantalla se lee qué pasa y qué hacer, no un error genérico.
    const enPantalla = await verFacturaDeEstadia(
      {
        factura: () => dependencias(),
        consultasDeVentas: () => m.consultas,
        respuesta: { registrar: () => undefined },
      },
      p.alFacturar,
      p.e.sucursal,
      { estadiaId: p.estadiaId },
    );
    expect(enPantalla).toMatchObject({
      ok: false,
      error: { codigo: "FISCAL_SENA_EN_TRAMITE", clave: "error.fiscal_sena_en_tramite" },
    });
    valorDe(await emitir(p.alFacturar, p.entrada({ senas: [] })));
    expect(await descontado(p)).toBe("0.00");
  });

  it("la factura final sale por el saldo: renglones netos, lo descontado anotado y la vista previa igual; repetir no descuenta dos veces", async () => {
    const p = await preparar();
    const sena = await senaFacturada(p, "500.00");
    const vista = valorDe(
      await previsualizarFacturaDeEstadia(dependencias(), p.alFacturar, {
        estadiaId: p.estadiaId,
        sucursalId: p.e.sucursal,
      }),
    );
    expect(vista.total).toBe("2500.00");
    expect(vista.descontado).toEqual([{ cobroId: sena.cobroId, importe: "500.00" }]);
    const entrada = p.entrada();
    const salida = valorDe(await emitir(p.alFacturar, entrada));
    const [c] = await m.filas(
      `select total::text as total, (select sum(importe)::text from comprobante_linea l where l.comprobante_id = c.id) as lineas
         from comprobante c where id = $1`,
      [salida.comprobanteId],
    );
    expect(c).toEqual({ total: "2500.00", lineas: "2500.00" });
    expect(await descontado(p)).toBe("500.00");
    expect(valorDe(await emitir(p.alFacturar, entrada)).yaExistia).toBe(true);
    expect(await descontado(p)).toBe("500.00");
  });

  it("con la factura de la estadía emitida no se deshace la entrada ni la salida, aunque la cuenta siga abierta", async () => {
    const p = await preparar();
    valorDe(await emitir(p.alFacturar, p.entrada()));
    const deshacer = async () => {
      const [fila] = await m.filas("select version from estadia where id = $1", [p.estadiaId]);
      return h.casos.deshacerCambioDeEstadia(p.e.gerente, {
        id: randomUUID(),
        estadiaId: p.estadiaId,
        versionEsperada: fila?.["version"] as number,
        motivo: "Se registro la equivocada",
      });
    };
    expect(await deshacer()).toEqual({ ok: false, error: "FACTURA_VIGENTE" });
    valorDe(await salirIgual(h.casos, p.e.gerente, p.estadiaId));
    expect(await deshacer()).toEqual({ ok: false, error: "FACTURA_VIGENTE" });
    expect(
      await m.contar("select count(*) as n from deshacer_de_estadia where estadia_id = $1", [
        p.estadiaId,
      ]),
    ).toBe(0);
  });

  it("la pantalla abre sin receptor: la primera lectura manda solo la estadía", async () => {
    const p = await preparar();
    const respuesta = await verFacturaDeEstadia(
      {
        factura: () => dependencias(),
        consultasDeVentas: () => m.consultas,
        respuesta: { registrar: () => undefined },
      },
      p.alFacturar,
      p.e.sucursal,
      { estadiaId: p.estadiaId },
    );
    expect(respuesta).toMatchObject({ ok: true, dato: { renglones: { length: 2 } } });
  });

  const anular = (p: Preparada, cobroId: string) =>
    crearAnulacionDeCobroDeReservas({
      transacciones: m.entorno as unknown as Transacciones<TxDeApp>,
      reglas: m.reglas,
    }).anularCobroDeEstadia(p.alFacturar, {
      id: randomUUID(),
      estadiaId: p.estadiaId,
      cobroId,
      motivo: "Se cargó mal el importe",
    });
  const vivos = async (p: Preparada) => ({
    facturas: await m.contar("select count(*) as n from factura_de_sena where empresa_id = $1", [
      p.e.empresa,
    ]),
    anuladas: await m.contar(
      "select count(*) as n from anulacion_de_cobro_de_reserva where empresa_id = $1",
      [p.e.empresa],
    ),
  });

  const ofrecidas = async (p: Preparada) =>
    valorDe(
      await h.consultas.cuentaDeLaEstadia(p.alFacturar, { estadiaId: p.estadiaId }),
    ).cobros.map((c) => c.sePuedeAnular);

  it("una seña facturada no se devuelve y una con algo devuelto no se factura; a la vez entra una sola", async () => {
    const devolver = async (p: Preparada, cobroId: string) => {
      const caja = await m.cajaAbierta(p.e, { fondo: "500.00" });
      return crearDevolucionDeCobroDeReservas({
        transacciones: m.entorno as unknown as Transacciones<TxDeApp>,
        reglas: m.reglas,
      }).devolverCobroDeEstadia(p.alFacturar, {
        id: randomUUID(),
        estadiaId: p.estadiaId,
        cobroId,
        cajaId: caja.cajaId,
        medioDePagoId: caja.medios.EFECTIVO as string,
        cuentaDeCobroId: null,
        importe: { moneda: "ARS", monto: "100.00" },
        motivo: "El huésped pidió la seña",
      });
    };
    const devueltas = (p: Preparada) =>
      m.contar("select count(*) as n from devolucion_de_cobro_de_reserva where empresa_id = $1", [
        p.e.empresa,
      ]);

    const p = await preparar();
    const facturada = await senaFacturada(p, "500.00");
    expect(error(await devolver(p, facturada.cobroId))).toBe("COBRO_CON_FACTURA_VINCULADA");
    expect(await devueltas(p)).toBe(0);

    const q = await preparar();
    const cobroId = await cobrarSena(q, "400.00");
    valorDe(await devolver(q, cobroId));
    expect((await facturarSena(q, cobroId)).ok).toBe(false);
    expect(await vivos(q)).toEqual({ facturas: 0, anuladas: 0 });

    const r = await preparar();
    const otro = await cobrarSena(r, "300.00");
    const [d, f] = await Promise.all([devolver(r, otro), facturarSena(r, otro)]);
    expect([d.ok, f.ok].filter(Boolean)).toHaveLength(1);
    expect((await devueltas(r)) + (await vivos(r)).facturas).toBe(1);
  });

  it("una seña facturada no se anula y una anulada no se factura; las dos cosas a la vez dejan una sola", async () => {
    const p = await preparar();
    const facturada = await senaFacturada(p, "500.00");
    // Con factura, la cuenta no ofrece «Anular».
    expect(await ofrecidas(p)).toEqual([false]);
    expect((await anular(p, facturada.cobroId)).ok).toBe(false);
    expect(await vivos(p)).toEqual({ facturas: 1, anuladas: 0 });

    const q = await preparar();
    const cobroId = await cobrarSena(q, "400.00");
    expect(await ofrecidas(q)).toEqual([true]);
    valorDe(await anular(q, cobroId));
    expect(await ofrecidas(q)).toEqual([false]);
    expect((await facturarSena(q, cobroId)).ok).toBe(false);
    expect(await vivos(q)).toEqual({ facturas: 0, anuladas: 1 });

    const r = await preparar();
    const otro = await cobrarSena(r, "300.00");
    const [a, f] = await Promise.all([anular(r, otro), facturarSena(r, otro)]);
    expect([a.ok, f.ok].filter(Boolean)).toHaveLength(1);
    const quedo = await vivos(r);
    expect(quedo.facturas + quedo.anuladas).toBe(1);
  });

  it("no se factura de más: con la estadía ya facturada, una seña sin factura no se factura", async () => {
    const p = await preparar();
    const vieja = await cobrarSena(p, "600.00");
    valorDe(await emitir(p.alFacturar, p.entrada()));
    expect(error(await facturarSena(p, vieja))).toBe("SENA_SUPERA_LO_POR_FACTURAR");
    expect(
      await m.contar("select count(*) as n from factura_de_sena where empresa_id = $1", [
        p.e.empresa,
      ]),
    ).toBe(0);
  });

  it("estadía de $30.000 con seña de $4.000 facturada y final de $26.000: la seña de $6.000 ya no se factura, ni con doble clic", async () => {
    const p = await preparar("29000"); // más el consumo de $1.000
    const vieja = await cobrarSena(p, "6000.00");
    await senaFacturada(p, "4000.00");
    const final = valorDe(await emitir(p.alFacturar, p.entrada()));
    const [c] = await m.filas("select total::text as total from comprobante where id = $1", [
      final.comprobanteId,
    ]);
    expect(c).toEqual({ total: "26000.00" });
    const clave = randomUUID();
    const dos = await Promise.all([
      facturarSena(p, vieja, { facturacionId: clave }),
      facturarSena(p, vieja, { facturacionId: clave }),
    ]);
    expect(dos.map(error)).toEqual(["SENA_SUPERA_LO_POR_FACTURAR", "SENA_SUPERA_LO_POR_FACTURAR"]);
    expect(
      await m.contar("select count(*) as n from factura_de_sena where empresa_id = $1", [
        p.e.empresa,
      ]),
    ).toBe(1);
  });

  /**
   * Dos facturas de seña cruzadas a propósito: la primera se frena ya insertada y sin confirmar; la segunda arranca y queda esperando el candado; recién ahí se suelta la primera.
   */
  async function cruzadas(
    p: Preparada,
    primera: Readonly<{ cobroId: string; facturacionId?: string }>,
    segunda: Readonly<{ cobroId: string; facturacionId?: string }>,
  ) {
    const reales = m.entorno as unknown as Transacciones<TxDeApp>;
    let soltar = (): void => undefined;
    const compuerta = new Promise<void>((r) => (soltar = r));
    let avisar = (): void => undefined;
    const insertada = new Promise<void>((r) => (avisar = r));
    const frenada: Transacciones<TxDeApp> = {
      ejecutar: (opciones, trabajo) =>
        reales.ejecutar(opciones, (tx) =>
          trabajo({
            ...tx,
            senasFacturadas: {
              ...tx.senasFacturadas,
              insertar: async (empresa, alta) => {
                await tx.senasFacturadas.insertar(empresa, alta);
                avisar();
                await compuerta;
              },
            },
          }),
        ),
    };
    const entrada = (e: typeof primera) => ({
      facturacionId: e.facturacionId ?? randomUUID(),
      estadiaId: p.estadiaId,
      sucursalId: p.e.sucursal,
      cobroId: e.cobroId,
      puntoDeVentaId: p.e.pv,
      receptor: receptorConsumidorFinal(),
      condicionDeVenta: ["CONTADO"],
      alicuota: "21" as const,
    });
    const a = emitirFacturaDeSena(
      { transacciones: frenada, reglas: m.reglas },
      p.alFacturar,
      entrada(primera),
    );
    await insertada;
    const b = facturarSena(p, segunda.cobroId, entrada(segunda));
    await vi.waitFor(async () => {
      expect(
        await m.contar(
          "select count(*) as n from pg_stat_activity where datname = current_database() and wait_event_type = 'Lock'",
          [],
        ),
      ).toBeGreaterThan(0);
    });
    soltar();
    return Promise.all([a, b]);
  }

  it("cruzadas a propósito: dos señas que juntas pasan lo que queda, entra la primera sola", async () => {
    const p = await preparar();
    const grande = await cobrarSena(p, "2000.00");
    const chica = await cobrarSena(p, "1000.00");
    valorDe(await emitir(p.alFacturar, p.entrada({ noches: [FECHA_DE_NEGOCIO], consumos: [] })));
    const [a, b] = await cruzadas(p, { cobroId: grande }, { cobroId: chica });
    expect(a.ok).toBe(true);
    expect(error(b)).toBe("SENA_SUPERA_LO_POR_FACTURAR");
    expect(
      await m.contar("select count(*) as n from factura_de_sena where empresa_id = $1", [
        p.e.empresa,
      ]),
    ).toBe(1);
  });

  it("cruzadas a propósito: la misma seña dos veces da una sola factura (misma clave: la repite; otra clave: ya facturada)", async () => {
    for (const mismaClave of [true, false]) {
      const p = await preparar();
      const cobroId = await cobrarSena(p, "500.00");
      const clave = randomUUID();
      const [a, b] = await cruzadas(
        p,
        { cobroId, facturacionId: clave },
        { cobroId, facturacionId: mismaClave ? clave : randomUUID() },
      );
      expect(a.ok).toBe(true);
      if (mismaClave) expect(valorDe(b).comprobanteId).toBe(valorDe(a).comprobanteId);
      else expect(error(b)).toBe("SENA_YA_FACTURADA");
      expect(await comprobantesDe(p.e.empresa)).toBe(1);
    }
  });

  it("dos señas facturadas a la vez no pasan lo que queda por facturar: entra una sola", async () => {
    const p = await preparar();
    const grande = await cobrarSena(p, "2000.00");
    const chica = await cobrarSena(p, "1000.00");
    // Se factura una noche (1000): quedan 2000 por facturar.
    valorDe(await emitir(p.alFacturar, p.entrada({ noches: [FECHA_DE_NEGOCIO], consumos: [] })));
    const dos = await Promise.all([facturarSena(p, grande), facturarSena(p, chica)]);
    expect(dos.filter((r) => r.ok)).toHaveLength(1);
    expect(
      await m.contar("select count(*) as n from factura_de_sena where empresa_id = $1", [
        p.e.empresa,
      ]),
    ).toBe(1);
  });

  it("la seña se descuenta solo al mismo receptor: la del huésped no baja la factura de la empresa, y dos finales a la vez no la descuentan dos veces", async () => {
    const p = await preparar();
    const sena = await senaFacturada(p, "500.00"); // al huésped, consumidor final
    const vista = valorDe(
      await previsualizarFacturaDeEstadia(dependencias(), p.alFacturar, {
        estadiaId: p.estadiaId,
        sucursalId: p.e.sucursal,
        receptor: receptorInscripto,
      }),
    );
    expect(vista.descontado).toEqual([]);
    expect(vista.senaConOtrosDatos).toBe("500.00");
    const empresa = valorDe(
      await emitir(
        p.alFacturar,
        p.entrada({ receptor: receptorInscripto, noches: [FECHA_DE_NEGOCIO], consumos: [] }),
      ),
    );
    expect(await descontado(p)).toBe("0.00");
    const [c] = await m.filas("select total::text as total from comprobante where id = $1", [
      empresa.comprobanteId,
    ]);
    expect(c).toEqual({ total: "1000.00" });
    // La del huésped sí la descuenta, una sola vez aunque entren dos a la vez.
    const resto = { noches: [dia(1)], consumos: [p.consumo] };
    const [uno, dos] = await Promise.all([
      emitir(p.alFacturar, p.entrada(resto)),
      emitir(p.alFacturar, p.entrada(resto)),
    ]);
    expect([uno.ok, dos.ok].filter(Boolean)).toHaveLength(1);
    expect(await descontado(p)).toBe("500.00");
    expect(
      await m.filas("select cobro_id from sena_descontada where empresa_id = $1", [p.e.empresa]),
    ).toEqual([{ cobro_id: sena.cobroId }]);
  });

  it("si la seña cubre todo lo elegido no hay factura: los cargos quedan facturados y lo que sobra descuenta la siguiente", async () => {
    const p = await preparar();
    await senaFacturada(p, "2500.00");
    const antes = await comprobantesDe(p.e.empresa);
    const soloNoches = p.entrada({ consumos: [] });
    expect(valorDe(await emitir(p.alFacturar, soloNoches))).toEqual({
      comprobanteId: null,
      yaExistia: false,
    });
    expect(valorDe(await emitir(p.alFacturar, soloNoches)).yaExistia).toBe(true);
    expect(await comprobantesDe(p.e.empresa)).toBe(antes);
    expect(await descontado(p)).toBe("2000.00");
    expect(error(await emitir(p.alFacturar, p.entrada({ consumos: [] })))).toBe(
      "CARGOS_NO_PENDIENTES",
    );
    const resto = valorDe(await emitir(p.alFacturar, p.entrada({ noches: [] })));
    const [c] = await m.filas("select total::text as total from comprobante where id = $1", [
      resto.comprobanteId,
    ]);
    expect(c).toEqual({ total: "500.00" });
    expect(await descontado(p)).toBe("2500.00");
  });

  it("anular un consumo ya facturado en la estadía pide la nota de crédito y no escribe nada, ni repitiendo ni de a dos", async () => {
    const p = await preparar();
    valorDe(await emitir(p.alFacturar, p.entrada()));
    const [ejemplar] = await m.filas("select id from ticket_ejemplar where ticket_id = $1", [
      p.venta.ticketId,
    ]);
    const anular = () =>
      m.casos.anularTicket(p.e.gerente, {
        ticketId: p.venta.ticketId,
        ejemplarBaseId: ejemplar?.["id"] as string,
        ejemplarNuevoId: nuevoId(),
        motivo: "Cargado a otra mesa",
        claveIdempotencia: randomUUID(),
        sucursalDeTrabajo: p.e.sucursal,
      });
    const rechazos = [...(await Promise.all([anular(), anular()])), await anular()];
    expect(rechazos.map(error)).toEqual(Array(3).fill("CONSUMO_FACTURADO"));
    expect(await m.filas("select estado from ticket where id = $1", [p.venta.ticketId])).toEqual([
      { estado: "EMITIDO" },
    ]);
    expect(
      await m.contar("select count(*) as n from cargo_de_folio where anula_cargo_id = $1", [
        p.consumo,
      ]),
    ).toBe(0);
  });

  it("dos facturas finales a la vez no descuentan lo mismo", async () => {
    for (let ronda = 0; ronda < 3; ronda += 1) {
      const p = await preparar();
      await senaFacturada(p, "600.00");
      const resultados = await Promise.all([
        emitir(p.alFacturar, p.entrada({ noches: [FECHA_DE_NEGOCIO], consumos: [] })),
        emitir(p.alFacturar, p.entrada({ noches: [dia(1)], consumos: [] })),
      ]);
      resultados.forEach((r) => valorDe(r));
      expect(await descontado(p)).toBe("600.00");
      const totales = await m.filas(
        "select total::text as total from comprobante where empresa_id = $1 and origen_tipo = 'RESERVA' order by total",
        [p.e.empresa],
      );
      expect(totales).toEqual([{ total: "1000.00" }, { total: "400.00" }]);
    }
  });

  it("una seña de otra alícuota no se descuenta; y elegir un cobro que no es de la estadía no escribe nada", async () => {
    const p = await preparar();
    const cobroId = await cobrarSena(p, "500.00");
    await autorizar(p, valorDe(await facturarSena(p, cobroId, { alicuota: "10.5" })).comprobanteId);
    expect(error(await emitir(p.alFacturar, p.entrada({ senas: [randomUUID()] })))).toBe(
      "SELECCION_INVALIDA",
    );
    // Antes de emitir se avisa qué quedó sin descontar; no frena.
    expect(await avisoDeAlicuota(p)).toBe("500.00");
    const salida = valorDe(await emitir(p.alFacturar, p.entrada()));
    const [c] = await m.filas("select total::text as total from comprobante where id = $1", [
      salida.comprobanteId,
    ]);
    expect(c).toEqual({ total: "3000.00" });
    expect(await descontado(p)).toBe("0.00");
  });

  const avisoDeAlicuota = async (
    p: Preparada,
    cambios: Partial<EntradaDeFacturaDeEstadia> = {},
  ) => {
    const { estadiaId, sucursalId, noches, consumos, receptor } = p.entrada(cambios);
    const seleccion = { estadiaId, sucursalId, noches, consumos, receptor };
    return valorDe(await previsualizarFacturaDeEstadia(dependencias(), p.alFacturar, seleccion))
      .senaConOtraAlicuota;
  };

  // Noches de $10.000 al 21 y un consumo de $1000 al 10,5: la selección parcial no hace perder la seña de las noches.
  it.each([
    ["sin ninguna noche", "10000.00", [] as string[]],
    ["con una sola noche", "20000.00", [FECHA_DE_NEGOCIO as string]],
  ])("facturando %s no avisa por la seña que descuentan las otras", async (_, sena, noches) => {
    const p = await preparar("20000", undefined, "10.5");
    await senaFacturada(p, sena);
    expect(await avisoDeAlicuota(p, { noches })).toBeNull();
    expect(await avisoDeAlicuota(p)).toBeNull();
    valorDe(await emitir(p.alFacturar, p.entrada({ noches })));
    valorDe(
      await emitir(
        p.alFacturar,
        p.entrada({
          noches: [FECHA_DE_NEGOCIO, dia(1)].filter((n) => !noches.includes(n)),
          consumos: [],
        }),
      ),
    );
    expect(await descontado(p)).toBe(sena);
  });

  it("no avisa por lo que van a descontar una noche que todavía no pasó a la cuenta o un consumo sin elegir", async () => {
    const sinPasar = await preparar("20000", undefined, "10.5", 1);
    await senaFacturada(sinPasar, "20000.00");
    expect(await avisoDeAlicuota(sinPasar, { noches: [FECHA_DE_NEGOCIO] })).toBeNull();

    const sinElegir = await preparar("20000", undefined, "10.5");
    const cobroId = await cobrarSena(sinElegir, "500.00");
    const factura = valorDe(await facturarSena(sinElegir, cobroId, { alicuota: "10.5" }));
    await autorizar(sinElegir, factura.comprobanteId);
    expect(await avisoDeAlicuota(sinElegir, { consumos: [] })).toBeNull();
  });

  it("avisa solo por lo que no entra en lo que queda de su alícuota", async () => {
    const p = await preparar("20000", undefined, "10.5");
    await senaFacturada(p, "20500.00");
    expect(await avisoDeAlicuota(p, { noches: [] })).toBe("500.00");
    expect(await avisoDeAlicuota(p)).toBe("500.00");
  });

  it("una seña de la misma alícuota se descuenta sin aviso", async () => {
    const p = await preparar();
    const { cobroId } = await senaFacturada(p, "500.00");
    expect(cobroId).toEqual(expect.any(String));
    expect(await avisoDeAlicuota(p)).toBeNull();
    valorDe(await emitir(p.alFacturar, p.entrada()));
    expect(await descontado(p)).toBe("500.00");
  });

  it("letra C: la seña se descuenta aunque se haya elegido otra alícuota, y no queda guardada", async () => {
    const p = await preparar("2000", "MONOTRIBUTO");
    const cobroId = await cobrarSena(p, "500.00");
    await autorizar(p, valorDe(await facturarSena(p, cobroId, { alicuota: "10.5" })).comprobanteId);
    const salida = valorDe(await emitir(p.alFacturar, p.entrada()));
    const [c] = await m.filas("select total::text as total from comprobante where id = $1", [
      salida.comprobanteId,
    ]);
    expect(c).toEqual({ total: "2500.00" });
    expect(await descontado(p)).toBe("500.00");
    expect(
      await m.filas("select alicuota from factura_de_sena where empresa_id = $1", [p.e.empresa]),
    ).toEqual([{ alicuota: null }]);
  });

  /** Una nota de crédito de `monto` sobre la factura de una seña, por el caso de uso de siempre. */
  async function acreditar(p: Preparada, comprobanteId: string, monto: string) {
    const entornoFiscal = crearEntornoDeFacturacion(m.propia.base, 2);
    try {
      const casos = casosDeFacturacion(
        entornoFiscal,
        { HOMOLOGACION: new EmisionFalsa(), PRODUCCION: new EmisionFalsa() },
        new RelojDePrueba(p.alFacturar.ahora),
      );
      return await casos.emitirNotaDeCredito(
        p.alFacturar,
        notaManual(comprobanteId as ComprobanteId, {
          concepto: "SERVICIOS",
          servicio: {
            desde: fecha(FECHA_DE_NEGOCIO),
            hasta: fecha(dia(2)),
            vencimientoDePago: fecha("2099-12-31"),
          },
          renglones: [
            {
              descripcion: "Devolución de seña",
              cantidad: cantidadDesdeTexto("1"),
              unidad: null,
              codigo: null,
              precioUnitario: precioUnitarioDesdeTexto(monto),
              descuento: null,
              alicuota: "21",
            },
          ],
        }),
      );
    } finally {
      await entornoFiscal.cerrar();
    }
  }

  it("la nota de crédito de una seña no puede llevarse lo que ya descontó una factura; lo no descontado sí", async () => {
    const p = await preparar();
    const sena = await senaFacturada(p, "500.00");
    valorDe(await emitir(p.alFacturar, p.entrada({ noches: [], senas: [sena.cobroId] })));
    // El consumo es de 1000: descontó los 500 enteros, así que no queda nada para acreditar.
    const notasAntes = await comprobantesDe(p.e.empresa);
    const rechazada = await acreditar(p, sena.comprobanteId, "0.01");
    expect(rechazada.ok).toBe(false);
    expect(JSON.stringify(rechazada)).toContain("nota_de_sena_hasta_lo_no_descontado");
    expect(await comprobantesDe(p.e.empresa)).toBe(notasAntes);

    const q = await preparar();
    const otra = await senaFacturada(q, "1500.00");
    valorDe(await emitir(q.alFacturar, q.entrada({ noches: [] })));
    // Descontó 1000 de 1500: quedan 500 para devolver, ni un centavo más.
    expect((await acreditar(q, otra.comprobanteId, "500.01")).ok).toBe(false);
    expect((await acreditar(q, otra.comprobanteId, "500.00")).ok).toBe(true);
    // Con la nota en trámite, esa parte ya no está disponible para descontar.
    const vista = valorDe(
      await previsualizarFacturaDeEstadia(dependencias(), q.alFacturar, {
        estadiaId: q.estadiaId,
        sucursalId: q.e.sucursal,
      }),
    );
    expect(vista.descontado).toEqual([]);
  });

  const volverExento = (p: Preparada) =>
    m.dueno.query("update parte set condicion_iva = 'EXENTO' where empresa_id = $1", [p.e.empresa]);
  const huespedExento = {
    nombre: "Huésped",
    documento: { tipo: "CUIT", numero: "20304050609" },
    condicionIva: "EXENTO",
    domicilio: "San Martín 1",
  };

  it("la seña de un huésped exento no se factura sin identificarlo: así no queda una seña que la factura final no pueda descontar", async () => {
    const p = await preparar();
    await volverExento(p);
    const cobroId = await cobrarSena(p, "500.00");
    const antes = await comprobantesDe(p.e.empresa);
    const [uno, dos] = await Promise.all([facturarSena(p, cobroId), facturarSena(p, cobroId)]);
    for (const r of [uno, dos]) {
      expect(error(r)).toEqual({ codigo: "RECEPTOR_INVALIDO", campo: "documento" });
    }
    expect(await comprobantesDe(p.e.empresa)).toBe(antes);
    valorDe(await facturarSena(p, cobroId, { receptor: huespedExento }));
    expect(await comprobantesDe(p.e.empresa)).toBe(antes + 1);
  });

  it("si el huésped resulta exento con la seña ya facturada sin nombre, se acredita entera y se factura de nuevo a su nombre", async () => {
    const p = await preparar();
    const sena = await senaFacturada(p, "500.00");
    await volverExento(p);
    const previa = () =>
      previsualizarFacturaDeEstadia(dependencias(), p.alFacturar, {
        estadiaId: p.estadiaId,
        sucursalId: p.e.sucursal,
        receptor: huespedExento,
      });
    expect(valorDe(await previa())).toMatchObject({
      senaConOtrosDatos: "500.00",
      senaARehacer: true,
    });
    // A una empresa identificada (no exenta) no se le pide rehacer nada: solo se avisa que no la descuenta.
    expect(
      valorDe(
        await previsualizarFacturaDeEstadia(dependencias(), p.alFacturar, {
          estadiaId: p.estadiaId,
          sucursalId: p.e.sucursal,
          receptor: receptorInscripto,
        }),
      ),
    ).toMatchObject({ senaConOtrosDatos: "500.00", senaARehacer: false });
    expect((await acreditar(p, sena.comprobanteId, "500.00")).ok).toBe(true);
    const [nota] = await m.filas(
      "select id from comprobante where empresa_id = $1 and estado = 'PENDIENTE'",
      [p.e.empresa],
    );
    await autorizar(p, nota?.["id"] as string);
    const otra = valorDe(await facturarSena(p, sena.cobroId, { receptor: huespedExento }));
    await autorizar(p, otra.comprobanteId);
    valorDe(await emitir(p.alFacturar, p.entrada({ receptor: huespedExento })));
    expect(await descontado(p)).toBe("500.00");
  });

  /** Seña de 2500 sobre noches de 2000: las noches quedan cubiertas sin comprobante y sobran 500. */
  async function cubiertaSinFactura() {
    const p = await preparar();
    const sena = await senaFacturada(p, "2500.00");
    expect(
      valorDe(await emitir(p.alFacturar, p.entrada({ consumos: [] }))).comprobanteId,
    ).toBeNull();
    return { p, sena };
  }
  const soloNoches = (p: Preparada) => emitir(p.alFacturar, p.entrada({ consumos: [] }));

  it("seña que cubre todo: la nota parcial se rechaza; la total, con doble clic o de a dos, entra una sola y al autorizarse libera cargos y seña una vez", async () => {
    const { p, sena } = await cubiertaSinFactura();
    const antes = await comprobantesDe(p.e.empresa);
    const parcial = await acreditar(p, sena.comprobanteId, "2499.99");
    expect(JSON.stringify(parcial)).toContain("nota_de_sena_hasta_lo_no_descontado");
    const dos = await Promise.all([
      acreditar(p, sena.comprobanteId, "2500.00"),
      acreditar(p, sena.comprobanteId, "2500.00"),
    ]);
    expect(dos.filter((r) => r.ok)).toHaveLength(1);
    expect(await comprobantesDe(p.e.empresa)).toBe(antes + 1);
    // Sin autorizar todavía no se libera nada.
    expect(error(await soloNoches(p))).toBe("CARGOS_NO_PENDIENTES");

    const nota = dos.find((r) => r.ok);
    if (nota?.ok !== true) throw new Error("sin nota");
    await autorizar(p, nota.valor.comprobanteId);
    // Volver a facturar la seña NO revive la facturación liberada: las noches se pueden facturar de nuevo, y la seña se descuenta una sola vez.
    const otra = valorDe(await facturarSena(p, sena.cobroId));
    await autorizar(p, otra.comprobanteId);
    expect(valorDe(await soloNoches(p)).comprobanteId).toBeNull();
    expect(error(await soloNoches(p))).toBe("CARGOS_NO_PENDIENTES");
    expect(
      await m.filas(
        "select sena_descontada_vigente(empresa_id, cobro_id)::numeric(18,2)::text as t from factura_de_sena where comprobante_id = $1",
        [otra.comprobanteId],
      ),
    ).toEqual([{ t: "2000.00" }]);
    // Con una nota emitida bajo esta regla, 0366 no se revierte.
    const reversion = readFileSync(
      "migraciones/reversiones/0366_revertir_nota_total_de_sena_que_cubre_todo.sql",
      "utf8",
    );
    await expect(m.dueno.query(reversion)).rejects.toThrow(/0366 no se revierte/);
  });

  it("con la nota en trámite no queda lugar de más para facturar otra seña", async () => {
    // Una seña chica sin facturar y el consumo facturado sin descontarle nada: fuera de las noches no queda nada por facturar.
    const p = await preparar();
    const chica = await cobrarSena(p, "400.00");
    const grande = await senaFacturada(p, "2500.00");
    valorDe(await emitir(p.alFacturar, p.entrada({ consumos: [], senas: [grande.cobroId] })));
    valorDe(await emitir(p.alFacturar, p.entrada({ noches: [], senas: [] })));
    expect((await acreditar(p, grande.comprobanteId, "2500.00")).ok).toBe(true);
    expect(error(await facturarSena(p, chica))).toBe("SENA_SUPERA_LO_POR_FACTURAR");
  });

  it("si parte de la seña está descontada en una factura, primero se anula esa; la nota y la factura a la vez: entra una sola", async () => {
    const { p, sena } = await cubiertaSinFactura();
    const final = valorDe(await emitir(p.alFacturar, p.entrada({ noches: [] })));
    await autorizar(p, final.comprobanteId as string);
    const rechazada = await acreditar(p, sena.comprobanteId, "2500.00");
    expect(JSON.stringify(rechazada)).toContain("nota_de_sena_hasta_lo_no_descontado");

    for (let ronda = 0; ronda < 3; ronda += 1) {
      const q = await cubiertaSinFactura();
      const [nota, factura] = await Promise.all([
        acreditar(q.p, q.sena.comprobanteId, "2500.00"),
        emitir(q.p.alFacturar, q.p.entrada({ noches: [] })),
      ]);
      // Nunca las dos con la seña descontada: o la nota se lleva la seña (y la factura sale por el total), o la factura la descontó y la nota se rechaza.
      const [fila] = await m.filas(
        `select count(*)::int as n from sena_descontada d join facturacion_de_estadia f on f.id = d.facturacion_id
          where f.empresa_id = $1 and f.comprobante_id is not null`,
        [q.p.e.empresa],
      );
      expect(nota.ok && Number(fila?.["n"]) > 0).toBe(false);
      expect(nota.ok || factura.ok).toBe(true);
    }
  });

  it("de otra empresa no se anula la factura de la seña, y sin permiso de notas de crédito tampoco", async () => {
    const { p, sena } = await cubiertaSinFactura();
    const ajena = await preparar();
    const antes = await comprobantesDe(p.e.empresa);
    expect((await acreditar(ajena, sena.comprobanteId, "2500.00")).ok).toBe(false);
    const sinPermiso = await personaConRolPropio(m.dueno, {
      empresa: p.e.empresa,
      sucursal: p.e.sucursal,
      acciones: ["folios.ver"],
      ahora: p.alFacturar.ahora,
    });
    const otra = { ...p, alFacturar: { ...p.alFacturar, personaId: sinPermiso.personaId } };
    expect((await acreditar(otra, sena.comprobanteId, "2500.00")).ok).toBe(false);
    expect(await comprobantesDe(p.e.empresa)).toBe(antes);
    expect(await descontado(p)).toBe("2000.00");
  });

  it("de otra empresa no se factura ni se descuenta la seña, y sin permiso no se factura", async () => {
    const p = await preparar();
    const ajena = await preparar();
    const cobroId = await cobrarSena(p, "500.00");
    expect(error(await facturarSena(ajena, cobroId))).toBe("COBRO_NO_ENCONTRADO");
    expect(
      error(
        await emitirFacturaDeSena(dependencias(), ajena.alFacturar, {
          facturacionId: randomUUID(),
          estadiaId: p.estadiaId,
          sucursalId: p.e.sucursal,
          cobroId,
          puntoDeVentaId: p.e.pv,
          receptor: receptorConsumidorFinal(),
          condicionDeVenta: ["CONTADO"],
          alicuota: "21",
        }),
      ),
    ).not.toBeNull();
    expect(
      await m.contar("select count(*) as n from factura_de_sena where cobro_id = $1", [cobroId]),
    ).toBe(0);
  });

  const deWeb = () => ({ factura: dependencias, respuesta: { registrar: () => undefined } });
  const pedidoDeSena = (p: Preparada, cobroId: string, clave = randomUUID()) => ({
    estadiaId: p.estadiaId,
    cobroId,
    clave,
    puntoDeVentaId: p.e.pv,
    receptor: receptorConsumidorFinal(),
    condicionDeVenta: ["CONTADO"],
    alicuota: "21",
  });
  const codigoDe = (r: { ok: boolean; error?: { codigo: string } }) =>
    r.ok ? "" : r.error?.codigo;

  it("desde la web: se ve lo cobrado, se factura una sola vez (doble clic y dos personas) y después se avisa que los datos cambiaron", async () => {
    const p = await preparar();
    const cobroId = await cobrarSena(p, "500.00");
    const ver = () =>
      verSenaAFacturar(deWeb(), p.alFacturar, p.e.sucursal, { estadiaId: p.estadiaId, cobroId });
    const vista = await ver();
    expect(vista.ok && vista.dato.estado === "POR_FACTURAR" && vista.dato.total).toBe("500.00");
    const emitirWeb = (pedido: unknown) =>
      emitirDesdeSena(deWeb(), p.alFacturar, p.e.sucursal, pedido);
    // Doble clic: la misma clave dos veces a la vez. Dos personas: otra clave sobre el mismo cobro.
    const mismo = pedidoDeSena(p, cobroId);
    const rs = await Promise.all([
      emitirWeb(mismo),
      emitirWeb(mismo),
      emitirWeb(pedidoDeSena(p, cobroId)),
    ]);
    const ganadoras = new Set(rs.flatMap((r) => (r.ok ? [r.dato.comprobanteId] : [])));
    expect(ganadoras.size).toBe(1);
    for (const r of rs) if (!r.ok) expect(codigoDe(r)).toBe("FISCAL_VERSION_DESACTUALIZADA");
    expect(
      await m.contar("select count(*) as n from factura_de_sena where cobro_id = $1", [cobroId]),
    ).toBe(1);
    // Al volver a abrirla no queda en un aviso: se sabe a qué factura llevar.
    const luego = await ver();
    expect(luego.ok && luego.dato).toEqual({
      estado: "FACTURADA",
      comprobanteId: [...ganadoras][0],
    });
  });

  it("desde la web: ni otra empresa ni quien no puede emitir ven la seña ni la facturan, y una alícuota inventada se rechaza", async () => {
    const p = await preparar();
    const ajena = await preparar();
    const cobroId = await cobrarSena(p, "500.00");
    const pedido = { estadiaId: p.estadiaId, cobroId };
    const deOtra = await verSenaAFacturar(deWeb(), ajena.alFacturar, ajena.e.sucursal, pedido);
    expect(deOtra.ok && deOtra.dato).toEqual({ estado: "NO_ESTA" });
    // Alguien que no es de la empresa (sin permiso) y un operador en una sucursal que no tiene asignada.
    const extrano = { ...p.alFacturar, personaId: ajena.alFacturar.personaId };
    const operador = { ...p.e.operador, ahora: p.alFacturar.ahora };
    for (const [quien, sucursal] of [
      [extrano, p.e.sucursal],
      [operador, p.e.otraSucursal],
    ] as const) {
      expect((await verSenaAFacturar(deWeb(), quien, sucursal, pedido)).ok).toBe(false);
      expect((await emitirDesdeSena(deWeb(), quien, sucursal, pedidoDeSena(p, cobroId))).ok).toBe(
        false,
      );
    }
    expect(
      codigoDe(
        await emitirDesdeSena(deWeb(), p.alFacturar, p.e.sucursal, {
          ...pedidoDeSena(p, cobroId),
          alicuota: "13",
        }),
      ),
    ).toBe("FISCAL_DATOS_INVALIDOS");
    expect(
      await m.contar("select count(*) as n from factura_de_sena where cobro_id = $1", [cobroId]),
    ).toBe(0);
  });

  const devolverParte = async (p: Preparada, cobroId: string, monto: string) => {
    const caja = await m.cajaAbierta(p.e, { fondo: "500.00" });
    return valorDe(
      await crearDevolucionDeCobroDeReservas({
        transacciones: m.entorno as unknown as Transacciones<TxDeApp>,
        reglas: m.reglas,
      }).devolverCobroDeEstadia(p.alFacturar, {
        id: randomUUID(),
        estadiaId: p.estadiaId,
        cobroId,
        cajaId: caja.cajaId,
        medioDePagoId: caja.medios.EFECTIVO as string,
        cuentaDeCobroId: null,
        importe: { moneda: "ARS", monto },
        motivo: "Se devuelve",
      }),
    );
  };
  const senasPendientesDe = async (p: Preparada) => {
    const r = await listarEstadiasPendientes(dependencias(), p.alFacturar, {
      sucursalId: p.e.sucursal,
    });
    return valorDe(r)
      .estadias.filter((e) => e.estadiaId === p.estadiaId)
      .flatMap((e) => e.senas.map((x) => x.cobroId));
  };
  const rechazoDeLaSena = async (p: Preparada, cobroId: string) => [
    codigoDe(
      await verSenaAFacturar(deWeb(), p.alFacturar, p.e.sucursal, {
        estadiaId: p.estadiaId,
        cobroId,
      }),
    ),
    codigoDe(await emitirDesdeSena(deWeb(), p.alFacturar, p.e.sucursal, pedidoDeSena(p, cobroId))),
  ];

  it("una seña con una parte devuelta no se ofrece en Pendientes ni se factura, también si se devuelve con la pantalla abierta", async () => {
    const p = await preparar();
    const cobroId = await cobrarSena(p, "900.00");
    expect(await senasPendientesDe(p)).toEqual([cobroId]);
    const abierta = await verSenaAFacturar(deWeb(), p.alFacturar, p.e.sucursal, {
      estadiaId: p.estadiaId,
      cobroId,
    });
    expect(abierta.ok && abierta.dato.estado).toBe("POR_FACTURAR");
    await devolverParte(p, cobroId, "400.00");
    expect(await senasPendientesDe(p)).toEqual([]);
    expect(await rechazoDeLaSena(p, cobroId)).toEqual([
      "FISCAL_SENA_CON_DEVOLUCIONES",
      "FISCAL_SENA_CON_DEVOLUCIONES",
    ]);
    expect(
      await m.contar("select count(*) as n from factura_de_sena where cobro_id = $1", [cobroId]),
    ).toBe(0);
  });

  it("la seña de una reserva cancelada no se ofrece ni se factura, ni entera ni después de retener y devolver una parte", async () => {
    const p = await preparar();
    const habitacionId = await h.habitacion(p.e.gerente, p.e.sucursal);
    const estadiaId = randomUUID();
    valorDe(
      await h.casos.crearEstadia(p.e.gerente, {
        id: estadiaId,
        habitacionId,
        entrada: dia(10),
        salida: dia(12),
        titular: "Luis Gómez",
        adultos: 1,
        menores: 0,
        precio: { id: randomUUID(), productoId: p.e.producto, total: "2000" },
      }),
    );
    const q = { ...p, estadiaId };
    const cobroId = await cobrarSena(q, "900.00");
    expect(await senasPendientesDe(q)).toEqual([cobroId]);
    valorDe(await h.casos.cancelarEstadia(p.e.gerente, { estadiaId, motivo: "No viene" }));
    const cancelada = ["FISCAL_SENA_DE_RESERVA_CANCELADA", "FISCAL_SENA_DE_RESERVA_CANCELADA"];
    expect(await senasPendientesDe(q)).toEqual([]);
    expect(await rechazoDeLaSena(q, cobroId)).toEqual(cancelada);
    valorDe(
      await crearResolucionDeSenaDeReservas({
        transacciones: m.entorno as unknown as Transacciones<TxDeApp>,
        reglas: m.reglas,
      }).resolverSenaDeEstadia(p.e.gerente, {
        id: randomUUID(),
        estadiaId,
        cobroId,
        tipo: "RETENCION",
        importe: { moneda: "ARS", monto: "300.00" },
        motivo: "Acordado",
      }),
    );
    await devolverParte(q, cobroId, "200.00");
    expect(await senasPendientesDe(q)).toEqual([]);
    expect(await rechazoDeLaSena(q, cobroId)).toEqual(cancelada);
  });

  it("desde la web: una seña mayor que lo que queda por facturar no se factura, y lo dice sin salir como error inesperado", async () => {
    const p = await preparar();
    const cobroId = await cobrarSena(p, "2500.00");
    valorDe(await emitir(p.alFacturar, p.entrada()));
    const r = await emitirDesdeSena(deWeb(), p.alFacturar, p.e.sucursal, pedidoDeSena(p, cobroId));
    expect(codigoDe(r)).toBe("FISCAL_SENA_SUPERA_LO_PENDIENTE");
  });

  it("noches y consumo en una factura pendiente, como productos y servicios, con sus renglones y la auditoría; repetir no factura de nuevo", async () => {
    const p = await preparar();
    const entrada = p.entrada();
    const salida = valorDe(await emitir(p.alFacturar, entrada));
    expect(salida.yaExistia).toBe(false);
    const [c] = await m.filas(
      `select estado, concepto, total::text as total, to_char(servicio_desde, 'YYYY-MM-DD') as desde, to_char(servicio_hasta, 'YYYY-MM-DD') as hasta
         from comprobante where id = $1`,
      [salida.comprobanteId],
    );
    expect(c).toEqual({
      estado: "PENDIENTE",
      concepto: "PRODUCTOS_Y_SERVICIOS",
      total: "3000.00",
      desde: FECHA_DE_NEGOCIO,
      hasta: dia(2),
    });
    const lineas = await m.filas(
      "select descripcion, importe::text as importe from comprobante_linea where comprobante_id = $1 order by importe desc",
      [salida.comprobanteId],
    );
    expect(lineas.map((l) => l["importe"])).toEqual(["2000.00", "1000.00"]);
    expect(lineas[0]?.["descripcion"]).toContain("Noche de alojamiento, 1 habitación tipo ");
    expect(
      await m.contar("select count(*) as n from cargo_facturado where empresa_id = $1", [
        p.e.empresa,
      ]),
    ).toBe(3);
    expect(
      await m.contar(
        "select count(*) as n from auditoria_empresa where accion = 'ESTADIA_FACTURADA' and entidad_id = $1",
        [entrada.facturacionId],
      ),
    ).toBe(1);

    expect(valorDe(await emitir(p.alFacturar, entrada))).toEqual({
      comprobanteId: salida.comprobanteId,
      yaExistia: true,
    });
    expect(error(await emitir(p.alFacturar, { ...entrada, noches: [FECHA_DE_NEGOCIO] }))).toBe(
      "CLAVE_REUTILIZADA",
    );
    expect(error(await emitir(p.alFacturar, p.entrada()))).toBe("CARGOS_NO_PENDIENTES");
    expect(await comprobantesDe(p.e.empresa)).toBe(1);
  });

  it("propone el cliente de la estadía; sacarlo sin confirmar no escribe nada y, confirmado, queda quién en la auditoría", async () => {
    const p = await preparar();
    const vista = valorDe(
      await previsualizarFacturaDeEstadia(
        { transacciones: m.entorno as unknown as Transacciones<TxDeApp>, reglas: m.reglas },
        p.alFacturar,
        { estadiaId: p.estadiaId, sucursalId: p.e.sucursal },
      ),
    );
    expect(vista.clientePropuesto).toMatchObject({ nombre: "Huésped", documento: { tipo: "DNI" } });
    expect(error(await emitir(p.alFacturar, p.entrada({ sinElClientePropuesto: false })))).toEqual({
      codigo: "RECEPTOR_INVALIDO",
    });
    expect(await comprobantesDe(p.e.empresa)).toBe(0);
    const entrada = p.entrada();
    const [uno, dos] = await Promise.all([
      emitir(p.alFacturar, entrada),
      emitir(p.alFacturar, entrada),
    ]);
    expect(valorDe(uno).comprobanteId).toBe(valorDe(dos).comprobanteId);
    expect(await comprobantesDe(p.e.empresa)).toBe(1);
    const auditado = await m.filas(
      "select actor_persona_id, despues from auditoria_empresa where empresa_id = $1 and accion = 'ESTADIA_FACTURADA'",
      [p.e.empresa],
    );
    expect(auditado).toHaveLength(1);
    expect(auditado[0]?.["actor_persona_id"]).toBe(p.e.gerente.personaId);
    expect(auditado[0]?.["despues"]).toHaveProperty("sinElClientePropuesto");
  });

  it("con una seña facturada sin identificar propone igual al cliente y avisa que no la descuenta; sacándolo, la descuenta", async () => {
    const p = await preparar();
    await senaFacturada(p, "500.00");
    const vista = valorDe(
      await previsualizarFacturaDeEstadia(dependencias(), p.alFacturar, {
        estadiaId: p.estadiaId,
        sucursalId: p.e.sucursal,
      }),
    );
    expect(vista.clientePropuesto).not.toBeNull();
    expect(vista.senaConOtrosDatos).toBeNull(); // sin receptor elegido se mira como sin identificar: coincide
    const conElCliente = valorDe(
      await previsualizarFacturaDeEstadia(dependencias(), p.alFacturar, {
        estadiaId: p.estadiaId,
        sucursalId: p.e.sucursal,
        receptor: receptorInscripto,
      }),
    );
    expect(conElCliente.senaConOtrosDatos).toBe("500.00");
    expect(conElCliente.descontado).toEqual([]);
    expect(error(await emitir(p.alFacturar, p.entrada({ sinElClientePropuesto: false })))).toEqual({
      codigo: "RECEPTOR_INVALIDO",
    });
    valorDe(await emitir(p.alFacturar, p.entrada()));
    expect(await descontado(p)).toBe("500.00");
  });

  it("el tope de consumidor final se mira sobre toda la estadía: facturar una sola noche tampoco sale sin identificar", async () => {
    const p = await preparar("12000000");
    expect(
      error(await emitir(p.alFacturar, p.entrada({ noches: [FECHA_DE_NEGOCIO], consumos: [] }))),
    ).toBe("CONSUMIDOR_FINAL_SOBRE_EL_TOPE");
    expect(await comprobantesDe(p.e.empresa)).toBe(0);
  });

  it("un cliente exento no se saca: en letra B hay que identificarlo", async () => {
    const p = await preparar();
    await m.dueno.query("update parte set condicion_iva = 'EXENTO' where empresa_id = $1", [
      p.e.empresa,
    ]);
    expect(error(await emitir(p.alFacturar, p.entrada()))).toEqual({
      codigo: "RECEPTOR_INVALIDO",
      campo: "documento",
    });
    expect(await comprobantesDe(p.e.empresa)).toBe(0);
  });

  it("la vista previa dice lo mismo que se emite y no escribe; sin elegir, propone todo lo pendiente", async () => {
    const p = await preparar();
    const previa = (cambios: Readonly<{ noches?: string[]; consumos?: string[] }> = {}) =>
      previsualizarFacturaDeEstadia(
        { transacciones: m.entorno as unknown as Transacciones<TxDeApp>, reglas: m.reglas },
        p.alFacturar,
        { estadiaId: p.estadiaId, sucursalId: p.e.sucursal, ...cambios },
      );
    const todo = valorDe(await previa());
    expect(todo.seleccion).toEqual({ noches: [FECHA_DE_NEGOCIO, dia(1)], consumos: [p.consumo] });
    expect(todo.total).toBe("3000.00");
    expect(await comprobantesDe(p.e.empresa)).toBe(0);
    valorDe(await emitir(p.alFacturar, p.entrada()));
    const lineas = await m.filas(
      "select descripcion from comprobante_linea where empresa_id = $1",
      [p.e.empresa],
    );
    expect(lineas.map((l) => l["descripcion"]).sort()).toEqual(
      todo.renglones.map((r) => r.descripcion).sort(),
    );
    const despues = valorDe(await previa());
    expect(despues.pendientes).toEqual({ noches: [], consumos: [] });
    expect(despues.total).toBe("0.00");
    expect(error(await previa({ noches: [FECHA_DE_NEGOCIO], consumos: [] }))).toBe(
      "CARGOS_NO_PENDIENTES",
    );
  });

  it("las noches en cero (cortesía) no se ofrecen para facturar; queda lo que sí tiene importe", async () => {
    const p = await preparar("0");
    const vista = valorDe(
      await previsualizarFacturaDeEstadia(
        { transacciones: m.entorno as unknown as Transacciones<TxDeApp>, reglas: m.reglas },
        p.alFacturar,
        { estadiaId: p.estadiaId, sucursalId: p.e.sucursal },
      ),
    );
    expect(vista.pendientes.noches).toEqual([]);
    expect(vista.pendientes.consumos.map((c) => c.cargoId)).toEqual([p.consumo]);
    expect(vista.total).toBe("1000.00");
  });

  it("de a partes: una noche en una factura y el resto en otra", async () => {
    const p = await preparar();
    valorDe(await emitir(p.alFacturar, p.entrada({ noches: [FECHA_DE_NEGOCIO], consumos: [] })));
    valorDe(await emitir(p.alFacturar, p.entrada({ noches: [dia(1)] })));
    expect(await comprobantesDe(p.e.empresa)).toBe(2);
    const totales = await m.filas(
      "select total::text as total, concepto from comprobante where empresa_id = $1 order by total",
      [p.e.empresa],
    );
    expect(totales).toEqual([
      { total: "1000.00", concepto: "SERVICIOS" },
      { total: "2000.00", concepto: "PRODUCTOS_Y_SERVICIOS" },
    ]);
  });

  it("el mismo pedido dos veces a la vez da una sola factura", async () => {
    for (let ronda = 0; ronda < 3; ronda += 1) {
      const p = await preparar();
      const entrada = p.entrada();
      const [a, b] = await Promise.all([
        emitir(p.alFacturar, entrada),
        emitir(p.alFacturar, entrada),
      ]);
      expect(valorDe(a).comprobanteId).toBe(valorDe(b).comprobanteId);
      expect(await comprobantesDe(p.e.empresa)).toBe(1);
    }
  });

  it("dos facturas a la vez con cargos superpuestos: entra una y la otra no deja nada", async () => {
    for (let ronda = 0; ronda < 5; ronda += 1) {
      const p = await preparar();
      const [a, b] = await Promise.all([
        emitir(p.alFacturar, p.entrada({ noches: [FECHA_DE_NEGOCIO, dia(1)], consumos: [] })),
        emitir(p.alFacturar, p.entrada({ noches: [dia(1)] })),
      ]);
      expect([a.ok, b.ok].filter(Boolean)).toHaveLength(1);
      expect(error(a.ok ? b : a)).toBe("CARGOS_NO_PENDIENTES");
      expect(await comprobantesDe(p.e.empresa)).toBe(1);
      expect(
        await m.contar("select count(*) as n from facturacion_de_estadia where empresa_id = $1", [
          p.e.empresa,
        ]),
      ).toBe(1);
    }
  });

  describe("la penalidad retenida de una seña se factura por lo retenido (0323)", () => {
    /** Una seña de 100 sobre una estadía cancelada antes de entrar; `antes` corre con la seña cobrada y la reserva todavía viva. */
    async function cancelada(antes?: (p: Preparada, cobroId: string) => Promise<void>) {
      const p = await preparar();
      const estadiaId = await h.estadia(p.e.gerente, p.e.sucursal, { entrar: false });
      valorDe(
        await h.casos.pactarPrecio(p.e.gerente, {
          id: randomUUID(),
          estadiaId,
          productoId: p.e.producto,
          total: "200",
        }),
      );
      const q: Preparada = { ...p, estadiaId: estadiaId as Preparada["estadiaId"] };
      const cobroId = await cobrarSena(q, "100.00");
      await antes?.(q, cobroId);
      valorDe(await h.casos.cancelarEstadia(p.e.gerente, { estadiaId, motivo: "No viaja" }));
      return { p: q, cobroId };
    }

    const resoluciones = () => crearResolucionDeSenaDeReservas(dependencias());
    async function retener(p: Preparada, cobroId: string, monto = "100.00") {
      const id = randomUUID();
      valorDe(
        await resoluciones().resolverSenaDeEstadia(p.e.gerente, {
          id,
          estadiaId: p.estadiaId,
          cobroId,
          tipo: "RETENCION",
          importe: { moneda: "ARS", monto },
          motivo: "Cancelación tardía",
        }),
      );
      return id;
    }
    const anular = (p: Preparada, resolucionId: string) =>
      resoluciones().anularResolucionDeSena(p.e.gerente, {
        id: randomUUID(),
        estadiaId: p.estadiaId,
        resolucionId,
        motivo: "Se retuvo por error",
      });
    const facturar = (
      p: Preparada,
      resolucionId: string,
      cambios: Partial<Parameters<typeof emitirFacturaDeRetencion>[2]> = {},
    ) =>
      emitirFacturaDeRetencion(dependencias(), p.alFacturar, {
        facturacionId: randomUUID(),
        estadiaId: p.estadiaId,
        sucursalId: p.e.sucursal,
        resolucionId,
        puntoDeVentaId: p.e.pv,
        receptor: receptorConsumidorFinal(),
        condicionDeVenta: ["CONTADO"],
        alicuota: "21",
        ...cambios,
      });
    const facturasDeRetencion = (p: Preparada) =>
      m.contar("select count(*) as n from factura_de_retencion where empresa_id = $1", [
        p.e.empresa,
      ]);
    const pendientes = async (p: Preparada) =>
      valorDe(
        await listarEstadiasPendientes(dependencias(), p.alFacturar, {
          sucursalId: p.e.sucursal,
        }),
      ).estadias.find((e) => e.estadiaId === p.estadiaId);

    it("aparece en Pendientes, se factura por lo retenido con el concepto de penalidad y sale de la lista", async () => {
      const { p, cobroId } = await cancelada();
      const resolucionId = await retener(p, cobroId, "80.00");
      expect((await pendientes(p))?.retenciones).toEqual([
        { resolucionId, cobroId, fecha: expect.any(String) as unknown, importe: "80.00" },
      ]);
      const vista = valorDe(
        await verRetencionPorFacturar(dependencias(), p.alFacturar, {
          estadiaId: p.estadiaId,
          sucursalId: p.e.sucursal,
          resolucionId,
        }),
      );
      expect(vista).toMatchObject({ estado: "POR_FACTURAR", total: "80.00" });
      const hecha = valorDe(await facturar(p, resolucionId));
      const [c] = await m.filas(
        "select total::numeric(18,2)::text as total, origen_tipo from comprobante where id = $1",
        [hecha.comprobanteId],
      );
      expect(c).toEqual({ total: "80.00", origen_tipo: "RETENCION_DE_SENA" });
      const [renglon] = await m.filas(
        "select descripcion from comprobante_linea where comprobante_id = $1",
        [hecha.comprobanteId],
      );
      expect(String(renglon?.["descripcion"])).toMatch(/^Penalidad por cancelación de la estadía /);
      expect((await pendientes(p))?.retenciones ?? []).toEqual([]);
    });

    it("la misma retención desde dos pantallas a la vez: una sola factura", async () => {
      const { p, cobroId } = await cancelada();
      const resolucionId = await retener(p, cobroId);
      const antes = await comprobantesDe(p.e.empresa);
      const dos = await Promise.all([facturar(p, resolucionId), facturar(p, resolucionId)]);
      expect(dos.filter((r) => r.ok)).toHaveLength(1);
      expect(dos.map((r) => (r.ok ? "ok" : r.error)).sort()).toEqual(
        ["RETENCION_YA_FACTURADA", "ok"].sort(),
      );
      expect(await comprobantesDe(p.e.empresa)).toBe(antes + 1);
      expect(await facturasDeRetencion(p)).toBe(1);
    });

    it("el doble toque (misma clave) devuelve la misma factura; la clave con otros datos se rechaza", async () => {
      const { p, cobroId } = await cancelada();
      const resolucionId = await retener(p, cobroId);
      const facturacionId = randomUUID();
      const antes = await comprobantesDe(p.e.empresa);
      const dos = await Promise.all([
        facturar(p, resolucionId, { facturacionId }),
        facturar(p, resolucionId, { facturacionId }),
      ]);
      const hechas = dos.map((r) => valorDe(r));
      expect(new Set(hechas.map((r) => r.comprobanteId)).size).toBe(1);
      expect(hechas.map((r) => r.yaExistia).sort()).toEqual([false, true]);
      expect(await comprobantesDe(p.e.empresa)).toBe(antes + 1);
      expect(error(await facturar(p, resolucionId, { facturacionId, alicuota: "10.5" }))).toBe(
        "CLAVE_REUTILIZADA",
      );
    });

    it("seña y penalidad a la vez, en los dos órdenes: entra una sola", async () => {
      for (const primero of ["sena", "penalidad"] as const) {
        const { p, cobroId } = await cancelada();
        const resolucionId = await retener(p, cobroId);
        const antes = await comprobantesDe(p.e.empresa);
        const pedidos = [() => facturarSena(p, cobroId), () => facturar(p, resolucionId)];
        if (primero === "penalidad") pedidos.reverse();
        const dos = await Promise.all(pedidos.map((f) => f()));
        expect(dos.filter((r) => r.ok)).toHaveLength(1);
        expect(await comprobantesDe(p.e.empresa)).toBe(antes + 1);
        expect(await facturasDeRetencion(p)).toBe(1);
      }
    });

    it("con la seña ya facturada antes de cancelar, de lo retenido no se emite nada más", async () => {
      const { p, cobroId } = await cancelada(async (q, cobro) => {
        await autorizar(q, valorDe(await facturarSena(q, cobro)).comprobanteId);
      });
      const resolucionId = await retener(p, cobroId);
      const antes = await comprobantesDe(p.e.empresa);
      expect(error(await facturar(p, resolucionId))).toBe("SENA_YA_FACTURADA");
      expect(await comprobantesDe(p.e.empresa)).toBe(antes);
      expect((await pendientes(p))?.retenciones ?? []).toEqual([]);
    });

    it("facturada no se anula; con la nota de crédito total vuelve a Pendientes y se puede anular", async () => {
      const { p, cobroId } = await cancelada();
      const resolucionId = await retener(p, cobroId);
      const hecha = valorDe(await facturar(p, resolucionId));
      await autorizar(p, hecha.comprobanteId);
      expect(error(await anular(p, resolucionId))).toBe("PENALIDAD_FACTURADA");

      const parcial = valorDe(await acreditar(p, hecha.comprobanteId, "40.00"));
      await autorizar(p, parcial.comprobanteId);
      expect((await pendientes(p))?.retenciones ?? []).toEqual([]);

      const resto = valorDe(await acreditar(p, hecha.comprobanteId, "60.00"));
      await autorizar(p, resto.comprobanteId);
      expect((await pendientes(p))?.retenciones).toHaveLength(1);
      valorDe(await anular(p, resolucionId));
      expect((await pendientes(p))?.retenciones ?? []).toEqual([]);
    });

    it("desde la web: con la retención se ve la penalidad, se factura una vez y la segunda pantalla avisa que los datos cambiaron", async () => {
      const { p, cobroId } = await cancelada();
      const resolucionId = await retener(p, cobroId, "80.00");
      const pedido = { estadiaId: p.estadiaId, cobroId, resolucionId };
      const vista = await verSenaAFacturar(deWeb(), p.alFacturar, p.e.sucursal, pedido);
      expect(vista.ok && vista.dato).toMatchObject({ estado: "POR_FACTURAR", total: "80.00" });
      const emitirWeb = () =>
        emitirDesdeSena(deWeb(), p.alFacturar, p.e.sucursal, {
          ...pedidoDeSena(p, cobroId),
          resolucionId,
        });
      expect((await emitirWeb()).ok).toBe(true);
      expect(codigoDe(await emitirWeb())).toBe("FISCAL_VERSION_DESACTUALIZADA");
      expect(await facturasDeRetencion(p)).toBe(1);
    });

    it("la reversión de 0323 frena con penalidades facturadas; sin ellas se puede repetir y volver a migrar", async () => {
      const { p, cobroId } = await cancelada();
      valorDe(await facturar(p, await retener(p, cobroId)));
      const reversion = readFileSync(
        "migraciones/reversiones/0323_revertir_factura_de_retencion.sql",
        "utf8",
      );
      await expect(m.dueno.query(reversion)).rejects.toThrow(/hay penalidades facturadas/);
      const limpia = await crearBaseAparte(base as NonNullable<typeof base>);
      const cliente = new pg.Client({ connectionString: limpia.base.dueno });
      await cliente.connect();
      try {
        const tabla = async () =>
          (
            await cliente.query<{ t: string | null }>(
              "select to_regclass('public.factura_de_retencion')::text as t",
            )
          ).rows[0]?.t;
        await cliente.query(reversion);
        await cliente.query(reversion);
        expect(await tabla()).toBeNull();
        await cliente.query(readFileSync("migraciones/0323_factura_de_retencion.sql", "utf8"));
        expect(await tabla()).not.toBeNull();
      } finally {
        await cliente.end();
        await limpia.destruir();
      }
    });

    it("sin permiso de emitir o desde otra empresa: no escribe nada", async () => {
      const { p, cobroId } = await cancelada();
      const resolucionId = await retener(p, cobroId);
      const ajena = await preparar();
      const sinPermiso = await personaConRolPropio(m.dueno, {
        empresa: p.e.empresa,
        sucursal: p.e.sucursal,
        acciones: ["folios.ver"],
        ahora: p.alFacturar.ahora,
      });
      const pedido = {
        facturacionId: randomUUID(),
        estadiaId: p.estadiaId,
        sucursalId: p.e.sucursal,
        resolucionId,
        puntoDeVentaId: p.e.pv,
        receptor: receptorConsumidorFinal(),
        condicionDeVenta: ["CONTADO"],
        alicuota: "21" as const,
      };
      const antes = await comprobantesDe(p.e.empresa);
      expect(error(await emitirFacturaDeRetencion(dependencias(), sinPermiso, pedido))).not.toBe(
        null,
      );
      expect(
        error(await emitirFacturaDeRetencion(dependencias(), ajena.alFacturar, pedido)),
      ).not.toBe(null);
      expect(await comprobantesDe(p.e.empresa)).toBe(antes);
      expect(await facturasDeRetencion(p)).toBe(0);
    });
  });

  it("sin permiso, de otra empresa, elegido mal o ya anulado: no escribe nada", async () => {
    const p = await preparar();
    const otra = await preparar();
    expect(error(await emitir(otra.alFacturar, p.entrada()))).not.toBeNull();
    expect(error(await emitir(p.alFacturar, p.entrada({ noches: [], consumos: [] })))).toBe(
      "SELECCION_INVALIDA",
    );
    expect(error(await emitir(p.alFacturar, p.entrada({ noches: [dia(5)], consumos: [] })))).toBe(
      "CARGOS_NO_PENDIENTES",
    );
    expect(
      error(await emitir(p.alFacturar, p.entrada({ noches: [], consumos: [randomUUID()] }))),
    ).toBe("CARGOS_NO_PENDIENTES");
    valorDe(
      await m.casos.anularTicket(p.e.gerente, {
        ticketId: p.venta.ticketId,
        ejemplarBaseId: (
          await m.filas("select id from ticket_ejemplar where ticket_id = $1", [p.venta.ticketId])
        )[0]?.["id"] as string,
        ejemplarNuevoId: nuevoId(),
        motivo: "Cargado a otra mesa",
        claveIdempotencia: randomUUID(),
        sucursalDeTrabajo: p.e.sucursal,
      }),
    );
    expect(error(await emitir(p.alFacturar, p.entrada()))).toBe("CARGOS_NO_PENDIENTES");
    expect(await comprobantesDe(p.e.empresa)).toBe(0);
    expect(await comprobantesDe(otra.e.empresa)).toBe(0);
  });
});
