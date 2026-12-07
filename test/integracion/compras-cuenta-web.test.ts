import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import {
  anularUnPagoACuenta,
  aplicarUnAnticipo,
  cargarLosAnticiposDelComprobante,
  completarLosDatosDeUnaRetencion,
  deshacerUnaAplicacion,
  retencionesConDatosIncompletos,
  anularUnaRetencion,
  cargarLaCuentaDelProveedor,
  pagarACuenta,
  registrarUnAnticipo,
  type DependenciasDeCuentaDelProveedorWeb,
} from "../../src/composicion/cuenta-del-proveedor-web";
import type { Respuesta } from "../../src/capacidades/experiencia/respuesta";
import { nuevoId } from "./clientes-apoyo";
import { montarCompras, type MontajeDeCompras } from "./compras-casos-apoyo";
import {
  armarMundo,
  gastoDe,
  lecturas,
  retencion,
  type MundoDePagos,
} from "./compras-pago-a-cuenta-apoyo";

/**
 * Compras CP-2c-1: «Pagar a cuenta», «Registrar anticipo» y anular un pago o una retención para la pantalla, con la base real y conexiones reales. IDEMPOTENCIA (el mismo envío dos veces, también a la vez: UN pago, UNA
 * auditoría; anular dos veces: UNA anulación; lo repetido se devuelve como `yaExistia`, no como error), CONCURRENCIA (dos envíos simultáneos con la misma clave), ATOMICIDAD (un rechazo no deja nada a medias), autorización (el
 * operador no puede, validado en el servidor aunque el navegador mande el pedido), aislamiento entre empresas, lista de permitidos (un campo de más no llega) y las lecturas de la sección «Pagos» (pagos con retenciones y facturas
 * abiertas por vencimiento, con lo pendiente al centavo).
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 300_000 });
/** El dato de una respuesta de la pantalla (`{ ok, dato }`); un rechazo es un error de la prueba. */
function dato<T>(r: Respuesta<T>): T {
  if (!r.ok) throw new Error(`la respuesta fue un rechazo: ${JSON.stringify(r.error)}`);
  return r.dato;
}
const esGenerico = (r: unknown) =>
  expect(r).toMatchObject({ ok: false, error: { codigo: "COMPRAS_ACCION_NO_PERMITIDA" } });
/** Sin permiso el servidor rechaza; la pantalla lo ve como el genérico (o el código del guard, según la capa): nunca un texto por motivo. */
const sinPermiso = (r: unknown) =>
  expect(r).toMatchObject({
    ok: false,
    error: {
      codigo: expect.stringMatching(/^(COMPRAS_ACCION_NO_PERMITIDA|SIN_PERMISO)$/) as unknown,
    },
  });

