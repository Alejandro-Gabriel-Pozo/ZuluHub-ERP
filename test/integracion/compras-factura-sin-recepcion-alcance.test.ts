import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { nuevoId, valorDe } from "./clientes-apoyo";
import { cuitUnico } from "./entorno";
import {
  montarCompras,
  type EscenarioDeCompras,
  type MontajeDeCompras,
} from "./compras-casos-apoyo";
import { numeroUnico } from "./unicos";

/**
 * PR-FUGA-2 (DEC-COM-106, confirmada por el dueño el 05/12/2026): una factura de mercadería SIN recepción ni conciliación todavía no es de ninguna sucursal; la ve QUIEN LA CARGÓ y quien tiene alcance sobre TODAS las
 * sucursales, y nadie más (ni otro operador de la misma sucursal, ni uno de otra). Al recibirse o conciliarse pasa a regirse por la sucursal de la recepción y deja de depender de quién la cargó. Una nota se rige por la misma regla
 * (quien registró la nota o su factura). Lectura pura: sin persona, nada. Contra la base real y los casos de uso reales.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 600_000 });

describe.skipIf(base === null)(
  "compras: la factura sin recepción la ve quien la cargó o TODAS",
  () => {
    let c: MontajeDeCompras;
    beforeAll(async () => {
      if (base === null) return;
      c = await montarCompras(base);
      c.encenderPerilla("recepcion_separada");
    });
    afterAll(async () => {
      if (base !== null) await c.cerrar();
    });

    /** Casa central («Centro»: el operador del escenario) y Norte («Terminal»), con un operador de Terminal y otro operador de Centro. */
    const armar = async () => {
      const e: EscenarioDeCompras = await c.escenario();
      valorDe(
        await c.casos.configurarCompras(e.gerente, {
          nivel: "RECEPCION_SEPARADA",
          versionEsperada: 1,
        }),
      );
      const deposito = await c.deposito(e);
      const harina = await c.articulo(e, { unidadBase: "GRAMO", dimension: "MASA" });
      const proveedor = await c.proveedor(e.operador, { condicionIva: "RESPONSABLE_INSCRIPTO" });
      valorDe(await c.casos.agregarPuntoDeVenta(e.gerente, { parteId: proveedor, numero: 5 }));
      const operadorDeTerminal = await c.operadorEn(e, e.otraSucursal);
      const otroOperadorDeCentro = await c.operadorEn(e, e.sucursal);
      return {
        e,
        deposito,
        harina,
        proveedor,
        cuit: cuitUnico(),
        operadorDeTerminal,
        otroOperadorDeCentro,
      };
    };
    type M = Awaited<ReturnType<typeof armar>>;

    const cargar = async (m: M, quien: EscenarioDeCompras["operador"], gramos = 1000) =>
      valorDe(
        await c.casos.registrarFactura(quien, {
          clave: nuevoId(),
          proveedorId: m.proveedor,
          factura: {
            tipo: "FACTURA_A",
            puntoDeVenta: 5,
            numero: numeroUnico(),
            fecha: "2026-10-10",
            lineas: [
              {
                productoId: m.harina.producto,
                cantidadFacturada: String(gramos),
                precioNeto: "1",
                alicuota: "21",
              },
            ],
            totalSegunFactura: (gramos * 1.21).toFixed(2),
            cuitDelProveedor: m.cuit,
          },
        }),
      ).comprobanteId;
    const notaDe = async (m: M, quien: EscenarioDeCompras["gerente"], facturaId: string) =>
      valorDe(
        await c.casos.registrarNotaDeCredito(quien, {
          clave: nuevoId(),
          proveedorId: m.proveedor,
          facturaId,
          nota: {
            tipo: "NOTA_CREDITO_A",
            puntoDeVenta: 5,
            numero: numeroUnico(),
            fecha: "2026-11-10",
            importes: [{ alicuota: "0", neto: "100.00" }],
            totalSegunNota: "100.00",
          },
        }),
      ).comprobanteId;
    /** Recibe 1 kg en Casa central, lo confirma y concilia la factura contra esa recepción. */
    const recibirYConciliar = async (m: M, facturaId: string) => {
      const r = valorDe(
        await c.casos.registrarRecepcion(m.e.operador, {
          clave: nuevoId(),
          sucursalId: m.e.sucursal,
          proveedorId: m.proveedor,
          renglones: [
            {
              productoId: m.harina.producto,
              unidadDeCompraId: "KILOGRAMO",
              cantidad: "1",
              precioPor: "UNIDAD",
              unidadDePrecioId: "KILOGRAMO",
              precio: "1000",
            },
          ],
          controles: [],
        }),
      );
      valorDe(
        await c.casos.confirmarRecepcion(m.e.gerente, {
          recepcionId: r.recepcionId,
          depositoId: m.deposito,
        }),
      );
      valorDe(
        await c.casos.conciliarFactura(m.e.gerente, {
          clave: nuevoId(),
          comprobanteId: facturaId,
          asignaciones: [
            {
              lineaDeFactura: 1,
              recepcionId: r.recepcionId,
              lineaDeRecepcion: 1,
              cantidad: "1000",
            },
          ],
        }),
      );
    };

    /** Todo lo que se ve de esa factura, por cada camino: la ficha del proveedor, la lista del proveedor, `/compras/facturas` y el detalle por identificador. */
    const caminos = async (m: M, quien: EscenarioDeCompras["operador"], facturaId: string) => ({
      fichaDelProveedor: valorDe(
        await c.consultas.comprobantesDelProveedor(quien, { parteId: m.proveedor }),
      ).some((f) => f.id === facturaId),
      listaDeFacturas: valorDe(
        await c.consultas.listarFacturasSeparadas(quien, { proveedorId: m.proveedor }),
      ).filas.some((f) => f.comprobanteId === facturaId),
      detalle:
        valorDe(await c.consultas.fichaDeFacturaSeparada(quien, { comprobanteId: facturaId })) !==
        null,
    });
    const vista = { fichaDelProveedor: true, listaDeFacturas: true, detalle: true };
    const oculta = { fichaDelProveedor: false, listaDeFacturas: false, detalle: false };

    it("el caso del dueño: la ve quien la cargó y TODAS; no la ve un operador de Terminal ni otro operador de Centro, por ningún camino", async () => {
      const m = await armar();
      const factura = await cargar(m, m.e.operador);
      expect(await caminos(m, m.e.operador, factura)).toEqual(vista);
      expect(await caminos(m, m.e.gerente, factura)).toEqual(vista);
      expect(await caminos(m, m.e.administrador, factura)).toEqual(vista);
      // Terminal: ni en la ficha, ni en la lista, ni por el enlace directo a su detalle (igual que un id que no existe).
      expect(await caminos(m, m.operadorDeTerminal, factura)).toEqual(oculta);
      // Otro operador de la MISMA sucursal que la cargó: tener alcance de Centro no alcanza.
      expect(await caminos(m, m.otroOperadorDeCentro, factura)).toEqual(oculta);
      expect(
        valorDe(
          await c.consultas.fichaDeFacturaSeparada(m.operadorDeTerminal, {
            comprobanteId: factura,
          }),
        ),
      ).toEqual(
        valorDe(
          await c.consultas.fichaDeFacturaSeparada(m.operadorDeTerminal, {
            comprobanteId: nuevoId(),
          }),
        ),
      );
    });

    it("el alcance de quien la cargó no hace falta: la ve aunque su alcance sea solo otra sucursal; y con alcance VACÍO no ve nada, ni lo suyo", async () => {
      const m = await armar();
      const factura = await cargar(m, m.operadorDeTerminal);
      expect(await caminos(m, m.operadorDeTerminal, factura)).toEqual(vista);
      expect(await caminos(m, m.e.operador, factura)).toEqual(oculta);
      const persona = m.operadorDeTerminal.personaId as string;
      c.alcances.set(persona, []);
      try {
        expect(await caminos(m, m.operadorDeTerminal, factura)).toEqual(oculta);
      } finally {
        c.alcances.delete(persona);
      }
    });

    it("al recibirse y conciliarse en Centro pasa a regirse por la sucursal de la recepción: la ve Centro (cualquier operador), Terminal sigue sin verla, y quien la cargó en Terminal deja de verla", async () => {
      const m = await armar();
      const deTerminal = await cargar(m, m.operadorDeTerminal);
      const deCentro = await cargar(m, m.e.operador);
      await recibirYConciliar(m, deTerminal);
      await recibirYConciliar(m, deCentro);
      for (const factura of [deTerminal, deCentro]) {
        expect(await caminos(m, m.e.operador, factura)).toEqual(vista);
        expect(await caminos(m, m.otroOperadorDeCentro, factura)).toEqual(vista);
        expect(await caminos(m, m.operadorDeTerminal, factura)).toEqual(oculta);
        expect(await caminos(m, m.e.gerente, factura)).toEqual(vista);
      }
    });

    it("las notas se rigen por la misma regla: las ve quien registró la nota o su factura, y TODAS; no un operador de otra sucursal ni otro de la misma", async () => {
      const m = await armar();
      const factura = await cargar(m, m.e.operador);
      const nota = await notaDe(m, m.e.gerente, factura);
      const enLista = async (quien: EscenarioDeCompras["operador"]) =>
        valorDe(
          await c.consultas.listarNotasDeCredito(quien, { proveedorId: m.proveedor }),
        ).filas.some((f) => f.comprobanteId === nota);
      const enDetalle = async (quien: EscenarioDeCompras["operador"]) =>
        valorDe(await c.consultas.obtenerNotaDeCredito(quien, { comprobanteId: nota })) !== null;
      const porFactura = async (quien: EscenarioDeCompras["operador"]) =>
        valorDe(await c.consultas.notasDeLaFactura(quien, { facturaId: factura })) !==
        null;
      // La registró el gerente (TODAS) sobre una factura cargada por el operador de Centro: la ve el operador (cargó la factura).
      for (const ver of [enLista, enDetalle, porFactura]) {
        expect(await ver(m.e.operador)).toBe(true);
        expect(await ver(m.e.gerente)).toBe(true);
        expect(await ver(m.operadorDeTerminal)).toBe(false);
        expect(await ver(m.otroOperadorDeCentro)).toBe(false);
      }
    });

    it("los totales no incluyen lo que no se ve: la ficha del proveedor del operador de Terminal no trae la factura ni sus notas", async () => {
      const m = await armar();
      const factura = await cargar(m, m.e.operador);
      await notaDe(m, m.e.gerente, factura);
      expect(
        valorDe(
          await c.consultas.comprobantesDelProveedor(m.operadorDeTerminal, {
            parteId: m.proveedor,
          }),
        ),
      ).toEqual([]);
      expect(
        valorDe(
          await c.consultas.comprobantesDelProveedor(m.e.gerente, { parteId: m.proveedor }),
        ).map((f) => f.id),
      ).toContain(factura);
    });

    it("aislamiento entre empresas: la factura sin recepción de una empresa no se ve desde otra, ni siquiera con TODAS", async () => {
      const m = await armar();
      const factura = await cargar(m, m.e.operador);
      const otra = await armar();
      expect(await caminos(otra, otra.e.gerente, factura)).toEqual(oculta);
      expect(
        valorDe(
          await c.consultas.comprobantesDelProveedor(otra.e.gerente, { parteId: m.proveedor }),
        ),
      ).toEqual([]);
    });

    it("sin persona en el contexto no se ve nada de esa rama (cierra y no se cae)", async () => {
      const m = await armar();
      const factura = await cargar(m, m.e.operador);
      const sinPersona = {
        ...m.e.operador,
        personaId: null,
      } as unknown as EscenarioDeCompras["operador"];
      const r = await c.consultas.comprobantesDelProveedor(sinPersona, { parteId: m.proveedor });
      expect(r.ok ? r.valor.some((f) => f.id === factura) : false).toBe(false);
    });
  },
);
