import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { codigoDe } from "./concurrencia-apoyo";
import { nuevoId, valorDe } from "./clientes-apoyo";
import { cuitUnico } from "./entorno";
import {
  montarCompras,
  type EscenarioDeCompras,
  type MontajeDeCompras,
} from "./compras-casos-apoyo";
import { numeroUnico } from "./unicos";
import {
  crearCuentaDelProveedor,
  type DependenciasDeCuentaDelProveedor,
} from "../../src/composicion/cuenta-del-proveedor";

/**
 * El aislamiento ENTRE SUCURSALES de las lecturas del proveedor (decisión del dueño, 05/12/2026): la ficha («Facturas y notas» y «Qué le compramos», con costos) y el listado de facturas del proveedor muestran SOLO lo
 * de las sucursales del alcance de quien mira. Un operador de una sucursal no ve nada de la otra; quien tiene varias ve la UNIÓN; «TODAS» ve todo; sin alcance, nada (cerrado); otra empresa no ve nada. Una lectura que no
 * puede decir de qué sucursal es un comprobante lo oculta. El saldo y el estado de cuenta siguen exigiendo permiso de empresa. Todo contra la base real y los casos de uso reales.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 600_000 });

describe.skipIf(base === null)(
  "compras: lo del proveedor se ve solo en el alcance de sucursales",
  () => {
    let c: MontajeDeCompras;
    let cuentas: ReturnType<typeof crearCuentaDelProveedor>;
    beforeAll(async () => {
      if (base === null) return;
      c = await montarCompras(base);
      cuentas = crearCuentaDelProveedor({
        transacciones: c.entorno as unknown as DependenciasDeCuentaDelProveedor["transacciones"],
        reglas: c.reglas,
      });
    });
    afterAll(async () => {
      if (base !== null) await c.cerrar();
    });

    /** Una empresa con dos sucursales («Casa central», donde está asignado el operador, y «Norte»), un proveedor y DOS productos: uno que se compra solo en Norte y otro solo en Casa central. */
    const armar = async () => {
      const e: EscenarioDeCompras = await c.escenario();
      valorDe(
        await c.casos.configurarCompras(e.gerente, {
          nivel: "CON_COMPROBANTE",
          versionEsperada: 1,
        }),
      );
      const deposito = await c.deposito(e);
      const depositoDeNorte = await c.deposito({ empresa: e.empresa, sucursal: e.otraSucursal });
      const propio = await c.articulo(e, { unidadBase: "GRAMO", dimension: "MASA" });
      const ajeno = await c.articulo(e, { unidadBase: "GRAMO", dimension: "MASA" });
      const proveedor = await c.proveedor(e.operador, { condicionIva: "RESPONSABLE_INSCRIPTO" });
      valorDe(await c.casos.agregarPuntoDeVenta(e.gerente, { parteId: proveedor, numero: 5 }));
      const cuit = cuitUnico();
      const rubro = valorDe(
        await c.casos.crearRubroDeGasto(e.gerente, { id: nuevoId(), nombre: "Electricidad" }),
      ).rubro.id;
      /** Una compra con su factura en la sucursal dada. */
      const comprar = async (
        sucursalId: string,
        depositoId: string,
        producto: string,
        numero: number,
      ) =>
        valorDe(
          await c.casos.registrarCompraConFactura(e.gerente, {
            clave: nuevoId(),
            sucursalId,
            proveedorId: proveedor,
            depositoId,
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
            factura: {
              tipo: "FACTURA_A",
              puntoDeVenta: 5,
              numero,
              fecha: "2026-10-10",
              lineas: [{ renglon: 1, cantidadFacturada: "2000", precioNeto: "1", alicuota: "21" }],
              totalSegunFactura: "2420.00",
              cuitDelProveedor: cuit,
            },
          }),
        ).comprobanteId as string;
      const nota = async (facturaId: string) =>
        valorDe(
          await c.casos.registrarNotaDeCredito(e.gerente, {
            clave: nuevoId(),
            proveedorId: proveedor,
            facturaId,
            nota: {
              tipo: "NOTA_CREDITO_A",
              puntoDeVenta: 5,
              numero: numeroUnico(),
              fecha: "2026-11-10",
              importes: [{ alicuota: "0", neto: "200.00" }],
              totalSegunNota: "200.00",
            },
          }),
        ).comprobanteId as string;
      const gasto = async (imputaciones: readonly { sucursalId: string; porcentaje: string }[]) =>
        valorDe(
          await c.casos.registrarGasto(e.gerente, {
            clave: nuevoId(),
            proveedorId: proveedor,
            gasto: {
              tipo: "FACTURA_A",
              puntoDeVenta: 5,
              numero: numeroUnico(),
              fecha: "2026-10-15",
              vencimientoDePago: "2026-11-15",
              renglones: [{ rubroId: rubro, neto: "1000.00", alicuota: "21" }],
              percepciones: null,
              totalSegunFactura: "1210.00",
              cuitDelProveedor: cuit,
              imputaciones,
            },
          }),
        ).comprobanteId as string;

      const facturaPropia = await comprar(e.sucursal, deposito, propio.producto, 101);
      const facturaAjena = await comprar(e.otraSucursal, depositoDeNorte, ajeno.producto, 202);
      const notaPropia = await nota(facturaPropia);
      const notaAjena = await nota(facturaAjena);
      const gastoPropio = await gasto([{ sucursalId: e.sucursal, porcentaje: "100" }]);
      const gastoAjeno = await gasto([{ sucursalId: e.otraSucursal, porcentaje: "100" }]);
      const gastoRepartido = await gasto([
        { sucursalId: e.sucursal, porcentaje: "50" },
        { sucursalId: e.otraSucursal, porcentaje: "50" },
      ]);
      const gastoCentral = await gasto([{ sucursalId: e.sucursal, porcentaje: "100" }]);
      return {
        e,
        proveedor,
        propio,
        ajeno,
        facturaPropia,
        facturaAjena,
        notaPropia,
        notaAjena,
        gastoPropio,
        gastoAjeno,
        gastoRepartido,
        gastoCentral,
      };
    };
    type M = Awaited<ReturnType<typeof armar>>;

    const comprobantesQueVe = async (quien: EscenarioDeCompras["gerente"], m: M) =>
      valorDe(await c.consultas.comprobantesDelProveedor(quien, { parteId: m.proveedor }))
        .map((f) => f.id)
        .sort();
    const productosQueVe = async (quien: EscenarioDeCompras["gerente"], m: M) =>
      valorDe(await c.consultas.fichaDelProveedorParaCompras(quien, { parteId: m.proveedor }))
        .queLeCompramos.map((o) => o.productoId)
        .sort();
    const ordenados = (ids: readonly string[]) => [...ids].sort();

    it("el operador de Casa central ve SOLO sus comprobantes y sus costos: ni la factura, ni la nota, ni el gasto, ni lo que se compró en Norte", async () => {
      const m = await armar();
      // Lo propio: la factura y la nota de Casa central, el gasto imputado 100 % a Casa central (dos veces: el repartido NO cae todo en su alcance, así que no lo ve).
      expect(await comprobantesQueVe(m.e.operador, m)).toEqual(
        ordenados([m.facturaPropia, m.notaPropia, m.gastoPropio, m.gastoCentral]),
      );
      // «Qué le compramos» (con costos): solo el producto que se compró en su sucursal.
      expect(await productosQueVe(m.e.operador, m)).toEqual([m.propio.producto]);
      // Nada de Norte, en ninguna forma.
      const visibles = await comprobantesQueVe(m.e.operador, m);
      for (const ajeno of [m.facturaAjena, m.notaAjena, m.gastoAjeno, m.gastoRepartido]) {
        expect(visibles).not.toContain(ajeno);
      }
    });

    it("el operador de Norte ve lo de Norte y nada de Casa central (el espejo)", async () => {
      const m = await armar();
      const persona = m.e.personaDelOperador;
      c.alcances.set(persona, [m.e.otraSucursal]);
      try {
        expect(await comprobantesQueVe(m.e.operador, m)).toEqual(
          ordenados([m.facturaAjena, m.notaAjena, m.gastoAjeno]),
        );
        expect(await productosQueVe(m.e.operador, m)).toEqual([m.ajeno.producto]);
      } finally {
        c.alcances.delete(persona);
      }
    });

    it("quien tiene varias sucursales ve la UNIÓN; el gasto repartido solo lo ve quien alcanza a todas las sucursales de su reparto", async () => {
      const m = await armar();
      const persona = m.e.personaDelOperador;
      c.alcances.set(persona, [m.e.sucursal, m.e.otraSucursal]);
      try {
        expect(await comprobantesQueVe(m.e.operador, m)).toEqual(
          ordenados([
            m.facturaPropia,
            m.notaPropia,
            m.facturaAjena,
            m.notaAjena,
            m.gastoPropio,
            m.gastoCentral,
            m.gastoAjeno,
            m.gastoRepartido,
          ]),
        );
        expect(await productosQueVe(m.e.operador, m)).toEqual(
          ordenados([m.propio.producto, m.ajeno.producto]),
        );
      } finally {
        c.alcances.delete(persona);
      }
    });

    it("con alcance sobre TODAS (gerente y administrador) ve todo el proveedor, costos incluidos", async () => {
      const m = await armar();
      const todos = ordenados([
        m.facturaPropia,
        m.facturaAjena,
        m.notaPropia,
        m.notaAjena,
        m.gastoPropio,
        m.gastoAjeno,
        m.gastoRepartido,
        m.gastoCentral,
      ]);
      for (const quien of [m.e.gerente, m.e.administrador]) {
        expect(await comprobantesQueVe(quien, m)).toEqual(todos);
        expect(await productosQueVe(quien, m)).toEqual(
          ordenados([m.propio.producto, m.ajeno.producto]),
        );
      }
    });

    it("las notas: el operador de Casa central no lista, ni abre por identificador, ni ve por su factura las notas ni los importes de Norte; el gerente sí", async () => {
      const m = await armar();
      const operador = m.e.operador;
      const listadas = async (quien: typeof operador) =>
        valorDe(
          await c.consultas.listarNotasDeCredito(quien, { proveedorId: m.proveedor } as never),
        )
          .filas.map((f) => f.comprobanteId)
          .sort();
      expect(await listadas(operador)).toEqual([m.notaPropia]);
      expect(await listadas(m.e.gerente)).toEqual(ordenados([m.notaPropia, m.notaAjena]));
      expect(
        valorDe(await c.consultas.obtenerNotaDeCredito(operador, { comprobanteId: m.notaAjena })),
      ).toBeNull();
      expect(
        valorDe(await c.consultas.obtenerNotaDeCredito(operador, { comprobanteId: m.notaPropia })),
      ).not.toBeNull();
      // Lo mismo que una nota que no existe: no hay forma de distinguirlas.
      expect(
        valorDe(await c.consultas.obtenerNotaDeCredito(operador, { comprobanteId: nuevoId() })),
      ).toBeNull();
      expect(
        valorDe(
          await c.consultas.notasDeLaFactura(operador, { facturaId: m.facturaAjena } as never),
        ),
      ).toBeNull();
      expect(
        valorDe(
          await c.consultas.notasDeLaFactura(operador, { facturaId: m.facturaPropia } as never),
        ),
      ).not.toBeNull();
      expect(
        valorDe(
          await c.consultas.notasDeLaFactura(m.e.gerente, { facturaId: m.facturaAjena } as never),
        ),
      ).not.toBeNull();
    });

    it("SIN alcance (lista vacía) no ve nada: ni comprobantes ni costos; cierra y no se cae", async () => {
      const m = await armar();
      const persona = m.e.personaDelOperador;
      c.alcances.set(persona, []);
      try {
        expect(await comprobantesQueVe(m.e.operador, m)).toEqual([]);
        expect(await productosQueVe(m.e.operador, m)).toEqual([]);
      } finally {
        c.alcances.delete(persona);
      }
    });

    it("otra empresa no ve nada de este proveedor: ni comprobantes ni costos, igual que si no existiera", async () => {
      const m = await armar();
      const ajena = await c.escenario();
      expect(await comprobantesQueVe(ajena.gerente, m)).toEqual([]);
      expect(await productosQueVe(ajena.gerente, m)).toEqual([]);
      const inexistente = nuevoId();
      expect(
        valorDe(
          await c.consultas.comprobantesDelProveedor(ajena.gerente, { parteId: inexistente }),
        ),
      ).toEqual([]);
    });

    it("el mismo resultado vacío si el comprobante existe en otra sucursal que si no existiera: no hay forma de distinguirlos", async () => {
      const m = await armar();
      const solo = await c.escenario();
      const proveedorSinNada = await c.proveedor(solo.operador, {
        condicionIva: "RESPONSABLE_INSCRIPTO",
      });
      // Un proveedor al que solo se le compró en Norte, visto desde Casa central, es indistinguible de uno al que nunca se le compró.
      const soloNorte = await c.proveedor(m.e.operador, { condicionIva: "RESPONSABLE_INSCRIPTO" });
      valorDe(await c.casos.agregarPuntoDeVenta(m.e.gerente, { parteId: soloNorte, numero: 5 }));
      const deposito = await c.deposito({ empresa: m.e.empresa, sucursal: m.e.otraSucursal });
      valorDe(
        await c.casos.registrarCompraConFactura(m.e.gerente, {
          clave: nuevoId(),
          sucursalId: m.e.otraSucursal,
          proveedorId: soloNorte,
          depositoId: deposito,
          renglones: [
            {
              productoId: m.ajeno.producto,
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
            numero: 303,
            fecha: "2026-10-10",
            lineas: [{ renglon: 1, cantidadFacturada: "2000", precioNeto: "1", alicuota: "21" }],
            totalSegunFactura: "2420.00",
            cuitDelProveedor: cuitUnico(),
          },
        }),
      );
      const vistoDesdeCasaCentral = valorDe(
        await c.consultas.comprobantesDelProveedor(m.e.operador, { parteId: soloNorte }),
      );
      const sinNada = valorDe(
        await c.consultas.comprobantesDelProveedor(solo.operador, { parteId: proveedorSinNada }),
      );
      expect(vistoDesdeCasaCentral).toEqual(sinNada);
      expect(
        valorDe(
          await c.consultas.fichaDelProveedorParaCompras(m.e.operador, { parteId: soloNorte }),
        ).queLeCompramos,
      ).toEqual([]);
    });

    it("el saldo y el estado de cuenta del proveedor siguen exigiendo permiso de empresa: el operador, rechazado antes de leer", async () => {
      const m = await armar();
      expect(
        codigoDe(
          await cuentas.estadoDeCuentaDelProveedor(m.e.operador, { proveedorId: m.proveedor }),
        ),
      ).toBe("SIN_PERMISO");
      expect(
        codigoDe(
          await cuentas.saldoPorSucursalDelProveedor(m.e.operador, { proveedorId: m.proveedor }),
        ),
      ).toBe("SIN_PERMISO");
      expect(codigoDe(await cuentas.proveedoresConSaldo(m.e.operador))).toBe("SIN_PERMISO");
    });
  },
);