describe.skipIf(base === null)("composición web: la cuenta del proveedor", () => {
  let c: MontajeDeCompras;
  let d: DependenciasDeCuentaDelProveedorWeb;
  let l: ReturnType<typeof lecturas>;
  const registrados: string[] = [];

  beforeAll(async () => {
    if (base === null) return;
    c = await montarCompras(base);
    l = lecturas(c);
    d = {
      casosDeUso: () => c.casos,
      consultas: () => c.consultas,
      respuesta: { registrar: (x) => registrados.push(x) },
    };
  });
  afterAll(async () => {
    if (base !== null) await c.cerrar();
  });

  const pedido = (m: MundoDePagos, extra: Record<string, unknown> = {}) => ({
    clave: nuevoId(),
    proveedorId: m.proveedor,
    fechaDePago: "2026-10-11",
    medios: [{ medio: "TRANSFERENCIA", importe: "1000.00" }],
    loMasAntiguo: true,
    ...extra,
  });
  const auditorias = async (m: MundoDePagos, accion: string) =>
    (await c.auditoria(m.e.empresa, accion)).length;
  const pagos = (m: MundoDePagos) =>
    l.cuantos("pago_a_proveedor", "empresa_id = $1 and anula_a is null", [m.e.empresa]);
  const nada = async (m: MundoDePagos) =>
    expect([await pagos(m), await auditorias(m, "PAGO_A_CUENTA_DECLARADO")]).toEqual([0, 0]);

  it("IDEMPOTENCIA: el mismo pedido dos veces es UN pago; la segunda vuelve como «ya estaba», no como error", async () => {
    const m = await armarMundo(c);
    await gastoDe(c, m, "826.45", "1000.00");
    const p = pedido(m);
    const primera = dato(await pagarACuenta(d, m.e.gerente, p));
    const segunda = dato(await pagarACuenta(d, m.e.gerente, p));
    expect(primera).toMatchObject({ yaExistia: false, excedente: "0.00" });
    expect(segunda).toMatchObject({ yaExistia: true, pagoId: primera.pagoId });
    expect(await pagos(m)).toBe(1);
    expect(await auditorias(m, "PAGO_A_CUENTA_DECLARADO")).toBe(1);
  });

  it("CONCURRENCIA: tres envíos a la vez con la misma clave dejan UN pago y UNA auditoría", async () => {
    const m = await armarMundo(c);
    await gastoDe(c, m, "826.45", "1000.00");
    const p = pedido(m);
    const rs = await Promise.all([
      pagarACuenta(d, m.e.gerente, p),
      pagarACuenta(d, m.e.gerente, p),
      pagarACuenta(d, m.e.gerente, p),
    ]);
    const ids = new Set(rs.filter((r) => r.ok).map((r) => (r.ok ? r.dato.pagoId : "")));
    expect(ids.size).toBe(1);
    expect(rs.filter((r) => r.ok && !r.dato.yaExistia)).toHaveLength(1);
    expect(await pagos(m)).toBe(1);
    expect(await auditorias(m, "PAGO_A_CUENTA_DECLARADO")).toBe(1);
  });

  it("la misma clave con otro contenido es el genérico y no escribe un segundo pago", async () => {
    const m = await armarMundo(c);
    await gastoDe(c, m, "826.45", "1000.00");
    const p = pedido(m);
    dato(await pagarACuenta(d, m.e.gerente, p));
    esGenerico(
      await pagarACuenta(d, m.e.gerente, {
        ...p,
        medios: [{ medio: "TRANSFERENCIA", importe: "999.00" }],
      }),
    );
    expect(await pagos(m)).toBe(1);
  });

  it("AUTORIZACIÓN: el operador no puede pagar a cuenta ni registrar un anticipo, aunque mande el pedido, y no queda nada", async () => {
    const m = await armarMundo(c);
    await gastoDe(c, m, "826.45", "1000.00");
    sinPermiso(await pagarACuenta(d, m.e.operador, pedido(m)));
    sinPermiso(
      await registrarUnAnticipo(d, m.e.operador, {
        clave: nuevoId(),
        proveedorId: m.proveedor,
        fechaDePago: "2026-10-11",
        medios: [{ medio: "TRANSFERENCIA", importe: "500.00" }],
        reparto: [{ sucursalId: m.e.sucursal, porcentaje: "100" }],
      }),
    );
    await nada(m);
  });

  it("AISLAMIENTO: otra empresa no puede pagar a un proveedor que no es suyo ni leer su cuenta", async () => {
    const m = await armarMundo(c);
    const ajena = await armarMundo(c);
    await gastoDe(c, m, "826.45", "1000.00");
    // El proveedor de otra empresa «no existe» para esta: se rechaza (con el código de proveedor no encontrado) y no se escribe nada.
    expect(await pagarACuenta(d, ajena.e.gerente, pedido(m))).toMatchObject({ ok: false });
    await nada(m);
    const leida = await cargarLaCuentaDelProveedor(d, ajena.e.gerente, m.proveedor);
    if (leida.ok) {
      expect(leida.dato.pagos).toEqual([]);
      expect(leida.dato.facturas).toEqual([]);
    }
  });

  it("LISTA DE PERMITIDOS: un campo de más (empresa, importe, sucursal) hace inválido el pedido y no escribe", async () => {
    const m = await armarMundo(c);
    await gastoDe(c, m, "826.45", "1000.00");
    for (const extra of [
      { empresaId: m.e.empresa },
      { importe: "1.00" },
      { sucursalId: m.e.sucursal },
    ]) {
      esGenerico(await pagarACuenta(d, m.e.gerente, pedido(m, extra)));
    }
    await nada(m);
  });

  it("ATOMICIDAD: efectivo sin caja abierta no deja pago, ni asientos, ni auditoría", async () => {
    const m = await armarMundo(c);
    await gastoDe(c, m, "826.45", "1000.00");
    esGenerico(
      await pagarACuenta(
        d,
        m.e.gerente,
        pedido(m, { medios: [{ medio: "EFECTIVO", importe: "1000.00" }] }),
      ),
    );
    await nada(m);
  });

  it("DINERO: transferido más retención cancela la factura y el excedente de un anticipo queda a favor", async () => {
    const m = await armarMundo(c);
    const f = await gastoDe(c, m, "826.45", "1000.00");
    const r = dato(
      await pagarACuenta(
        d,
        m.e.gerente,
        pedido(m, {
          medios: [{ medio: "TRANSFERENCIA", importe: "900.00" }],
          retenciones: [{ tipo: "GANANCIAS", importe: "100.00" }],
          loMasAntiguo: undefined,
          imputaciones: [{ comprobanteId: f, importe: "1000.00" }],
        }),
      ),
    );
    expect(r.excedente).toBe("0.00");
    expect(await l.pendiente(f)).toBe("0.00");
    const a = dato(
      await registrarUnAnticipo(d, m.e.gerente, {
        clave: nuevoId(),
        proveedorId: m.proveedor,
        fechaDePago: "2026-10-11",
        medios: [{ medio: "TRANSFERENCIA", importe: "500.00" }],
        reparto: [
          { sucursalId: m.e.sucursal, porcentaje: "60" },
          { sucursalId: m.e.otraSucursal, porcentaje: "40" },
        ],
      }),
    );
    expect(a.excedente).toBe("500.00");
  });

  it("un reparto del anticipo que no suma 100 es el genérico y no escribe", async () => {
    const m = await armarMundo(c);
    esGenerico(
      await registrarUnAnticipo(d, m.e.gerente, {
        clave: nuevoId(),
        proveedorId: m.proveedor,
        fechaDePago: "2026-10-11",
        medios: [{ medio: "TRANSFERENCIA", importe: "500.00" }],
        reparto: [
          { sucursalId: m.e.sucursal, porcentaje: "60" },
          { sucursalId: m.e.otraSucursal, porcentaje: "30" },
        ],
      }),
    );
    expect(await pagos(m)).toBe(0);
  });

  it("anular un pago: dos envíos a la vez con la misma clave son UNA anulación; repetir devuelve «ya estaba»; el operador no puede", async () => {
    const m = await armarMundo(c);
    await gastoDe(c, m, "826.45", "1000.00");
    const pago = dato(
      await pagarACuenta(
        d,
        m.e.gerente,
        pedido(m, { retenciones: [{ tipo: "SUSS", importe: "10.00" }] }),
      ),
    );
    const anular = { clave: nuevoId(), pagoId: pago.pagoId, motivo: "Se cargó dos veces" };
    sinPermiso(await anularUnPagoACuenta(d, m.e.operador, anular));
    expect(await auditorias(m, "PAGO_A_CUENTA_ANULADO")).toBe(0);
    const rs = await Promise.all([
      anularUnPagoACuenta(d, m.e.gerente, anular),
      anularUnPagoACuenta(d, m.e.gerente, anular),
    ]);
    expect(rs.every((r) => r.ok)).toBe(true);
    expect(rs.filter((r) => r.ok && !r.dato.yaExistia)).toHaveLength(1);
    expect(dato(await anularUnPagoACuenta(d, m.e.gerente, anular))).toEqual({ yaExistia: true });
    expect(await auditorias(m, "PAGO_A_CUENTA_ANULADO")).toBe(1);
  });

  it("anular una retención: UNA anulación aunque se repita; el pago sigue vigente", async () => {
    const m = await armarMundo(c);
    await gastoDe(c, m, "826.45", "1000.00");
    const pago = dato(
      await pagarACuenta(
        d,
        m.e.gerente,
        pedido(m, { retenciones: [retencion({ importe: "50.00" })] }),
      ),
    );
    const leida = dato(await cargarLaCuentaDelProveedor(d, m.e.gerente, m.proveedor));
    const retencionId = leida.pagos[0]?.retenciones[0]?.retencionId ?? "";
    expect(leida.pagos[0]).toMatchObject({ pagoId: pago.pagoId, estado: "VIGENTE" });
    const anular = { clave: nuevoId(), retencionId, motivo: "Mal cargada" };
    expect(dato(await anularUnaRetencion(d, m.e.gerente, anular))).toEqual({ yaExistia: false });
    expect(dato(await anularUnaRetencion(d, m.e.gerente, anular))).toEqual({ yaExistia: true });
    const despues = dato(await cargarLaCuentaDelProveedor(d, m.e.gerente, m.proveedor));
    expect(despues.pagos[0]?.estado).toBe("VIGENTE");
    expect(despues.pagos[0]?.retenciones[0]?.estado).toBe("ANULADA");
  });

  it("LECTURA: las facturas abiertas salen por vencimiento con lo pendiente exacto, y un pago parcial lo baja al centavo", async () => {
    const m = await armarMundo(c);
    const tarde = await gastoDe(c, m, "826.45", "1000.00", { vencimientoDePago: "2026-12-20" });
    const temprano = await gastoDe(c, m, "413.22", "500.00", { vencimientoDePago: "2026-11-01" });
    const antes = dato(await cargarLaCuentaDelProveedor(d, m.e.gerente, m.proveedor));
    expect(antes.facturas.map((f) => [f.comprobanteId, f.pendiente])).toEqual([
      [temprano, "500.00"],
      [tarde, "1000.00"],
    ]);
    dato(
      await pagarACuenta(
        d,
        m.e.gerente,
        pedido(m, {
          medios: [{ medio: "TRANSFERENCIA", importe: "200.10" }],
          loMasAntiguo: undefined,
          imputaciones: [{ comprobanteId: temprano, importe: "200.10" }],
        }),
      ),
    );
    const despues = dato(await cargarLaCuentaDelProveedor(d, m.e.gerente, m.proveedor));
    expect(despues.facturas.map((f) => f.pendiente)).toEqual(["299.90", "1000.00"]);
    expect(despues.pagos).toHaveLength(1);
  });

  it("las lecturas son del gerente y del administrador: el operador recibe SIN_PERMISO y nada de dinero", async () => {
    const m = await armarMundo(c);
    await gastoDe(c, m, "826.45", "1000.00");
    sinPermiso(await cargarLaCuentaDelProveedor(d, m.e.operador, m.proveedor));
  });

  describe("aplicar y deshacer un anticipo, completar datos (CP-2c-2)", () => {
    const anticipo = async (m: MundoDePagos, importe: string) =>
      dato(
        await registrarUnAnticipo(d, m.e.gerente, {
          clave: nuevoId(),
          proveedorId: m.proveedor,
          fechaDePago: "2026-10-11",
          medios: [{ medio: "TRANSFERENCIA", importe }],
          reparto: [{ sucursalId: m.e.sucursal, porcentaje: "100" }],
        }),
      ).pagoId;
    const aplicaciones = async (m: MundoDePagos, comprobanteId: string) =>
      dato(await cargarLosAnticiposDelComprobante(d, m.e.gerente, comprobanteId));

    it("IDEMPOTENCIA y CONCURRENCIA: aplicar con la misma clave, también a la vez, es UNA aplicación; lo repetido vuelve como «ya estaba»", async () => {
      const m = await armarMundo(c);
      const f = await gastoDe(c, m, "826.45", "1000.00");
      const a = await anticipo(m, "600.00");
      const p = { clave: nuevoId(), pagoId: a, comprobanteId: f, importe: "250.55" };
      const rs = await Promise.all([
        aplicarUnAnticipo(d, m.e.gerente, p),
        aplicarUnAnticipo(d, m.e.gerente, p),
        aplicarUnAnticipo(d, m.e.gerente, p),
      ]);
      expect(rs.every((r) => r.ok)).toBe(true);
      expect(rs.filter((r) => r.ok && !r.dato.yaExistia)).toHaveLength(1);
      expect(dato(await aplicarUnAnticipo(d, m.e.gerente, p))).toEqual({ yaExistia: true });
      expect(await auditorias(m, "ANTICIPO_APLICADO_A_FACTURA")).toBe(1);
      const lo = await aplicaciones(m, f);
      expect(lo.aplicaciones.pendiente).toBe("749.45");
      expect(lo.aplicaciones.aplicaciones.map((x) => [x.pagoId, x.aplicado])).toEqual([
        [a, "250.55"],
      ]);
      expect(await l.pendiente(f)).toBe("749.45");
    });

    it("AUTORIZACIÓN: el operador no aplica ni deshace ni lee; el que aplica no puede pasar de lo abierto del anticipo", async () => {
      const m = await armarMundo(c);
      const f = await gastoDe(c, m, "826.45", "1000.00");
      const a = await anticipo(m, "100.00");
      const e = { clave: nuevoId(), pagoId: a, comprobanteId: f, importe: "10.00" };
      sinPermiso(await aplicarUnAnticipo(d, m.e.operador, e));
      sinPermiso(await cargarLosAnticiposDelComprobante(d, m.e.operador, f));
      esGenerico(
        await aplicarUnAnticipo(d, m.e.gerente, { ...e, clave: nuevoId(), importe: "100.01" }),
      );
      esGenerico(
        await aplicarUnAnticipo(d, m.e.gerente, { ...e, clave: nuevoId(), empresaId: m.e.empresa }),
      );
      expect(await auditorias(m, "ANTICIPO_APLICADO_A_FACTURA")).toBe(0);
      expect((await aplicaciones(m, f)).aplicaciones.aplicaciones).toEqual([]);
    });

    it("deshacer: UNA vez aunque se toque dos o a la vez, con motivo; la deuda vuelve; el operador no puede", async () => {
      const m = await armarMundo(c);
      const f = await gastoDe(c, m, "826.45", "1000.00");
      const a = await anticipo(m, "600.00");
      dato(
        await aplicarUnAnticipo(d, m.e.gerente, {
          clave: nuevoId(),
          pagoId: a,
          comprobanteId: f,
          importe: "300.00",
        }),
      );
      const p = { clave: nuevoId(), pagoId: a, comprobanteId: f, motivo: "Factura equivocada" };
      sinPermiso(await deshacerUnaAplicacion(d, m.e.operador, p));
      esGenerico(
        await deshacerUnaAplicacion(d, m.e.gerente, { ...p, clave: nuevoId(), motivo: "" }),
      );
      const rs = await Promise.all([
        deshacerUnaAplicacion(d, m.e.gerente, p),
        deshacerUnaAplicacion(d, m.e.gerente, p),
      ]);
      expect(rs.every((r) => r.ok)).toBe(true);
      expect(rs.filter((r) => r.ok && !r.dato.yaExistia)).toHaveLength(1);
      expect(await auditorias(m, "APLICACION_DE_ANTICIPO_DESHECHA")).toBe(1);
      expect(await l.pendiente(f)).toBe("1000.00");
      expect((await aplicaciones(m, f)).aplicaciones.aplicaciones).toEqual([]);
    });

    it("COMPLETAR: lo que faltaba se completa sin motivo; repetir es «ya estaba»; con la versión vieja es el genérico; pisar lo informado pide motivo; el listado lo refleja", async () => {
      const m = await armarMundo(c);
      await gastoDe(c, m, "826.45", "1000.00");
      dato(
        await pagarACuenta(
          d,
          m.e.gerente,
          pedido(m, {
            retenciones: [{ tipo: "SUSS", importe: "10.00", numeroDeCertificado: "A-1" }],
          }),
        ),
      );
      const periodo = { desde: "2026-10-01", hasta: "2026-10-31" };
      const antes = dato(await retencionesConDatosIncompletos(d, m.e.gerente, periodo));
      const fila = antes.filas.find((x) => x.proveedorId === m.proveedor);
      expect(fila).toMatchObject({ versionDeLosDatos: 0 });
      const retencionId = fila?.retencionId as string;
      const e = { clave: nuevoId(), retencionId, versionVista: 0, regimen: "830" };
      sinPermiso(await completarLosDatosDeUnaRetencion(d, m.e.operador, e));
      expect(dato(await completarLosDatosDeUnaRetencion(d, m.e.gerente, e))).toEqual({
        yaExistia: false,
      });
      expect(dato(await completarLosDatosDeUnaRetencion(d, m.e.gerente, e))).toEqual({
        yaExistia: true,
      });
      // Otra persona ya completó: quien ve la versión 0 recibe el genérico y no escribe.
      esGenerico(
        await completarLosDatosDeUnaRetencion(d, m.e.gerente, {
          ...e,
          clave: nuevoId(),
          base: "100.00",
        }),
      );
      // Pisar un dato ya informado sin motivo se rechaza; con motivo se acepta.
      const pisa = { clave: nuevoId(), retencionId, versionVista: 1, numeroDeCertificado: "A-2" };
      esGenerico(await completarLosDatosDeUnaRetencion(d, m.e.gerente, pisa));
      dato(
        await completarLosDatosDeUnaRetencion(d, m.e.gerente, {
          ...pisa,
          clave: nuevoId(),
          motivo: "Estaba mal",
        }),
      );
      expect(await auditorias(m, "RETENCION_DATOS_COMPLETADOS")).toBe(2);
      const despues = dato(await retencionesConDatosIncompletos(d, m.e.gerente, periodo));
      expect(despues.filas.find((x) => x.retencionId === retencionId)).toMatchObject({
        versionDeLosDatos: 2,
        datos: { numeroDeCertificado: "A-2", regimenOCodigo: "830" },
      });
    });

    it("el listado de incompletas: el operador no lo lee, un campo de más se rechaza y no escribe nada", async () => {
      const m = await armarMundo(c);
      sinPermiso(await retencionesConDatosIncompletos(d, m.e.operador, {}));
      esGenerico(await retencionesConDatosIncompletos(d, m.e.gerente, { empresaId: m.e.empresa }));
    });
  });
});
