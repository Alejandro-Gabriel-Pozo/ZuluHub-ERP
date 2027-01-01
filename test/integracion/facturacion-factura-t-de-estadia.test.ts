import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import {
  emitirFacturaDeEstadia,
  type EntradaDeFacturaDeEstadia,
} from "../../src/composicion/factura-de-estadia";
import {
  quitarFacturaT,
  vincularFacturaT,
  type DependenciasDeFacturaT,
  type EntradaDeVincularFacturaT,
} from "../../src/composicion/factura-t-de-estadia";
import type { TxDeApp } from "../../src/composicion/conexiones";
import type { ContextoOperativo } from "../../src/contexto/contexto";
import { crearRepositoriosDeVentaSinEmision } from "../../src/modulos/venta_sin_emision/publico";
import { sumarDiasCiviles } from "../../src/primitivas/tiempo/fecha-civil";
import type { Transacciones } from "../../src/puertos/transacciones";
import { ayudantesDeHabitaciones } from "./consumos-apoyo";
import { crearBaseAparte } from "./entorno";
import { ahoraDeLaCorrida } from "./reloj-de-la-corrida";
import { fallo } from "./reservas-estadia-cliente-apoyo";
import { montarSalon, type MundoDeSalon } from "./salon-apoyo";
import { SesionDePrueba } from "./sesiones";
import { numeroUnico } from "./unicos";
import { FECHA_DE_NEGOCIO, valorDe } from "./ventas-apoyo";
import { escenarioFacturable, receptorConsumidorFinal } from "./ventas-facturar-apoyo";

