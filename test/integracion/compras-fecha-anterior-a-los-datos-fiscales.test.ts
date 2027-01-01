import { hoyDeNegocio } from "./reloj-de-la-corrida";
import { randomUUID } from "node:crypto";
import { confirmarLosDatosFiscales } from "../../src/composicion/datos-fiscales-web";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { sql } from "kysely";
import pg from "pg";
import { afterAll, afterEach, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { ok } from "../../src/primitivas/resultado/resultado";
import { nuevoId, valorDe } from "./clientes-apoyo";
import {
  montarCompras,
  type EscenarioDeCompras,
  type MontajeDeCompras,
} from "./compras-casos-apoyo";
import { codigoDe } from "./concurrencia-apoyo";
import { AHORA_DE_PRUEBA, crearBaseAparte, cuitUnico } from "./entorno";
import { crearDomicilio } from "./fiscal-apoyo";
import { numeroUnico } from "./unicos";
import { CARPETA_DE_MIGRACIONES } from "./marcas-apoyo";
import { reaplicarMigraciones } from "./reaplicar-migraciones";

/**
 * Sin datos fiscales confirmados a la fecha del comprobante, la factura se carga marcada «Datos fiscales sin confirmar», sin crédito fiscal y sin que el IVA entre al costo (DEC-COM-272; antes se rechazaba).
 * Contra la base real y sus datos fiscales REALES, por cada camino de carga. Previene: un crédito fiscal computado sin datos, una marca que falta en algún camino y la de una empresa decidida por los datos de otra.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 300_000 });

const RI = "RESPONSABLE_INSCRIPTO";

describe.skipIf(base === null)("compras: facturas sin datos fiscales confirmados", () => {
  let c: MontajeDeCompras;
  beforeAll(async () => {
    if (base === null) return;
    c = await montarCompras(base);
    c.encenderPerilla("recepcion_separada");
    c.encenderPerilla("conciliacion_de_tres_vias");
  });
  afterEach(() => {
    if (base === null) return;
    c.usarLaCondicionReal(false);
    c.fijarLineaDeCondiciones(null);
    c.fijarCondicionDeIva(RI);
  });
  afterAll(async () => {
    if (base !== null) await c.cerrar();
  });

  /** Una empresa con proveedor, punto de venta 5, rubro de gasto y producto comprable, en el nivel pedido. */
  const armar = async (nivel: "TRES_VIAS" | "CON_COMPROBANTE" = "TRES_VIAS") => {
    const e: EscenarioDeCompras = await c.escenario();
    valorDe(await c.casos.configurarCompras(e.gerente, { nivel, versionEsperada: 1 }));
    const { producto, articulo } = await c.articulo(e, { unidadBase: "GRAMO", dimension: "MASA" });
    const proveedor = await c.proveedor(e.operador, { condicionIva: RI });
    valorDe(await c.casos.agregarPuntoDeVenta(e.gerente, { parteId: proveedor, numero: 5 }));
    const rubro = valorDe(
      await c.casos.crearRubroDeGasto(e.gerente, { id: randomUUID(), nombre: "Servicios" }),
    ).rubro.id;
    const deposito = await c.deposito(e);
    return { e, producto, articulo, proveedor, rubro, deposito, cuit: cuitUnico() };
  };
  type M = Awaited<ReturnType<typeof armar>>;

  /** Una versión CONFIRMADA de los datos fiscales del emisor principal, vigente desde `desde` (la base impide una vigencia anterior a la confirmación). */
  const sembrarVersion = async (m: M, numero: number, desde: string, confirmadaEn: string) => {
    const emisor = (
      await c.filas<{ id: string }>(
        "select id from emisor where empresa_id = $1 and es_principal",
        [m.e.empresa],
      )
    )[0]?.id as string;
    const domicilio = await crearDomicilio(c.dueno, m.e.empresa);
    const id = nuevoId();
    await c.dueno.query(
      `insert into datos_fiscales (id, empresa_id, emisor_id, razon_social, condicion_iva, domicilio_fiscal_id, inicio_actividades, iibb_numero, iibb_condicion, creado_por)
       values ($1, $2, $3, 'Panadería Zulú SA', $4, $5, '2020-01-01', '901-123456-7', 'LOCAL', $6)`,
      [id, m.e.empresa, emisor, RI, domicilio, m.e.personaDelGerente],
    );
    await c.dueno.query(
      `update datos_fiscales set estado = 'CONFIRMADA', numero = $3, vigente_desde = $4::timestamptz, confirmada_en = $5::timestamptz, confirmada_por = $2, motivo = 'alta' where id = $1`,
      [id, m.e.personaDelGerente, numero, desde, confirmadaEn],
    );
  };
  /** Los datos fiscales desde el 01/03/2026 (hora de Argentina). */
  const desdeMarzo = (m: M) => sembrarVersion(m, 1, "2026-03-01T03:00:00Z", "2026-02-15T12:00:00Z");

  const factura = (m: M, fecha: string) => ({
    tipo: "FACTURA_A",
    puntoDeVenta: 5,
    numero: numeroUnico(),
    fecha,
    lineas: [
      { productoId: m.producto, cantidadFacturada: "1000", precioNeto: "1", alicuota: "21" },
    ],
    totalSegunFactura: "1210.00",
    cuitDelProveedor: m.cuit,
  });
  const cargarFactura = (m: M, fecha: string, clave = nuevoId()) =>
    c.casos.registrarFactura(m.e.operador, {
      clave,
      proveedorId: m.proveedor,
      factura: factura(m, fecha),
    });
  const cargarGasto = (m: M, fecha: string) =>
    c.casos.registrarGasto(m.e.gerente, {
      clave: nuevoId(),
      proveedorId: m.proveedor,
      gasto: {
        tipo: "FACTURA_A",
        puntoDeVenta: 5,
        numero: numeroUnico(),
        fecha,
        renglones: [{ rubroId: m.rubro, neto: "1000", alicuota: "21" }],
        totalSegunFactura: "1210.00",
        cuitDelProveedor: m.cuit,
        imputaciones: [{ sucursalId: m.e.sucursal, porcentaje: "100" }],
      },
    });
  const nota = (tipo: string, fecha: string) => ({
    tipo,
    puntoDeVenta: 5,
    numero: numeroUnico(),
    fecha,
    importes: [{ alicuota: "21", neto: "100.00" }],
    totalSegunNota: "121.00",
  });
  const cargarNC = (m: M, facturaId: string, fecha: string) =>
    c.casos.registrarNotaDeCredito(m.e.gerente, {
      clave: nuevoId(),
      proveedorId: m.proveedor,
      facturaId,
      nota: nota("NOTA_CREDITO_A", fecha),
    });
  const cargarND = (m: M, facturaId: string, fecha: string) =>
    c.casos.registrarNotaDeDebito(m.e.gerente, {
      clave: nuevoId(),
      proveedorId: m.proveedor,
      facturaId,
      nota: nota("NOTA_DEBITO_A", fecha),
    });
  const compraConFactura = (m: M) => ({
    clave: nuevoId(),
    sucursalId: m.e.sucursal,
    proveedorId: m.proveedor,
    depositoId: m.deposito,
    renglones: [
      {
        productoId: m.producto,
        unidadDeCompraId: "KILOGRAMO",
        cantidad: "2",
        precioPor: "UNIDAD",
        unidadDePrecioId: "KILOGRAMO",
        precio: "1000",
      },
    ],
    factura: {
      tipo: "FACTURA_A",
      puntoDeVenta: 5,
      numero: numeroUnico(),
      fecha: "2026-10-10",
      lineas: [{ renglon: 1, cantidadFacturada: "2000", precioNeto: "1", alicuota: "21" }],
      totalSegunFactura: "2420.00",
      cuitDelProveedor: m.cuit,
    },
  });
  const reemplazar = (m: M, facturaId: string, fecha: string) =>
    c.casos.reemplazarFactura(m.e.gerente, {
      clave: nuevoId(),
      comprobanteId: facturaId,
      motivo: "El proveedor mandó otra factura",
      factura: factura(m, fecha),
    });

  /** Una factura y una nota ya cargadas con la línea de tiempo falsa, para tener sobre qué cargar notas y reemplazos antes de pasar a los datos reales. */
  const conFacturaPrevia = async () => {
    const m = await armar();
    const previa = valorDe(await cargarFactura(m, "2026-10-10")).comprobanteId;
    return { m, previa };
  };

  /** Lo que quedó de un comprobante: la marca y el crédito. */
  const fila = async (m: M, comprobanteId: string) =>
    (
      await c.filas<{ marca: boolean; credito: string; iva: string; condicion: string | null }>(
        "select datos_fiscales_sin_confirmar as marca, credito_fiscal_computable::text as credito, iva::text as iva, condicion_de_iva_a_la_fecha as condicion from comprobante_de_proveedor where id = $1 and empresa_id = $2",
        [comprobanteId, m.e.empresa],
      )
    )[0];
  const idDe = (r: unknown): string => {
    const v = valorDe<{ comprobanteId: string }, string>(r as never);
    return v.comprobanteId;
  };
  const MARCADA = { marca: true, credito: "0.00", condicion: null };

  it("sin ninguna versión confirmada: factura, gasto, notas, compra con factura y reemplazo se cargan marcados y sin crédito fiscal (DEC-COM-272)", async () => {
    const { m, previa } = await conFacturaPrevia();
    const compras = await armar("CON_COMPROBANTE");
    c.usarLaCondicionReal(true);
    const factura2 = idDe(await cargarFactura(m, "2026-10-11"));
    expect(await fila(m, factura2)).toEqual({ ...MARCADA, iva: "210.00" });
    for (const r of [
      await cargarGasto(m, "2026-10-11"),
      await cargarNC(m, previa, "2026-10-11"),
      await cargarND(m, previa, "2026-10-11"),
      await reemplazar(m, factura2, "2026-10-11"),
    ]) {
      expect(await fila(m, idDe(r))).toMatchObject(MARCADA);
    }
    const compra = await c.casos.registrarCompraConFactura(
      compras.e.operador,
      compraConFactura(compras),
    );
    expect(await fila(compras, idDe(compra))).toEqual({ ...MARCADA, iva: "420.00" });
    // SUPUESTO (DEC-COM-272): sin datos, el IVA no entra al costo (neto: $ 1 el gramo).
    expect(
      await c.filas(
        "select costo_unitario::text as costo from costo_de_articulo where deposito_id = $1",
        [compras.deposito],
      ),
    ).toEqual([{ costo: "1.000000" }]);
  });

  it("antes de la versión más antigua se carga marcada; desde el día en que rigen, normal con su crédito (el borde es el inicio del día en Argentina)", async () => {
    const m = await armar();
    await desdeMarzo(m);
    c.usarLaCondicionReal(true);
    expect(await fila(m, idDe(await cargarFactura(m, "2026-02-28")))).toEqual({
      ...MARCADA,
      iva: "210.00",
    });
    expect(await fila(m, idDe(await cargarFactura(m, "2026-03-01")))).toEqual({
      marca: false,
      credito: "210.00",
      iva: "210.00",
      condicion: RI,
    });
  });

  it("aislamiento: los datos fiscales de una empresa no quitan la marca en otra", async () => {
    const a = await armar();
    const b = await armar();
    await desdeMarzo(a);
    c.usarLaCondicionReal(true);
    expect(await fila(a, idDe(await cargarFactura(a, "2026-10-11")))).toMatchObject({
      marca: false,
    });
    expect(await fila(b, idDe(await cargarFactura(b, "2026-10-11")))).toMatchObject(MARCADA);
  });

  it("idempotencia: repetir una carga marcada con la misma clave deja una sola fila", async () => {
    const m = await armar();
    c.usarLaCondicionReal(true);
    const clave = nuevoId();
    const pedido = factura(m, "2026-10-10");
    const enviar = () =>
      c.casos.registrarFactura(m.e.operador, { clave, proveedorId: m.proveedor, factura: pedido });
    const primero = idDe(await enviar());
    expect(idDe(await enviar())).toBe(primero);
    expect(
      await c.contar(
        "select count(*) as n from comprobante_de_proveedor where empresa_id = $1 and numero = $2",
        [m.e.empresa, pedido.numero],
      ),
    ).toBe(1);
  });

  it("dos cargas a la vez de la misma factura dejan una, marcada; y un pedido que quiera apagar la marca no la apaga", async () => {
    const m = await armar();
    c.usarLaCondicionReal(true);
    // El pedido intenta mandar la marca apagada: el servidor no la lee de ahí, la decide con los datos fiscales.
    const pedido = { ...factura(m, "2026-10-10"), datosFiscalesSinConfirmar: false };
    const cargar = () =>
      c.casos.registrarFactura(m.e.operador, {
        clave: nuevoId(),
        proveedorId: m.proveedor,
        factura: pedido,
      });
    c.armarBarrera(2);
    let rs;
    try {
      rs = await Promise.all([cargar(), cargar()]);
    } finally {
      c.soltarBarrera();
    }
    expect(rs.filter((r) => r.ok)).toHaveLength(1);
    expect(
      await c.filas(
        "select datos_fiscales_sin_confirmar as marca, credito_fiscal_computable::text as credito from comprobante_de_proveedor where empresa_id = $1 and numero = $2",
        [m.e.empresa, pedido.numero],
      ),
    ).toEqual([{ marca: true, credito: "0.00" }]);
  });

  it("la reversión de 0333 FRENA con comprobantes marcados; en una base limpia deshace, se puede repetir y vuelve a aplicarse", async () => {
    const sql = await readFile(
      join(CARPETA_DE_MIGRACIONES, "reversiones/0333_revertir_datos_fiscales_sin_confirmar.sql"),
      "utf8",
    );
    const consulta =
      "select (select count(*)::int from information_schema.columns where table_name = 'comprobante_de_proveedor' and column_name = 'datos_fiscales_sin_confirmar') as n";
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
        expect((await vuelta.query(consulta)).rows[0]).toEqual({ n: 1 });
      } finally {
        await vuelta.end();
      }
    } finally {
      await aparte.destruir();
    }
  });

  it("0335: con el rol de la aplicación se confirma una vez; el período lo pone la base según Argentina; sin ser inscripto no hay crédito; otra empresa no la ve", async () => {
    const m = await armar();
    c.usarLaCondicionReal(true);
    const id = idDe(await cargarFactura(m, "2026-10-10"));
    const columnas =
      "insert into confirmacion_fiscal_de_comprobante (empresa_id, comprobante_id, condicion_de_iva, credito_fiscal, confirmado_por, clave_idempotencia, huella";
    // Fin de mes en Argentina: 31/12 23:59 (-03) es el 01/01 en UTC, y el período tiene que ser diciembre; 00:01 del 01/01 ya es enero.
    for (const [instante, mes] of [
      ["2027-01-01T02:59:00Z", "2026-12-01"],
      ["2027-01-01T03:01:00Z", "2027-01-01"],
    ]) {
      await c.dueno.query("begin");
      try {
        const r = await c.dueno.query(
          `${columnas}, confirmado_en) values ($1, $2, 'RESPONSABLE_INSCRIPTO', $3, $4, $5, $6, $7) returning periodo::text as periodo`,
          [m.e.empresa, id, "210.00", m.e.personaDelGerente, nuevoId(), "a".repeat(64), instante],
        );
        expect(r.rows[0]).toEqual({ periodo: mes });
      } finally {
        await c.dueno.query("rollback");
      }
    }
    // Con el rol de la aplicación y el contexto firmado de la empresa (el FOR SHARE del disparador funciona con sus privilegios).
    const comoLaApp = (condicion: string, clave: string) =>
      c.dependencias.transacciones.ejecutar({ contexto: m.e.gerente }, async (tx) => {
        await sql`insert into confirmacion_fiscal_de_comprobante (empresa_id, comprobante_id, condicion_de_iva, credito_fiscal, confirmado_por, clave_idempotencia, huella)
          values (${m.e.empresa}, ${id}, ${condicion}, ${"210.00"}, ${m.e.personaDelGerente}, ${clave}, ${"a".repeat(64)})`.execute(
          tx.db,
        );
        return ok(null);
      });
    // La transacción devuelve el rechazo de la base como resultado, no lo lanza.
    const rechazo = await comoLaApp("MONOTRIBUTO", nuevoId());
    expect(JSON.stringify(rechazo)).toContain("confirmacion_fiscal_credito_solo_inscripto_ck");
    expect((await comoLaApp("RESPONSABLE_INSCRIPTO", nuevoId())).ok).toBe(true);
    expect((await comoLaApp("RESPONSABLE_INSCRIPTO", nuevoId())).ok).toBe(false);
    expect(
      await c.contar(
        "select count(*) as n from confirmacion_fiscal_de_comprobante where comprobante_id = $1",
        [id],
      ),
    ).toBe(1);
  });

  it("confirmar: repetir devuelve la misma fila, dos a la vez dejan una y solo gerente o administrador de esa empresa", async () => {
    const m = await armar();
    c.usarLaCondicionReal(true);
    const id = idDe(await cargarFactura(m, "2026-10-10"));
    const confirmar = (quien = m.e.gerente, clave = nuevoId()) =>
      c.casos.confirmarDatosFiscales(quien, { clave, comprobanteId: id });
    const filas = () =>
      c.contar(
        "select count(*) as n from confirmacion_fiscal_de_comprobante where comprobante_id = $1",
        [id],
      );
    // Todavía sin datos fiscales: no se puede confirmar.
    expect(codigoDe(await confirmar())).toBe("DATOS_FISCALES_SIN_CARGAR");
    await sembrarVersion(m, 1, "2026-01-01T03:00:00Z", "2025-12-20T12:00:00Z");
    expect(codigoDe(await confirmar(m.e.operador))).toBe("SIN_PERMISO");
    const otra = await armar();
    expect(codigoDe(await confirmar(otra.e.gerente))).toBe("COMPROBANTE_NO_ENCONTRADO");
    expect(await filas()).toBe(0);
    c.armarBarrera(2);
    let rs;
    try {
      rs = await Promise.all([confirmar(), confirmar(m.e.administrador)]);
    } finally {
      c.soltarBarrera();
    }
    expect(rs.some((r) => r.ok)).toBe(true);
    expect(await filas()).toBe(1);
    const repetida = valorDe(await confirmar());
    expect(repetida).toMatchObject({ creditoFiscal: "210.00", yaExistia: true });
    expect(await filas()).toBe(1);
    expect(await fila(m, id)).toEqual({ ...MARCADA, iva: "210.00" });
    // En el libro el crédito entra en el mes de la confirmación y la anulación lo saca. La confirmación la fecha la base (hoy) y la anulación, el reloj fijo de
    // los casos de uso: cada mes se pide aparte, así la prueba no depende de en qué año se corra (el libro no admite más de 12 meses de una vez).
    const credito = async (mes: string) => {
      const libro = valorDe(
        await c.consultas.libroIvaCompras(m.e.gerente, {
          desde: `${mes}-01`,
          hasta: `${mes}-01`,
        }),
      );
      return [libro.filas.map((f) => f.tipoDeFila).sort(), libro.totales.creditoFiscalComputable];
    };
    const mesDelReloj = AHORA_DE_PRUEBA.toISOString().slice(0, 7);
    const mesDeHoy = hoyDeNegocio().slice(0, 7);
    expect(await credito(mesDelReloj)).toEqual([["COMPROBANTE"], "0.00"]);
    expect(await credito(mesDeHoy)).toEqual([["CONFIRMACION"], "210.00"]);
    valorDe(
      await c.casos.anularFactura(m.e.gerente, {
        comprobanteId: id,
        motivo: "cargada dos veces",
      }),
    );
    expect(await credito(mesDelReloj)).toEqual([["ANULACION", "COMPROBANTE"], "-210.00"]);
    expect(await credito(mesDeHoy)).toEqual([["CONFIRMACION"], "210.00"]);
    expect((await c.auditoria(m.e.empresa, "COMPRA_CORREGIDA")).at(-1)).toMatchObject({
      entidad_id: id,
      despues: { tipo: "DATOS_FISCALES_CONFIRMADOS", creditoFiscal: "210.00" },
    });
  });

  it("confirmar contra una factura anulada no escribe nada; anular mientras se confirma nunca deja crédito en el libro", async () => {
    const m = await armar();
    c.usarLaCondicionReal(true);
    const anulada = idDe(await cargarFactura(m, "2026-10-10"));
    const enCarrera = idDe(await cargarFactura(m, "2026-10-11"));
    await sembrarVersion(m, 1, "2026-01-01T03:00:00Z", "2025-12-20T12:00:00Z");
    const confirmar = (comprobanteId: string) =>
      c.casos.confirmarDatosFiscales(m.e.gerente, { clave: nuevoId(), comprobanteId });
    const anular = (comprobanteId: string) =>
      c.casos.anularFactura(m.e.administrador, { comprobanteId, motivo: "cargada dos veces" });
    const filas = (id: string) =>
      c.contar(
        "select count(*) as n from confirmacion_fiscal_de_comprobante where comprobante_id = $1",
        [id],
      );

    valorDe(await anular(anulada));
    expect(codigoDe(await confirmar(anulada))).toBe("COMPROBANTE_ANULADO");
    expect(await filas(anulada)).toBe(0);

    c.armarBarrera(2);
    let rs;
    try {
      rs = await Promise.all([confirmar(enCarrera), anular(enCarrera)]);
    } finally {
      c.soltarBarrera();
    }
    const [confirmacion, anulacion] = rs;
    valorDe(anulacion);
    // Gane quien gane: o no se confirmó, o se confirmó antes y la fila de anulación saca el crédito.
    if (!confirmacion.ok) expect(codigoDe(confirmacion)).toBe("COMPROBANTE_ANULADO");
    expect(await filas(enCarrera)).toBe(confirmacion.ok ? 1 : 0);
    const libro = valorDe(
      await c.consultas.libroIvaCompras(m.e.gerente, { desde: "2026-01-01", hasta: "2026-12-31" }),
    );
    expect(libro.totales.creditoFiscalComputable).toBe("0.00");
  });

  it("al confirmar con datos que rigen desde después no se manda a cambiar la fecha: sale el genérico", async () => {
    const m = await armar();
    await desdeMarzo(m);
    c.usarLaCondicionReal(true);
    const id = idDe(await cargarFactura(m, "2026-02-10"));
    const r = await confirmarLosDatosFiscales(
      {
        consultas: () => c.consultas,
        casosDeUso: () => c.casos,
        respuesta: { registrar: () => undefined },
      },
      m.e.gerente,
      { clave: nuevoId(), comprobanteId: id },
    );
    expect(r).toMatchObject({ ok: false, error: { codigo: "COMPRAS_ACCION_NO_PERMITIDA" } });
  });

  it("la reversión de 0335 deshace en una base limpia, se puede repetir y vuelve a aplicarse", async () => {
    const sql = await readFile(
      join(CARPETA_DE_MIGRACIONES, "reversiones/0335_revertir_confirmacion_de_datos_fiscales.sql"),
      "utf8",
    );
    const consulta =
      "select to_regclass('public.confirmacion_fiscal_de_comprobante') is not null as hay";
    const aparte = await crearBaseAparte(base as NonNullable<typeof base>);
    try {
      const limpio = new pg.Client({ connectionString: aparte.base.dueno });
      await limpio.connect();
      try {
        await limpio.query(sql);
        await limpio.query(sql);
        expect((await limpio.query(consulta)).rows[0]).toEqual({ hay: false });
      } finally {
        await limpio.end();
      }
      await reaplicarMigraciones(aparte.base.dueno, CARPETA_DE_MIGRACIONES);
      const vuelta = new pg.Client({ connectionString: aparte.base.dueno });
      await vuelta.connect();
      try {
        expect((await vuelta.query(consulta)).rows[0]).toEqual({ hay: true });
      } finally {
        await vuelta.end();
      }
    } finally {
      await aparte.destruir();
    }
  });
});
