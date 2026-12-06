import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { empresaId } from "../../src/primitivas/identificadores/marca";
import { ok } from "../../src/primitivas/resultado/resultado";
import { nuevoId, valorDe } from "./clientes-apoyo";
import {
  montarCompras,
  type EscenarioDeCompras,
  type MontajeDeCompras,
} from "./compras-casos-apoyo";
import { cuitUnico } from "./entorno";
import { numeroUnico } from "./unicos";

/**
 * Anonimizar a un proveedor con diferencias de la conciliación sin cerrar (DEC-CLI-001, fuente 7): una diferencia `ABIERTA` o `ESPERANDO_DOCUMENTO` de sus facturas impide con el motivo único
 * «operaciones pendientes»; resuelta o anulada ya no. Contra la base real, con los casos de uso de compras (la factura, la conciliación y la diferencia salen del flujo verdadero) y la
 * composición real de la anonimización.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 300_000, hookTimeout: 300_000 });
const PENDIENTES = { modulo: "compras", motivo: "OPERACIONES_PENDIENTES" };

let c: MontajeDeCompras;
type Escenario = Awaited<ReturnType<typeof armar>>;

/** Una empresa en N4 con un proveedor, harina en gramos y una orden PEDIDA de 10000 g a $ 1,20 el gramo. */
async function armar(m: MontajeDeCompras = c) {
  const e: EscenarioDeCompras = await m.escenario();
  valorDe(await m.casos.configurarCompras(e.gerente, { nivel: "TRES_VIAS", versionEsperada: 1 }));
  const harina = (await m.articulo(e, { unidadBase: "GRAMO", dimension: "MASA" })).producto;
  const proveedor = await m.proveedor(e.operador, { condicionIva: "RESPONSABLE_INSCRIPTO" });
  const deposito = await m.deposito(e);
  valorDe(await m.casos.agregarPuntoDeVenta(e.gerente, { parteId: proveedor, numero: 5 }));
  const ordenId = valorDe(
    await m.casos.crearOrden(e.gerente, {
      clave: nuevoId(),
      proveedorId: proveedor,
      sucursalId: e.sucursal,
      lineas: [{ productoId: harina, cantidad: "10000", precio: "1.2" }],
    }),
  ).ordenId;
  valorDe(await m.casos.pedirOrden(e.gerente, { ordenId }));
  return { m, e, harina, proveedor, deposito, ordenId, cuit: cuitUnico() };
}

/** Recibe 9,6 kg contra la orden, factura 10 kg a $ 1,25 y concilia: dos diferencias ABIERTAS, de más: $ 500,00 (cantidad) y $ 480,00 (precio). */
async function conDiferencias(x: Escenario) {
  const { m, e } = x;
  const r = valorDe(
    await m.casos.registrarRecepcion(e.operador, {
      clave: nuevoId(),
      sucursalId: e.sucursal,
      proveedorId: x.proveedor,
      renglones: [
        {
          productoId: x.harina,
          unidadDeCompraId: "KILOGRAMO",
          cantidad: "9.6",
          precioPor: "UNIDAD",
          unidadDePrecioId: "KILOGRAMO",
          precio: "1000",
        },
      ],
      contraOrden: [{ linea: 1, ordenId: x.ordenId, lineaDeOrden: 1 }],
    }),
  );
  valorDe(
    await m.casos.confirmarRecepcion(e.gerente, {
      recepcionId: r.recepcionId,
      depositoId: x.deposito,
    }),
  );
  const factura = valorDe(
    await m.casos.registrarFactura(e.operador, {
      clave: nuevoId(),
      proveedorId: x.proveedor,
      factura: {
        tipo: "FACTURA_A",
        puntoDeVenta: 5,
        numero: numeroUnico(),
        fecha: "2026-10-10",
        lineas: [
          { productoId: x.harina, cantidadFacturada: "10000", precioNeto: "1.25", alicuota: "21" },
        ],
        totalSegunFactura: "15125.00",
        cuitDelProveedor: x.cuit,
      },
    }),
  ).comprobanteId;
  const conciliacionId = valorDe(
    await m.casos.conciliarFactura(e.gerente, {
      clave: nuevoId(),
      comprobanteId: factura,
      asignaciones: [
        { lineaDeFactura: 1, recepcionId: r.recepcionId, lineaDeRecepcion: 1, cantidad: "9600" },
      ],
    }),
  ).conciliacionId;
  const filas = await m.filas<{ id: string; tipo: string }>(
    "select id, tipo from diferencia_de_compra where empresa_id = $1 order by tipo",
    [e.empresa],
  );
  return {
    ...x,
    factura,
    conciliacionId,
    cantidad: filas[0]?.id as string,
    precio: filas[1]?.id as string,
  };
}

