import { crearBaseAparte } from "./entorno";
import { CARPETA_DE_MIGRACIONES } from "./marcas-apoyo";
import { reaplicarMigraciones } from "./reaplicar-migraciones";
import pg from "pg";
import { join } from "node:path";
import { readFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import type { ContextoOperativo } from "../../src/contexto/contexto";
import { crearSalidasDelInformeDeGasto } from "../../src/composicion/salidas-del-informe-de-gasto";
import { gastoPorRubroSucursalYMesDentro } from "../../src/modulos/compras/casos-de-uso/lectura-del-gasto-por-rubro";
import { crearConsultasDeCompras } from "../../src/modulos/compras/publico";
import { nuevoId, valorDe } from "./clientes-apoyo";
import {
  montarCompras,
  type EscenarioDeCompras,
  type MontajeDeCompras,
} from "./compras-casos-apoyo";
import { codigoDe } from "./concurrencia-apoyo";
import { cuitUnico } from "./entorno";
import { numeroUnico } from "./unicos";

/**
 * Compras GS-4, «Gasto por rubro y sucursal» contra la base real y los casos de uso reales de Compras y de Caja: la paridad (cada gasto suma lo que cargó, sin cargar nada dos veces), la marca («Esa salida ya tiene factura»),
 * lo anulado y lo viejo («sin rubro»), los bordes (el mes por período o por fecha, la jornada de caja, los 12 meses y el tope de filas), la autorización y el aislamiento por empresa, y la carrera marcar contra anular: el
 * informe se lee en UN solo instante, así que una salida aparece en exactamente uno de los dos lugares.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 300_000 });

describe.skipIf(base === null)("compras: gasto por rubro, sucursal y mes (GS-4)", () => {
  let c: MontajeDeCompras;
  beforeAll(async () => {
    if (base === null) return;
    c = await montarCompras(base);
  });
  afterAll(async () => {
    if (base !== null) await c.cerrar();
  });

  const armar = async () => {
    const e: EscenarioDeCompras = await c.escenario();
    const proveedor = await c.proveedor(e.operador, { condicionIva: "RESPONSABLE_INSCRIPTO" });
    valorDe(await c.casos.agregarPuntoDeVenta(e.gerente, { parteId: proveedor, numero: 5 }));
    const rubro = valorDe(
      await c.casos.crearRubroDeGasto(e.gerente, { id: randomUUID(), nombre: "Limpieza" }),
    ).rubro.id;
    const otroRubro = valorDe(
      await c.casos.crearRubroDeGasto(e.gerente, { id: randomUUID(), nombre: "Alquileres" }),
    ).rubro.id;
    const { cajaId, sesionId } = await c.cajaAbierta(e, "100000.00");
    const medioDePagoId = (
      await c.filas<{ id: string }>(
        "select id from medio_de_pago where empresa_id = $1 and tipo = 'EFECTIVO'",
        [e.empresa],
      )
    )[0]?.id as string;
    const fecha = (
      await c.filas<{ f: string }>(
        "select fecha_negocio::text as f from sesion_caja where id = $1",
        [sesionId],
      )
    )[0]?.f as string;
    return {
      e,
      proveedor,
      rubro,
      otroRubro,
      cajaId,
      sesionId,
      medioDePagoId,
      fecha,
      mes: fecha.slice(0, 7),
      cuit: cuitUnico(),
    };
  };
  type M = Awaited<ReturnType<typeof armar>>;

  const salida = async (m: M, resto: Record<string, unknown> = {}) => {
    const r = valorDe(
      await c.cajaCasos.registrarSalidaDeDinero(m.e.gerente, {
        claveDeIdempotencia: nuevoId(),
        cajaId: m.cajaId,
        medioDePagoId: m.medioDePagoId,
        cuentaDeCobroId: null,
        categoria: "GASTO_MENOR",
        importe: { moneda: "ARS", monto: "500.00" },
        motivo: "Compra chica",
        tercero: { nombre: "Pérez" },
        rubroId: m.rubro,
        ...resto,
      }),
    );
    return { id: r.movimientoDeDineroId, movimientoId: r.movimientoId };
  };

  /** Un gasto «a pagar»: neto 10.000 + IVA 21 % (12.100,00), 100 % a la sucursal de la caja; `extra` pisa lo que haga falta. */
  const gasto = async (m: M, extra: Record<string, unknown> = {}): Promise<string> =>
    valorDe(
      await c.casos.registrarGasto(m.e.gerente, {
        clave: nuevoId(),
        proveedorId: m.proveedor,
        gasto: {
          tipo: "FACTURA_A",
          puntoDeVenta: 5,
          numero: numeroUnico(),
          fecha: m.fecha,
          vencimientoDePago: null,
          renglones: [{ rubroId: m.rubro, neto: "10000", alicuota: "21" }],
          percepciones: null,
          totalSegunFactura: "12100.00",
          cuitDelProveedor: m.cuit,
          imputaciones: [{ sucursalId: m.e.sucursal, porcentaje: "100" }],
          ...extra,
        },
      }),
    ).comprobanteId;

  const marcar = (m: M, salidaId: string, comprobanteId: string) =>
    c.casos.marcarSalidaConGasto(m.e.gerente, {
      clave: nuevoId(),
      salidaId,
      comprobanteId,
      motivo: "Ya llegó la factura",
    });

  const informe = async (
    m: M,
    quien: ContextoOperativo = m.e.gerente,
    desde = `${m.mes}-01`,
    hasta = `${m.mes}-28`,
  ) => c.consultas.gastoPorRubroSucursalYMes(quien, { desde, hasta });
  const leido = async (m: M, quien?: ContextoOperativo) => valorDe(await informe(m, quien));
  /** Las filas como `[rubro, sucursal, compras, caja, total]`, con las sucursales de cada rubro en el orden de su importe (el orden real es el de los ids, que son al azar). */
  const celdas = (i: Awaited<ReturnType<typeof leido>>) =>
    i.filas
      .map((f) => [f.rubro, f.sucursalId, f.compras, f.caja, f.total])
      .sort(
        (a, b) =>
          `${a[0]}`.localeCompare(`${b[0]}`) ||
          Number(a[2]) - Number(b[2]) ||
          Number(a[3]) - Number(b[3]),
      );

  it("LA PRUEBA DEL DUEÑO: tres gastos (uno 60/40), dos salidas y una marcada: cada rubro por sucursal, dos columnas y el total; la marcada no suma y figura aparte", async () => {
    const m = await armar();
    await gasto(m);
    await gasto(m, {
      renglones: [{ rubroId: m.otroRubro, neto: "1000", alicuota: "21" }],
      totalSegunFactura: "1210.00",
      imputaciones: [
        { sucursalId: m.e.sucursal, porcentaje: "60" },
        { sucursalId: m.e.otraSucursal, porcentaje: "40" },
      ],
    });
    const aMarcar = await gasto(m, {
      renglones: [{ rubroId: m.rubro, neto: "500", alicuota: "21" }],
      totalSegunFactura: "605.00",
      imputaciones: [{ sucursalId: m.e.otraSucursal, porcentaje: "100" }],
    });
    const suma = await salida(m);
    const marcada = await salida(m, {
      importe: { moneda: "ARS", monto: "605.00" },
      sucursalImputadaId: m.e.otraSucursal,
    });
    valorDe(await marcar(m, marcada.id, aMarcar));

    const i = await leido(m);
    expect(celdas(i)).toEqual([
      ["Alquileres", m.e.otraSucursal, "400.00", "0.00", "400.00"],
      ["Alquileres", m.e.sucursal, "600.00", "0.00", "600.00"],
      ["Limpieza", m.e.otraSucursal, "500.00", "0.00", "500.00"],
      ["Limpieza", m.e.sucursal, "10000.00", "500.00", "10500.00"],
    ]);
    expect(i.totales).toEqual({ compras: "11500.00", caja: "500.00", total: "12000.00" });
    expect(i.salidasConFactura.map((s) => [s.salidaId, s.importe, s.gastoId])).toEqual([
      [marcada.id, "605.00", aMarcar],
    ]);
    expect(i.salidasConFactura.map((s) => s.salidaId)).not.toContain(suma.id);
  });

  it("PARIDAD: una A con IVA computable cuenta su neto; con IVA no computable (empresa monotributista) cuenta neto + IVA; la suma del informe es Σ gastos + Σ salidas − marcadas", async () => {
    const m = await armar();
    await gasto(m);
    const g = await armar();
    c.fijarCondicionDeIva("MONOTRIBUTO");
    try {
      await gasto(g, { totalSegunFactura: "12100.00" });
    } finally {
      c.fijarCondicionDeIva("RESPONSABLE_INSCRIPTO");
    }
    expect((await leido(m)).totales.compras).toBe("10000.00");
    expect((await leido(g)).totales.compras).toBe("12100.00");
  });

  it("PARIDAD: tras ajustar la imputación el informe usa la vigente (60/40) y el total no cambia", async () => {
    const m = await armar();
    const id = await gasto(m, { imputaciones: [{ sucursalId: m.e.sucursal, porcentaje: "100" }] });
    expect(celdas(await leido(m))).toEqual([
      ["Limpieza", m.e.sucursal, "10000.00", "0.00", "10000.00"],
    ]);
    valorDe(
      await c.casos.ajustarImputacionDeGasto(m.e.gerente, {
        clave: nuevoId(),
        comprobanteId: id,
        ajuste: {
          imputaciones: [
            { sucursalId: m.e.sucursal, porcentaje: "60" },
            { sucursalId: m.e.otraSucursal, porcentaje: "40" },
          ],
          motivo: "El medidor es compartido",
          sobreAjuste: 0,
        },
      }),
    );
    const i = await leido(m);
    expect(celdas(i)).toEqual([
      ["Limpieza", m.e.otraSucursal, "4000.00", "0.00", "4000.00"],
      ["Limpieza", m.e.sucursal, "6000.00", "0.00", "6000.00"],
    ]);
    expect(i.totales.total).toBe("10000.00");
  });

  it("PARIDAD: el centavo va al mayor resto por concepto, como en el cargo (33,33 / 33,33 / 33,34 de 100,01)", async () => {
    const m = await armar();
    const tercera = (
      await c.dueno.query<{ id: string }>(
        "insert into sucursal (empresa_id, nombre) values ($1, 'Sur') returning id",
        [m.e.empresa],
      )
    ).rows[0]?.id as string;
    const id = await gasto(m, {
      renglones: [{ rubroId: m.rubro, neto: "100.01", alicuota: "21" }],
      totalSegunFactura: "121.02",
      imputaciones: [
        { sucursalId: m.e.sucursal, porcentaje: "33.33" },
        { sucursalId: m.e.otraSucursal, porcentaje: "33.33" },
        { sucursalId: tercera, porcentaje: "33.34" },
      ],
    });
    const i = await leido(m);
    // El informe cuenta el neto (100,01): el centavo va a la de mayor resto, que es la del 33,34 % (DEC-COM-218).
    expect(Object.fromEntries(i.filas.map((f) => [f.sucursalId, f.compras]))).toEqual({
      [m.e.sucursal]: "33.33",
      [m.e.otraSucursal]: "33.33",
      [tercera]: "33.35",
    });
    expect(i.totales.compras).toBe("100.01");

    const porSucursal = async () =>
      Object.fromEntries<string>(
        (await leido(m)).filas.map((f) => [String(f.sucursalId), f.compras]),
      );
    // Un gasto registrado antes de la regla nueva (marca 1) no se recalcula: el centavo sigue en la primera del orden fijo.
    await c.dueno.query("alter table comprobante_de_proveedor disable trigger user");
    try {
      await c.dueno.query(
        "update comprobante_de_proveedor set regla_de_reparto = 1 where id = $1",
        [id],
      );
    } finally {
      await c.dueno.query("alter table comprobante_de_proveedor enable trigger user");
    }
    const primera = [m.e.sucursal, m.e.otraSucursal, tercera].sort()[0] as string;
    const piso = { [m.e.sucursal]: 3333, [m.e.otraSucursal]: 3333, [tercera]: 3334 };
    expect(await porSucursal()).toEqual(
      Object.fromEntries(
        Object.entries(piso).map(([s, v]) => [s, ((v + (s === primera ? 1 : 0)) / 100).toFixed(2)]),
      ),
    );
    // Ajustarlo hoy es algo nuevo: el ajuste guarda la regla nueva y el informe reparte con la del ajuste, no con la del gasto.
    valorDe(
      await c.casos.ajustarImputacionDeGasto(m.e.gerente, {
        clave: nuevoId(),
        comprobanteId: id,
        ajuste: {
          imputaciones: [
            { sucursalId: m.e.sucursal, porcentaje: "33.34" },
            { sucursalId: m.e.otraSucursal, porcentaje: "33.33" },
            { sucursalId: tercera, porcentaje: "33.33" },
          ],
          motivo: "Cambió el medidor",
          sobreAjuste: 0,
        },
      }),
    );
    expect(
      await c.filas("select regla_de_reparto from ajuste_de_imputacion where comprobante_id = $1", [
        id,
      ]),
    ).toEqual([{ regla_de_reparto: 2 }]);
    expect(await porSucursal()).toEqual({
      [m.e.sucursal]: "33.35",
      [m.e.otraSucursal]: "33.33",
      [tercera]: "33.33",
    });
  });

  it("MARCA: la salida marcada con gasto vigente sale del total; si el gasto se anula vuelve; si se anula la marca vuelve", async () => {
    const m = await armar();
    const g = await gasto(m);
    const s = await salida(m, { importe: { moneda: "ARS", monto: "12100.00" } });
    const marca = valorDe(await marcar(m, s.id, g));
    let i = await leido(m);
    expect([i.totales.caja, i.salidasConFactura.map((x) => x.salidaId)]).toEqual(["0.00", [s.id]]);

    valorDe(
      await c.casos.anularGasto(m.e.gerente, { comprobanteId: g, motivo: "Cargado por error" }),
    );
    i = await leido(m);
    expect([i.totales, i.salidasConFactura]).toEqual([
      { compras: "0.00", caja: "12100.00", total: "12100.00" },
      [],
    ]);

    const g2 = await gasto(m);
    const s2 = await salida(m, { importe: { moneda: "ARS", monto: "12100.00" } });
    const marca2 = valorDe(await marcar(m, s2.id, g2));
    expect((await leido(m)).salidasConFactura.map((x) => x.salidaId)).toEqual([s2.id]);
    valorDe(
      await c.casos.anularMarcaDeSalida(m.e.gerente, {
        clave: nuevoId(),
        marcaId: marca2.marcaId,
        motivo: "Se marcó la equivocada",
      }),
    );
    i = await leido(m);
    expect([i.totales.caja, i.salidasConFactura]).toEqual(["24200.00", []]);
    expect(marca.marcaId).toBeDefined();
  });

  it("ANULADAS Y VIEJAS: la salida anulada y el gasto anulado no cuentan; una salida anterior a GS-CAJA es «sin rubro»", async () => {
    const m = await armar();
    const g = await gasto(m);
    const anulada = await salida(m);
    valorDe(
      await c.cajaCasos.anularMovimientoDeCaja(m.e.gerente, {
        claveDeIdempotencia: nuevoId(),
        movimientoId: anulada.movimientoId,
        motivo: "Se cargó mal",
      }),
    );
    valorDe(
      await c.casos.anularGasto(m.e.gerente, { comprobanteId: g, motivo: "Cargado por error" }),
    );
    const vieja = await salida(m, { importe: { moneda: "ARS", monto: "40.00" } });
    // Una salida de antes de GS-CAJA no tiene rubro ni sucursal imputada: se la deja así a mano (la base lo admite para lo viejo).
    await c.dueno.query("begin");
    try {
      await c.dueno.query("alter table movimiento_de_dinero disable trigger user");
      // La regla «con rubro» rige solo para lo nuevo: para dejar una salida como las de antes se quita en esta base de pruebas.
      await c.dueno.query(
        "alter table movimiento_de_dinero drop constraint movimiento_de_dinero_rubro_obligatorio_ck",
      );
      await c.dueno.query(
        "update movimiento_de_dinero set rubro_id = null, sucursal_imputada_id = null where id = $1",
        [vieja.id],
      );
      await c.dueno.query("alter table movimiento_de_dinero enable trigger user");
      await c.dueno.query("commit");
    } catch (error) {
      await c.dueno.query("rollback");
      throw error;
    }
    const i = await leido(m);
    expect(celdas(i)).toEqual([[null, m.e.sucursal, "0.00", "40.00", "40.00"]]);
  });

  it("BORDES: el mes sale del período (aunque la fecha sea de otro mes) y la jornada de caja cuenta en el mes de su fecha de negocio, último y primer día incluidos", async () => {
    const m = await armar();
    const mesAnterior = (
      await c.filas<{ p: string }>(
        "select to_char(date_trunc('month', $1::date) - interval '1 month', 'YYYY-MM-DD') as p",
        [m.fecha],
      )
    )[0]?.p as string;
    const deAntes = `${mesAnterior.slice(0, 7)}-15`;
    // Con período cuenta en el período (el mes de su IVA), aunque la fecha del papel sea del mes anterior; sin período, en el mes de su fecha.
    await gasto(m, { fecha: deAntes, periodo: m.mes });
    expect((await leido(m)).totales.compras).toBe("10000.00");
    expect(valorDe(await informe(m, m.e.gerente, mesAnterior, mesAnterior)).totales.compras).toBe(
      "0.00",
    );
    await gasto(m, { fecha: deAntes });
    expect((await leido(m)).totales.compras).toBe("10000.00");
    expect(valorDe(await informe(m, m.e.gerente, mesAnterior, mesAnterior)).totales.compras).toBe(
      "10000.00",
    );

    await salida(m);
    const ultimo = (
      await c.filas<{ d: string }>(
        "select (date_trunc('month', $1::date) + interval '1 month - 1 day')::date::text as d",
        [m.fecha],
      )
    )[0]?.d as string;
    const primero = `${m.mes}-01`;
    const mover = async (dia: string) => {
      await c.dueno.query("begin");
      await c.dueno.query("alter table sesion_caja disable trigger user");
      await c.dueno.query("update sesion_caja set fecha_negocio = $2::date where id = $1", [
        m.sesionId,
        dia,
      ]);
      await c.dueno.query("alter table sesion_caja enable trigger user");
      await c.dueno.query("commit");
    };
    await mover(ultimo);
    expect((await leido(m)).totales.caja).toBe("500.00");
    await mover(primero);
    expect((await leido(m)).totales.caja).toBe("500.00");
    const sigMes = (
      await c.filas<{ d: string }>(
        "select (date_trunc('month', $1::date) + interval '1 month')::date::text as d",
        [m.fecha],
      )
    )[0]?.d as string;
    await mover(sigMes);
    expect((await leido(m)).totales.caja).toBe("0.00");
  });

  it("BORDES: más de 12 meses o fechas inválidas ⇒ PERIODO_INVALIDO; por encima del tope de filas ⇒ error tipado, sin truncar", async () => {
    const m = await armar();
    expect(codigoDe(await informe(m, m.e.gerente, "2026-01-01", "2027-01-31"))).toBe(
      "PERIODO_INVALIDO",
    );
    expect(codigoDe(await informe(m, m.e.gerente, "2026-10-31", "2026-10-01"))).toBe(
      "PERIODO_INVALIDO",
    );
    expect(codigoDe(await informe(m, m.e.gerente, "2026-13-01", "2026-12-01"))).toBe(
      "PERIODO_INVALIDO",
    );
    expect((await informe(m, m.e.gerente, "2026-01-01", "2026-12-31")).ok).toBe(true);
    await gasto(m);
    await gasto(m);
    await salida(m);
    const conTope = (tope: number) =>
      c.dependencias.transacciones.ejecutar(
        { contexto: m.e.gerente, aislamiento: "serializable", soloLectura: true },
        (tx) =>
          gastoPorRubroSucursalYMesDentro(
            tx,
            m.e.gerente,
            crearSalidasDelInformeDeGasto(),
            { desde: `${m.mes}-01`, hasta: `${m.mes}-28` },
            tope,
          ),
      );
    expect(codigoDe(await conTope(2))).toBe("INFORME_DEMASIADO_GRANDE");
    expect(codigoDe(await conTope(1))).toBe("INFORME_DEMASIADO_GRANDE");
    expect(valorDe(await conTope(3)).filas).toHaveLength(1);
  });

  it("AUTORIZACIÓN: el operador no tiene entrada; el Excel pide además compras.exportar; otra empresa no aparece", async () => {
    const m = await armar();
    await gasto(m);
    expect(codigoDe(await informe(m, m.e.operador))).toBe("SIN_PERMISO");
    expect(
      codigoDe(
        await c.consultas.exportarGastoPorRubroSucursalYMes(m.e.operador, {
          desde: `${m.mes}-01`,
          hasta: `${m.mes}-28`,
        }),
      ),
    ).toBe("SIN_PERMISO");
    expect(
      (
        await c.consultas.exportarGastoPorRubroSucursalYMes(m.e.gerente, {
          desde: `${m.mes}-01`,
          hasta: `${m.mes}-28`,
        })
      ).ok,
    ).toBe(true);
    const otra = await armar();
    expect((await leido(otra)).filas).toEqual([]);
  });

  it("ALCANCE: un gerente de una sola sucursal ve solo su parte de un gasto 60/40 y ni «sin sucursal» ni las salidas de otra sucursal", async () => {
    const m = await armar();
    await gasto(m, {
      imputaciones: [
        { sucursalId: m.e.sucursal, porcentaje: "60" },
        { sucursalId: m.e.otraSucursal, porcentaje: "30" },
        { sucursalId: null, porcentaje: "10" },
      ],
    });
    await salida(m, { sucursalImputadaId: m.e.otraSucursal });
    c.alcances.set(m.e.gerente.personaId as string, [m.e.sucursal]);
    try {
      const i = await leido(m);
      expect(celdas(i)).toEqual([["Limpieza", m.e.sucursal, "6000.00", "0.00", "6000.00"]]);
      expect(i.totales.caja).toBe("0.00");
      c.alcances.set(m.e.gerente.personaId as string, []);
      expect((await leido(m)).filas).toEqual([]);
    } finally {
      c.alcances.delete(m.e.gerente.personaId as string);
    }
    expect(celdas(await leido(m)).length).toBe(3);
  });

  it("IDEMPOTENCIA: leer dos veces da lo mismo y no escribe nada", async () => {
    const m = await armar();
    const g = await gasto(m);
    const s = await salida(m, { importe: { moneda: "ARS", monto: "12100.00" } });
    valorDe(await marcar(m, s.id, g));
    const tablas = async () => [
      await c.contar("select count(*) as n from comprobante_de_proveedor where empresa_id = $1", [
        m.e.empresa,
      ]),
      await c.contar("select count(*) as n from movimiento_de_dinero where empresa_id = $1", [
        m.e.empresa,
      ]),
      await c.contar("select count(*) as n from salida_de_dinero_con_gasto where empresa_id = $1", [
        m.e.empresa,
      ]),
      (await c.auditoria(m.e.empresa, "SALIDA_MARCADA_CON_GASTO")).length,
    ];
    const antes = await tablas();
    const a = await leido(m);
    const b = await leido(m);
    expect(b).toEqual(a);
    expect(await tablas()).toEqual(antes);
  });

  it("CARRERA: una marca (o su anulación) que entra entre la lectura de Caja y la de las marcas no parte la salida: aparece en exactamente uno de los dos lugares", async () => {
    const m = await armar();
    const g = await gasto(m);
    const s = await salida(m, { importe: { moneda: "ARS", monto: "12100.00" } });
    const real = crearSalidasDelInformeDeGasto();
    const conCarrera = (alTerminarDeLeerCaja: () => Promise<unknown>) =>
      crearConsultasDeCompras(
        {
          transacciones: c.dependencias.transacciones,
          reglas: c.reglas,
          libroDeProveedores: c.dependencias.libroDeProveedores,
          salidasDeCaja: c.dependencias.salidasDeCaja,
        },
        {
          async delPeriodo(tx, contexto, entrada) {
            const leidas = await real.delPeriodo(tx, contexto, entrada);
            await alTerminarDeLeerCaja();
            return leidas;
          },
        },
      );
    const pedido = { desde: `${m.mes}-01`, hasta: `${m.mes}-28` };
    const lugares = (i: Awaited<ReturnType<typeof leido>>) => ({
      suma: i.totales.caja === "12100.00",
      aparte: i.salidasConFactura.some((x) => x.salidaId === s.id),
    });

    // Se marca mientras se lee: la lectura en curso sigue viendo el instante en que empezó (sin marca) y la siguiente ve la marca; nunca las dos cosas.
    const durante = valorDe(
      await conCarrera(async () => valorDe(await marcar(m, s.id, g))).gastoPorRubroSucursalYMes(
        m.e.gerente,
        pedido,
      ),
    );
    expect(lugares(durante)).toEqual({ suma: true, aparte: false });
    expect(lugares(await leido(m))).toEqual({ suma: false, aparte: true });

    // Se anula el gasto mientras se lee: la lectura en curso ve el gasto vivo (la salida va aparte y el gasto suma); la siguiente ve la salida de vuelta y el gasto fuera.
    const anulando = valorDe(
      await conCarrera(async () =>
        valorDe(
          await c.casos.anularGasto(m.e.gerente, { comprobanteId: g, motivo: "Cargado por error" }),
        ),
      ).gastoPorRubroSucursalYMes(m.e.gerente, pedido),
    );
    expect(lugares(anulando)).toEqual({ suma: false, aparte: true });
    expect(anulando.totales.compras).toBe("10000.00");
    const despues = await leido(m);
    expect(lugares(despues)).toEqual({ suma: true, aparte: false });
    expect(despues.totales.compras).toBe("0.00");
  });

  // Dólares y período del gasto (0334, DEC-COM-274 y 280).
  it("el período del gasto mueve el gasto en el informe y no el del IVA; la factura en dólares queda anotada con su cotización y repetir no duplica", async () => {
    const m = await armar();
    const anterior = `${String(Number(m.fecha.slice(0, 4)) - 1)}-05`;
    const clave = nuevoId();
    const numero = numeroUnico();
    const pedido = {
      clave,
      proveedorId: m.proveedor,
      gasto: {
        tipo: "FACTURA_A",
        puntoDeVenta: 5,
        numero,
        fecha: m.fecha,
        vencimientoDePago: null,
        renglones: [{ rubroId: m.rubro, neto: "10000", alicuota: "21" }],
        percepciones: null,
        totalSegunFactura: "12100.00",
        cuitDelProveedor: m.cuit,
        imputaciones: [{ sucursalId: m.e.sucursal, porcentaje: "100" }],
        periodoDelGasto: anterior,
        enDolares: { totalOriginal: "10.00", cotizacion: "1210" },
      },
    };
    const id = valorDe(await c.casos.registrarGasto(m.e.gerente, pedido)).comprobanteId;
    expect(valorDe(await c.casos.registrarGasto(m.e.gerente, pedido)).comprobanteId).toBe(id);
    expect(
      await c.filas(
        "select moneda, moneda_original, total_original::text as original, cotizacion::text as cotizacion, periodo_del_gasto::text as gasto, to_char(periodo, 'YYYY-MM') as iva from comprobante_de_proveedor where id = $1",
        [id],
      ),
    ).toEqual([
      {
        moneda: "ARS",
        moneda_original: "USD",
        original: "10.00",
        cotizacion: "1210.000000",
        gasto: `${anterior}-01`,
        iva: m.mes,
      },
    ]);
    expect(celdas(await leido(m))).toEqual([]);
    const delAnterior = valorDe(await informe(m, m.e.gerente, `${anterior}-01`, `${anterior}-28`));
    expect(celdas(delAnterior)).toHaveLength(1);
    // El detalle del gasto muestra la anotación y el período del gasto.
    expect(
      valorDe(await c.consultas.fichaDeGasto(m.e.gerente, { comprobanteId: id })),
    ).toMatchObject({
      enDolares: { totalOriginal: "10.00", cotizacion: "1210.000000" },
      periodoDelGasto: `${anterior}-01`,
    });
  });

  it("factura en dólares: la deuda y el comprobante salen del total en PESOS (la cotización de 6 decimales solo informa), y dos cargas a la vez de la misma factura dejan una", async () => {
    const m = await armar();
    const numero = numeroUnico();
    const cargar = () =>
      c.casos.registrarGasto(m.e.gerente, {
        clave: nuevoId(),
        proveedorId: m.proveedor,
        gasto: {
          tipo: "FACTURA_A",
          puntoDeVenta: 5,
          numero,
          fecha: m.fecha,
          vencimientoDePago: null,
          renglones: [{ rubroId: m.rubro, neto: "10000", alicuota: "21" }],
          percepciones: null,
          totalSegunFactura: "12100.00",
          cuitDelProveedor: m.cuit,
          imputaciones: [{ sucursalId: m.e.sucursal, porcentaje: "100" }],
          // 9,99 × 1211,234567 = 12100,233...: no es el total en pesos, y no tiene que importar.
          enDolares: { totalOriginal: "9.99", cotizacion: "1211.234567" },
        },
      });
    c.armarBarrera(2);
    let rs;
    try {
      rs = await Promise.all([cargar(), cargar()]);
    } finally {
      c.soltarBarrera();
    }
    expect(rs.filter((r) => r.ok)).toHaveLength(1);
    const comprobantes = await c.filas<Record<string, string>>(
      "select id, total_segun_factura::text as pesos, total_calculado::text as calculado, total_original::text as original, cotizacion::text as cotizacion from comprobante_de_proveedor where empresa_id = $1 and numero = $2",
      [m.e.empresa, numero],
    );
    expect(comprobantes).toEqual([
      {
        id: expect.any(String) as string,
        pesos: "12100.00",
        calculado: "12100.00",
        original: "9.99",
        cotizacion: "1211.234567",
      },
    ]);
    expect(
      await c.filas(
        "select importe::text as importe from asiento_de_saldo where empresa_id = $1 and clase = 'CARGO_DE_FACTURA_DE_COMPRA'",
        [m.e.empresa],
      ),
    ).toEqual([{ importe: "12100.00" }]);
  });

  it("la reversión de 0334 FRENA con datos guardados; en una base limpia deshace, se puede repetir y vuelve a aplicarse", async () => {
    const sql = await readFile(
      join(CARPETA_DE_MIGRACIONES, "reversiones/0334_revertir_dolares_y_periodo_del_gasto.sql"),
      "utf8",
    );
    const consulta =
      "select (select count(*)::int from information_schema.columns where table_name = 'comprobante_de_proveedor' and column_name in ('moneda_original', 'total_original', 'cotizacion', 'periodo_del_gasto')) as n";
    const conDatos = new pg.Client({ connectionString: c.propia.base.dueno });
    await conDatos.connect();
    try {
      await conDatos.query("begin");
      await expect(conDatos.query(sql)).rejects.toMatchObject({ code: "55000" });
      await conDatos.query("rollback");
    } finally {
      await conDatos.end();
    }
    const aparte = await crearBaseAparte(base as NonNullable<typeof base>);
    try {
      const limpio = new pg.Client({ connectionString: aparte.base.dueno });
      await limpio.connect();
      try {
        await limpio.query(sql);
        await limpio.query(sql);
        expect((await limpio.query(consulta)).rows[0]).toEqual({ n: 0 });
      } finally {
        await limpio.end();
      }
      await reaplicarMigraciones(aparte.base.dueno, CARPETA_DE_MIGRACIONES);
      const vuelta = new pg.Client({ connectionString: aparte.base.dueno });
      await vuelta.connect();
      try {
        expect((await vuelta.query(consulta)).rows[0]).toEqual({ n: 4 });
      } finally {
        await vuelta.end();
      }
    } finally {
      await aparte.destruir();
    }
  });
});
