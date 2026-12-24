import type { ContextoOperativo } from "../../../contexto/contexto";
import { sucursalId } from "../../../primitivas/identificadores/marca";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import { alcanzaAlGasto } from "../dominio/alcance-del-gasto";
import {
  huellaDelAjuste,
  leerAjuste,
  mismoReparto,
  repartoNormalizado,
} from "../dominio/ajuste-de-imputacion";
import { decidirPorHuella } from "../dominio/huella";
import { esUuid } from "../dominio/identificadores";
import { autorizar, traducir } from "./comun";
import type { DependenciasDeCompras } from "./contrato";
import type { ErrorDeCompras } from "./errores";
import { resolverElTopeDeLaDiferencia } from "./tope-de-la-diferencia";

type R<S> = Resultado<S, ErrorDeCompras>;

export type EntradaDeAjustarImputacion = Readonly<{
  clave: string;
  comprobanteId: string;
  /** `{ imputaciones, motivo, sobreAjuste }`: lo lee `leerAjuste` como lista de permitidos. */
  ajuste: unknown;
}>;

export type SalidaDeAjustarImputacion = Readonly<{
  comprobanteId: string;
  /** El número del ajuste (el que rige ahora si `yaEstaba`). */
  numero: number;
  /** La misma clave y el mismo contenido: no se escribió ni se auditó de nuevo. */
  yaExistia: boolean;
  /** El reparto pedido ya era el vigente: no se escribió nada. */
  yaEstaba: boolean;
}>;

/**
 * AJUSTAR LA IMPUTACIÓN de un gasto ya guardado (Compras, tramo GS-3; diseño §5.4; decisión del dueño del 04/12/2026). Corrige el reparto por sucursal SIN tocar el cargo, el IVA, el libro de saldos ni los pagos (la deuda
 * por sucursal sigue con el reparto original: decisión 17, opción A, y la pantalla lo avisa): entra un reparto nuevo (porcentajes que suman 100,00) y un MOTIVO obligatorio, y se guarda como un ajuste más (solo inserción;
 * la imputación original no se toca). Guard `gastos.ajustar_imputacion` (gerente y administrador). El alcance: quien ajusta tiene que alcanzar TODAS las sucursales del reparto vigente y del nuevo («sin sucursal» exige
 * TODAS). Un gasto anulado no se ajusta (`COMPROBANTE_ANULADO`). Un gasto con la
 * diferencia fuera del tope no se reparte entre dos o más partes (`DIFERENCIA_DEL_TOTAL_NO_SE_REPARTE`, DEC-COM-232).
 *
 * Idempotencia: la clave de la pantalla + la huella del pedido; la misma clave y el mismo contenido devuelven `yaExistia` sin escribir ni auditar de nuevo, y la misma clave con otro contenido es `CLAVE_REUTILIZADA`. Un reparto
 * igual al vigente no escribe nada (`yaEstaba`). Concurrencia: el comprobante se BLOQUEA (se serializa contra anular, pagar y otro ajuste; no toca el libro) y quien ajusta manda el número del ajuste que vio
 * (`sobreAjuste`): si ya hubo otro después, `IMPUTACION_CAMBIO` y no se escribe (recarga la vigente) en vez de pisarlo en silencio. Auditoría `GASTO_IMPUTACION_AJUSTADA` con antes y después (sucursal y porcentaje) en la
 * misma transacción.
 */
