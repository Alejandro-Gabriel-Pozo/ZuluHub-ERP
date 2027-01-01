import type { ContextoOperativo } from "../../../contexto/contexto";
import {
  eleccionDeTicketsDesde,
  type EleccionDeTickets,
} from "../../../primitivas/cuentas/eleccion-de-tickets";
import { err, ok } from "../../../primitivas/resultado/resultado";
import { esTipoDeComprobanteFiscal } from "../../../primitivas/comprobante-fiscal/tipos-de-comprobante";
import { calcularDesglose, importeATextoDeCentavos, type LineaPedida } from "../dominio/desglose";
import type { ImporteGuardado, LineaGuardada } from "../persistencia/repositorio-de-comprobantes";
import { dejarConstancia, exigirLaSucursal, prepararCaso } from "./comun";
import type { DependenciasDeVentaSinEmision } from "./contrato";
import { ES_UUID, validarElCobro, type CobroPedido } from "./pedido-de-comprobante";
import { detalleDe, type ComprobanteConDetalle, type R } from "./registrar-comprobante";
import { traducirErrores } from "./traducir";
import { ERRORES_DE_VINCULO, vincularEnLaTransaccion } from "./vinculos-en-tx";

export type EntradaDeCompletarComprobante = Readonly<{
  comprobanteId: string;
  versionEsperada: number;
  /** Las líneas del papel: su total tiene que ser el del pendiente (el que trajo ARCA). */
  lineas: readonly LineaPedida[];
  cobro: CobroPedido;
  tickets?: EleccionDeTickets | null | undefined;
}>;
export type SalidaDeCompletarComprobante = ComprobanteConDetalle & Readonly<{ yaEstaba: boolean }>;

/**
 * Completar un comprobante PENDIENTE_DE_COMPLETAR (el que trae solo el total; hoy nace del importador de ARCA, CVC-7) con lo que falta: las líneas, el desglose y el medio de pago o «a
 * cuenta» (CVC-2c; guard `ventas_cargadas.completar`, sucursal del comprobante en el alcance). Las líneas tienen que sumar el total del pendiente (`TOTAL_NO_CUADRA`): el servidor recalcula
 * y no confía en la pantalla. El comprobante se toma bloqueado (`FOR UPDATE`) y lleva control de versión: dos personas que completan a la vez se turnan. Quién completa lo fija el
 * contexto firmado y cuándo, la base. Repetición (`YA_ESTABA`): completar uno ya completado CON EL MISMO contenido devuelve lo vigente sin escribir ni auditar; con otro contenido,
 * `COMPROBANTE_YA_COMPLETADO`; uno que nunca fue pendiente, `COMPROBANTE_NO_PENDIENTE`. Cabecera, líneas, importes y auditoría entran en una transacción.
 */
