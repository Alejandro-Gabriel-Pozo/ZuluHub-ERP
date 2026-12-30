import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import pg from "pg";
import { afterAll, afterEach, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { reaplicarMigraciones } from "./reaplicar-migraciones";
import { CONDICIONES_DE_IVA_DE_LA_EMPRESA } from "../../src/modulos/compras/dominio/comprobante";
import { MAXIMO_DEL_MOTIVO_DE_ANULACION } from "../../src/modulos/compras/dominio/registrar-compra";
import { RONDAS, nuevoId, valorDe } from "./clientes-apoyo";
import {
  montarCompras,
  type EscenarioDeCompras,
  type MontajeDeCompras,
} from "./compras-casos-apoyo";
import { agotadaEnElResultado, codigoDe } from "./concurrencia-apoyo";
import { contarFilasDeLaEmpresa, diferenciaDeConteos } from "./conteo-de-empresa-apoyo";
import { crearBaseAparte, cuitUnico } from "./entorno";
import { crearDomicilio } from "./fiscal-apoyo";
import { CARPETA_DE_MIGRACIONES } from "./marcas-apoyo";
import { numeroUnico } from "./unicos";

/**
 * El crédito fiscal con la condición de IVA de la empresa A LA FECHA DEL COMPROBANTE y el control de motivo cuando difiere de la del período (COM-03b, decisión del dueño del 05/12/2026; NV contador), contra la base real
 * y por los caminos reales de carga (factura, gasto, nota de crédito y de débito). La empresa de la prueba es responsable inscripta desde enero y monotributista desde marzo. Previene: un crédito calculado con la condición de hoy,
 * una diferencia imputada en silencio, un rechazo que deja algo escrito o consume la clave, y una repetición que se rechaza porque la condición cambió después.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 300_000 });

const RI = "RESPONSABLE_INSCRIPTO";
const MONO = "MONOTRIBUTO";
const ENERO_RI_MARZO_MONO = [
  { numero: 1, vigenteDesde: new Date("2026-01-01T03:00:00Z"), condicion: RI },
  { numero: 2, vigenteDesde: new Date("2026-03-01T03:00:00Z"), condicion: MONO },
] as const;
const FEBRERO_MONO_ABRIL_RI = [
  { numero: 1, vigenteDesde: new Date("2026-01-01T03:00:00Z"), condicion: MONO },
  { numero: 2, vigenteDesde: new Date("2026-04-01T03:00:00Z"), condicion: RI },
] as const;
const MIGRACION = "0137_condicion_de_iva_del_comprobante.sql";
const REVERSION = "reversiones/0137_revertir_condicion_de_iva_del_comprobante.sql";

describe.skipIf(base === null)("compras: crédito fiscal por fecha del comprobante", () => {
  let c: MontajeDeCompras;
  beforeAll(async () => {
    if (base === null) return;
    c = await montarCompras(base);
    c.encenderPerilla("recepcion_separada");
    c.encenderPerilla("conciliacion_de_tres_vias");
  });
  afterEach(() => {
    if (base === null) return;
    c.fijarLineaDeCondiciones(null);
    c.fijarCondicionDeIva("RESPONSABLE_INSCRIPTO");
  });
  afterAll(async () => {
    if (base !== null) await c.cerrar();
  });

  /** Una empresa con un proveedor, el punto de venta 5, un rubro de gasto y un producto comprable. El CUIT del proveedor es el mismo en todas sus facturas. */
  const armar = async () => {
    const e: EscenarioDeCompras = await c.escenario();
    valorDe(await c.casos.configurarCompras(e.gerente, { nivel: "TRES_VIAS", versionEsperada: 1 }));
    const harina = (await c.articulo(e, { unidadBase: "GRAMO", dimension: "MASA" })).producto;
    const proveedor = await c.proveedor(e.operador, { condicionIva: RI });
    valorDe(await c.casos.agregarPuntoDeVenta(e.gerente, { parteId: proveedor, numero: 5 }));
    const rubro = valorDe(
      await c.casos.crearRubroDeGasto(e.gerente, { id: randomUUID(), nombre: "Servicios" }),
    ).rubro.id;
    return { e, harina, proveedor, rubro, cuit: cuitUnico() };
  };
  type M = Awaited<ReturnType<typeof armar>>;

  /** Una factura A de 1210,00 (neto 1000 + IVA 21 %: crédito 210,00). */
  const facturaA = (m: M, fecha: string, extra: Record<string, unknown> = {}) => ({
    tipo: "FACTURA_A",
    puntoDeVenta: 5,
    numero: numeroUnico(),
    fecha,
    lineas: [{ productoId: m.harina, cantidadFacturada: "1000", precioNeto: "1", alicuota: "21" }],
    totalSegunFactura: "1210.00",
    cuitDelProveedor: m.cuit,
    ...extra,
  });
  const cargarFactura = (
    m: M,
    fecha: string,
    extra: Record<string, unknown> = {},
    clave = nuevoId(),
  ) =>
    c.casos.registrarFactura(m.e.operador, {
      clave,
      proveedorId: m.proveedor,
      factura: facturaA(m, fecha, extra),
    });
  const gastoA = (m: M, fecha: string, extra: Record<string, unknown> = {}) => ({
    tipo: "FACTURA_A",
    puntoDeVenta: 5,
    numero: numeroUnico(),
    fecha,
    renglones: [{ rubroId: m.rubro, neto: "1000", alicuota: "21" }],
    totalSegunFactura: "1210.00",
    cuitDelProveedor: m.cuit,
    imputaciones: [{ sucursalId: m.e.sucursal, porcentaje: "100" }],
    ...extra,
  });
  const cargarGasto = (m: M, fecha: string, extra: Record<string, unknown> = {}) =>
    c.casos.registrarGasto(m.e.gerente, {
      clave: nuevoId(),
      proveedorId: m.proveedor,
      gasto: gastoA(m, fecha, extra),
    });
  const notaA = (tipo: string, fecha: string, extra: Record<string, unknown> = {}) => ({
    tipo,
    puntoDeVenta: 5,
    numero: numeroUnico(),
    fecha,
    importes: [{ alicuota: "21", neto: "100.00" }],
    totalSegunNota: "121.00",
    ...extra,
  });
  const cargarNC = (
    m: M,
    facturaId: string,
    nota: unknown,
    clave = nuevoId(),
    quien = m.e.gerente,
  ) =>
    c.casos.registrarNotaDeCredito(quien, {
      clave,
      proveedorId: m.proveedor,
      facturaId,
      nota,
    });
  const cargarND = (m: M, facturaId: string, nota: unknown) =>
    c.casos.registrarNotaDeDebito(m.e.gerente, {
      clave: nuevoId(),
      proveedorId: m.proveedor,
      facturaId,
      nota,
    });

  const fila = async (id: string) =>
    (
      await c.filas<{
        credito: string;
        iva: string;
        condicion: string | null;
        motivo: string | null;
        registrado_por: string;
        registrado_en: Date;
      }>(
        `select credito_fiscal_computable::text as credito, iva::text as iva, condicion_de_iva_a_la_fecha as condicion, motivo_de_condicion_distinta as motivo, registrado_por, registrado_en
           from comprobante_de_proveedor where id = $1`,
        [id],
      )
    )[0];
  const codigo = (r: Parameters<typeof codigoDe>[0]): string =>
    !r.ok && typeof r.error === "object" && r.error !== null && "error" in r.error
      ? String(r.error.error)
      : codigoDe(r);
  const auditado = async (id: string) =>
    (
      await c.filas<{ despues: Record<string, unknown> }>(
        "select despues from auditoria_empresa where entidad = 'comprobante_de_proveedor' and entidad_id = $1",
        [id],
      )
    ).map((f) => f.despues);
  /** La lista de control (la consulta que documenta `arquitectura/consultas-de-control/compras.md`): los comprobantes con motivo de cambio de condición. */
  const listaDeControl = async (empresa: string) =>
    (
      await c.filas<{ id: string }>(
        "select id from comprobante_de_proveedor where empresa_id = $1 and motivo_de_condicion_distinta is not null order by registrado_en",
        [empresa],
      )
    ).map((f) => f.id);
  const conteo = (m: M) => contarFilasDeLaEmpresa(c.filas, m.e.empresa);

  it("LA PRUEBA DEL DUEÑO: una nota de enero cargada en abril (período abril) calcula el crédito como inscripta y pide motivo; sin motivo no escribe nada", async () => {
    c.fijarLineaDeCondiciones(ENERO_RI_MARZO_MONO);
    c.fijarCondicionDeIva(MONO);
    const m = await armar();
    const factura = valorDe(await cargarFactura(m, "2026-01-10")).comprobanteId;
    const nota = notaA("NOTA_CREDITO_A", "2026-01-20", { periodo: "2026-04" });

    const antes = await conteo(m);
    const clave = nuevoId();
    const sinMotivo = await cargarNC(m, factura, nota, clave);
    expect(codigo(sinMotivo)).toBe("MOTIVO_DE_CONDICION_REQUERIDO");
    expect(diferenciaDeConteos(antes, await conteo(m))).toEqual({});

    // Reenviar con motivo y la MISMA clave: el rechazo no consumió la clave.
    const conMotivo = { ...nota, motivoDeCondicionDistinta: "Pasó a monotributo en marzo" };
    const r = valorDe(await cargarNC(m, factura, conMotivo, clave));
    const guardada = await fila(r.comprobanteId);
    expect(guardada).toMatchObject({
      credito: "21.00",
      iva: "21.00",
      condicion: RI,
      motivo: "Pasó a monotributo en marzo",
      registrado_por: m.e.personaDelGerente,
    });
    expect(guardada?.registrado_en).toBeInstanceOf(Date);
    expect(await listaDeControl(m.e.empresa)).toEqual([r.comprobanteId]);
    expect(await auditado(r.comprobanteId)).toEqual([
      expect.objectContaining({
        condicionALaFecha: RI,
        condicionDelPeriodo: MONO,
        motivoDeCondicionDistinta: "Pasó a monotributo en marzo",
      }),
    ]);
  });

  it("la misma nota con período enero (o sin período) no dispara el control, calcula como inscripta y un motivo que venga se rechaza", async () => {
    c.fijarLineaDeCondiciones(ENERO_RI_MARZO_MONO);
    c.fijarCondicionDeIva(MONO);
    const m = await armar();
    const factura = valorDe(await cargarFactura(m, "2026-01-10")).comprobanteId;
    for (const extra of [{ periodo: "2026-01" }, {}]) {
      const r = valorDe(await cargarNC(m, factura, notaA("NOTA_CREDITO_A", "2026-01-20", extra)));
      expect(await fila(r.comprobanteId)).toMatchObject({
        credito: "21.00",
        condicion: RI,
        motivo: null,
      });
    }
    const antes = await conteo(m);
    const conAdorno = await cargarNC(
      m,
      factura,
      notaA("NOTA_CREDITO_A", "2026-01-21", { motivoDeCondicionDistinta: "Porque sí" }),
    );
    expect(codigo(conAdorno)).toBe("MOTIVO_DE_CONDICION_NO_CORRESPONDE");
    expect(diferenciaDeConteos(antes, await conteo(m))).toEqual({});
    expect(await listaDeControl(m.e.empresa)).toEqual([]);
  });

  it("cada camino calcula el crédito con la condición a la fecha y no con la de hoy (hoy la empresa es monotributista)", async () => {
    c.fijarLineaDeCondiciones(ENERO_RI_MARZO_MONO);
    c.fijarCondicionDeIva(MONO);
    const m = await armar();
    const deEnero = valorDe(await cargarFactura(m, "2026-01-10")).comprobanteId;
    expect(await fila(deEnero)).toMatchObject({ credito: "210.00", condicion: RI, motivo: null });
    const gastoDeEnero = valorDe(await cargarGasto(m, "2026-01-12")).comprobanteId;
    expect(await fila(gastoDeEnero)).toMatchObject({ credito: "210.00", condicion: RI });
    const nc = valorDe(await cargarNC(m, deEnero, notaA("NOTA_CREDITO_A", "2026-01-15")));
    expect(await fila(nc.comprobanteId)).toMatchObject({ credito: "21.00", condicion: RI });
    const nd = valorDe(await cargarND(m, deEnero, notaA("NOTA_DEBITO_A", "2026-01-16")));
    expect(await fila(nd.comprobanteId)).toMatchObject({ credito: "21.00", condicion: RI });
    // En marzo la empresa ya era monotributista: el IVA discriminado es costo, no crédito.
    const deMarzo = valorDe(await cargarFactura(m, "2026-03-10")).comprobanteId;
    expect(await fila(deMarzo)).toMatchObject({ credito: "0.00", iva: "210.00", condicion: MONO });
    expect(await listaDeControl(m.e.empresa)).toEqual([]);
  });

  it("una factura A de febrero cargada en abril, con la empresa monotributista en febrero e inscripta desde abril: crédito cero (manda la condición a la fecha)", async () => {
    c.fijarLineaDeCondiciones(FEBRERO_MONO_ABRIL_RI);
    const m = await armar();
    const r = valorDe(await cargarFactura(m, "2026-02-10")).comprobanteId;
    expect(await fila(r)).toMatchObject({ credito: "0.00", condicion: MONO, motivo: null });
  });

  it("el gasto y la factura piden el motivo cuando el período elegido tiene otra condición, sin escribir nada si falta", async () => {
    c.fijarLineaDeCondiciones(ENERO_RI_MARZO_MONO);
    const m = await armar();
    const antes = await conteo(m);
    expect(codigo(await cargarGasto(m, "2026-01-12", { periodo: "2026-04" }))).toBe(
      "MOTIVO_DE_CONDICION_REQUERIDO",
    );
    expect(codigo(await cargarFactura(m, "2026-01-12", { periodo: "2026-04" }))).toBe(
      "MOTIVO_DE_CONDICION_REQUERIDO",
    );
    expect(diferenciaDeConteos(antes, await conteo(m))).toEqual({});
    const gasto = valorDe(
      await cargarGasto(m, "2026-01-12", {
        periodo: "2026-04",
        motivoDeCondicionDistinta: "Cambio de condición en marzo",
      }),
    ).comprobanteId;
    const factura = valorDe(
      await cargarFactura(m, "2026-01-12", {
        periodo: "2026-04",
        motivoDeCondicionDistinta: "Cambio de condición en marzo",
      }),
    ).comprobanteId;
    expect(await fila(gasto)).toMatchObject({ credito: "210.00", condicion: RI });
    expect(await listaDeControl(m.e.empresa)).toEqual([gasto, factura]);
  });

  it("antes de la primera versión, la factura y el gasto se cargan marcados sin crédito fiscal (DEC-COM-272)", async () => {
    c.fijarLineaDeCondiciones(ENERO_RI_MARZO_MONO);
    const m = await armar();
    expect(codigo(await cargarFactura(m, "2025-12-15"))).toBe("ok");
    expect(codigo(await cargarGasto(m, "2025-12-15"))).toBe("ok");
    expect(
      await c.filas(
        "select datos_fiscales_sin_confirmar as marca, credito_fiscal_computable::text as credito from comprobante_de_proveedor where empresa_id = $1",
        [m.e.empresa],
      ),
    ).toEqual([
      { marca: true, credito: "0.00" },
      { marca: true, credito: "0.00" },
    ]);
  });

  it("una factura B no pide condición ni control, y un motivo que venga se rechaza", async () => {
    c.fijarLineaDeCondiciones(null);
    c.fijarCondicionDeIva(null);
    const m = await armar();
    const b = (extra: Record<string, unknown> = {}) => ({
      tipo: "FACTURA_B",
      puntoDeVenta: 5,
      numero: numeroUnico(),
      fecha: "2026-01-10",
      lineas: [
        { productoId: m.harina, cantidadFacturada: "1000", precioNeto: "1", alicuota: null },
      ],
      totalSegunFactura: "1000.00",
      cuitDelProveedor: m.cuit,
      ...extra,
    });
    const r = valorDe(
      await c.casos.registrarFactura(m.e.operador, {
        clave: nuevoId(),
        proveedorId: m.proveedor,
        factura: b(),
      }),
    ).comprobanteId;
    expect(await fila(r)).toMatchObject({ credito: "0.00", condicion: null, motivo: null });
    const conMotivo = await c.casos.registrarFactura(m.e.operador, {
      clave: nuevoId(),
      proveedorId: m.proveedor,
      factura: b({ motivoDeCondicionDistinta: "Sin motivo que dar" }),
    });
    expect(codigo(conMotivo)).toBe("MOTIVO_DE_CONDICION_NO_CORRESPONDE");
  });

  it("idempotencia: el mismo pedido con motivo dos veces deja UNA fila, sin volver a evaluar aunque la condición cambie entre una y otra; otro motivo con la misma clave es CLAVE_REUTILIZADA", async () => {
    c.fijarLineaDeCondiciones(ENERO_RI_MARZO_MONO);
    const m = await armar();
    const clave = nuevoId();
    const pedido = {
      periodo: "2026-04",
      motivoDeCondicionDistinta: "Cambio de condición en marzo",
    };
    const factura = facturaA(m, "2026-01-10", pedido);
    const enviar = (f: unknown) =>
      c.casos.registrarFactura(m.e.operador, { clave, proveedorId: m.proveedor, factura: f });
    const a = valorDe(await enviar(factura));
    // Entre una y otra la empresa vuelve a ser inscripta en abril: el pedido ya no tendría diferencia, pero la repetición no se reevalúa.
    c.fijarLineaDeCondiciones([
      ...ENERO_RI_MARZO_MONO,
      { numero: 3, vigenteDesde: new Date("2026-04-01T03:00:00Z"), condicion: RI },
    ]);
    const b = valorDe(await enviar(factura));
    expect(a.yaExistia).toBe(false);
    expect(b).toMatchObject({ comprobanteId: a.comprobanteId, yaExistia: true });
    expect(codigo(await enviar({ ...factura, motivoDeCondicionDistinta: "Otro motivo" }))).toBe(
      "CLAVE_REUTILIZADA",
    );
    const n = await c.filas<{ n: string }>(
      "select count(*)::text as n from comprobante_de_proveedor where empresa_id = $1 and clase = 'FACTURA'",
      [m.e.empresa],
    );
    expect(n[0]?.n).toBe("1");
    expect(await auditado(a.comprobanteId)).toHaveLength(1);
  });

  it("concurrencia: dos cargas iguales a la vez (misma clave, con motivo) dejan UN comprobante", async () => {
    c.fijarLineaDeCondiciones(ENERO_RI_MARZO_MONO);
    const m = await armar();
    const pedido = {
      clave: nuevoId(),
      proveedorId: m.proveedor,
      factura: facturaA(m, "2026-01-10", {
        periodo: "2026-04",
        motivoDeCondicionDistinta: "Cambio de condición en marzo",
      }),
    };
    c.armarBarrera(2);
    let resultados;
    try {
      resultados = await Promise.all([
        c.casos.registrarFactura(m.e.operador, pedido),
        c.casos.registrarFactura(m.e.gerente, pedido),
      ]);
    } finally {
      c.soltarBarrera();
    }
    const ids = new Set(resultados.flatMap((r) => (r.ok ? [r.valor.comprobanteId] : [])));
    expect(ids.size).toBe(1);
    expect(await listaDeControl(m.e.empresa)).toHaveLength(1);
  });

  it("autorización: sin el permiso, el rechazo es el de siempre y no filtra si hacía falta motivo; un pedido con condición o estado propios los ignora", async () => {
    c.fijarLineaDeCondiciones(ENERO_RI_MARZO_MONO);
    const m = await armar();
    const factura = valorDe(await cargarFactura(m, "2026-01-10")).comprobanteId;
    const sinPermiso = await c.casos.registrarNotaDeCredito(m.e.operador, {
      clave: nuevoId(),
      proveedorId: m.proveedor,
      facturaId: factura,
      nota: notaA("NOTA_CREDITO_A", "2026-01-20", { periodo: "2026-04" }),
    });
    expect(codigo(sinPermiso)).toBe("SIN_PERMISO");
    const ajeno = valorDe(
      await cargarFactura(m, "2026-01-11", {
        condicionDeLaEmpresa: "EXENTO",
        condicionALaFecha: "EXENTO",
        condicionDelPeriodo: "EXENTO",
        estadoDeControl: "DISTINTA",
        creditoFiscalComputable: "0.00",
      }),
    ).comprobanteId;
    expect(await fila(ajeno)).toMatchObject({ credito: "210.00", condicion: RI, motivo: null });
  });

  it("base: la restricción impide un motivo sin condición registrada y una condición fuera de las tres", async () => {
    const m = await armar();
    const insertar = (condicion: string | null, motivo: string | null) =>
      c.dueno.query(
        `insert into comprobante_de_proveedor (id, empresa_id, proveedor_id, clase, tipo, punto_de_venta, numero, fecha_del_comprobante, neto_gravado, no_gravado, exento, iva, tributos_total,
           credito_fiscal_computable, total_calculado, total_segun_factura, proveedor_cuit, proveedor_razon_social, nivel, clave_idempotencia, huella, registrado_por,
           condicion_de_iva_a_la_fecha, motivo_de_condicion_distinta)
         values ($1, $2, $3, 'FACTURA', 'FACTURA_C', 5, $4, '2026-01-10', 100, 0, 0, 0, 0, 0, 100, 100, $5, 'Proveedor Sur', 'CON_COMPROBANTE', $6, $7, $8, $9, $10)`,
        [
          randomUUID(),
          m.e.empresa,
          m.proveedor,
          numeroUnico(),
          cuitUnico(),
          nuevoId(),
          "a".repeat(64),
          m.e.personaDelGerente,
          condicion,
          motivo,
        ],
      );
    await expect(insertar(null, "Un motivo")).rejects.toMatchObject({
      constraint: "cp_motivo_condicion_hay_ck",
    });
    await expect(insertar("CONSUMIDOR_FINAL", null)).rejects.toMatchObject({
      constraint: "cp_condicion_a_la_fecha_ck",
    });
    await expect(insertar(RI, "x".repeat(501))).rejects.toMatchObject({
      constraint: "cp_motivo_condicion_ck",
    });
    await insertar(RI, "Un motivo válido");
    await insertar(null, null);
  });

  it("espejo de la base: el conjunto de condiciones y el largo del motivo de la restricción son los de la primitiva, y la tabla sigue de solo inserción (salvo la anulación)", async () => {
    const definicion = async (nombre: string) =>
      (
        await c.filas<{ def: string }>(
          "select pg_get_constraintdef(oid) as def from pg_constraint where conname = $1 and conrelid = 'public.comprobante_de_proveedor'::regclass",
          [nombre],
        )
      )[0]?.def ?? "";
    const delConjunto = [
      ...(await definicion("cp_condicion_a_la_fecha_ck")).matchAll(/'([A-Z_]+)'/g),
    ]
      .map((m) => m[1])
      .sort();
    expect(delConjunto).toEqual([...CONDICIONES_DE_IVA_DE_LA_EMPRESA].sort());
    expect(await definicion("cp_motivo_condicion_ck")).toContain(
      `texto_de_catalogo_valido(motivo_de_condicion_distinta, ${MAXIMO_DEL_MOTIVO_DE_ANULACION})`,
    );

    // El disparador de solo inserción (compras_solo_cambia_estado) sigue cerrando todo menos el estado y la anulación, también las dos columnas nuevas.
    c.fijarLineaDeCondiciones(ENERO_RI_MARZO_MONO);
    const m = await armar();
    const id = valorDe(
      await cargarFactura(m, "2026-01-10", {
        periodo: "2026-04",
        motivoDeCondicionDistinta: "Cambio de condición en marzo",
      }),
    ).comprobanteId;
    for (const cambio of [
      "total_calculado = 1",
      "credito_fiscal_computable = 0",
      "condicion_de_iva_a_la_fecha = 'EXENTO'",
      "motivo_de_condicion_distinta = 'Otro motivo'",
      "motivo_de_condicion_distinta = null",
    ]) {
      await expect(
        c.dueno.query(`update comprobante_de_proveedor set ${cambio} where id = $1`, [id]),
        cambio,
      ).rejects.toThrow(/solo cambian el estado/);
    }
    await c.dueno.query(
      "update comprobante_de_proveedor set estado = 'ANULADO', anulado_por = $2, anulado_en = now(), motivo_de_anulacion = 'Se cargó mal' where id = $1",
      [id, m.e.personaDelGerente],
    );
    expect(await fila(id)).toMatchObject({ condicion: RI, motivo: "Cambio de condición en marzo" });
  });

  it("migración: lo cargado antes queda en nulo y se lee igual; la reversión frena con datos guardados y, en una base sin ellos, revierte limpio y vuelve a aplicar", async () => {
    const m = await armar();
    // Un comprobante «de antes» (sin las columnas nuevas): el código viejo no las escribía.
    const viejo = randomUUID();
    await c.dueno.query(
      `insert into comprobante_de_proveedor (id, empresa_id, proveedor_id, clase, tipo, punto_de_venta, numero, fecha_del_comprobante, neto_gravado, no_gravado, exento, iva, tributos_total,
         credito_fiscal_computable, total_calculado, total_segun_factura, proveedor_cuit, proveedor_razon_social, nivel, clave_idempotencia, huella, registrado_por)
       values ($1, $2, $3, 'FACTURA', 'FACTURA_C', 5, $4, '2026-01-10', 100, 0, 0, 0, 0, 0, 100, 100, $5, 'Proveedor Sur', 'CON_COMPROBANTE', $6, $7, $8)`,
      [
        viejo,
        m.e.empresa,
        m.proveedor,
        numeroUnico(),
        cuitUnico(),
        nuevoId(),
        "b".repeat(64),
        m.e.personaDelGerente,
      ],
    );
    expect(await fila(viejo)).toMatchObject({ condicion: null, motivo: null });

    const reversion = await readFile(join(CARPETA_DE_MIGRACIONES, REVERSION), "utf8");
    // Con una condición guardada en la base de la prueba: la reversión frena.
    c.fijarLineaDeCondiciones(ENERO_RI_MARZO_MONO);
    valorDe(await cargarFactura(m, "2026-01-10"));
    const cliente = new pg.Client({ connectionString: c.propia.base.dueno });
    await cliente.connect();
    try {
      await cliente.query("begin");
      await expect(cliente.query(reversion)).rejects.toMatchObject({ code: "55000" });
      await cliente.query("rollback");
      const columnas = await cliente.query(
        "select count(*)::int as n from information_schema.columns where table_name = 'comprobante_de_proveedor' and column_name in ('condicion_de_iva_a_la_fecha', 'motivo_de_condicion_distinta')",
      );
      expect(columnas.rows[0]).toEqual({ n: 2 });
    } finally {
      await cliente.end();
    }

    // En una base sin datos guardados: se revierte, se repite sin cambios y se vuelve a aplicar.
    const aparte = await crearBaseAparte(base as NonNullable<typeof base>);
    const limpio = new pg.Client({ connectionString: aparte.base.dueno });
    await limpio.connect();
    try {
      const estado = async () =>
        (
          await limpio.query<{ n: number; m: number }>(
            "select (select count(*)::int from information_schema.columns where table_name = 'comprobante_de_proveedor' and column_name in ('condicion_de_iva_a_la_fecha', 'motivo_de_condicion_distinta')) as n, (select count(*)::int from migracion where nombre = $1) as m",
            [MIGRACION],
          )
        ).rows[0];
      expect(await estado()).toEqual({ n: 2, m: 1 });
      await limpio.query(reversion);
      expect(await estado()).toEqual({ n: 0, m: 0 });
      await limpio.query(reversion);
      expect(await estado()).toEqual({ n: 0, m: 0 });
    } finally {
      await limpio.end();
    }
    try {
      await reaplicarMigraciones(aparte.base.dueno, CARPETA_DE_MIGRACIONES);
      const vuelta = new pg.Client({ connectionString: aparte.base.dueno });
      await vuelta.connect();
      try {
        const r = await vuelta.query(
          "select (select count(*)::int from information_schema.columns where table_name = 'comprobante_de_proveedor' and column_name in ('condicion_de_iva_a_la_fecha', 'motivo_de_condicion_distinta')) as n, (select count(*)::int from migracion where nombre = $1) as m",
          [MIGRACION],
        );
        expect(r.rows[0]).toEqual({ n: 2, m: 1 });
      } finally {
        await vuelta.end();
      }
    } finally {
      await aparte.destruir();
    }
  });

  describe("con los datos fiscales REALES de la base", () => {
    afterEach(() => c.usarLaCondicionReal(false));

    /** Una versión CONFIRMADA de los datos fiscales del emisor principal: confirmada en `confirmadaEn` y vigente desde `desde` (la base impide una vigencia anterior a la confirmación). */
    const sembrarVersion = async (
      m: M,
      numero: number,
      condicion: string,
      desde: string,
      confirmadaEn: string,
    ) => {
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
        [id, m.e.empresa, emisor, condicion, domicilio, m.e.personaDelGerente],
      );
      await c.dueno.query(
        `update datos_fiscales set estado = 'CONFIRMADA', numero = $3, vigente_desde = $4::timestamptz, confirmada_en = $5::timestamptz, confirmada_por = $2, motivo = 'alta' where id = $1`,
        [id, m.e.personaDelGerente, numero, desde, confirmadaEn],
      );
    };

    it("el crédito sale de las versiones confirmadas de CADA empresa: una inscripta y otra monotributista no se mezclan", async () => {
      c.usarLaCondicionReal(true);
      const a = await armar();
      const b = await armar();
      await sembrarVersion(a, 1, RI, "2026-01-01T03:00:00Z", "2025-12-20T12:00:00Z");
      await sembrarVersion(b, 1, MONO, "2026-01-01T03:00:00Z", "2025-12-20T12:00:00Z");
      const deA = valorDe(await cargarFactura(a, "2026-02-10")).comprobanteId;
      const deB = valorDe(await cargarFactura(b, "2026-02-10")).comprobanteId;
      expect(await fila(deA)).toMatchObject({ credito: "210.00", condicion: RI });
      expect(await fila(deB)).toMatchObject({ credito: "0.00", condicion: MONO });
    });

    it("sin versión confirmada a la fecha del comprobante (solo una posterior): se carga marcada y sin crédito (DEC-COM-272)", async () => {
      c.usarLaCondicionReal(true);
      const m = await armar();
      await sembrarVersion(m, 1, RI, "2026-06-01T03:00:00Z", "2026-05-20T12:00:00Z");
      expect(codigo(await cargarFactura(m, "2026-02-10"))).toBe("ok");
      expect(
        await c.filas(
          "select datos_fiscales_sin_confirmar as marca, credito_fiscal_computable::text as credito from comprobante_de_proveedor where empresa_id = $1",
          [m.e.empresa],
        ),
      ).toEqual([{ marca: true, credito: "0.00" }]);
    });

    it("concurrencia: cargar una nota mientras se confirma una versión de datos fiscales deja un resultado coherente (con una versión o con la otra), nunca un estado a medias", async () => {
      c.usarLaCondicionReal(true);
      for (let ronda = 0; ronda < Math.min(RONDAS, 10); ronda++) {
        const m = await armar();
        await sembrarVersion(m, 1, RI, "2026-01-01T03:00:00Z", "2025-12-20T12:00:00Z");
        const factura = valorDe(await cargarFactura(m, "2026-01-10")).comprobanteId;
        const clave = nuevoId();
        // Nota de enero imputada a abril: con solo la versión inscripta no hay diferencia; con la versión monotributista desde marzo, sí.
        const nota = notaA("NOTA_CREDITO_A", "2026-01-20", { periodo: "2026-04" });
        const antes = await conteo(m);
        const [carga] = await Promise.all([
          cargarNC(m, factura, nota, clave),
          sembrarVersion(m, 2, MONO, "2026-03-01T03:00:00Z", "2026-02-15T12:00:00Z"),
        ]);
        if (carga.ok) {
          // Vio solo la versión vieja: sin diferencia, sin motivo, crédito como inscripta, y una sola fila.
          expect(await fila(carga.valor.comprobanteId)).toMatchObject({
            credito: "21.00",
            condicion: RI,
            motivo: null,
          });
        } else {
          // Vio la nueva: la diferencia pide motivo y no escribe nada (o perdió la carrera y se reintenta con la misma clave).
          expect(
            codigo(carga) === "MOTIVO_DE_CONDICION_REQUERIDO" || agotadaEnElResultado(carga),
            JSON.stringify(carga),
          ).toBe(true);
          // Lo único que cambia es lo que escribió la confirmación concurrente (su versión y su domicilio): la carga rechazada no escribió nada. El conteo se toma con la confirmación ya terminada, así que esas dos filas siempre están.
          expect(diferenciaDeConteos(antes, await conteo(m))).toEqual({
            datos_fiscales: 1,
            domicilio: 1,
          });
        }
        if (!carga.ok) {
          // Con la versión nueva ya confirmada, la misma nota con su motivo y la MISMA clave entra: el rechazo no la consumió.
          valorDe(
            await cargarNC(
              m,
              factura,
              { ...nota, motivoDeCondicionDistinta: "Cambio de condición en marzo" },
              clave,
            ),
          );
        }
        const notas = await c.filas<{ n: string }>(
          "select count(*)::text as n from comprobante_de_proveedor where empresa_id = $1 and clase = 'NOTA_DE_CREDITO'",
          [m.e.empresa],
        );
        expect(notas[0]?.n).toBe("1");
      }
    });
  });
});
