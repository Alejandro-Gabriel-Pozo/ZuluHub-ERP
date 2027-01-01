import { z } from "zod";
import type { Respuesta } from "../capacidades/experiencia/respuesta";
import type { ContextoOperativo } from "../contexto/contexto";
import { err, ok, type Resultado } from "../primitivas/resultado/resultado";
import { CODIGOS_DE_ALICUOTA } from "../modulos/fiscal/publico";
import type { DependenciasDeRespuesta } from "./a-respuesta";
import { accionDeWeb } from "./accion-de-web";
import { condicionDeVenta, receptorDeEntrada } from "./entradas-de-facturacion";
import { identificador, leer, type ErrorDeEntrada } from "./entradas-de-facturacion-lectura";
import { traducirErrorFiscal } from "./errores-fiscales";
import type { DependenciasDeFacturaDeEstadia } from "./factura-de-estadia";
import { emitirFacturaDeRetencion, verRetencionPorFacturar } from "./factura-de-retencion";
import { emitirFacturaDeSena, verSenaPorFacturar, type SenaPorFacturar } from "./factura-de-sena";

/**
 * Las acciones de la web para facturar una seña desde «Pendientes de facturar»: verla y emitirla. La sucursal la pone el servidor (la del dispositivo); la persona y la empresa salen de la sesión;
 * del pedido no viene ningún importe.
 */
export type DependenciasDeFacturaDeSenaWeb = Readonly<{
  factura: () => DependenciasDeFacturaDeEstadia;
  respuesta: DependenciasDeRespuesta;
}>;

// Con `resolucionId` se factura lo retenido de esa seña; sin él, la seña entera.
const formaDeVer = z.object({
  estadiaId: identificador,
  cobroId: identificador,
  resolucionId: identificador.optional(),
});
const formaDeEmitir = z.object({
  estadiaId: identificador,
  cobroId: identificador,
  resolucionId: identificador.optional(),
  puntoDeVentaId: identificador,
  /** Un uuid por intento de la pantalla (idempotencia). */
  clave: identificador,
  receptor: z.unknown(),
  condicionDeVenta,
  alicuota: z.enum(CODIGOS_DE_ALICUOTA).optional(),
});

const conError = (error: unknown): unknown => {
  // La facturó otra persona, o el cobro se anuló o devolvió: los datos que se veían ya no valen (la pantalla dice cuál y ofrece volver).
  if (
    error === "SENA_YA_FACTURADA" ||
    error === "COBRO_NO_ENCONTRADO" ||
    error === "RETENCION_YA_FACTURADA" ||
    error === "RETENCION_NO_ENCONTRADA"
  ) {
    return { codigo: "FISCAL_VERSION_DESACTUALIZADA" };
  }
  if (error === "SENA_DE_RESERVA_CANCELADA") {
    return { codigo: "FISCAL_SENA_DE_RESERVA_CANCELADA" };
  }
  if (error === "SENA_CON_DEVOLUCIONES") return { codigo: "FISCAL_SENA_CON_DEVOLUCIONES" };
  if (error === "SENA_SUPERA_LO_POR_FACTURAR") {
    return { codigo: "FISCAL_SENA_SUPERA_LO_PENDIENTE" };
  }
  return traducirErrorFiscal(error);
};

export function verSenaAFacturar(
  d: DependenciasDeFacturaDeSenaWeb,
  contexto: ContextoOperativo,
  sucursalId: string,
  crudo: unknown,
): Promise<Respuesta<SenaPorFacturar>> {
  return accionDeWeb(
    d.respuesta,
    crudo,
    (c) => leer(formaDeVer, c),
    async (entrada): Promise<Resultado<SenaPorFacturar, unknown>> => {
      const { resolucionId, ...sena } = entrada;
      const r =
        resolucionId === undefined
          ? await verSenaPorFacturar(d.factura(), contexto, { ...sena, sucursalId })
          : await verRetencionPorFacturar(d.factura(), contexto, {
              estadiaId: sena.estadiaId,
              resolucionId,
              sucursalId,
            });
      return r.ok ? r : err(conError(r.error));
    },
    (v) => v,
  );
}

export function emitirDesdeSena(
  d: DependenciasDeFacturaDeSenaWeb,
  contexto: ContextoOperativo,
  sucursalId: string,
  crudo: unknown,
): Promise<Respuesta<Readonly<{ comprobanteId: string; yaExistia: boolean }>>> {
  return accionDeWeb(
    d.respuesta,
    crudo,
    (
      c,
    ): Resultado<
      z.infer<typeof formaDeEmitir> & { receptor: Record<string, unknown> },
      ErrorDeEntrada
    > => {
      const forma = leer(formaDeEmitir, c);
      if (!forma.ok) return forma;
      return receptorDeEntrada(forma.valor.receptor).ok
        ? ok({ ...forma.valor, receptor: forma.valor.receptor as Record<string, unknown> })
        : err({ codigo: "FISCAL_DATOS_INVALIDOS", campo: "receptor" });
    },
    async (e) => {
      const comun = {
        facturacionId: e.clave,
        estadiaId: e.estadiaId,
        sucursalId,
        puntoDeVentaId: e.puntoDeVentaId,
        receptor: e.receptor,
        condicionDeVenta: e.condicionDeVenta,
        alicuota: e.alicuota ?? null,
      };
      const r =
        e.resolucionId === undefined
          ? await emitirFacturaDeSena(d.factura(), contexto, { ...comun, cobroId: e.cobroId })
          : await emitirFacturaDeRetencion(d.factura(), contexto, {
              ...comun,
              resolucionId: e.resolucionId,
            });
      return r.ok ? r : err(conError(r.error));
    },
    (s) => ({ comprobanteId: s.comprobanteId, yaExistia: s.yaExistia }),
  );
}
