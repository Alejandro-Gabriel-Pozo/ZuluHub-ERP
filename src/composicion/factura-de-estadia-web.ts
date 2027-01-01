import { z } from "zod";
import type { Respuesta } from "../capacidades/experiencia/respuesta";
import type { ContextoOperativo } from "../contexto/contexto";
import { err, ok, type Resultado } from "../primitivas/resultado/resultado";
import type { DependenciasDeRespuesta } from "./a-respuesta";
import { accionDeWeb } from "./accion-de-web";
import { condicionDeVenta, receptorDeEntrada } from "./entradas-de-facturacion";
import { identificador, leer, type ErrorDeEntrada } from "./entradas-de-facturacion-lectura";
import { traducirErrorFiscal } from "./errores-fiscales";
import { emitirFacturaDeEstadia, type DependenciasDeFacturaDeEstadia } from "./factura-de-estadia";
import {
  previsualizarFacturaDeEstadia,
  type VistaPreviaDeEstadia,
} from "./vista-previa-de-la-factura-de-estadia";
import type { Web } from "./web";

/**
 * Las acciones de la web para facturar una estadía: la vista previa y la emisión. La sucursal la pone el servidor (la del dispositivo), nunca el pedido; la persona y la empresa salen de la sesión.
 * Errores sin texto propio aprobado salen como inesperados con su referencia; si lo elegido dejó de estar pendiente se dice que los datos cambiaron (texto ya aprobado) y la pantalla vuelve a leer.
 */
export type DependenciasDeFacturaDeEstadiaWeb = Readonly<{
  factura: () => DependenciasDeFacturaDeEstadia;
  consultasDeVentas: () => Pick<ReturnType<Web["consultasDeVentas"]>, "fichaDelTicketDelDia">;
  respuesta: DependenciasDeRespuesta;
}>;

const MAXIMO = 1000;
const noches = z.array(z.iso.date()).max(MAXIMO);
const consumos = z.array(identificador).max(MAXIMO);
const senas = z.array(identificador).max(MAXIMO);

const formaDeVista = z.object({
  estadiaId: identificador,
  noches: noches.optional(),
  consumos: consumos.optional(),
  senas: senas.optional(),
  // La primera lectura de la pantalla todavía no tiene receptor: sin `.optional()` se rechaza entera.
  receptor: z.unknown().optional(),
});
const formaDeEmitir = z.object({
  estadiaId: identificador,
  puntoDeVentaId: identificador,
  /** Un uuid por intento de la pantalla (idempotencia). */
  clave: identificador,
  receptor: z.unknown(),
  condicionDeVenta,
  noches,
  consumos,
  sinElClientePropuesto: z.boolean().optional(),
  receptorParteId: identificador.optional(),
  importeACuenta: z.string().optional(),
  senas: senas.optional(),
});

export type VistaDeFacturaDeEstadia = VistaPreviaDeEstadia &
  Readonly<{
    /** El número de cada ticket de un consumo pendiente (`cargoId` → número); falta si no se puede leer. */
    numerosDeTicket: Readonly<Record<string, number>>;
  }>;

const conError = (error: unknown): unknown => {
  if (error === "CARGOS_NO_PENDIENTES") return { codigo: "FISCAL_VERSION_DESACTUALIZADA" };
  // La factura de una seña todavía sin autorizar frena la de la estadía: se dice qué pasa y qué hacer (DEC-PAN-138).
  if (error === "SENA_EN_TRAMITE") return { codigo: "FISCAL_SENA_EN_TRAMITE" };
  return traducirErrorFiscal(error);
};

const alResultado = <S>(r: Resultado<S, unknown>): Resultado<S, unknown> =>
  r.ok ? r : err(conError(r.error));

export function verFacturaDeEstadia(
  d: DependenciasDeFacturaDeEstadiaWeb,
  contexto: ContextoOperativo,
  sucursalId: string,
  crudo: unknown,
): Promise<Respuesta<VistaDeFacturaDeEstadia>> {
  return accionDeWeb(
    d.respuesta,
    crudo,
    (c) => leer(formaDeVista, c),
    async (entrada): Promise<Resultado<VistaDeFacturaDeEstadia, unknown>> => {
      const vista = await previsualizarFacturaDeEstadia(d.factura(), contexto, {
        estadiaId: entrada.estadiaId,
        sucursalId,
        ...(entrada.noches === undefined ? {} : { noches: entrada.noches }),
        ...(entrada.consumos === undefined ? {} : { consumos: entrada.consumos }),
        ...(entrada.senas === undefined ? {} : { senas: entrada.senas }),
        ...(entrada.receptor === undefined
          ? {}
          : { receptor: entrada.receptor as Readonly<Record<string, unknown>> }),
      });
      if (!vista.ok) return err(conError(vista.error));
      const numeros: Record<string, number> = {};
      for (const c of vista.valor.pendientes.consumos) {
        const ficha = await d
          .consultasDeVentas()
          .fichaDelTicketDelDia(contexto, { ticketId: c.ticketId });
        if (ficha.ok) numeros[c.cargoId] = ficha.valor.numero;
      }
      return ok({ ...vista.valor, numerosDeTicket: numeros });
    },
    (v) => v,
  );
}

export function emitirDesdeEstadia(
  d: DependenciasDeFacturaDeEstadiaWeb,
  contexto: ContextoOperativo,
  sucursalId: string,
  crudo: unknown,
): Promise<Respuesta<Readonly<{ comprobanteId: string | null; yaExistia: boolean }>>> {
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
      const receptor = receptorDeEntrada(forma.valor.receptor);
      return receptor.ok
        ? ok({ ...forma.valor, receptor: forma.valor.receptor as Record<string, unknown> })
        : err({ codigo: "FISCAL_DATOS_INVALIDOS", campo: "receptor" });
    },
    async (entrada) =>
      alResultado(
        await emitirFacturaDeEstadia(d.factura(), contexto, {
          facturacionId: entrada.clave,
          estadiaId: entrada.estadiaId,
          sucursalId,
          puntoDeVentaId: entrada.puntoDeVentaId,
          receptor: entrada.receptor,
          condicionDeVenta: entrada.condicionDeVenta,
          noches: entrada.noches,
          consumos: entrada.consumos,
          ...(entrada.sinElClientePropuesto === true ? { sinElClientePropuesto: true } : {}),
          ...(entrada.senas === undefined ? {} : { senas: entrada.senas }),
          ...(entrada.receptorParteId === undefined
            ? {}
            : { receptorParteId: entrada.receptorParteId }),
          ...(entrada.importeACuenta === undefined
            ? {}
            : { importeACuenta: entrada.importeACuenta }),
        }),
      ),
    (s) => ({ comprobanteId: s.comprobanteId, yaExistia: s.yaExistia }),
  );
}
