import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { crearCobranzaACuenta } from "../../src/composicion/cobranza-a-cuenta";
import type { TxDeApp } from "../../src/composicion/conexiones";
import type { Transacciones } from "../../src/puertos/transacciones";
import { HUELLA, claveNueva } from "./caja-apoyo";
import { fechaLocal, instanteLocal } from "./caja-operacion-apoyo";
import { acepta, intentoDelDueno, sinConfirmar } from "./fiscal-apoyo";
import { CARPETA_DE_MIGRACIONES } from "./marcas-apoyo";
import { cuitUnico, sufijoUnico } from "./unicos";
import {
  REGLAS_DE_PRUEBA_CON_CUENTA_CORRIENTE,
  montarVentas,
  nuevaClave,
  valorDe,
  type EscenarioDeVentas,
  type MundoDeVentas,
} from "./ventas-apoyo";

/**
 * Migración 0187 (corte del día del libro; DEC-CCL-015): un asiento ORIGINAL que nace de un cobro de Caja cae en la jornada de la sesión de esos cobros (también a la 01:30 con corte 04:00
 * y con un turno que cruza el corte); otra fecha mandada se rechaza; lo que no tiene cobro de Caja sigue con el corte 00:00 o acepta una fecha dentro de [día del hecho − 1, día del hecho];
 * el espejo cae el día en que se anula; repetir el cobro no crea otro asiento con otra fecha; y la reversión vuelve al cuerpo de 0092 y saca el permiso.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 180_000 });
const REVERSION = "reversiones/0187_revertir_corte_del_dia_del_libro.sql";

describe.skipIf(base === null)("0187: la fecha de negocio del libro sigue a la caja", () => {
  let m: MundoDeVentas;
  let e: EscenarioDeVentas;
  let casos: ReturnType<typeof crearCobranzaACuenta>;

  beforeAll(async () => {
    if (base === null) return;
    m = await montarVentas(base, { conexiones: 12, cuentaCorriente: true });
    e = await m.escenario();
    // El corte de la sucursal a las 04:00: lo de la madrugada es de la jornada anterior.
    await m.dueno.query("update sucursal set hora_de_corte = '04:00' where id = $1", [e.sucursal]);
    casos = crearCobranzaACuenta({
      transacciones: m.entorno as unknown as Transacciones<TxDeApp>,
      reglas: REGLAS_DE_PRUEBA_CON_CUENTA_CORRIENTE,
    });
  });
  afterAll(async () => {
    if (base !== null) await m.cerrar();
  });

  const en = (ahora: Date) => ({ ...e.gerente, ahora });
  const cliente = async (): Promise<string> => {
    const id = randomUUID();
    await m.dueno.query(
      `insert into parte (id, empresa_id, idempotencia_alta, naturaleza, nombre, documento_tipo, documento_numero, creado_por)
       values ($1, $2, gen_random_uuid(), 'JURIDICA', $3, 'CUIT', $4, $5)`,
      [id, e.empresa, `Cliente ${sufijoUnico()}`, cuitUnico(), e.gerente.personaId],
    );
    await m.dueno.query(
      "insert into parte_rol (empresa_id, parte_id, rol, activo) values ($1, $2, 'CUSTOMER', true)",
      [e.empresa, id],
    );
    return id;
  };
  /** Una caja nueva abierta en `abierta` (su jornada sale de ese instante y el corte de la sucursal). */
  const cajaAbiertaEn = async (abierta: Date) => {
    const { rows } = await m.dueno.query<{ id: string }>(
      "insert into caja (empresa_id, sucursal_id, nombre) values ($1, $2, $3) returning id",
      [e.empresa, e.sucursal, `Caja ${sufijoUnico()}`],
    );
    const cajaId = rows[0]?.id as string;
    const sesion = valorDe(
      await m.caja.abrirSesion(en(abierta), {
        claveDeIdempotencia: nuevaClave(),
        sucursalId: e.sucursal,
        cajaId,
        fondoInicial: { moneda: "ARS", monto: "0.00" },
      }),
    );
    const efectivo = (
      await m.dueno.query<{ id: string }>(
        "select id from medio_de_pago where empresa_id = $1 and tipo = 'EFECTIVO' and nombre is null",
        [e.empresa],
      )
    ).rows[0]?.id;
    if (efectivo === undefined) throw new Error("sin efectivo");
    return { cajaId, efectivo, jornada: sesion.fechaDeNegocio };
  };
  const cobrar = (
    c: string,
    caja: Readonly<{ cajaId: string; efectivo: string }>,
    ahora: Date,
    clave = nuevaClave(),
  ) =>
    casos.cobrarACuenta(en(ahora), {
      claveDeIdempotencia: clave,
      clienteId: c,
      cajaId: caja.cajaId,
      cobros: [
        {
          medioDePagoId: caja.efectivo,
          cuentaDeCobroId: null,
          importe: { moneda: "ARS", monto: "500.00" },
        },
      ],
    });
  const fechasDe = async (ingresoId: string) =>
    (
      await m.filas<{ f: string; naturaleza: string }>(
        "select fecha_negocio::text as f, naturaleza from asiento_de_saldo where origen_id = $1 order by naturaleza",
        [ingresoId],
      )
    ).map((r) => `${r.naturaleza}:${r.f}`);

  it("a la 01:30 con corte 04:00 la seña cae en la jornada de la caja (el día anterior), no en el día del reloj", async () => {
    const caja = await cajaAbiertaEn(instanteLocal(1, "22:00"));
    const r = valorDe(await cobrar(await cliente(), caja, instanteLocal(2, "01:30")));
    expect(caja.jornada).toBe(fechaLocal(instanteLocal(1, "12:00")));
    expect(await fechasDe(r.ingresoId)).toEqual([`ORIGINAL:${caja.jornada}`]);
  });

  it("un turno que cruza el corte: cobrado a las 05:00 sigue en la jornada en que se abrió la caja", async () => {
    const caja = await cajaAbiertaEn(instanteLocal(3, "22:00"));
    const r = valorDe(await cobrar(await cliente(), caja, instanteLocal(4, "05:00")));
    expect(await fechasDe(r.ingresoId)).toEqual([`ORIGINAL:${caja.jornada}`]);
  });

  it("IDEMPOTENCIA: el mismo cobro reintentado otro día no crea otro asiento con otra fecha", async () => {
    const caja = await cajaAbiertaEn(instanteLocal(5, "10:00"));
    const c = await cliente();
    const clave = nuevaClave();
    const r = valorDe(await cobrar(c, caja, instanteLocal(5, "11:00"), clave));
    const otra = valorDe(await cobrar(c, caja, instanteLocal(6, "11:00"), clave));
    expect(otra.yaExistia).toBe(true);
    expect(await fechasDe(r.ingresoId)).toEqual([`ORIGINAL:${caja.jornada}`]);
  });

  it("el espejo cae el día en que se anula (sin vínculo propio): corte 00:00 de la empresa", async () => {
    const caja = await cajaAbiertaEn(instanteLocal(7, "10:00"));
    const r = valorDe(await cobrar(await cliente(), caja, instanteLocal(7, "11:00")));
    valorDe(
      await casos.anularCobranzaACuenta(en(instanteLocal(7, "23:30")), {
        claveDeIdempotencia: nuevaClave(),
        ingresoId: r.ingresoId,
        motivo: "Se cargó por error",
      }),
    );
    expect(await fechasDe(r.ingresoId)).toEqual([
      `ANULACION:${fechaLocal(instanteLocal(7, "23:30"))}`,
      `ORIGINAL:${caja.jornada}`,
    ]);
  });

  it("la base rechaza otra fecha para un asiento con cobro de Caja y, sin cobro, una fuera del rango; sin cobro y sin fecha, la de siempre", async () => {
    const caja = await cajaAbiertaEn(instanteLocal(8, "10:00"));
    const c = await cliente();
    const r = valorDe(await cobrar(c, caja, instanteLocal(8, "11:00")));
    const asiento = (origenTipo: string, origenId: string, fecha: string | null, hecho: Date) =>
      intentoDelDueno(
        m.dueno,
        `insert into asiento_de_saldo (empresa_id, parte_id, sentido, clase, importe, origen_tipo, origen_id, origen_orden, fecha_negocio, clave_idempotencia, huella, hecho_en, registrado_por)
           values ($1, $2, 'A_COBRAR', 'CREDITO_A_FAVOR', -10, $3, $4, 9, $5, $6, $7, $8, $9) returning fecha_negocio::text as f`,
        [
          e.empresa,
          c,
          origenTipo,
          origenId,
          fecha,
          claveNueva(),
          HUELLA,
          hecho,
          e.gerente.personaId,
        ],
      );
    const hecho = instanteLocal(8, "11:00");
    await sinConfirmar(m.dueno, async () => {
      // Violación inyectada: un ORIGINAL con origen de Caja cuyo cobro no existe se rechaza (no cae al corte 00:00).
      for (const tipo of ["caja.movimiento_de_dinero", "ventas.cobranza_de_ticket"]) {
        const sinCobro = await asiento(tipo, randomUUID(), null, hecho);
        expect(sinCobro.ok ? null : sinCobro.restriccion).toBe(
          "asiento_de_saldo_cobro_de_caja_inexistente",
        );
      }
    });
    await sinConfirmar(m.dueno, async () => {
      const otra = await asiento("caja.movimiento_de_dinero", r.ingresoId, "2020-01-01", hecho);
      expect(otra.ok ? null : otra.restriccion).toBe(
        "asiento_de_saldo_fecha_negocio_distinta_de_la_caja",
      );
    });
    await sinConfirmar(m.dueno, async () => {
      const lejos = await asiento(
        "reservas.prueba",
        randomUUID(),
        fechaLocal(instanteLocal(6, "11:00")),
        hecho,
      );
      expect(lejos.ok ? null : lejos.restriccion).toBe(
        "asiento_de_saldo_fecha_negocio_fuera_de_rango",
      );
    });
    await sinConfirmar(m.dueno, async () => {
      acepta(
        await asiento(
          "reservas.prueba",
          randomUUID(),
          fechaLocal(instanteLocal(7, "11:00")),
          hecho,
        ),
      );
    });
    await sinConfirmar(m.dueno, async () => {
      const sinFecha = await m.dueno.query<{ f: string }>(
        `insert into asiento_de_saldo (empresa_id, parte_id, sentido, clase, importe, origen_tipo, origen_id, origen_orden, clave_idempotencia, huella, hecho_en, registrado_por)
           values ($1, $2, 'A_COBRAR', 'CREDITO_A_FAVOR', -10, 'reservas.prueba', gen_random_uuid(), 1, $3, $4, $5, $6) returning fecha_negocio::text as f`,
        [e.empresa, c, claveNueva(), HUELLA, instanteLocal(9, "01:30"), e.gerente.personaId],
      );
      // Sin cobro de Caja: el corte 00:00 de la empresa, como antes de 0187 (no el 04:00 de la sucursal).
      expect(sinFecha.rows[0]?.f).toBe(fechaLocal(instanteLocal(9, "01:30")));
    });
  });

  it("la aplicación NO puede mandar la fecha (sin GRANT: nace cerrado hasta T7) y la reversión vuelve al cuerpo de 0092", async () => {
    const puede = async () =>
      (
        await m.dueno.query<{ p: boolean }>(
          "select has_column_privilege('pedernal_app', 'asiento_de_saldo', 'fecha_negocio', 'INSERT') as p",
        )
      ).rows[0]?.p;
    expect(await puede()).toBe(false);
    const reversion = await readFile(join(CARPETA_DE_MIGRACIONES, REVERSION), "utf8");
    await sinConfirmar(m.dueno, async () => {
      acepta(await intentoDelDueno(m.dueno, reversion));
      acepta(await intentoDelDueno(m.dueno, reversion));
      const cuerpo = (
        await m.dueno.query<{ d: string }>(
          "select pg_get_functiondef('asiento_de_saldo_validar_alta'::regproc) as d",
        )
      ).rows[0]?.d as string;
      expect(cuerpo.includes("asiento_de_saldo_fecha_negocio_distinta_de_la_caja")).toBe(false);
      expect(cuerpo.includes("TIME '00:00'")).toBe(true);
    });
    expect(await puede()).toBe(false);
  });
});