/**
 * 0302: la factura T (hecha en ARCA y cargada en «Comprobantes de venta») vinculada a una estadía. Con la base real y el rol de la aplicación.
 * Previene: la misma noche en T y en B (en secuencia o a la vez), dos vínculos por doble clic, una T que no suma sus noches o que está a cuenta, anular una noche o una T vinculada,
 * «Quitar» sin permiso o que borre, que otra empresa vea o toque el vínculo, un vínculo sin auditoría y una reversión que pierda datos.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 180_000 });

const REVERSION = new URL(
  "../../migraciones/reversiones/0302_revertir_factura_t_a_la_estadia.sql",
  import.meta.url,
);
const MIGRACION = new URL("../../migraciones/0302_factura_t_a_la_estadia.sql", import.meta.url);

const error = (r: Readonly<{ ok: boolean; error?: unknown }>) => (r.ok ? null : r.error);
const dia = (n: number): string => {
  const r = sumarDiasCiviles(FECHA_DE_NEGOCIO as never, n);
  if (!r.ok) throw new Error(r.error);
  return r.valor;
};

describe.skipIf(base === null)("0302: la factura T de una estadía", () => {
  let m: MundoDeSalon;
  let h: ReturnType<typeof ayudantesDeHabitaciones>;

  beforeAll(async () => {
    if (base === null) return;
    m = await montarSalon(base, {
      conexiones: 16,
      cuentaCorriente: true,
      habitaciones: true,
      facturacion: true,
      ajustarTx: (tx) => ({ ...tx, ...crearRepositoriosDeVentaSinEmision(tx.db) }),
    });
    h = ayudantesDeHabitaciones(m);
  });
  afterAll(async () => {
    if (base !== null) await m.cerrar();
  });

  const transacciones = () => m.entorno as unknown as Transacciones<TxDeApp>;
  const dependencias = (): DependenciasDeFacturaT => ({
    transacciones: transacciones(),
    reglas: m.reglas,
  });

  /** Escribe con el dueño y sin disparadores; si falla, deja la conexión limpia. */
  async function sinDisparadores(sql: string, valores: unknown[]): Promise<void> {
    await m.dueno.query("begin");
    try {
      await m.dueno.query("set local session_replication_role = replica");
      await m.dueno.query(sql, valores);
      await m.dueno.query("commit");
    } catch (e) {
      await m.dueno.query("rollback");
      throw e;
    }
  }

  /** Una factura T cargada: neto + IVA = `bruto`; el total trae descontado el IVA. La escribe el dueño (sin disparadores): los controles de la tabla sí se aplican. */
  async function facturaT(
    e: Readonly<{ empresa: string; sucursal: string; persona: string }>,
    cambios: Readonly<{
      bruto?: string;
      aCuenta?: boolean;
      tipo?: string;
      importada?: boolean;
    }> = {},
  ): Promise<string> {
    const id = randomUUID();
    const bruto = cambios.bruto ?? "2000.00";
    const tipo = cambios.tipo ?? "FACTURA_T";
    await sinDisparadores(
      `insert into comprobante_de_venta_cargado
         (id, empresa_id, punto_de_venta_externo_id, sucursal_id, clase, tipo, numero, fecha_del_comprobante, neto_gravado, no_gravado, exento, iva, total, reintegro,
          medio_de_pago_id, a_cuenta, estado, fecha_negocio, registrado_por, clave_idempotencia, huella)
       values ($1, $2, gen_random_uuid(), $3, 'FACTURA', $4::text, $5, '2026-12-20',
          round($6::numeric / 1.21, 2), 0, 0, $6::numeric - round($6::numeric / 1.21, 2),
          case when $4::text = 'FACTURA_T' then round($6::numeric / 1.21, 2) else $6::numeric end,
          case when $4::text = 'FACTURA_T' then $6::numeric - round($6::numeric / 1.21, 2) end,
          $7, $8, 'REGISTRADO', '2026-12-20', $9, $10, $11)`,
      [
        id,
        e.empresa,
        e.sucursal,
        tipo,
        numeroUnico(),
        bruto,
        cambios.aCuenta === true ? null : randomUUID(),
        cambios.aCuenta === true,
        e.persona,
        `t-${id}`,
        "a".repeat(64),
      ],
    );
    if (cambios.importada === true) {
      await sinDisparadores(
        `update comprobante_de_venta_cargado set origen = 'ARCA', estado = 'PENDIENTE_DE_COMPLETAR', medio_de_pago_id = null,
                importacion_id = gen_random_uuid(), fila_de_importacion = 1 where id = $1`,
        [id],
      );
    }
    return id;
  }

  /** Una estadía de dos noches de $1000 pasadas a la cuenta, con un consumo de $1000. */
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
    const alFacturar: ContextoOperativo = {
      ...e.gerente,
      ahora: new Date(ahoraDeLaCorrida().getTime() + 60_000),
    };
    const datos = {
      empresa: e.empresa,
      sucursal: e.sucursal as string,
      persona: e.gerente.personaId as string,
    };
    const t = await facturaT(datos);
    const vinculo = (
      cambios: Partial<EntradaDeVincularFacturaT> = {},
    ): EntradaDeVincularFacturaT => ({
      vinculoId: randomUUID(),
      estadiaId,
      sucursalId: e.sucursal,
      comprobanteCargadoId: t,
      noches: [FECHA_DE_NEGOCIO, dia(1)],
      ...cambios,
    });
    const b = (cambios: Partial<EntradaDeFacturaDeEstadia> = {}): EntradaDeFacturaDeEstadia => ({
      facturacionId: randomUUID(),
      estadiaId,
      sucursalId: e.sucursal,
      puntoDeVentaId: e.pv,
      receptor: receptorConsumidorFinal(),
      condicionDeVenta: ["CONTADO"],
      noches: [FECHA_DE_NEGOCIO, dia(1)],
      consumos: [],
      // La estadía tiene un cliente con documento: sin él se factura solo confirmándolo.
      sinElClientePropuesto: true,
      ...cambios,
    });
    return { e, datos, estadiaId, t, vinculo, b, alFacturar };
  }
  type Preparado = Awaited<ReturnType<typeof preparar>>;

  const vincular = (p: Preparado, entrada: EntradaDeVincularFacturaT, quien = p.alFacturar) =>
    vincularFacturaT(dependencias(), quien, entrada);
  const facturarB = (p: Preparado, entrada: EntradaDeFacturaDeEstadia) =>
    emitirFacturaDeEstadia(
      { transacciones: transacciones(), reglas: m.reglas },
      p.alFacturar,
      entrada,
    );
  const quitar = (p: Preparado, vinculoId: string, quien = p.alFacturar) =>
    quitarFacturaT(dependencias(), quien, { vinculoId, motivo: "VINCULADA_POR_ERROR" });
  const vinculos = (p: Preparado) =>
    m.contar("select count(*) as n from factura_t_de_estadia where empresa_id = $1", [
      p.datos.empresa,
    ]);
  const auditados = (accion: string, id: string) =>
    m.contar("select count(*) as n from auditoria_empresa where accion = $1 and entidad_id = $2", [
      accion,
      id,
    ]);

  /** Carga el inverso de una noche con el rol de la aplicación: devuelve la restricción que frenó, o `ok`. */
  async function anularNoche(p: Preparado): Promise<string> {
    const noche = await m.dueno.query<Record<string, string>>(
      `select folio_id, origen, renglon_id, producto_id, id, (-importe)::text as importe
         from cargo_de_folio where empresa_id = $1 and estadia_id = $2 and anula_cargo_id is null limit 1`,
      [p.datos.empresa, p.estadiaId],
    );
    const c = noche.rows[0] as Record<string, string>;
    const s = await SesionDePrueba.abrir(
      m.propia.base,
      "pedernal_app",
      p.alFacturar,
      "serializable",
    );
    try {
      return fallo(
        await s.intentar(
          `insert into cargo_de_folio (id, empresa_id, sucursal_id, folio_id, origen, estadia_id, renglon_id, producto_id, importe, cargado_por, cargado_en, anula_cargo_id)
           values (gen_random_uuid(), $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
          [
            p.datos.empresa,
            p.datos.sucursal,
            c["folio_id"],
            c["origen"],
            p.estadiaId,
            c["renglon_id"],
            c["producto_id"],
            c["importe"],
            p.datos.persona,
            p.alFacturar.ahora,
            c["id"],
          ],
        ),
      );
    } finally {
      await s.cerrar();
    }
  }
  /** Cambia el comprobante con el rol de la aplicación (sin confirmar): devuelve la restricción que frenó, o `ok`. */
  async function cambiarComprobante(p: Preparado, id: string, asignacion: string): Promise<string> {
    const s = await SesionDePrueba.abrir(
      m.propia.base,
      "pedernal_app",
      p.alFacturar,
      "serializable",
    );
    try {
      return fallo(
        await s.intentar(
          `update comprobante_de_venta_cargado set ${asignacion} where id = $1 and $2::uuid is not null`,
          [id, p.datos.persona],
        ),
      );
    } finally {
      await s.cerrar();
    }
  }

  const ANULAR =
    "estado = 'ANULADO', anulado_por = $2, anulado_en = now(), motivo_de_anulacion = 'x'";

  it("vincular deja las noches facturadas y auditadas; repetir es el mismo vínculo y esas noches no se facturan en B", async () => {
    const p = await preparar();
    const entrada = p.vinculo();
    expect(valorDe(await vincular(p, entrada)).yaExistia).toBe(false);
    expect(valorDe(await vincular(p, entrada)).yaExistia).toBe(true);
    expect(await vinculos(p)).toBe(1);
    expect(await auditados("FACTURA_T_VINCULADA", entrada.vinculoId)).toBe(1);
    expect(error(await vincular(p, { ...entrada, noches: [dia(1)] }))).toBe("CLAVE_REUTILIZADA");
    expect(error(await facturarB(p, p.b()))).toBe("CARGOS_NO_PENDIENTES");
    expect(await anularNoche(p)).toBe("cargo_facturado_no_se_anula");
  });

  it("lo que ya está en una factura B no entra en la T; si la B deja de valer, la T entra", async () => {
    const p = await preparar();
    const salida = valorDe(await facturarB(p, p.b()));
    expect(error(await vincular(p, p.vinculo()))).toBe("CARGOS_NO_PENDIENTES");
    // La factura deja de valer porque su punto de venta cambió de ambiente (la regla completa la prueba 0301).
    await sinDisparadores(
      `update punto_de_venta set ambiente = 'PRODUCCION' where empresa_id = $1
          and id = (select punto_de_venta_id from comprobante where id = $2)`,
      [p.datos.empresa, salida.comprobanteId],
    );
    valorDe(await vincular(p, p.vinculo()));
  });

  it("una facturación que la seña cubrió entera (sin comprobante) frena la T mientras valga la factura de la seña", async () => {
    const p = await preparar();
    const salida = valorDe(await facturarB(p, p.b()));
    // Se arma a mano, como queda en la base: la facturación sin comprobante y la seña facturada que la cubre.
    const cobro = randomUUID();
    await sinDisparadores(
      // La factura de la seña es anterior a la facturación que cubre, como pasa siempre (0366 lo mira).
      `insert into factura_de_sena (empresa_id, sucursal_id, estadia_id, cobro_id, comprobante_id, vuelta, huella, hecha_por, hecha_en, creado_en)
       values ($1, $2, $3, $4, $5, 1, $6, $7, now(), (select min(creado_en) from facturacion_de_estadia where empresa_id = $1))`,
      [
        p.datos.empresa,
        p.datos.sucursal,
        p.estadiaId,
        cobro,
        salida.comprobanteId,
        "a".repeat(64),
        p.datos.persona,
      ],
    );
    await sinDisparadores(
      `insert into sena_descontada (empresa_id, facturacion_id, folio_id, estadia_id, cobro_id, posicion, importe, vuelta)
       select empresa_id, id, folio_id, estadia_id, $2, 0, 2000, 1 from facturacion_de_estadia where empresa_id = $1`,
      [p.datos.empresa, cobro],
    );
    await sinDisparadores(
      "update facturacion_de_estadia set comprobante_id = null where empresa_id = $1",
      [p.datos.empresa],
    );
    expect((await vincular(p, p.vinculo())).ok).toBe(false);
    expect(await vinculos(p)).toBe(0);
    await sinDisparadores(
      `update punto_de_venta set ambiente = 'PRODUCCION' where empresa_id = $1
          and id = (select punto_de_venta_id from comprobante where id = $2)`,
      [p.datos.empresa, salida.comprobanteId],
    );
    valorDe(await vincular(p, p.vinculo()));
  });

  it("facturar en B y vincular la T a la vez: entra exactamente uno", async () => {
    for (let ronda = 0; ronda < 6; ronda += 1) {
      const p = await preparar();
      const [conB, conT] = await Promise.all([facturarB(p, p.b()), vincular(p, p.vinculo())]);
      expect([conB.ok, conT.ok].filter(Boolean)).toHaveLength(1);
      expect(
        await m.contar(
          `select count(*) as n from (select cargo_id from cargo_facturado where empresa_id = $1
             union all select cargo_id from noche_en_factura_t where empresa_id = $1) x`,
          [p.datos.empresa],
        ),
      ).toBe(2);
    }
  });

  it("doble clic a la vez: un vínculo; dos pedidos distintos a la vez: entra uno", async () => {
    const p = await preparar();
    const entrada = p.vinculo();
    const dos = await Promise.all([vincular(p, entrada), vincular(p, entrada)]);
    expect(dos.map((r) => r.ok)).toEqual([true, true]);
    expect(await vinculos(p)).toBe(1);

    const q = await preparar();
    const otra = await facturaT(q.datos);
    const carrera = await Promise.all([
      vincular(q, q.vinculo()),
      vincular(q, q.vinculo({ comprobanteCargadoId: otra })),
    ]);
    expect(carrera.filter((r) => r.ok)).toHaveLength(1);
    expect(await vinculos(q)).toBe(1);
  });

  it("las noches tienen que sumar lo de la T antes del reintegro (con la tolerancia del importador), y la T no puede estar a cuenta ni ser otra letra", async () => {
    const p = await preparar();
    const con = async (cambios: Parameters<typeof facturaT>[1]) =>
      error(
        await vincular(p, p.vinculo({ comprobanteCargadoId: await facturaT(p.datos, cambios) })),
      );
    expect(await con({ bruto: "1999.89" })).toBe("NOCHES_NO_SUMAN_LA_FACTURA");
    expect(await con({ bruto: "2000.11" })).toBe("NOCHES_NO_SUMAN_LA_FACTURA");
    expect(await con({ aCuenta: true })).toBe("FACTURA_T_A_CUENTA");
    expect(await con({ tipo: "FACTURA_B" })).toBe("NO_ES_FACTURA_T");
    expect(await vinculos(p)).toBe(0);
    expect(await con({ bruto: "2000.10" })).toBeNull();
  });

  it("la T vinculada no se anula", async () => {
    const p = await preparar();
    valorDe(await vincular(p, p.vinculo()));
    expect(await cambiarComprobante(p, p.t, ANULAR)).toBe("comprobante_cargado_con_factura_t");
  });

  it("la T importada de ARCA, pendiente de completar, se vincula y después no se completa «a cuenta»", async () => {
    const p = await preparar();
    const importada = await facturaT(p.datos, { importada: true });
    valorDe(await vincular(p, p.vinculo({ comprobanteCargadoId: importada })));
    expect(
      await cambiarComprobante(
        p,
        importada,
        "estado = 'REGISTRADO', a_cuenta = true, completado_por = $2",
      ),
    ).toBe("comprobante_cargado_con_factura_t");
  });

  it("«Quitar»: solo gerente o administrador, sin borrar, una sola vez aunque sea a la vez; después las noches se facturan en B", async () => {
    const p = await preparar();
    const entrada = p.vinculo();
    valorDe(await vincular(p, entrada));
    const operador: ContextoOperativo = { ...p.e.operador, ahora: p.alFacturar.ahora };
    expect(error(await quitar(p, entrada.vinculoId, operador))).toBe("SIN_PERMISO");
    const dos = await Promise.all([quitar(p, entrada.vinculoId), quitar(p, entrada.vinculoId)]);
    expect(dos.map((r) => r.ok)).toEqual([true, true]);
    expect(valorDe(await quitar(p, entrada.vinculoId)).yaEstaba).toBe(true);
    expect(await vinculos(p)).toBe(1);
    expect(
      await m.contar("select count(*) as n from quita_de_factura_t where empresa_id = $1", [
        p.datos.empresa,
      ]),
    ).toBe(1);
    expect(await auditados("FACTURA_T_QUITADA", entrada.vinculoId)).toBe(1);
    expect(await cambiarComprobante(p, p.t, ANULAR)).not.toBe("comprobante_cargado_con_factura_t");
    valorDe(await facturarB(p, p.b()));
  });

  it("otra empresa no puede vincular mi T ni quitar mi vínculo", async () => {
    const p = await preparar();
    const otra = await preparar();
    expect(error(await vincular(otra, otra.vinculo({ comprobanteCargadoId: p.t })))).toBe(
      "COMPROBANTE_NO_ENCONTRADO",
    );
    const entrada = p.vinculo();
    valorDe(await vincular(p, entrada));
    expect(error(await quitar(otra, entrada.vinculoId))).toBe("VINCULO_NO_ENCONTRADO");
    expect(await vinculos(otra)).toBe(0);
  });

  it("si la auditoría falla no queda el vínculo", async () => {
    const p = await preparar();
    const rota: Transacciones<TxDeApp> = {
      ...transacciones(),
      ejecutar: (opciones, trabajo) =>
        transacciones().ejecutar(opciones, (tx) =>
          trabajo({
            ...tx,
            auditoria: { registrar: () => Promise.reject(new Error("auditoría caída")) },
          }),
        ),
    };
    await expect(
      vincularFacturaT({ transacciones: rota, reglas: m.reglas }, p.alFacturar, p.vinculo()),
    ).rejects.toThrow("auditoría caída");
    expect(await vinculos(p)).toBe(0);
  });

  it("la reversión frena con vínculos y, sin datos, baja y vuelve a subir", async () => {
    const reversion = await readFile(REVERSION, "utf8");
    const p = await preparar();
    valorDe(await vincular(p, p.vinculo()));
    await expect(m.dueno.query(reversion)).rejects.toMatchObject({ code: "55000" });
    await m.dueno.query("rollback");
    const aparte = await crearBaseAparte(base as NonNullable<typeof base>);
    const cliente = new pg.Client({ connectionString: aparte.base.dueno });
    await cliente.connect();
    try {
      await cliente.query(`begin; ${reversion} commit;`);
      await expect(cliente.query(reversion)).rejects.toMatchObject({ code: "55000" });
      await cliente.query(await readFile(MIGRACION, "utf8"));
      const hay = await cliente.query<{ t: string }>(
        "select to_regclass('public.noche_en_factura_t')::text as t",
      );
      expect(hay.rows[0]?.t).toBe("noche_en_factura_t");
    } finally {
      await cliente.end();
      await aparte.destruir();
    }
  });

  it("con comprobantes ya cargados (a mano, importados, pendientes y anulados), 0302 se aplica sin tocarlos; con una T a mano con reintegro la reversión frena", async () => {
    const reversion = await readFile(REVERSION, "utf8");
    const aparte = await crearBaseAparte(base as NonNullable<typeof base>);
    const cliente = new pg.Client({ connectionString: aparte.base.dueno });
    await cliente.connect();
    /** Una fila cargada sin disparadores ni claves foráneas; los controles de la tabla (los que 0302 vuelve a crear) sí se aplican. */
    const fila = async (cambios: Readonly<Record<string, string | number | null>>) => {
      const valores: Record<string, string | number | null> = {
        id: randomUUID(),
        empresa_id: randomUUID(),
        punto_de_venta_externo_id: randomUUID(),
        sucursal_id: randomUUID(),
        clase: "FACTURA",
        tipo: "FACTURA_B",
        numero: numeroUnico(),
        fecha_del_comprobante: "2026-12-20",
        neto_gravado: "1000.00",
        no_gravado: "0.00",
        exento: "0.00",
        iva: "210.00",
        total: "1210.00",
        a_cuenta: "true",
        estado: "REGISTRADO",
        fecha_negocio: "2026-12-20",
        registrado_por: randomUUID(),
        clave_idempotencia: `fila-${randomUUID()}`,
        huella: "a".repeat(64),
        ...cambios,
      };
      const columnas = Object.keys(valores);
      const marcas = columnas.map((_, i) => `$${i + 1}`).join(",");
      await cliente.query("set session_replication_role = replica");
      await cliente.query(
        `insert into comprobante_de_venta_cargado (${columnas.join(",")}) values (${marcas})`,
        Object.values(valores),
      );
      await cliente.query("set session_replication_role = origin");
    };
    const sinImportes = {
      neto_gravado: null,
      no_gravado: null,
      exento: null,
      iva: null,
      a_cuenta: "false",
    };
    const importada = () => ({
      origen: "ARCA",
      importacion_id: randomUUID(),
      fila_de_importacion: 1,
    });
    const deLaT = { tipo: "FACTURA_T", total: "1000.00", reintegro: "210.00" };
    const todas = async () =>
      (
        await cliente.query<{ t: string }>(
          "select string_agg(to_jsonb(c)::text, '|' order by c.id) as t from comprobante_de_venta_cargado c",
        )
      ).rows[0]?.t;
    try {
      await cliente.query(`begin; ${reversion} commit;`);
      await fila({});
      await fila({ ...sinImportes, estado: "PENDIENTE_DE_COMPLETAR" });
      await fila({
        estado: "ANULADO",
        anulado_por: randomUUID(),
        anulado_en: "2026-12-21T12:00:00Z",
        motivo_de_anulacion: "x",
      });
      await fila({ ...importada(), ...deLaT });
      await fila({
        ...importada(),
        ...sinImportes,
        clase: "TIQUE",
        tipo: "TIQUE",
        a_cuenta: "true",
      });
      const antes = await todas();
      await cliente.query(await readFile(MIGRACION, "utf8"));
      expect(await todas()).toBe(antes);
      // Sin T a mano con reintegro, baja y vuelve a subir con las mismas filas.
      await cliente.query(`begin; ${reversion} commit;`);
      await cliente.query(await readFile(MIGRACION, "utf8"));
      expect(await todas()).toBe(antes);
      await fila(deLaT);
      await expect(cliente.query(`begin; ${reversion} commit;`)).rejects.toThrow(
        "hay facturas T cargadas a mano",
      );
      await cliente.query("rollback");
    } finally {
      await cliente.end();
      await aparte.destruir();
    }
  });
});