export function armarAjustarImputacionDeGasto(dependencias: DependenciasDeCompras) {
  return async function ajustarImputacionDeGasto(
    contexto: ContextoOperativo,
    entrada: EntradaDeAjustarImputacion,
  ): Promise<R<SalidaDeAjustarImputacion>> {
    const { empresaId } = contexto;
    if (contexto.personaId === null) return err("SIN_PERMISO");
    const persona = contexto.personaId;
    if (!esUuid(entrada.comprobanteId) || !esUuid(entrada.clave)) {
      return err("IDENTIFICADOR_INVALIDO");
    }
    const ajuste = leerAjuste(entrada.ajuste);
    if (!ajuste.ok) return ajuste;
    const huella = huellaDelAjuste(entrada.comprobanteId, ajuste.valor);
    const nuevo = repartoNormalizado(ajuste.valor.imputaciones);

    return traducir(
      await dependencias.transacciones.ejecutar(
        { contexto },
        async (tx): Promise<R<SalidaDeAjustarImputacion>> => {
          const permiso = await autorizar(tx, contexto, dependencias.reglas, [
            "gastos.ajustar_imputacion",
          ]);
          if (!permiso.ok) return permiso;
          const previa = await tx.gastos.ajustePorClave(empresaId, entrada.clave);
          if (previa !== null) {
            if (
              previa.comprobanteId !== entrada.comprobanteId ||
              decidirPorHuella(previa.huella, huella) !== "REPETIDA"
            ) {
              return err("CLAVE_REUTILIZADA");
            }
            return ok({
              comprobanteId: previa.comprobanteId,
              numero: previa.numero,
              yaExistia: true,
              yaEstaba: false,
            });
          }
          const comprobante = await tx.comprobantesDeProveedor.bloquear(
            empresaId,
            entrada.comprobanteId,
          );
          if (
            comprobante === null ||
            comprobante.clase !== "FACTURA" ||
            (await tx.gastos.periodoDe(empresaId, comprobante.id)) === null
          ) {
            return err("COMPROBANTE_NO_ENCONTRADO");
          }
          if (comprobante.estado === "ANULADO") return err("COMPROBANTE_ANULADO");
          const vigente = await tx.gastos.imputacionVigenteDe(empresaId, comprobante.id);
          const alcance = await tx.autorizacion.sucursalesDelActor(contexto);
          if (!alcanzaAlGasto(alcance, vigente.filas) || !alcanzaAlGasto(alcance, nuevo)) {
            return err("SUCURSAL_FUERA_DE_ALCANCE");
          }
          if (vigente.ajusteNumero !== ajuste.valor.sobreAjuste) return err("IMPUTACION_CAMBIO");
          for (const fila of nuevo) {
            if (fila.sucursalId === null) continue;
            const sucursal = await tx.sucursales.obtener(empresaId, sucursalId(fila.sucursalId));
            if (sucursal === null) return err("SUCURSAL_NO_ENCONTRADA");
            if (!sucursal.activa) return err("SUCURSAL_INACTIVA");
          }
          if (mismoReparto(vigente.filas, nuevo)) {
            return ok({
              comprobanteId: comprobante.id,
              numero: vigente.ajusteNumero,
              yaExistia: false,
              yaEstaba: true,
            });
          }
          // La misma regla del alta (DEC-COM-232): con una diferencia fuera del tope no se reparte; queda la salida de una sola parte, que ya lleva el motivo del ajuste.
          if (nuevo.length > 1) {
            const tope = resolverElTopeDeLaDiferencia(
              {
                totalCalculado: comprobante.totalCalculado,
                totalSegunFactura: comprobante.totalSegunFactura,
                importesPorAlicuota: await tx.detalleDeComprobantes.importesDe(
                  empresaId,
                  comprobante.id,
                ),
              },
              null,
              true,
            );
            if (!tope.ok) return tope;
          }
          const numero = vigente.ajusteNumero + 1;
          await tx.gastos.insertarAjuste(empresaId, comprobante.id, {
            numero,
            motivo: ajuste.valor.motivo,
            clave: entrada.clave,
            huella,
            por: persona,
            filas: nuevo.map((f, i) => ({
              numero: i + 1,
              sucursalId: f.sucursalId,
              porcentaje: f.porcentaje,
            })),
          });
          await tx.auditoria.registrar({
            empresaId,
            actorPersonaId: persona,
            accion: "GASTO_IMPUTACION_AJUSTADA",
            entidad: "comprobante_de_proveedor",
            entidadId: comprobante.id,
            antes: {
              ajuste: vigente.ajusteNumero,
              imputaciones: vigente.filas.map((f) => ({
                sucursalId: f.sucursalId,
                porcentaje: f.porcentaje,
              })),
            },
            despues: {
              ajuste: numero,
              motivo: ajuste.valor.motivo,
              imputaciones: nuevo.map((f) => ({
                sucursalId: f.sucursalId,
                porcentaje: f.porcentaje,
              })),
            },
          });
          return ok({
            comprobanteId: comprobante.id,
            numero,
            yaExistia: false,
            yaEstaba: false,
          });
        },
      ),
    );
  };
}