describe.skipIf(base === null)(
  "compras: anonimizar a un proveedor con diferencias de conciliación",
  () => {
    beforeAll(async () => {
      if (base === null) return;
      c = await montarCompras(base);
      c.encenderPerilla("recepcion_separada");
      c.encenderPerilla("conciliacion_de_tres_vias");
    });
    afterAll(async () => {
      if (base === null) return;
      await c.cerrar();
    });

    const hay = (x: Escenario, proveedor: string) =>
      c.entorno.ejecutar({ contexto: x.e.gerente }, async (tx) =>
        ok(
          await tx.diferenciasDelProveedor.hayDiferenciaSinCerrar(
            empresaId(x.e.empresa),
            proveedor,
          ),
        ),
      );
    const estadoDe = async (id: string) =>
      (
        await c.filas<{ estado: string }>("select estado from diferencia_de_compra where id = $1", [
          id,
        ])
      )[0]?.estado;
    const pendientes = async (x: Escenario) => {
      const r = await c.clientes.anonimizarParte(x.e.gerente, {
        parteId: x.proveedor,
        motivo: "PEDIDO_DEL_TITULAR",
      });
      if (r.ok) throw new Error("se esperaba la anonimización impedida");
      return (r.error as unknown as { impedimentos: unknown[] }).impedimentos;
    };

    it("con diferencias ABIERTAS lo ve la pregunta y la anonimización queda impedida por «operaciones pendientes»; sin factura ni diferencias, no", async () => {
      const x = await conDiferencias(await armar());
      expect(await estadoDe(x.cantidad)).toBe("ABIERTA");
      expect(valorDe(await hay(x, x.proveedor))).toBe(true);
      expect(await pendientes(x)).toContainEqual(PENDIENTES);
      const otro = await c.proveedor(x.e.operador, { condicionIva: "RESPONSABLE_INSCRIPTO" });
      expect(valorDe(await hay(x, otro))).toBe(false);
    });

    it("ESPERANDO_DOCUMENTO sigue impidiendo; aceptadas todas las demás, mientras una espere el documento impide; recién cerradas las dos deja de impedir", async () => {
      const x = await conDiferencias(await armar());
      const resolver = async (diferenciaId: string, resolucion: string) =>
        valorDe(
          await c.casos.resolverDiferencia(x.e.gerente, {
            diferenciaId,
            resolucion,
            motivo: "Se resuelve",
          }),
        );
      await resolver(x.cantidad, "NOTA_DE_CREDITO");
      expect(await estadoDe(x.cantidad)).toBe("ESPERANDO_DOCUMENTO");
      // Una espera el documento y la otra sigue abierta: impide.
      expect(valorDe(await hay(x, x.proveedor))).toBe(true);
      await resolver(x.precio, "ACEPTADA");
      expect(await estadoDe(x.precio)).toBe("RESUELTA");
      // La que espera el documento sola alcanza para impedir.
      expect(valorDe(await hay(x, x.proveedor))).toBe(true);
      expect(await pendientes(x)).toContainEqual(PENDIENTES);
      // Anulada la diferencia que esperaba (la anula quien la manda: la base lo permite desde ESPERANDO_DOCUMENTO), ya no queda ninguna sin cerrar.
      await c.dueno.query(
        "update diferencia_de_compra set estado = 'ANULADA' where id = $1 and estado = 'ESPERANDO_DOCUMENTO'",
        [x.cantidad],
      );
      expect(await estadoDe(x.cantidad)).toBe("ANULADA");
      expect(valorDe(await hay(x, x.proveedor))).toBe(false);
    });

    it("las diferencias de otro proveedor o de otra empresa no cuentan", async () => {
      const x = await conDiferencias(await armar());
      const otra = await armar();
      expect(valorDe(await hay(x, x.proveedor))).toBe(true);
      expect(valorDe(await hay(otra, x.proveedor))).toBe(false);
      expect(valorDe(await hay(x, "no-es-un-uuid"))).toBe(false);
    });
  },
);
