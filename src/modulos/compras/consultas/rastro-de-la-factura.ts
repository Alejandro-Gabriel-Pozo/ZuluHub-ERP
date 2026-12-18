import type { ClaveAccion } from "../../../capacidades/modulos/catalogo";
import { exigirAcciones } from "../../../capacidades/permisos/exigir";
import type { ContextoOperativo } from "../../../contexto/contexto";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import type {
  DependenciasDeConsultasDeCompras,
  TxDeConsultasDeCompras,
} from "../casos-de-uso/contrato";
import type { ErrorDeCompras } from "../casos-de-uso/errores";
import { exigirAccesoParaVer } from "../casos-de-uso/guarda-de-adjuntos";
import {
  armarElRastro,
  type HechoDelRastro,
  type HechoLeido,
  type VistaDelRastro,
} from "../casos-de-uso/rastro-de-la-factura";
import { fichaDeFacturaSeparadaDentro } from "../casos-de-uso/lectura-de-factura";
import { esUuid } from "../persistencia/filas";
import { type Lector } from "./comun";

/** La acción declarada es la mínima (ver una factura); la guarda de ver la factura (`guarda-de-adjuntos.ts`) suma la del gasto si hace falta. */
const ACCION = ["comprobantes_de_proveedor.ver"] as const;

export type RastroDeLaFactura = Readonly<{
  vista: VistaDelRastro;
  hechos: readonly HechoDelRastro[];
}>;

/**
 * El rastro de una factura (dueño, 17/12/2026): quién y cuándo hizo cada cosa sobre ella, para que se vea si alguien tocó un pago. Pide lo mismo que ver la factura (`comprobantes_de_proveedor.ver`, su alcance de sucursal y, si es un
 * gasto, DEC-COM-177: la guarda de ver de los adjuntos, una sola) y NADA más: qué ve cada rol lo decide `armarElRastro` (quien tiene `pedidos_de_pago.ver` ve todo con su persona; el empleado solo el resultado, sin personas ni
 * correos). Sale de las tablas propias (pedido y sus correos, pago, conciliación, correcciones y la anulación de la factura); no toca la auditoría general. No incluye todavía los pagos a cuenta imputados a la factura.
 */
export function armarConsultasDelRastro(leer: Lector, d: DependenciasDeConsultasDeCompras) {
  return {
    rastroDeLaFactura(
      contexto: Parameters<Lector>[0],
      entrada: Readonly<{ comprobanteId: string }>,
    ) {
      return leer(
        contexto,
        ACCION,
        async (tx): Promise<Resultado<RastroDeLaFactura, ErrorDeCompras>> => {
          if (!esUuid(entrada.comprobanteId)) return err("COMPROBANTE_NO_ENCONTRADO");
          const exigir = (acciones: readonly [ClaveAccion, ...ClaveAccion[]]) =>
            exigirAcciones(d.reglas, acciones, () => tx.autorizacion.delActor(contexto)) as Promise<
              Resultado<null, ErrorDeCompras>
            >;
          const acceso = await exigirAccesoParaVer(
            { tx, contexto, exigir },
            { tipo: "COMPROBANTE", id: entrada.comprobanteId },
          );
          if (!acceso.ok) {
            // La factura de la empresa (recepción separada) no tiene sucursal: la ve quien ya la ve en su pantalla (la misma regla que el detalle: la cargó o recibió lo de ella en su alcance). Cualquier otro caso queda cerrado.
            const sinSucursal = acceso.error === "SUCURSAL_FUERA_DE_ALCANCE";
            const ficha = sinSucursal
              ? await fichaDeFacturaSeparadaDentro(tx, contexto, entrada)
              : null;
            if (ficha === null || !ficha.ok || ficha.valor === null) return acceso;
          }
          const vista: VistaDelRastro = (await exigir(["pedidos_de_pago.ver"])).ok
            ? "COMPLETA"
            : "DEL_EMPLEADO";
          return ok({
            vista,
            hechos: armarElRastro(await leerLosHechos(tx, contexto, entrada.comprobanteId), vista),
          });
        },
      ).then((r) => (r.ok ? r.valor : r));
    },
  };
}

/** Todo lo que las tablas dicen de la factura, sin filtrar: el filtro por vista es de `armarElRastro`. */
async function leerLosHechos(
  tx: TxDeConsultasDeCompras,
  contexto: ContextoOperativo,
  comprobanteId: string,
): Promise<readonly HechoLeido[]> {
  const { empresaId } = contexto;
  const hechos: HechoLeido[] = [];
  const comprobante = await tx.comprobantesDeProveedor.obtener(empresaId, comprobanteId);
  // La que nace sola con la compra (atajo) no la cargó una persona aparte: no es parte del historial.
  if (comprobante !== null && !comprobante.esAtajo) {
    hechos.push({
      tipo: "FACTURA_CARGADA",
      cuando: comprobante.registradoEn,
      persona: comprobante.registradoPor,
    });
  }
  if (comprobante !== null && comprobante.anuladoEn !== null && comprobante.anuladoPor !== null) {
    hechos.push({
      tipo: "FACTURA_ANULADA",
      cuando: comprobante.anuladoEn,
      persona: comprobante.anuladoPor,
    });
  }
  const recepcionId = await tx.comprobantesDeProveedor.recepcionIdDe(empresaId, comprobanteId);
  if (recepcionId !== null) {
    for (const c of await tx.correccionesDeCompra.deLaRecepcion(empresaId, recepcionId)) {
      hechos.push({ tipo: "CORRECCION", cuando: c.registradoEn, persona: c.registradoPor });
    }
  }
  for (const p of await tx.rastroDeCompras.pedidosDeLaFactura(empresaId, comprobanteId)) {
    hechos.push({
      tipo: "PEDIDO_DE_PAGO",
      cuando: p.registradoEn,
      persona: p.registradoPor,
      numeroDelPedido: p.numero,
    });
    if (p.anuladoEn !== null) {
      hechos.push({
        tipo: "PEDIDO_ANULADO",
        cuando: p.anuladoEn,
        persona: p.anuladoPor,
        numeroDelPedido: p.numero,
      });
    }
    for (const e of p.envios) {
      hechos.push({
        tipo: "CORREO_DEL_PEDIDO",
        cuando: e.registradoEn,
        persona: null,
        numeroDelPedido: p.numero,
        resultadoDelCorreo: e.resultado,
        intentoDelCorreo: e.intento,
      });
    }
  }
  for (const pago of await tx.pagosDeProveedor.deComprobante(empresaId, comprobanteId)) {
    hechos.push({
      tipo: "PAGO_DECLARADO",
      cuando: pago.registradoEn,
      persona: pago.registradoPor,
      fechaDePago: pago.fechaDePago,
    });
    if (pago.anuladoEn !== null) {
      hechos.push({ tipo: "PAGO_ANULADO", cuando: pago.anuladoEn, persona: pago.anuladoPor });
    }
  }
  for (const c of await tx.rastroDeCompras.actosDeConciliacionDe(empresaId, comprobanteId)) {
    hechos.push({
      tipo: c.acto === "ANULACION" ? "CONCILIACION_ANULADA" : "CONCILIACION",
      cuando: c.registradoEn,
      persona: c.registradoPor,
    });
  }
  return hechos;
}
