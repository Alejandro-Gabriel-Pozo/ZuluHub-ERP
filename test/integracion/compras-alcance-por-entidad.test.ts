import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import type { ContextoOperativo } from "../../src/contexto/contexto";
import { nuevoId, valorDe } from "./clientes-apoyo";
import { montarCompras, type MontajeDeCompras } from "./compras-casos-apoyo";
import { armar as armarTresVias, conDiferencias } from "./compras-diferencias-apoyo";
import {
  armarMundo,
  gastoDe,
  pagoACuenta,
  retencion,
  type MundoDePagos,
} from "./compras-pago-a-cuenta-apoyo";
import { codigoDe } from "./concurrencia-apoyo";
import { cuitUnico } from "./entorno";
import { numeroUnico } from "./unicos";

/**
 * El filtro de alcance de las consultas de Compras que mueven plata, con la base real: quien no alcanza la sucursal del dato (o es de otra empresa, aunque sepa su identificador) no lo ve.
 * Previene: que una consulta por identificador, o una lista, muestre compras, facturas, diferencias o retenciones de una sucursal o de una empresa ajenas.
 * Cada caso mira primero que quien SÍ alcanza ve algo: sin eso, una consulta que no devuelve nunca nada pasaría igual.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 600_000 });

describe.skipIf(base === null)("compras: alcance de las consultas por entidad", () => {
  let c: MontajeDeCompras;
  beforeAll(async () => {
    if (base === null) return;
    c = await montarCompras(base);
    c.encenderPerilla("recepcion_separada");
    c.encenderPerilla("conciliacion_de_tres_vias");
  });
  afterAll(async () => {
    if (base !== null) await c.cerrar();
  });

  /** El administrador de la empresa, pero asignado solo a la OTRA sucursal (donde no está el dato). */
  const soloLaOtra = (e: MundoDePagos["e"]): ContextoOperativo => {
    if (e.administrador.personaId === null) throw new Error("sin persona");
    c.alcances.set(e.administrador.personaId, [e.otraSucursal]);
    return e.administrador;
  };

  describe("tres vías: diferencias, conciliaciones y recepción separada", () => {
    const armado = async () => {
      const x = await conDiferencias(await armarTresVias(c));
      const [recepcion] = await c.filas<{ id: string }>(
        "select id from recepcion where empresa_id = $1",
        [x.e.empresa],
      );
      const ajena = await c.escenario();
      return { x, recepcionId: recepcion?.id as string, ajena };
    };

    it("comprobantesConDiferenciasSinResolver: solo dentro del alcance y de la empresa", async () => {
      const { x, ajena } = await armado();
      const pedir = (quien: ContextoOperativo) =>
        c.consultas.comprobantesConDiferenciasSinResolver(quien, { comprobanteIds: [x.factura] });
      expect(valorDe(await pedir(x.e.gerente))).toEqual([x.factura]);
      expect(valorDe(await pedir(soloLaOtra(x.e)))).toEqual([]);
      await c.casos.configurarCompras(ajena.gerente, { nivel: "TRES_VIAS", versionEsperada: 1 });
      expect(valorDe(await pedir(ajena.gerente))).toEqual([]);
    });

    it("conciliacionesDeFactura: fuera del alcance no lista ninguna; otra empresa no ve la factura", async () => {
      const { x, ajena } = await armado();
      const pedir = (quien: ContextoOperativo) =>
        c.consultas.conciliacionesDeFactura(quien, { comprobanteId: x.factura });
      expect(valorDe(await pedir(x.e.gerente))).toHaveLength(1);
      expect(valorDe(await pedir(soloLaOtra(x.e)))).toEqual([]);
      expect(valorDe(await pedir(ajena.gerente))).toBeNull();
    });

    it("fichaDeRecepcionSeparada: fuera del alcance y para otra empresa es inexistente", async () => {
      const { x, recepcionId, ajena } = await armado();
      const pedir = (quien: ContextoOperativo) =>
        c.consultas.fichaDeRecepcionSeparada(quien, { recepcionId });
      expect(valorDe(await pedir(x.e.gerente))).not.toBeNull();
      expect(valorDe(await pedir(soloLaOtra(x.e)))).toBeNull();
      expect(valorDe(await pedir(ajena.gerente))).toBeNull();
    });
  });

  describe("compra en la sucursal", () => {
    const armado = async (nivel: "COMPRA_SIMPLE" | "CON_COMPROBANTE") => {
      const m = await armarMundo(c);
      if (nivel === "CON_COMPROBANTE") {
        valorDe(await c.casos.configurarCompras(m.e.gerente, { nivel, versionEsperada: 1 }));
      }
      const deposito = await c.deposito(m.e);
      const { producto } = await c.articulo(m.e, { unidadBase: "GRAMO", dimension: "MASA" });
      const compra = {
        clave: nuevoId(),
        sucursalId: m.e.sucursal,
        proveedorId: m.proveedor,
        depositoId: deposito,
        renglones: [
          {
            productoId: producto,
            unidadDeCompraId: "KILOGRAMO",
            cantidad: "2",
            precioPor: "UNIDAD",
            unidadDePrecioId: "KILOGRAMO",
            precio: "1000",
          },
        ],
      };
      return { m, compra, ajena: await c.escenario() };
    };

    it("comprasSinPrecio: la lista trae solo las compras de las sucursales del alcance y de la empresa", async () => {
      const { m, compra, ajena } = await armado("COMPRA_SIMPLE");
      const renglones = compra.renglones.map((r) => ({ ...r, precio: null }));
      const { recepcionId } = valorDe(
        await c.casos.registrarCompra(m.e.operador, { ...compra, renglones }),
      );
      const pedir = async (quien: ContextoOperativo) =>
        valorDe(await c.consultas.comprasSinPrecio(quien)).map((x) => x.recepcionId);
      expect(await pedir(m.e.gerente)).toEqual([recepcionId]);
      expect(await pedir(soloLaOtra(m.e))).toEqual([]);
      expect(await pedir(ajena.gerente)).toEqual([]);
    });

    it("comprasParaDevolver: no ofrece líneas de una sucursal fuera del alcance ni de otra empresa", async () => {
      const { m, compra, ajena } = await armado("COMPRA_SIMPLE");
      valorDe(await c.casos.registrarCompra(m.e.operador, compra));
      const pedir = async (quien: ContextoOperativo) =>
        valorDe(
          await c.consultas.comprasParaDevolver(quien, {
            proveedorId: m.proveedor,
            sucursalId: m.e.sucursal,
          }),
        ).lineas;
      expect(await pedir(m.e.gerente)).toHaveLength(1);
      // Pedir la sucursal ajena no la suma al alcance.
      expect(await pedir(soloLaOtra(m.e))).toEqual([]);
      expect(await pedir(ajena.gerente)).toEqual([]);
    });

    it("queHayQueDeshacerAntesDeCambiarElComprobante: la recepción ajena es inexistente", async () => {
      const { m, compra, ajena } = await armado("CON_COMPROBANTE");
      const { recepcionId } = valorDe(
        await c.casos.registrarCompraConFactura(m.e.operador, {
          ...compra,
          factura: {
            tipo: "FACTURA_A",
            puntoDeVenta: 5,
            numero: numeroUnico(),
            fecha: "2026-10-10",
            lineas: [{ renglon: 1, cantidadFacturada: "2000", precioNeto: "1", alicuota: "21" }],
            totalSegunFactura: "2420.00",
            cuitDelProveedor: cuitUnico(),
          },
        }),
      );
      const pedir = (quien: ContextoOperativo) =>
        c.consultas.queHayQueDeshacerAntesDeCambiarElComprobante(quien, { recepcionId });
      expect(valorDe(await pedir(m.e.gerente))).not.toBeNull();
      expect(valorDe(await pedir(soloLaOtra(m.e)))).toBeNull();
      expect(valorDe(await pedir(ajena.gerente))).toBeNull();
    });
  });

  describe("de toda la empresa: exigen todas las sucursales", () => {
    it("facturasPediblesDelProveedor: con alcance parcial se rechaza; otra empresa no ve las facturas", async () => {
      const m = await armarMundo(c);
      const gasto = await gastoDe(c, m, "1000", "1210.00");
      const ajena = await c.escenario();
      const pedir = (quien: ContextoOperativo) =>
        c.consultas.facturasPediblesDelProveedor(quien, { proveedorId: m.proveedor });
      expect(valorDe(await pedir(m.e.gerente)).facturas.map((f) => f.comprobanteId)).toEqual([
        gasto,
      ]);
      expect(codigoDe(await pedir(soloLaOtra(m.e)))).toBe("SUCURSAL_FUERA_DE_ALCANCE");
      const deOtra = await pedir(ajena.gerente);
      expect(deOtra.ok ? deOtra.valor.facturas : []).toEqual([]);
    });

    it("retencionesConDatosIncompletos: con alcance parcial se rechaza; otra empresa no ve ninguna", async () => {
      const m = await armarMundo(c);
      valorDe(
        await c.casos.declararPagoACuenta(
          m.e.gerente,
          pagoACuenta(m, { retenciones: [retencion({ importe: "10.00" })] }) as never,
        ),
      );
      const ajena = await c.escenario();
      const pedir = (quien: ContextoOperativo) =>
        c.consultas.retencionesConDatosIncompletos(quien, {
          desde: "2026-10-01",
          hasta: "2026-10-31",
        });
      expect(valorDe(await pedir(m.e.gerente)).filas).toHaveLength(1);
      expect(codigoDe(await pedir(soloLaOtra(m.e)))).toBe("SUCURSAL_FUERA_DE_ALCANCE");
      expect(valorDe(await pedir(ajena.gerente)).filas).toEqual([]);
    });
  });
});
