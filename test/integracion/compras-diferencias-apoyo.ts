import { valorDe, nuevoId } from "./clientes-apoyo";
import { comprobanteDeBase } from "./compras-apoyo";
import type { EscenarioDeCompras, MontajeDeCompras } from "./compras-casos-apoyo";
import { cuitUnico } from "./entorno";
import { numeroUnico } from "./unicos";

/**
 * Armado de las diferencias de la conciliación para las pruebas de los vínculos con documentos (PR-COM-DIF, DIF-1): una empresa en tres vías, una conciliación real con dos diferencias de más y los
 * documentos (notas de crédito) con SQL del dueño. Lo usan `compras-diferencias-esperando-migracion.test.ts` (la base) y `compras-diferencias-vinculos.test.ts` (los casos de uso).
 */

export type Escenario = Awaited<ReturnType<typeof armar>>;
/** Una empresa en N4 con un proveedor, harina en gramos y una orden PEDIDA de 10000 g a $ 1,20 el gramo. */
export async function armar(m: MontajeDeCompras) {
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
export async function conDiferencias(x: Escenario) {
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

export const esperar = async (x: Escenario, diferenciaId: string, resolucion = "NOTA_DE_CREDITO") =>
  valorDe(
    await x.m.casos.resolverDiferencia(x.e.gerente, {
      diferenciaId,
      resolucion,
      motivo: "Se pide el documento",
    }),
  );
export const notaDeCredito = (x: Escenario, neto = 1000) =>
  comprobanteDeBase(
    x.m.dueno,
    { empresa: x.e.empresa, persona: x.e.personaDelGerente },
    x.proveedor,
    { tipo: "NOTA_CREDITO_A", neto },
  );
