import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { traducirErrorDeCompras } from "../../src/composicion/errores-de-compras";
import { nuevoId, valorDe } from "./clientes-apoyo";
import {
  montarCompras,
  type EscenarioDeCompras,
  type MontajeDeCompras,
} from "./compras-casos-apoyo";
import { contarFilasDeLaEmpresa, diferenciaDeConteos } from "./conteo-de-empresa-apoyo";
import { cuitUnico } from "./entorno";
import { crearDomicilio } from "./fiscal-apoyo";
import { numeroUnico } from "./unicos";

/**
 * El rechazo por «no hay condición de IVA a la fecha del comprobante» dice la causa (decisión del dueño del 06/12/2026, vía el orquestador): la fecha es anterior a los datos fiscales cargados (con la vigencia más antigua que arma el servidor)
 * o la empresa no tiene datos fiscales cargados. Contra la base real y sus datos fiscales REALES (versiones confirmadas del emisor principal), por cada camino de carga: factura, gasto, nota de crédito, nota de débito, compra con factura y
 * reemplazo. Previene: el genérico «esta acción no está permitida» donde la persona puede arreglarlo sola, un rechazo que escribe algo o consume la clave, y la vigencia de otra empresa filtrada en el texto.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 300_000 });

const RI = "RESPONSABLE_INSCRIPTO";
const ANTERIOR = "FECHA_ANTERIOR_A_LOS_DATOS_FISCALES";
const SIN_CARGAR = "DATOS_FISCALES_SIN_CARGAR";

describe.skipIf(base === null)("compras: rechazo por falta de datos fiscales a la fecha", () => {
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

  const conteo = (m: M) => contarFilasDeLaEmpresa(c.filas, m.e.empresa);
  /** El código del rechazo y, si lo trae, la fecha que arma el servidor. */
  const rechazo = (r: { ok: boolean; error?: unknown }) => {
    if (r.ok) return { codigo: "ok" } as const;
    if (typeof r.error === "string") return { codigo: r.error } as const;
    const o = r.error as { error: string; fecha?: string };
    return { codigo: o.error, fecha: o.fecha } as const;
  };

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

  it("sin ninguna versión confirmada: DATOS_FISCALES_SIN_CARGAR en factura, gasto, nota de crédito, nota de débito, compra con factura y reemplazo, sin escribir nada", async () => {
    const { m, previa } = await conFacturaPrevia();
    const compras = await armar("CON_COMPROBANTE");
    c.usarLaCondicionReal(true);
    const antes = await conteo(m);
    const antesCompra = await conteo(compras);
    expect(rechazo(await cargarFactura(m, "2026-10-11"))).toEqual({ codigo: SIN_CARGAR });
    expect(rechazo(await cargarGasto(m, "2026-10-11"))).toEqual({ codigo: SIN_CARGAR });
    expect(rechazo(await cargarNC(m, previa, "2026-10-11"))).toEqual({ codigo: SIN_CARGAR });
    expect(rechazo(await cargarND(m, previa, "2026-10-11"))).toEqual({ codigo: SIN_CARGAR });
    expect(rechazo(await reemplazar(m, previa, "2026-10-11"))).toEqual({ codigo: SIN_CARGAR });
    expect(
      rechazo(
        await c.casos.registrarCompraConFactura(compras.e.operador, compraConFactura(compras)),
      ),
    ).toEqual({ codigo: SIN_CARGAR });
    expect(diferenciaDeConteos(antes, await conteo(m))).toEqual({});
    expect(diferenciaDeConteos(antesCompra, await conteo(compras))).toEqual({});
  });

  it("fecha anterior a la versión más antigua: ANTERIOR con esa vigencia como dd/mm/aaaa en factura, gasto, nota de crédito, nota de débito y reemplazo, sin escribir nada", async () => {
    const { m, previa } = await conFacturaPrevia();
    await desdeMarzo(m);
    c.usarLaCondicionReal(true);
    const antes = await conteo(m);
    const esperado = { codigo: ANTERIOR, fecha: "01/03/2026" };
    expect(rechazo(await cargarFactura(m, "2026-02-28"))).toEqual(esperado);
    expect(rechazo(await cargarGasto(m, "2026-02-28"))).toEqual(esperado);
    expect(rechazo(await cargarNC(m, previa, "2026-02-28"))).toEqual(esperado);
    expect(rechazo(await cargarND(m, previa, "2026-02-28"))).toEqual(esperado);
    expect(rechazo(await reemplazar(m, previa, "2026-02-28"))).toEqual(esperado);
    expect(diferenciaDeConteos(antes, await conteo(m))).toEqual({});
  });

  it("el día en que rigen los datos ya es válido: el borde es el inicio del día en Argentina", async () => {
    const m = await armar();
    await desdeMarzo(m);
    c.usarLaCondicionReal(true);
    expect(rechazo(await cargarFactura(m, "2026-02-28")).codigo).toBe(ANTERIOR);
    expect(rechazo(await cargarFactura(m, "2026-03-01")).codigo).toBe("ok");
  });

  it("con varias versiones, la fecha es la de la más antigua", async () => {
    const m = await armar();
    await sembrarVersion(m, 1, "2026-03-01T03:00:00Z", "2026-02-15T12:00:00Z");
    await sembrarVersion(m, 2, "2026-06-01T03:00:00Z", "2026-05-20T12:00:00Z");
    c.usarLaCondicionReal(true);
    expect(rechazo(await cargarFactura(m, "2026-02-10"))).toEqual({
      codigo: ANTERIOR,
      fecha: "01/03/2026",
    });
  });

  it("la traducción pública lleva solo la fecha armada por el servidor, y sin versiones no lleva parámetros", async () => {
    const m = await armar();
    await desdeMarzo(m);
    c.usarLaCondicionReal(true);
    const anterior = await cargarFactura(m, "2026-02-10");
    expect(!anterior.ok && traducirErrorDeCompras(anterior.error)).toEqual({
      codigo: "COMPRAS_FECHA_ANTERIOR_A_LOS_DATOS_FISCALES",
      parametros: { fecha: "01/03/2026" },
    });
    const sin = await armar();
    const sinCargar = await cargarFactura(sin, "2026-02-10");
    expect(!sinCargar.ok && traducirErrorDeCompras(sinCargar.error)).toEqual({
      codigo: "COMPRAS_DATOS_FISCALES_SIN_CARGAR",
    });
  });

  it("aislamiento: la vigencia de una empresa no aparece en el rechazo de otra", async () => {
    const a = await armar();
    const b = await armar();
    await desdeMarzo(a);
    c.usarLaCondicionReal(true);
    expect(rechazo(await cargarFactura(a, "2026-02-10"))).toEqual({
      codigo: ANTERIOR,
      fecha: "01/03/2026",
    });
    expect(rechazo(await cargarFactura(b, "2026-02-10"))).toEqual({ codigo: SIN_CARGAR });
  });

  it("idempotencia: repetir el pedido rechazado con la misma clave da el mismo rechazo sin escribir; al cargar los datos, la misma clave registra UNA vez y repetirla no duplica", async () => {
    const m = await armar();
    c.usarLaCondicionReal(true);
    const antes = await conteo(m);
    const clave = nuevoId();
    const fecha = "2026-10-10";
    const pedido = factura(m, fecha);
    const enviar = () =>
      c.casos.registrarFactura(m.e.operador, { clave, proveedorId: m.proveedor, factura: pedido });
    expect(rechazo(await enviar())).toEqual({ codigo: SIN_CARGAR });
    expect(rechazo(await enviar())).toEqual({ codigo: SIN_CARGAR });
    expect(diferenciaDeConteos(antes, await conteo(m))).toEqual({});
    await sembrarVersion(m, 1, "2026-10-01T03:00:00Z", "2026-09-20T12:00:00Z");
    const primero = valorDe(await enviar());
    const segundo = valorDe(await enviar());
    expect(segundo.comprobanteId).toBe(primero.comprobanteId);
    const filas = await c.filas<{ n: string }>(
      "select count(*)::text as n from comprobante_de_proveedor where empresa_id = $1 and numero = $2",
      [m.e.empresa, pedido.numero],
    );
    expect(filas[0]?.n).toBe("1");
  });
});