export function armarCompletarComprobante(dependencias: DependenciasDeVentaSinEmision) {
  return async function completarComprobante(
    contexto: ContextoOperativo,
    entrada: EntradaDeCompletarComprobante,
  ): Promise<R<SalidaDeCompletarComprobante>> {
    const { empresaId } = contexto;
    if (!ES_UUID.test(entrada.comprobanteId)) return err("IDENTIFICADOR_INVALIDO");
    const cobro = validarElCobro(entrada.cobro);
    if (!cobro.ok) return cobro;
    if (cobro.valor.tipo === "CONSERVAR") return err("COBRO_INVALIDO");
    const tickets = eleccionDeTicketsDesde(entrada.tickets);
    if (tickets === undefined) return err("TICKET_NO_DISPONIBLE");
    for (const linea of entrada.lineas) {
      if (!ES_UUID.test(linea.conceptoId)) return err("IDENTIFICADOR_INVALIDO");
    }
    return traducirErrores(
      await dependencias.transacciones.ejecutar(
        { contexto },
        async (tx): Promise<R<SalidaDeCompletarComprobante>> => {
          const previo = await prepararCaso(
            tx,
            contexto,
            dependencias.reglas,
            "ventas_cargadas.completar",
          );
          if (!previo.ok) return previo;
          const actual = await tx.comprobantesCargados.bloquear(empresaId, entrada.comprobanteId);
          if (actual === null) return err("COMPROBANTE_NO_ENCONTRADO");
          const alcance = await exigirLaSucursal(tx, contexto, actual.sucursalId);
          if (!alcance.ok) return alcance;
          if (actual.estado === "ANULADO") return err("COMPROBANTE_ANULADO");
          if (!esTipoDeComprobanteFiscal(actual.tipo)) return err("TIPO_INVALIDO");
          const desglose = calcularDesglose(actual.tipo, entrada.lineas);
          if (!desglose.ok) return desglose;
          if (importeATextoDeCentavos(desglose.valor.totalEnCentavos) !== actual.total) {
            return err("TOTAL_NO_CUADRA");
          }
          const aCuenta = cobro.valor.tipo === "A_CUENTA";
          const medioDePagoId = cobro.valor.tipo === "MEDIO" ? cobro.valor.medioDePagoId : null;
          const cobrosPedidos = cobro.valor.tipo === "COBROS" ? cobro.valor.cobros : null;
          const texto = (c: bigint) => importeATextoDeCentavos(c);
          if (actual.estado === "REGISTRADO") {
            if (actual.completadoPor === null) return err("COMPROBANTE_NO_PENDIENTE");
            const mismo =
              actual.netoGravado === texto(desglose.valor.netoGravadoEnCentavos) &&
              actual.noGravado === texto(desglose.valor.noGravadoEnCentavos) &&
              actual.exento === texto(desglose.valor.exentoEnCentavos) &&
              actual.iva === texto(desglose.valor.ivaEnCentavos) &&
              actual.aCuenta === aCuenta &&
              actual.medioDePagoId === medioDePagoId;
            const vigentes = await tx.vinculosDeCobros.vigentesDelComprobante(empresaId, actual.id);
            const mismosCobros =
              cobrosPedidos === null
                ? vigentes.length === 0
                : vigentes.length === cobrosPedidos.length &&
                  cobrosPedidos.every((c) =>
                    vigentes.some(
                      (v) => v.cobroId === c.cobroId && v.importeCubierto === c.importeCubierto,
                    ),
                  );
            const incluidos = await tx.cuentaDelComprobante.ticketsIncluidos(contexto, actual.id);
            const pedidos = tickets?.eleccion === "INCLUYE" ? tickets.ticketIds : [];
            const mismosTickets =
              incluidos.length === pedidos.length && pedidos.every((t) => incluidos.includes(t));
            return mismo && mismosCobros && mismosTickets
              ? ok({ ...(await detalleDe(tx, contexto, actual)), yaEstaba: true })
              : err("COMPROBANTE_YA_COMPLETADO");
          }
          if (actual.version !== entrada.versionEsperada) return err("VERSION_DESACTUALIZADA");
          const conceptos = await tx.conceptosDeVentaCargada.tomarParaUsar(
            empresaId,
            desglose.valor.lineas.map((l) => l.conceptoId),
          );
          const porId = new Map(conceptos.map((c) => [c.id, c]));
          const lineas: LineaGuardada[] = [];
          for (const linea of desglose.valor.lineas) {
            const concepto = porId.get(linea.conceptoId);
            if (concepto === undefined) return err("CONCEPTO_NO_ENCONTRADO");
            if (!concepto.activo) return err("CONCEPTO_INACTIVO");
            lineas.push({
              numero: linea.numero,
              conceptoId: concepto.id,
              conceptoNombre: concepto.nombre,
              alicuota: linea.alicuota,
              neto: texto(linea.netoEnCentavos),
              iva: texto(linea.ivaEnCentavos),
            });
          }
          const importes: ImporteGuardado[] = desglose.valor.porAlicuota.map((i) => ({
            alicuota: i.alicuota,
            neto: texto(i.netoEnCentavos),
            iva: texto(i.ivaEnCentavos),
          }));
          const completado = await tx.comprobantesCargados.completar(
            empresaId,
            actual.id,
            actual.version,
            {
              netoGravado: texto(desglose.valor.netoGravadoEnCentavos),
              noGravado: texto(desglose.valor.noGravadoEnCentavos),
              exento: texto(desglose.valor.exentoEnCentavos),
              iva: texto(desglose.valor.ivaEnCentavos),
              medioDePagoId,
              aCuenta,
            },
            previo.valor.persona,
          );
          if (completado === null) return err("VERSION_DESACTUALIZADA");
          await tx.comprobantesCargados.insertarLineas(empresaId, actual.id, lineas);
          await tx.comprobantesCargados.insertarImportes(empresaId, actual.id, importes);
          const cargado = await tx.cuentaDelComprobante.alQuedarRegistrado(
            contexto,
            completado,
            tickets,
          );
          if (!cargado.ok) return cargado;
          if (cobrosPedidos !== null) {
            const vinculados = await vincularEnLaTransaccion(
              tx,
              contexto,
              empresaId,
              previo.valor.persona,
              actual,
              cobrosPedidos,
            );
            if (!vinculados.ok) return vinculados;
          }
          await dejarConstancia(tx, contexto, previo.valor.persona, {
            accion: "COMPROBANTE_DE_VENTA_CARGADO_COMPLETADO",
            entidad: "comprobante_de_venta_cargado",
            entidadId: actual.id,
            antes: { estado: "PENDIENTE_DE_COMPLETAR" },
            despues: {
              estado: "REGISTRADO",
              cobro: cobro.valor.tipo,
              cobros: cobrosPedidos === null ? [] : cobrosPedidos.map((c) => c.cobroId),
            },
          });
          return ok({ comprobante: completado, lineas, importes, yaEstaba: false });
        },
      ),
      [
        "MEDIO_DE_PAGO_NO_VALIDO",
        "CONCEPTO_NO_ENCONTRADO",
        "LINEAS_NO_CIERRAN",
        "TOTAL_FUERA_DE_RANGO",
        ...ERRORES_DE_VINCULO,
      ],
    );
  };
}
