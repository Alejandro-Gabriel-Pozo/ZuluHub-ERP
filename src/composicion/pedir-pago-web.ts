import type { EstadoDeLaCuenta } from "../modulos/compras/publico";
import { z } from "zod";
import type { Respuesta } from "../capacidades/experiencia/respuesta";
import type { ContextoOperativo } from "../contexto/contexto";
import { etiquetaDelPedido, MAXIMO_DE_FACTURAS_DEL_PEDIDO } from "../modulos/compras/publico";
import type { DependenciasDeRespuesta } from "./a-respuesta";
import { identificador, leer, texto } from "./entradas-de-facturacion-lectura";
import { accionDeCompras } from "./errores-de-compras";
import type { Web } from "./web";

/**
 * «Pedir el pago de facturas a Administración» desde la web: leer lo que se puede pedir de un proveedor y enviarlo. El permiso, el alcance, lo pedible, los importes y la repetición segura (la clave del intento) los
 * decide `enviarPedidoDePago`. Acá solo: sin el correo y la recepción configurados el pedido se arma sin mandarlo (DEC-COM-276), y del navegador salen solo la clave ligada, la nota y las facturas con su importe.
 */
export type DependenciasDePedirPagoWeb = Readonly<{
  casosDeUso: () => Pick<
    ReturnType<Web["casosDeUsoDeCompras"]>,
    "enviarPedidoDePago" | "actualizarPedidoDePago"
  >;
  consultas: () => Pick<ReturnType<Web["consultasDeCompras"]>, "facturasPediblesDelProveedor">;
  envioConfigurado: () => boolean;
  respuesta: DependenciasDeRespuesta;
}>;

export type LoPedibleParaLaPantalla = Readonly<{
  proveedorNombre: string | null;
  hayDestinatario: boolean;
  /** Solo al actualizar un pedido: su nota. */
  nota?: string;
  /** `false`: el pedido se arma y no sale ningún correo. */
  porCorreo: boolean;
  /** Cómo está el CBU del proveedor, sin números: avisa antes de pedir. */
  cuentaBancaria: EstadoDeLaCuenta;
  facturas: readonly Readonly<{
    comprobanteId: string;
    tipo: string | null;
    puntoDeVenta: number | null;
    numero: number | null;
    vencimientoDePago: string | null;
    pendiente: string;
    /** La etiqueta del pedido cerrado en el que ya se pidió («PP-000001»), o `null`. */
    pedidoCerrado: string | null;
    /** Solo al actualizar un pedido: el importe que se propone. */
    sugerido?: string;
  }>[];
}>;

const forma = z.strictObject({
  clave: texto,
  nota: texto,
  facturas: z
    .array(z.strictObject({ comprobanteId: identificador, importe: texto }))
    .max(MAXIMO_DE_FACTURAS_DEL_PEDIDO),
  sinArchivosDe: z.array(identificador).max(1).optional(),
});

export function leerLoPedible(
  d: DependenciasDePedirPagoWeb,
  contexto: ContextoOperativo,
  proveedorId: string,
  reemplaza?: string,
): Promise<Respuesta<LoPedibleParaLaPantalla>> {
  return accionDeCompras(
    d.respuesta,
    { proveedorId, reemplaza },
    (crudo) =>
      leer(
        z.strictObject({ proveedorId: identificador, reemplaza: identificador.optional() }),
        crudo,
      ),
    async (entrada) => d.consultas().facturasPediblesDelProveedor(contexto, entrada),
    (salida) => ({
      proveedorNombre: salida.proveedorNombre,
      // Sin destinatario o sin correo el pedido se arma igual y no se manda.
      porCorreo: salida.hayDestinatario && d.envioConfigurado(),
      hayDestinatario: salida.hayDestinatario,
      cuentaBancaria: salida.cuentaBancaria,
      ...(salida.nota === undefined ? {} : { nota: salida.nota }),
      facturas: salida.facturas.map((f) => ({
        comprobanteId: f.comprobanteId,
        tipo: f.tipo,
        puntoDeVenta: f.puntoDeVenta,
        numero: f.numero,
        vencimientoDePago: f.vencimientoDePago,
        pendiente: f.pendiente,
        pedidoCerrado: f.pedidoCerrado === null ? null : etiquetaDelPedido(f.pedidoCerrado),
        ...(f.sugerido === undefined ? {} : { sugerido: f.sugerido }),
      })),
    }),
  );
}

export function pedirElPago(
  d: DependenciasDePedirPagoWeb,
  contexto: ContextoOperativo,
  crudo: unknown,
): Promise<Respuesta<Readonly<{ pedidos: number; pedidoSinCorreo: string | null }>>> {
  return accionDeCompras(
    d.respuesta,
    crudo,
    (entrada) => leer(forma, entrada),
    // `sinCorreo` lo pone el servidor: el formulario no puede mandarlo (la forma es estricta).
    async (entrada) =>
      d.casosDeUso().enviarPedidoDePago(contexto, { ...entrada, sinCorreo: !d.envioConfigurado() }),
    // Uno que no sale por correo se sigue desde su detalle (bajarlo, marcarlo).
    (salida) => ({
      pedidos: salida.pedidos.length,
      pedidoSinCorreo: salida.pedidos.find((p) => !p.porCorreo)?.pedidoId ?? null,
    }),
  );
}

/** Lo que le pasa al pedido o a sus facturas cuando otra persona se adelantó: se dice que los datos cambiaron, no el genérico. */
const CAMBIO_DE_OTRO: ReadonlySet<unknown> = new Set([
  "PEDIDO_DE_PAGO_YA_ANULADO",
  "PEDIDO_DE_PAGO_INVALIDO",
  "PEDIDO_DE_PAGO_FACTURA_NO_PEDIBLE",
  // Entró un pago con el formulario abierto: se dice y la página muestra el importe nuevo.
  "PEDIDO_DE_PAGO_EXCEDE_EL_SALDO",
]);

const formaDeActualizar = forma.extend({ pedidoId: identificador });

/** «Actualizar el importe» (DEC-COM-282): reemplaza el pedido frenado por uno con los importes que la persona confirma. */
export function actualizarElPedido(
  d: DependenciasDePedirPagoWeb,
  contexto: ContextoOperativo,
  crudo: unknown,
): Promise<Respuesta<Readonly<{ pedidoId: string }>>> {
  return accionDeCompras(
    d.respuesta,
    crudo,
    (entrada) => leer(formaDeActualizar, entrada),
    async (entrada) => {
      const r = await d
        .casosDeUso()
        .actualizarPedidoDePago(contexto, { ...entrada, sinCorreo: !d.envioConfigurado() });
      return !r.ok && CAMBIO_DE_OTRO.has(r.error)
        ? { ok: false as const, error: "FISCAL_VERSION_DESACTUALIZADA" as const }
        : r;
    },
    (salida) => ({ pedidoId: salida.pedidoId }),
  );
}
