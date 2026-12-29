import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import {
  emitirFacturaDeEstadia,
  type EntradaDeFacturaDeEstadia,
} from "../../src/composicion/factura-de-estadia";
import type { TxDeApp } from "../../src/composicion/conexiones";
import type { ContextoOperativo } from "../../src/contexto/contexto";
import type { Transacciones } from "../../src/puertos/transacciones";
import { sumarDiasCiviles } from "../../src/primitivas/tiempo/fecha-civil";
import { ayudantesDeHabitaciones } from "./consumos-apoyo";
import { ahoraDeLaCorrida } from "./reloj-de-la-corrida";
import { montarSalon, type MundoDeSalon } from "./salon-apoyo";
import { escenarioFacturable, receptorConsumidorFinal } from "./ventas-facturar-apoyo";
import { FECHA_DE_NEGOCIO, nuevoId, valorDe } from "./ventas-apoyo";

/**
 * La factura de una estadía (P2): noches y consumos de su cuenta en un comprobante, con los casos de uso reales, la base real y el rol de la aplicación. A ARCA no se envía nada (queda pendiente).
 * Previene: una noche o un consumo facturado dos veces (también con dos personas a la vez), una factura que no dice lo de la cuenta, o facturar sin permiso o la estadía de otra empresa.
 */

const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 180_000 });

const error = (r: Readonly<{ ok: boolean; error?: unknown }>) => (r.ok ? null : r.error);
const dia = (n: number): string => {
  const r = sumarDiasCiviles(FECHA_DE_NEGOCIO as never, n);
  if (!r.ok) throw new Error(r.error);
  return r.valor;
};

describe.skipIf(base === null)("factura de una estadía", () => {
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
  async function preparar() {
    const e = await escenarioFacturable(m);
    const habitacionId = await h.habitacion(e.gerente, e.sucursal);
    const estadiaId = randomUUID();
    valorDe(
      await h.casos.crearEstadia(e.gerente, {
        id: estadiaId,
        habitacionId,
        entrada: FECHA_DE_NEGOCIO,
        salida: dia(2),
        titular: "Ana Pérez",
        adultos: 2,
        menores: 0,
        precio: { id: randomUUID(), productoId: e.producto, total: "2000" },
      }),
    );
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
        renglonIds: precio.renglones.map((r) => r.id),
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
      ...cambios,
    });
    // Facturar es después de que rigen los datos fiscales del escenario.
    const alFacturar: ContextoOperativo = {
      ...e.gerente,
      ahora: new Date(ahoraDeLaCorrida().getTime() + 60_000),
    };
    return { e, estadiaId, consumo, venta, entrada, alFacturar };
  }

  const emitir = (contexto: ContextoOperativo, entrada: EntradaDeFacturaDeEstadia) =>
    emitirFacturaDeEstadia(
      { transacciones: m.entorno as unknown as Transacciones<TxDeApp>, reglas: m.reglas },
      contexto,
      entrada,
    );
  const comprobantesDe = (empresa: string) =>
    m.contar("select count(*) as n from comprobante where empresa_id = $1", [empresa]);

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
