import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import type { ContextoOperativo } from "../../src/contexto/contexto";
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
 * Compras GS-2, «Registrar un gasto a pagar»: con la base real, los casos de uso reales y el libro real. Lo que se prueba pasa por el rol de la aplicación y por `registrarGasto` y las consultas; el SQL del dueño solo
 * arma el escenario y mira lo que quedó. Cada regla de fondo tiene su prueba: idempotencia (misma clave, también a la vez; el mismo comprobante con otra clave), concurrencia (el mismo comprobante con claves distintas;
 * registrar contra un rubro que otra sesión desactiva), atomicidad (si el libro falla no queda nada), aislamiento entre empresas, autorización, alcance de sucursales (falla cerrado), validación y el reparto al centavo.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 300_000 });

describe.skipIf(base === null)("compras: registrar un gasto «a pagar»", () => {
  let c: MontajeDeCompras;
  beforeAll(async () => {
    if (base === null) return;
    c = await montarCompras(base);
  });
  afterAll(async () => {
    if (base !== null) await c.cerrar();
  });

  /** Una empresa con un proveedor (con su punto de venta), un rubro activo «Electricidad» y las dos sucursales (Casa central y Norte). */
  const armar = async () => {
    const e: EscenarioDeCompras = await c.escenario();
    const proveedor = await c.proveedor(e.operador, { condicionIva: "RESPONSABLE_INSCRIPTO" });
    valorDe(await c.casos.agregarPuntoDeVenta(e.gerente, { parteId: proveedor, numero: 5 }));
    const rubro = valorDe(
      await c.casos.crearRubroDeGasto(e.gerente, { id: randomUUID(), nombre: "Electricidad" }),
    ).rubro.id;
    return { e, proveedor, rubro, cuit: cuitUnico() };
  };
  type M = Awaited<ReturnType<typeof armar>>;

  /** El pedido de la prueba del dueño: neto 10.000 + IVA 21 % = 12.100, 60 % Casa central y 40 % Norte. */
  const pedido = (m: M, clave = nuevoId(), extra: Record<string, unknown> = {}) => ({
    clave,
    proveedorId: m.proveedor,
    gasto: {
      tipo: "FACTURA_A",
      puntoDeVenta: 5,
      numero: numeroUnico(),
      fecha: "2026-10-15",
      vencimientoDePago: "2026-11-15",
      renglones: [{ rubroId: m.rubro, neto: "10000", alicuota: "21" }],
      percepciones: null as unknown,
      totalSegunFactura: "12100.00",
      cuitDelProveedor: m.cuit,
      imputaciones: [
        { sucursalId: m.e.sucursal, porcentaje: "60" },
        { sucursalId: m.e.otraSucursal, porcentaje: "40" },
      ],
      ...extra,
    },
  });
  const registrar = (m: M, p = pedido(m), quien: ContextoOperativo = m.e.gerente) =>
    c.casos.registrarGasto(quien, p);

  const cuenta = (m: M, sql: string) => c.contar(`select count(*) as n from ${sql}`, [m.e.empresa]);
  const gastos = (m: M) =>
    cuenta(m, "comprobante_de_proveedor where empresa_id = $1 and naturaleza = 'GASTO'");
  const renglones = (m: M) =>
    cuenta(m, "linea_de_comprobante where empresa_id = $1 and concepto_id is not null");
  const imputaciones = (m: M) => cuenta(m, "imputacion_de_comprobante where empresa_id = $1");
  const auditorias = async (m: M) => (await c.auditoria(m.e.empresa, "GASTO_REGISTRADO")).length;
  const cargos = (m: M) =>
    cuenta(m, "asiento_de_saldo where empresa_id = $1 and clase = 'CARGO_DE_FACTURA_DE_COMPRA'");
  const nada = async (m: M) => {
    expect([
      await gastos(m),
      await renglones(m),
      await imputaciones(m),
      await auditorias(m),
      await cargos(m),
    ]).toEqual([0, 0, 0, 0, 0]);
  };
  const distribucion = (comprobanteId: string) =>
    c.filas<{ sucursal_id: string | null; importe: string }>(
      `select d.sucursal_id, d.importe::text as importe from distribucion_de_asiento d
       join asiento_de_saldo a on a.id = d.asiento_id and a.empresa_id = d.empresa_id
       where a.origen_id = $1 and a.anula_a is null order by d.importe desc, d.sucursal_id nulls last`,
      [comprobanteId],
    );

  it("la prueba del dueño: neto 10.000 + IVA 21 % = 12.100, rubro «Electricidad», 60 % Casa central y 40 % Norte: queda a pagar con UN cargo de 12.100 y 7.260 / 4.840 por sucursal", async () => {
    const m = await armar();
    const r = valorDe(await registrar(m));
    expect(r.yaExistia).toBe(false);
    expect(r.avisos).toEqual([]);
    const [comprobante] = await c.filas<Record<string, unknown>>(
      `select naturaleza, nivel, clase, tipo, periodo::text as periodo, total_segun_factura::text as total, iva::text as iva, neto_gravado::text as neto,
              proveedor_cuit, estado, registrado_por from comprobante_de_proveedor where id = $1`,
      [r.comprobanteId],
    );
    expect(comprobante).toMatchObject({
      naturaleza: "GASTO",
      nivel: "GASTO",
      clase: "FACTURA",
      tipo: "FACTURA_A",
      periodo: "2026-10-01",
      total: "12100.00",
      iva: "2100.00",
      neto: "10000.00",
      proveedor_cuit: m.cuit,
      estado: "REGISTRADO",
      registrado_por: m.e.personaDelGerente,
    });
    expect(
      await c.filas(
        "select numero, descripcion, unidad, cantidad_facturada::text as cantidad, precio_neto::text as precio, alicuota, producto_id, recepcion_id, concepto_id from linea_de_comprobante where comprobante_id = $1",
        [r.comprobanteId],
      ),
    ).toEqual([
      {
        numero: 1,
        descripcion: "Electricidad",
        unidad: "UNIDAD",
        cantidad: "1.0000",
        precio: "10000.000000",
        alicuota: "21",
        producto_id: null,
        recepcion_id: null,
        concepto_id: m.rubro,
      },
    ]);
    expect(
      await c.filas(
        "select sucursal_id, porcentaje::text as porcentaje from imputacion_de_comprobante where comprobante_id = $1 order by numero",
        [r.comprobanteId],
      ),
    ).toEqual(
      [
        { sucursal_id: m.e.sucursal, porcentaje: "60.00" },
        { sucursal_id: m.e.otraSucursal, porcentaje: "40.00" },
      ].sort((a, b) => String(a.sucursal_id).localeCompare(String(b.sucursal_id))),
    );
    // UN solo cargo de 12.100 a nombre del proveedor, con su vencimiento, y la distribución por sucursal.
    const asientos = await c.filas<Record<string, unknown>>(
      "select parte_id, sentido, clase, importe::text as importe, vence_el::text as vence from asiento_de_saldo where origen_id = $1 and anula_a is null",
      [r.comprobanteId],
    );
    expect(asientos).toEqual([
      {
        parte_id: m.proveedor,
        sentido: "A_PAGAR",
        clase: "CARGO_DE_FACTURA_DE_COMPRA",
        importe: "12100.00",
        vence: "2026-11-15",
      },
    ]);
    const porSucursal = Object.fromEntries(
      (await distribucion(r.comprobanteId)).map(
        (d) => [d.sucursal_id ?? "sin", d.importe] as const,
      ),
    );
    expect(porSucursal).toEqual({ [m.e.sucursal]: "7260.00", [m.e.otraSucursal]: "4840.00" });
    // La auditoría: quién y qué, en la misma transacción.
    const [auditoria] = await c.auditoria(m.e.empresa, "GASTO_REGISTRADO");
    expect(auditoria).toMatchObject({
      actor_persona_id: m.e.personaDelGerente,
      entidad: "comprobante_de_proveedor",
      entidad_id: r.comprobanteId,
      despues: { proveedorId: m.proveedor, totalSegunFactura: "12100.00", renglones: 1 },
    });
  });

  it("el administrador también registra; el período por defecto es el mes de la fecha y uno pedido manda; una B no discrimina IVA", async () => {
    const m = await armar();
    const a = valorDe(
      await registrar(
        m,
        pedido(m, nuevoId(), { fecha: "2026-08-20", periodo: "2026-09" }),
        m.e.administrador,
      ),
    );
    const b = valorDe(
      await registrar(
        m,
        pedido(m, nuevoId(), {
          tipo: "FACTURA_B",
          renglones: [{ rubroId: m.rubro, neto: "500", alicuota: null }],
          totalSegunFactura: "500.00",
          imputaciones: [{ sucursalId: null, porcentaje: "100" }],
        }),
      ),
    );
    expect(
      (
        await c.filas<{ periodo: string }>(
          "select periodo::text as periodo from comprobante_de_proveedor where id = any($1) order by registrado_en",
          [[a.comprobanteId, b.comprobanteId]],
        )
      ).map((f) => f.periodo),
    ).toEqual(["2026-09-01", "2026-10-01"]);
    expect(await distribucion(b.comprobanteId)).toEqual([{ sucursal_id: null, importe: "500.00" }]);
  });

  it("el reparto es al centavo: neto 100,01 con 33,33 / 33,33 / 33,34 % y percepción 3,00: el centavo va al mayor resto (DEC-COM-218) y el cargo suma el total", async () => {
    const m = await armar();
    const tercera = (
      await c.dueno.query<{ id: string }>(
        "insert into sucursal (empresa_id, nombre) values ($1, 'Sur') returning id",
        [m.e.empresa],
      )
    ).rows[0]?.id as string;
    const filas = [
      { sucursalId: m.e.sucursal, porcentaje: "33.33" },
      { sucursalId: m.e.otraSucursal, porcentaje: "33.33" },
      { sucursalId: tercera, porcentaje: "33.34" },
    ];
    const r = valorDe(
      await registrar(
        m,
        pedido(m, nuevoId(), {
          renglones: [{ rubroId: m.rubro, neto: "100.01", alicuota: "21" }],
          percepciones: [{ tipo: "PERCEPCION_IVA", importe: "3.00" }],
          totalSegunFactura: "124.01",
          imputaciones: filas,
        }),
      ),
    );
    const porSucursal = async () =>
      Object.fromEntries<string>(
        (await distribucion(r.comprobanteId)).map(
          (f) => [String(f.sucursal_id), f.importe] as const,
        ),
      );
    expect(await porSucursal()).toEqual({
      [m.e.sucursal]: "41.33",
      [m.e.otraSucursal]: "41.33",
      [tercera]: "41.35",
    });

    // La marca queda guardada con el gasto, y la ficha reparte con ella.
    const marca = () =>
      c.filas<{ regla_de_reparto: number }>(
        "select regla_de_reparto from comprobante_de_proveedor where id = $1",
        [r.comprobanteId],
      );
    const ficha = async () => {
      const f = valorDe(
        await c.consultas.fichaDeGasto(m.e.gerente, {
          comprobanteId: r.comprobanteId,
          conImportes: true,
        }),
      );
      return Object.fromEntries<string | null>(
        f?.imputaciones.map((i) => [String(i.sucursalId), i.importe]) ?? [],
      );
    };
    expect(await marca()).toEqual([{ regla_de_reparto: 2 }]);
    expect(await ficha()).toEqual(await porSucursal());

    // Un gasto registrado antes de la regla nueva (marca 1) se sigue mostrando como se calculó: todo el sobrante al primero del orden fijo.
    await c.dueno.query("alter table comprobante_de_proveedor disable trigger user");
    try {
      await c.dueno.query(
        "update comprobante_de_proveedor set regla_de_reparto = 1 where id = $1",
        [r.comprobanteId],
      );
    } finally {
      await c.dueno.query("alter table comprobante_de_proveedor enable trigger user");
    }
    const primera = [m.e.sucursal, m.e.otraSucursal, tercera].sort()[0] as string;
    // Con la anterior cada sucursal queda en su piso (41,31 / 41,31 / 41,34) y los 5 centavos que sobran entre neto, IVA y percepción van a la primera.
    const piso = [
      [m.e.sucursal, 4131],
      [m.e.otraSucursal, 4131],
      [tercera, 4134],
    ] as const;
    expect(await ficha()).toEqual(
      Object.fromEntries(
        piso.map(([id, centavos]) => [
          id,
          ((centavos + (id === primera ? 5 : 0)) / 100).toFixed(2),
        ]),
      ),
    );
  });

  it("PERCEP-1: tres percepciones de tipos distintos mandadas en orden invertido se guardan siempre en el orden fijo por tipo, el reparto es el mismo y reenviarlas en otro orden con la misma clave no duplica nada", async () => {
    const m = await armar();
    const ordenFijo = [
      { tipo: "PERCEPCION_IVA", importe: "21.00" },
      { tipo: "PERCEPCION_INGRESOS_BRUTOS", importe: "30.00" },
      { tipo: "OTRO_TRIBUTO", importe: "7.00", descripcion: "Tasa vial" },
    ];
    const invertido = [...ordenFijo].reverse();
    const clave = nuevoId();
    const base = pedido(m, clave, {
      renglones: [{ rubroId: m.rubro, neto: "1000", alicuota: "21" }],
      totalSegunFactura: "1268.00",
    });
    const con = (percepciones: unknown) => ({
      ...base,
      gasto: { ...base.gasto, percepciones },
    });
    const r = valorDe(await registrar(m, con(invertido)));
    expect(r.yaExistia).toBe(false);
    expect(
      await c.filas<{ numero: number; tipo: string; importe: string; descripcion: string | null }>(
        "select numero, tipo, importe::text as importe, descripcion from tributo_de_comprobante where comprobante_id = $1 order by numero",
        [r.comprobanteId],
      ),
    ).toEqual([
      { numero: 1, tipo: "PERCEPCION_IVA", importe: "21.00", descripcion: null },
      { numero: 2, tipo: "PERCEPCION_INGRESOS_BRUTOS", importe: "30.00", descripcion: null },
      { numero: 3, tipo: "OTRO_TRIBUTO", importe: "7.00", descripcion: "Tasa vial" },
    ]);
    expect(await distribucion(r.comprobanteId)).toEqual([
      { sucursal_id: m.e.sucursal, importe: "760.80" },
      { sucursal_id: m.e.otraSucursal, importe: "507.20" },
    ]);
    // El mismo pedido con las percepciones en el otro orden es el mismo pedido: no duplica nada.
    expect(await registrar(m, con(ordenFijo))).toEqual({
      ok: true,
      valor: { comprobanteId: r.comprobanteId, yaExistia: true, avisos: [] },
    });
    expect([
      await gastos(m),
      await renglones(m),
      await imputaciones(m),
      await auditorias(m),
      await cargos(m),
    ]).toEqual([1, 1, 2, 1, 1]);
  });

  it("PERCEP-1: dos percepciones del mismo tipo, una sin descripción en «otro tributo» o una negativa se rechazan sin dejar nada", async () => {
    const m = await armar();
    for (const percepciones of [
      [
        { tipo: "PERCEPCION_IVA", importe: "1.00" },
        { tipo: "PERCEPCION_IVA", importe: "2.00" },
      ],
      [{ tipo: "OTRO_TRIBUTO", importe: "1.00" }],
      [{ tipo: "PERCEPCION_MUNICIPAL", importe: "-1.00" }],
    ]) {
      const base = pedido(m);
      const r = await registrar(m, { ...base, gasto: { ...base.gasto, percepciones } });
      expect(r.ok, JSON.stringify(percepciones)).toBe(false);
    }
    await nada(m);
  });

  it("I1: el mismo gasto dos veces (misma clave) deja un solo comprobante, un solo cargo y una sola auditoría y devuelve yaExistia; con otro contenido, CLAVE_REUTILIZADA; el mismo comprobante con otra clave, COMPROBANTE_YA_REGISTRADO", async () => {
    const m = await armar();
    const p = pedido(m);
    const primero = valorDe(await registrar(m, p));
    const repetido = await registrar(m, p);
    expect(repetido).toEqual({
      ok: true,
      valor: { comprobanteId: primero.comprobanteId, yaExistia: true, avisos: [] },
    });
    expect([
      await gastos(m),
      await renglones(m),
      await imputaciones(m),
      await auditorias(m),
      await cargos(m),
    ]).toEqual([1, 1, 2, 1, 1]);
    // misma clave, otro contenido
    const otro = await registrar(m, {
      ...p,
      gasto: {
        ...p.gasto,
        renglones: [{ rubroId: m.rubro, neto: "9999", alicuota: "21" }],
        totalSegunFactura: "12099.79",
      },
    });
    expect(otro).toEqual({ ok: false, error: "CLAVE_REUTILIZADA" });
    // otra clave, el mismo comprobante del mismo proveedor: gana el primero
    const duplicado = await registrar(m, { ...p, clave: nuevoId() });
    expect(duplicado).toEqual({
      ok: false,
      error: { error: "COMPROBANTE_YA_REGISTRADO", comprobanteId: primero.comprobanteId },
    });
    expect([await gastos(m), await auditorias(m), await cargos(m)]).toEqual([1, 1, 1]);
  });

  it("CONCURRENCIA e idempotencia: dos envíos a la vez con la MISMA clave dejan un gasto, un cargo y una auditoría (las dos respuestas son ok y una dice yaExistia)", async () => {
    const m = await armar();
    const p = pedido(m);
    c.armarBarrera(2);
    try {
      const rs = await Promise.all([registrar(m, p), registrar(m, p, m.e.administrador)]);
      expect(rs.every((r) => r.ok)).toBe(true);
      expect(rs.filter((r) => r.ok && r.valor.yaExistia)).toHaveLength(1);
      expect(new Set(rs.map((r) => valorDe(r).comprobanteId)).size).toBe(1);
    } finally {
      c.soltarBarrera();
    }
    expect([
      await gastos(m),
      await renglones(m),
      await imputaciones(m),
      await auditorias(m),
      await cargos(m),
    ]).toEqual([1, 1, 2, 1, 1]);
  });

  it("por porcentaje: el servidor calcula los netos al centavo; dos envíos a la vez con la misma clave dejan UN gasto; 99 % no guarda nada", async () => {
    const m = await armar();
    const gas = valorDe(
      await c.casos.crearRubroDeGasto(m.e.gerente, { id: randomUUID(), nombre: "Gas" }),
    ).rubro.id;
    const porPorcentaje = (a: string, b: string) =>
      pedido(m, nuevoId(), {
        netoARepartir: "100.01",
        renglones: [
          { rubroId: m.rubro, porcentaje: a, alicuota: "21" },
          { rubroId: gas, porcentaje: b, alicuota: "21" },
        ],
        totalSegunFactura: "121.01",
      });
    expect(codigoDe(await registrar(m, porPorcentaje("60", "39")))).toBe(
      "REPARTO_EN_RUBROS_INVALIDO",
    );
    expect(codigoDe(await registrar(m, porPorcentaje("100", "0")))).toBe("RUBRO_SIN_IMPORTE");
    await nada(m);
    const p = porPorcentaje("66.67", "33.33");
    c.armarBarrera(2);
    try {
      const rs = await Promise.all([registrar(m, p), registrar(m, p, m.e.administrador)]);
      expect(rs.filter((r) => r.ok && r.valor.yaExistia)).toHaveLength(1);
      expect(new Set(rs.map((r) => valorDe(r).comprobanteId)).size).toBe(1);
    } finally {
      c.soltarBarrera();
    }
    expect(
      await c.filas(
        "select concepto_id, neto_de_linea::text as neto from linea_de_comprobante where empresa_id = $1 and concepto_id is not null order by numero",
        [m.e.empresa],
      ),
    ).toEqual([
      { concepto_id: m.rubro, neto: "66.68" },
      { concepto_id: gas, neto: "33.33" },
    ]);
    expect([await gastos(m), await auditorias(m), await cargos(m)]).toEqual([1, 1, 1]);
    expect(codigoDe(await registrar(m, porPorcentaje("50", "50"), m.e.operador))).toBe(
      "SIN_PERMISO",
    );
  });

  it("CONCURRENCIA: el MISMO comprobante con claves distintas a la vez: uno gana y el otro recibe COMPROBANTE_YA_REGISTRADO con el id del ganador; queda un solo gasto", async () => {
    const m = await armar();
    const base = pedido(m);
    c.armarBarrera(2);
    try {
      const rs = await Promise.all([
        registrar(m, { ...base, clave: nuevoId() }),
        registrar(m, { ...base, clave: nuevoId() }, m.e.administrador),
      ]);
      const ganadora = rs.filter((r) => r.ok);
      const perdedora = rs.filter((r) => !r.ok);
      expect(ganadora).toHaveLength(1);
      expect(perdedora).toHaveLength(1);
      const error = perdedora[0]?.ok === false ? perdedora[0].error : null;
      expect(error).toMatchObject({ error: "COMPROBANTE_YA_REGISTRADO" });
      const idDelGanador = ganadora[0]?.ok ? ganadora[0].valor.comprobanteId : null;
      // Si la base resolvió la carrera, el id del ganador viaja; si la vio la transacción, también (nunca uno inventado).
      const idDelError = (error as { comprobanteId: string | null }).comprobanteId;
      expect([idDelGanador, null]).toContain(idDelError);
    } finally {
      c.soltarBarrera();
    }
    expect([await gastos(m), await auditorias(m), await cargos(m)]).toEqual([1, 1, 1]);
  });

  it("CONCURRENCIA: registrar contra un rubro mientras otra sesión lo desactiva: o se registra con el rubro vigente o falla por rubro inactivo; nunca un gasto con un rubro desactivado antes", async () => {
    const m = await armar();
    const lista = valorDe(await c.consultas.listarRubrosDeGasto(m.e.gerente));
    const version = lista.find((r) => r.id === m.rubro)?.version as number;
    c.armarBarrera(2);
    let resultados;
    try {
      resultados = await Promise.all([
        registrar(m),
        c.casos.desactivarRubroDeGasto(m.e.administrador, {
          rubroId: m.rubro,
          versionEsperada: version,
        }),
      ]);
    } finally {
      c.soltarBarrera();
    }
    const [gasto, desactivar] = resultados;
    expect(desactivar.ok).toBe(true);
    if (gasto.ok) {
      // El gasto entró ANTES de que el rubro se desactivara: queda uno y el rubro quedó desactivado después.
      expect(await gastos(m)).toBe(1);
    } else {
      expect(codigoDe(gasto)).toBe("RUBRO_DE_GASTO_INACTIVO");
      await nada(m);
    }
    const [rubro] = await c.filas<{ activo: boolean }>(
      "select activo from rubro_de_gasto where id = $1",
      [m.rubro],
    );
    expect(rubro?.activo).toBe(false);
  });

  it("ATOMICIDAD: si el libro falla al asentar el cargo no queda comprobante, ni renglones, ni imputación, ni auditoría, ni asiento", async () => {
    const m = await armar();
    c.inyectarFalla("libro");
    try {
      await expect(registrar(m)).rejects.toThrow(/falla inyectada/);
    } finally {
      c.inyectarFalla(null);
    }
    await nada(m);
    // …y reintentar después, sin la falla, lo registra normal.
    expect(valorDe(await registrar(m)).yaExistia).toBe(false);
    expect(await gastos(m)).toBe(1);
  });

  it("AISLAMIENTO: un rubro, una sucursal o un proveedor de otra empresa se rechazan sin escribir nada, y la lista de una empresa no muestra gastos de otra", async () => {
    const m = await armar();
    const ajena = await armar();
    // rubro ajeno
    expect(
      await registrar(
        m,
        pedido(m, nuevoId(), {
          renglones: [{ rubroId: ajena.rubro, neto: "100", alicuota: "21" }],
          totalSegunFactura: "121.00",
        }),
      ),
    ).toEqual({ ok: false, error: "RUBRO_DE_GASTO_NO_ENCONTRADO" });
    // sucursal ajena
    expect(
      await registrar(
        m,
        pedido(m, nuevoId(), {
          imputaciones: [{ sucursalId: ajena.e.sucursal, porcentaje: "100" }],
        }),
      ),
    ).toEqual({ ok: false, error: "SUCURSAL_NO_ENCONTRADA" });
    // proveedor ajeno
    expect(await registrar(m, { ...pedido(m), proveedorId: ajena.proveedor })).toEqual({
      ok: false,
      error: "PROVEEDOR_NO_ENCONTRADO",
    });
    await nada(m);
    // La lista y la ficha de cada empresa muestran solo lo suyo.
    const propio = valorDe(await registrar(m));
    const delOtro = valorDe(await registrar(ajena));
    const lista = valorDe(await c.consultas.listarGastos(m.e.gerente, {}));
    expect(lista.filas.map((f) => f.comprobanteId)).toEqual([propio.comprobanteId]);
    expect(
      valorDe(
        await c.consultas.fichaDeGasto(m.e.gerente, { comprobanteId: delOtro.comprobanteId }),
      ),
    ).toBeNull();
  });

  it("AUTORIZACIÓN: el operador no registra ni mira gastos; el módulo apagado cierra todo; sin persona no hay nada", async () => {
    const m = await armar();
    expect(await registrar(m, pedido(m), m.e.operador)).toEqual({
      ok: false,
      error: "SIN_PERMISO",
    });
    expect(await c.consultas.listarGastos(m.e.operador, {})).toEqual({
      ok: false,
      error: "SIN_PERMISO",
    });
    expect(await c.consultas.listarRubrosParaGasto(m.e.operador)).toEqual({
      ok: false,
      error: "SIN_PERMISO",
    });
    expect(await c.consultas.fichaDeGasto(m.e.operador, { comprobanteId: nuevoId() })).toEqual({
      ok: false,
      error: "SIN_PERMISO",
    });
    expect(await registrar(m, pedido(m), { ...m.e.gerente, personaId: null })).toEqual({
      ok: false,
      error: "SIN_PERMISO",
    });
    c.apagarModulo("compras");
    try {
      const r = await registrar(m);
      expect(r.ok).toBe(false);
    } finally {
      c.encenderModulo("compras");
    }
    await nada(m);
  });

  it("ALCANCE (GS-3 y DEC-COM-177): con alcance de UNA sola sucursal se registra solo el gasto que cae TODO en ella; se listan y se abren el suyo y el repartido que la incluye; el «sin sucursal» queda cerrado", async () => {
    const m = await armar();
    const repartido = valorDe(await registrar(m));
    const central = valorDe(
      await registrar(
        m,
        pedido(m, nuevoId(), { imputaciones: [{ sucursalId: null, porcentaje: "100" }] }),
      ),
    );
    const persona = m.e.administrador.personaId as string;
    const propio = (p: ReturnType<typeof pedido>) =>
      pedido(m, p.clave, { imputaciones: [{ sucursalId: m.e.sucursal, porcentaje: "100" }] });
    c.alcances.set(persona, [m.e.sucursal]);
    try {
      // Registrar: lo repartido con otra sucursal y lo «sin sucursal» no; lo que cae todo en la suya, sí.
      expect(await registrar(m, pedido(m), m.e.administrador)).toEqual({
        ok: false,
        error: "SUCURSAL_FUERA_DE_ALCANCE",
      });
      expect(
        await registrar(
          m,
          pedido(m, nuevoId(), { imputaciones: [{ sucursalId: null, porcentaje: "100" }] }),
          m.e.administrador,
        ),
      ).toEqual({ ok: false, error: "SUCURSAL_FUERA_DE_ALCANCE" });
      const propioPedido = propio(pedido(m));
      const suyo = valorDe(await registrar(m, propioPedido, m.e.administrador));
      // Ver (DEC-COM-177): la lista trae el suyo y el repartido que incluye su sucursal; la ficha los abre y cierra el «sin sucursal».
      const lista = valorDe(await c.consultas.listarGastos(m.e.administrador, {}));
      expect(lista.filas.map((f) => f.comprobanteId).sort()).toEqual(
        [suyo.comprobanteId, repartido.comprobanteId].sort(),
      );
      for (const abierto of [suyo, repartido]) {
        expect(
          (
            await c.consultas.fichaDeGasto(m.e.administrador, {
              comprobanteId: abierto.comprobanteId,
            })
          ).ok,
        ).toBe(true);
      }
      expect(
        await c.consultas.fichaDeGasto(m.e.administrador, { comprobanteId: central.comprobanteId }),
      ).toEqual({ ok: false, error: "SUCURSAL_FUERA_DE_ALCANCE" });
      // La otra sucursal no ve el gasto de la primera, pero sí el repartido que también la incluye.
      c.alcances.set(persona, [m.e.otraSucursal]);
      expect(
        valorDe(await c.consultas.listarGastos(m.e.administrador, {})).filas.map(
          (f) => f.comprobanteId,
        ),
      ).toEqual([repartido.comprobanteId]);
      // Un alcance vacío no ve nada.
      c.alcances.set(persona, []);
      expect(valorDe(await c.consultas.listarGastos(m.e.administrador, {})).filas).toEqual([]);
    } finally {
      c.alcances.delete(persona);
    }
    // Con TODAS se ven los tres.
    const todos = valorDe(await c.consultas.listarGastos(m.e.administrador, {}));
    expect(todos.filas).toHaveLength(3);
    expect(await gastos(m)).toBe(3);
  });

  it("VALIDACIÓN: lo que no es una factura de gasto completa se rechaza sin escribir nada (porcentajes que suman 99, rubro inexistente, sucursal repetida, nota de crédito, período roto, neto inválido, punto de venta sin declarar)", async () => {
    const m = await armar();
    const error = async (extra: Record<string, unknown>) =>
      codigoDe(await registrar(m, pedido(m, nuevoId(), extra)));
    expect(
      await error({
        imputaciones: [
          { sucursalId: m.e.sucursal, porcentaje: "60" },
          { sucursalId: m.e.otraSucursal, porcentaje: "39" },
        ],
      }),
    ).toBe("IMPUTACION_INVALIDA");
    expect(
      await error({
        imputaciones: [
          { sucursalId: m.e.sucursal, porcentaje: "50" },
          { sucursalId: m.e.sucursal, porcentaje: "50" },
        ],
      }),
    ).toBe("IMPUTACION_INVALIDA");
    expect(await error({ imputaciones: [] })).toBe("IMPUTACION_INVALIDA");
    expect(
      await error({
        renglones: [{ rubroId: randomUUID(), neto: "100", alicuota: "21" }],
        totalSegunFactura: "121.00",
      }),
    ).toBe("RUBRO_DE_GASTO_NO_ENCONTRADO");
    expect(await error({ renglones: [] })).toBe("LINEAS_REQUERIDAS");
    expect(await error({ tipo: "NOTA_CREDITO_A" })).toBe("TIPO_DE_COMPROBANTE_INVALIDO");
    expect(await error({ periodo: "2026-13" })).toBe("PERIODO_INVALIDO");
    expect(await error({ renglones: [{ rubroId: m.rubro, neto: "abc", alicuota: "21" }] })).toBe(
      "PRECIO_INVALIDO",
    );
    expect(await error({ renglones: [{ rubroId: m.rubro, neto: "100", alicuota: null }] })).toBe(
      "ALICUOTA_REQUERIDA",
    );
    expect(await error({ puntoDeVenta: 9 })).toBe("PUNTO_DE_VENTA_NO_DECLARADO");
    expect(await error({ moneda: "USD" })).toBe("MONEDA_NO_SOPORTADA");
    expect(await error({ fecha: "2026-02-31" })).toBe("FECHA_INVALIDA");
    expect(codigoDe(await registrar(m, { ...pedido(m), clave: "no-es-un-uuid" }))).toBe(
      "IDENTIFICADOR_INVALIDO",
    );
    expect(codigoDe(await registrar(m, { ...pedido(m), proveedorId: "x" }))).toBe(
      "IDENTIFICADOR_INVALIDO",
    );
    await nada(m);
  });

  it("un rubro desactivado no entra en un gasto nuevo; el total del papel que no coincide avisa y deja guardar «tal como vino»", async () => {
    const m = await armar();
    const version = valorDe(await c.consultas.listarRubrosDeGasto(m.e.gerente)).find(
      (r) => r.id === m.rubro,
    )?.version as number;
    valorDe(
      await c.casos.desactivarRubroDeGasto(m.e.gerente, {
        rubroId: m.rubro,
        versionEsperada: version,
      }),
    );
    expect(await registrar(m)).toEqual({ ok: false, error: "RUBRO_DE_GASTO_INACTIVO" });
    await nada(m);
    const otro = valorDe(
      await c.casos.crearRubroDeGasto(m.e.gerente, { id: randomUUID(), nombre: "Gas" }),
    ).rubro.id;
    const r = valorDe(
      await registrar(
        m,
        pedido(m, nuevoId(), {
          renglones: [{ rubroId: otro, neto: "10000", alicuota: "21" }],
          totalSegunFactura: "12100.50",
        }),
      ),
    );
    expect(r.avisos).toEqual([{ tipo: "TOTAL_NO_COINCIDE" }]);
    // La diferencia con el cálculo la lleva la primera sucursal del orden: el cargo suma lo que dice el papel.
    const suma = (await distribucion(r.comprobanteId)).reduce(
      (a, f) => a + Math.round(Number(f.importe) * 100),
      0,
    );
    expect(suma).toBe(1210050);
  });

  // DEC-COM-287: 12.100 calculado, una alícuota: tope $ 1,00. Repartido o no, la misma regla.
  const cargado = async (comprobanteId: string) =>
    (await distribucion(comprobanteId)).map((f) => f.importe).sort();

  it("fuera del tope en un gasto repartido: avisa la diferencia sin escribir nada; confirmada ESA diferencia se carga sin motivo (dos veces a la vez, uno solo) y se reparte por porcentaje", async () => {
    const m = await armar();
    const clave = nuevoId();
    const sinConfirmar = pedido(m, clave, { totalSegunFactura: "12105.00" });
    const avisos = await Promise.all([registrar(m, sinConfirmar), registrar(m, sinConfirmar)]);
    const aviso = {
      ok: false,
      error: { error: "DIFERENCIA_DEL_TOTAL_SIN_CONFIRMAR", importe: "5.00" },
    };
    expect(avisos).toEqual([aviso, aviso]);
    await nada(m);
    const otra = pedido(m, clave, {
      totalSegunFactura: "12105.00",
      confirmado: { diferencia: "4.00" },
    });
    expect(await registrar(m, otra)).toEqual(aviso);
    const bueno = pedido(m, clave, {
      totalSegunFactura: "12105.00",
      confirmado: { diferencia: "5.00" },
    });
    const confirmado = { ...sinConfirmar, gasto: { ...sinConfirmar.gasto, ...bueno.gasto } };
    const [uno, dos] = await Promise.all([registrar(m, confirmado), registrar(m, confirmado)]);
    expect(valorDe(dos).comprobanteId).toBe(valorDe(uno).comprobanteId);
    expect(await gastos(m)).toBe(1);
    expect(await cargado(valorDe(uno).comprobanteId)).toEqual(["4842.00", "7263.00"]);
  });

  it("una diferencia grande de menos también va por porcentaje: confirmada, ninguna sucursal queda en negativo; sin confirmarla no escribe nada ni consume la clave", async () => {
    const m = await armar();
    const clave = nuevoId();
    const sinConfirmar = pedido(m, clave, { totalSegunFactura: "100.00" });
    const antes = [await gastos(m), await imputaciones(m), await cargos(m), await auditorias(m)];
    expect(await registrar(m, sinConfirmar)).toMatchObject({
      ok: false,
      error: { error: "DIFERENCIA_DEL_TOTAL_SIN_CONFIRMAR", importe: "12000.00" },
    });
    expect([await gastos(m), await imputaciones(m), await cargos(m), await auditorias(m)]).toEqual(
      antes,
    );
    const confirmado = {
      ...sinConfirmar,
      gasto: { ...sinConfirmar.gasto, confirmado: { diferencia: "12000.00" } },
    };
    const r = valorDe(await registrar(m, confirmado));
    expect(await cargado(r.comprobanteId)).toEqual(["40.00", "60.00"]);
    expect(await gastos(m)).toBe(1);
  });

  it("el aviso de gasto repetido (mismo proveedor, mismo total, ±7 días) no bloquea: avisa con el id del primero; un total distinto, otro proveedor o 8 días de diferencia no avisan", async () => {
    const m = await armar();
    const primero = valorDe(await registrar(m, pedido(m, nuevoId(), { fecha: "2026-10-15" })));
    const cerca = valorDe(await registrar(m, pedido(m, nuevoId(), { fecha: "2026-10-22" })));
    expect(cerca.avisos).toEqual([
      { tipo: "GASTO_REPETIDO", comprobanteId: primero.comprobanteId },
    ]);
    const lejos = valorDe(await registrar(m, pedido(m, nuevoId(), { fecha: "2026-10-31" })));
    // 31/10 contra 22/10 está a 9 días y contra 15/10 a 16: no hay parecido.
    expect(lejos.avisos).toEqual([]);
    const otroTotal = valorDe(
      await registrar(
        m,
        pedido(m, nuevoId(), {
          fecha: "2026-10-15",
          renglones: [{ rubroId: m.rubro, neto: "5000", alicuota: "21" }],
          totalSegunFactura: "6050.00",
        }),
      ),
    );
    expect(otroTotal.avisos).toEqual([]);
    expect(await gastos(m)).toBe(4);
  });

  it("la lista de gastos: de mayor a menor (fecha de negocio, id), con su rubro, período y estado «A pagar»; sin importes por defecto y con importes si se piden; la ficha trae renglones, imputación y el importe por sucursal", async () => {
    const m = await armar();
    const viejo = valorDe(await registrar(m, pedido(m, nuevoId(), { fecha: "2026-09-01" })));
    const nuevo = valorDe(
      await registrar(
        m,
        pedido(m, nuevoId(), {
          fecha: "2026-10-15",
          renglones: [{ rubroId: m.rubro, neto: "1000", alicuota: "21" }],
          totalSegunFactura: "1210.00",
        }),
      ),
    );
    // Los dos se cargaron el mismo día de negocio (la fecha la pone la base): el orden es (fecha de negocio, id) de mayor a menor.
    const ordenados = [viejo, nuevo].sort((a, b) => b.comprobanteId.localeCompare(a.comprobanteId));
    const total = (id: string) => (id === viejo.comprobanteId ? "12100.00" : "1210.00");
    const sin = valorDe(await c.consultas.listarGastos(m.e.gerente, {}));
    expect(sin.filas.map((f) => f.comprobanteId)).toEqual(ordenados.map((o) => o.comprobanteId));
    expect(sin.filas[0]).toMatchObject({
      rubros: ["Electricidad"],
      estado: "A_PAGAR",
      totalSegunFactura: null,
      tipo: "FACTURA_A",
    });
    expect(sin.siguiente).toBeNull();
    const con = valorDe(await c.consultas.listarGastos(m.e.gerente, { conImportes: true }));
    expect(con.filas.map((f) => f.totalSegunFactura)).toEqual(
      ordenados.map((o) => total(o.comprobanteId)),
    );
    const ficha = valorDe(
      await c.consultas.fichaDeGasto(m.e.gerente, {
        comprobanteId: viejo.comprobanteId,
        conImportes: true,
      }),
    );
    expect(ficha).toMatchObject({
      estado: "A_PAGAR",
      periodo: "2026-09-01",
      renglones: [
        {
          numero: 1,
          rubro: "Electricidad",
          alicuota: "21",
          netoDeLinea: "10000.00",
          ivaDeLinea: "2100.00",
        },
      ],
      totales: { totalSegunFactura: "12100.00", iva: "2100.00" },
    });
    expect(
      Object.fromEntries(
        ficha?.imputaciones.map((i) => [i.sucursalId, [i.porcentaje, i.importe]]) ?? [],
      ),
    ).toEqual({
      [m.e.sucursal]: ["60.00", "7260.00"],
      [m.e.otraSucursal]: ["40.00", "4840.00"],
    });
    const fichaSin = valorDe(
      await c.consultas.fichaDeGasto(m.e.gerente, { comprobanteId: viejo.comprobanteId }),
    );
    expect(fichaSin?.totales).toBeNull();
    expect(fichaSin?.renglones[0]).toMatchObject({ netoDeLinea: null, ivaDeLinea: null });
    expect(fichaSin?.imputaciones.every((i) => i.importe === null)).toBe(true);
    // Un cursor roto o una ficha con un id roto cierran.
    expect(await c.consultas.listarGastos(m.e.gerente, { despuesDe: "no" })).toEqual({
      ok: false,
      error: "CURSOR_INVALIDO",
    });
    expect(await c.consultas.fichaDeGasto(m.e.gerente, { comprobanteId: "x" })).toEqual({
      ok: false,
      error: "IDENTIFICADOR_INVALIDO",
    });
  });

  it("un gasto no se cuela en las listas de mercadería, y una factura de mercadería no se cuela en la de gastos", async () => {
    const m = await armar();
    const gasto = valorDe(await registrar(m));
    const facturas = valorDe(await c.consultas.listarFacturasSeparadas(m.e.gerente, {}));
    expect(facturas.filas.map((f) => f.comprobanteId)).not.toContain(gasto.comprobanteId);
    const lista = valorDe(await c.consultas.listarGastos(m.e.gerente, {}));
    expect(lista.filas).toHaveLength(1);
  });

  it("los rubros para elegir son solo los ACTIVOS, por nombre, de la empresa (guard gastos.registrar)", async () => {
    const m = await armar();
    const otro = valorDe(
      await c.casos.crearRubroDeGasto(m.e.gerente, { id: randomUUID(), nombre: "Alquiler" }),
    ).rubro;
    valorDe(
      await c.casos.desactivarRubroDeGasto(m.e.gerente, {
        rubroId: otro.id,
        versionEsperada: otro.version,
      }),
    );
    const ajeno = await armar();
    expect(valorDe(await c.consultas.listarRubrosParaGasto(m.e.gerente))).toEqual([
      { id: m.rubro, nombre: "Electricidad" },
    ]);
    expect(valorDe(await c.consultas.listarRubrosParaGasto(ajeno.e.gerente))).toEqual([
      { id: ajeno.rubro, nombre: "Electricidad" },
    ]);
  });
});
