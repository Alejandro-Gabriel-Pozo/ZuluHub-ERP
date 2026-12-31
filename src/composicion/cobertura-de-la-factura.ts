import type { ReglasDeEmpresa } from "../capacidades/permisos/empresa";
import { exigirAccion, exigirAcciones } from "../capacidades/permisos/exigir";
import type { MotivoDeRechazo } from "../capacidades/permisos/guard";
import type { ContextoOperativo } from "../contexto/contexto";
import { ORIGEN_DE_LA_COBRANZA_A_CUENTA } from "../modulos/cuenta_corriente/publico";
import {
  comprobanteId,
  exigirComprobanteEnAlcance,
  numeroImpreso,
} from "../modulos/fiscal/publico";
import { restar, type Importe } from "../primitivas/dinero/importe";
import { err, ok, type Resultado } from "../primitivas/resultado/resultado";
import type { ErrorDePersistencia, Transacciones } from "../puertos/transacciones";
import { crearApoyoDeLaExportacionDeCuentaCorriente } from "./apoyo-de-exportacion-de-cuenta-corriente";
import type { TxDeApp } from "./conexiones";

/**
 * CON QUÉ SE CUBRIÓ una factura a cuenta corriente y cuánto falta (DEC-CCL-058; dueño: «saber que esta abierto y poder rastrear porqué»). Con `comprobantes.ver` se sabe cuánto falta; el detalle
 * (cada cobro, nota o compensación, también lo anulado) solo con `cuenta_corriente.ver`, y si falta no sale del servidor. Una sola foto `serializable`: la lista y lo que falta no se contradicen.
 * `null`: la factura no dejó deuda en ninguna cuenta. Solo lectura.
 */
export type TipoDeCobertura =
  "COBRANZA" | "SALDO_A_FAVOR" | "NOTA_DE_CREDITO" | "COMPENSACION" | "OTRO";

export type MovimientoDeCobertura = Readonly<{
  asientoId: string;
  tipo: TipoDeCobertura;
  fecha: string;
  importe: Importe;
  vigente: boolean;
  /** Los medios de una cobranza, en orden; vacío en el resto. */
  medios: readonly string[];
  /** La nota de crédito, para nombrarla y enlazarla; `null` en el resto. */
  nota: Readonly<{ id: string; tipo: string; numero: string | null }> | null;
}>;

export type CoberturaDeUnaFactura = Readonly<{
  falta: Importe;
  detalle: Readonly<{
    clienteId: string;
    /** Lo que la factura dejó en la cuenta: menos los movimientos vigentes, da `falta`. */
    cargado: Importe;
    movimientos: readonly MovimientoDeCobertura[];
  }> | null;
}>;

const TIPO_DE_LA_CLASE: ReadonlyMap<string, TipoDeCobertura> = new Map<string, TipoDeCobertura>([
  ["COBRANZA", "COBRANZA"],
  ["SENA", "COBRANZA"],
  ["CREDITO_A_FAVOR", "SALDO_A_FAVOR"],
  ["NOTA_DE_CREDITO_DE_VENTA", "NOTA_DE_CREDITO"],
  ["COMPENSACION", "COMPENSACION"],
]);

export type ErrorAlVerLaCobertura =
  MotivoDeRechazo | "COMPROBANTE_NO_ENCONTRADO" | ErrorDePersistencia;

export function crearVerComoSeCubrioLaFactura(
  d: Readonly<{ transacciones: () => Transacciones<TxDeApp>; reglas: ReglasDeEmpresa }>,
) {
  const apoyo = crearApoyoDeLaExportacionDeCuentaCorriente();
  return function comoSeCubrio(
    contexto: ContextoOperativo,
    entrada: Readonly<{ comprobanteId: string }>,
  ): Promise<Resultado<CoberturaDeUnaFactura | null, ErrorAlVerLaCobertura>> {
    return d
      .transacciones()
      .ejecutar(
        { contexto, aislamiento: "serializable", soloLectura: true },
        async (
          tx,
        ): Promise<
          Resultado<CoberturaDeUnaFactura | null, MotivoDeRechazo | "COMPROBANTE_NO_ENCONTRADO">
        > => {
          const permiso = await exigirAccion(d.reglas, "comprobantes.ver", () =>
            tx.autorizacion.delActor(contexto),
          );
          if (!permiso.ok) return permiso;
          const id = comprobanteId(entrada.comprobanteId);
          const enAlcance = await exigirComprobanteEnAlcance(tx, contexto, id);
          if (!enAlcance.ok) return enAlcance;
          const { empresaId } = contexto;
          const marca = await tx.facturasCargadas.deLaFactura(empresaId, id);
          if (marca === null || marca.asientoId === null) return ok(null);
          const cargo = await tx.asientos.obtener(empresaId, marca.asientoId);
          const saldo = await tx.saldos.estadoDeAsiento(empresaId, marca.asientoId);
          if (cargo === null || saldo === null) return err("COMPROBANTE_NO_ENCONTRADO");
          if (saldo.anulado) return ok(null);
          const falta = restar(saldo.tope, saldo.imputado);
          const veLaCuenta = (
            await exigirAcciones(d.reglas, ["cuenta_corriente.ver"], () =>
              tx.autorizacion.delActor(contexto),
            )
          ).ok;
          if (!veLaCuenta) return ok({ falta, detalle: null });
          const historial = await tx.historialDeCargos.delCargo(empresaId, marca.asientoId);
          const medios = await apoyo.mediosDeLosCobrosACuenta(
            tx,
            empresaId,
            historial
              .filter((h) => h.origenTipo === ORIGEN_DE_LA_COBRANZA_A_CUENTA)
              .map((h) => h.origenId),
          );
          const movimientos: MovimientoDeCobertura[] = [];
          for (const h of historial) {
            const tipo = TIPO_DE_LA_CLASE.get(h.clase) ?? "OTRO";
            const nota =
              tipo === "NOTA_DE_CREDITO"
                ? await tx.comprobantes.obtener(empresaId, comprobanteId(h.origenId))
                : null;
            movimientos.push({
              asientoId: h.asientoId,
              tipo,
              fecha: h.fechaDeNegocio,
              importe: h.importe,
              vigente: h.vigente,
              medios:
                tipo === "COBRANZA" ? (medios.get(h.origenId) ?? []).map((m) => m.tipoDeMedio) : [],
              nota:
                nota === null
                  ? null
                  : {
                      id: nota.id,
                      tipo: nota.tipo,
                      numero:
                        nota.numero === null
                          ? null
                          : numeroImpreso(nota.emisor.puntoDeVentaNumero, nota.numero),
                    },
            });
          }
          return ok({
            falta,
            detalle: { clienteId: cargo.parteId, cargado: saldo.tope, movimientos },
          });
        },
      );
  };
}
