import type { ContextoOperativo } from "../../../contexto/contexto";
import { importeAJson } from "../../../primitivas/dinero/importe";
import { esUuidCanonico } from "../../../primitivas/identificadores/marca";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import type { TxDeCaja } from "../casos-de-uso/contrato";
import { escribirDevolucionEnTx, ORIGEN_DE_LA_COBRANZA } from "../casos-de-uso/devolucion-en-tx";
import { decidirCajaParaCobrar } from "../dominio/cobrar";
import { devolucionIdDe, huellaDeLaDevolucion } from "../dominio/devolucion";
import { exigirClave } from "../dominio/idempotencia-de-operacion";
import { aplicarCambiosDeMedio } from "../dominio/resto-por-par";
import { motivoObligatorio } from "../dominio/texto";
import { restoDeLaCobranza } from "./resto-de-la-cobranza";
import type {
  EntradaDeDevolverElResto,
  ErrorAlDevolverElResto,
  SalidaDeDevolverElResto,
} from "./contrato";

/**
 * Devuelve lo que queda por devolver de una cobranza de ticket, POR MEDIO, dentro de la transacción de ventas al anular un ticket cobrado (VFCP-9; DEC-VEN-100). NO autoriza
 * (ventas exige `tickets.corregir` y `devoluciones.registrar`) y NO mira la idempotencia de la anulación (ventas la resuelve antes por su clave). Orden: persona, la caja existe, está
 * activa y es de la sucursal del TICKET (una caja de otra sucursal se rechaza aunque esté abierta y no se busca otra), clave y motivo, la cobranza existe en la empresa y sus cobros
 * son de esa sucursal, y el cálculo: por cada par (medio, cuenta) con que se cobró, `resto = cobrado vigente − devuelto vigente` (las devoluciones anuladas no cuentan). Las líneas son los
 * pares con resto, cada una por el suyo, salvo que el pedido cambie el medio de alguno (DEC-VEN-120: dice de qué par a cuál, nunca importes; el destino lo valida el egreso: medio activo y cuenta de la sucursal). Falla cerrado, sin escribir, si una devolución previa salió por un par que no se usó para cobrar o si
 * el resto de un par da negativo (`DEVOLUCION_PREVIA_POR_OTRO_MEDIO`), o si la suma no es lo que la base dice que queda (`RESTO_INCONSISTENTE`). Sin nada por devolver no mueve caja
 * (`devolucionId: null`). Con algo, escribe los egresos y sus actos con `escribirDevolucionEnTx` (la misma regla que «Devolver»): sesión y jornada abiertas o nada.
 * Previene: que anular un ticket cobrado deje la plata con quien anula y que la devolución descuadre la caja de otra sucursal.
 */
export async function devolverElRestoEnTx(
  tx: TxDeCaja,
  contexto: ContextoOperativo,
  entrada: EntradaDeDevolverElResto,
): Promise<Resultado<SalidaDeDevolverElResto, ErrorAlDevolverElResto>> {
  const { empresaId } = contexto;
  if (contexto.personaId === null) return err("SIN_PERMISO");
  const persona = contexto.personaId;
  // Una caja que viene se valida SIEMPRE (existe, está activa y es de la sucursal del ticket), haya o no algo por devolver.
  const cajaId = entrada.cajaId;
  if (cajaId !== null) {
    if (!esUuidCanonico(cajaId)) return err("CAJA_NO_ENCONTRADA");
    const caja = await tx.cajas.obtener(empresaId, cajaId);
    const cajaAdmitida = decidirCajaParaCobrar({ caja, sucursalPedida: entrada.sucursalDelTicket });
    if (!cajaAdmitida.ok) return cajaAdmitida;
  }
  const clave = exigirClave(entrada.claveDeIdempotencia);
  if (!clave.ok) return clave;
  const motivo = motivoObligatorio(entrada.motivo);
  if (!motivo.ok) return motivo;
  if (!esUuidCanonico(entrada.cobranzaId)) return err("COBRANZA_NO_ENCONTRADA");

  const cobros = await tx.cobros.deOrigen(empresaId, {
    tipo: ORIGEN_DE_LA_COBRANZA,
    id: entrada.cobranzaId,
  });
  if (cobros.length === 0) return err("COBRANZA_NO_ENCONTRADA");
  for (const sesionDelCobro of new Set(cobros.map((c) => c.sesionId))) {
    const sesion = await tx.sesiones.obtener(empresaId, sesionDelCobro);
    if (sesion === null) throw new Error("invariante rota: un cobro sin su sesión");
    if (sesion.sucursalId !== entrada.sucursalDelTicket) return err("COBRANZA_DE_OTRA_SUCURSAL");
  }

  const resto = await restoDeLaCobranza(tx, empresaId, entrada.cobranzaId, cobros);
  if (!resto.ok) return resto;
  const { total } = resto.valor;
  const cambiadas = aplicarCambiosDeMedio(resto.valor.lineas, entrada.cambios ?? []);
  if (!cambiadas.ok) return cambiadas;
  const lineas = cambiadas.valor;
  if (lineas.length === 0) {
    return ok({ devolucionId: null, total: importeAJson(total), lineas: [] });
  }
  if (cajaId === null) return err("CAJA_OBLIGATORIA");
  // Lo que una nota de crédito ya puso a favor del cliente no sale además por la caja (dueño, 28/12/2026). Sin la lectura de la composición, falla cerrado.
  if (tx.facturacionDeLaCobranza === undefined) return err("DEVOLUCION_NO_DISPONIBLE");
  const facturacion = await tx.facturacionDeLaCobranza(empresaId, entrada.cobranzaId);
  if (facturacion === null) return err("COBRANZA_NO_ENCONTRADA");
  if (facturacion.puestoAFavor.unidades > 0n) return err("DEVOLUCION_SUPERA_LO_COBRADO");

  const devolucionId = devolucionIdDe(clave.valor);
  const escrita = await escribirDevolucionEnTx(tx, contexto, persona, {
    cajaId,
    sucursalDeLaCaja: entrada.sucursalDelTicket,
    cobranzaId: entrada.cobranzaId,
    claveDelPedido: clave.valor,
    devolucionId,
    huella: huellaDeLaDevolucion({
      cobranzaId: entrada.cobranzaId,
      sesionId: cajaId,
      lineas,
      motivo: motivo.valor,
    }),
    motivo: motivo.valor,
    lineas,
    total,
  });
  if (!escrita.ok) return escrita;
  return ok({
    devolucionId,
    total: importeAJson(total),
    lineas: lineas.map((l) => ({
      medioDePagoId: l.medioDePagoId,
      cuentaDeCobroId: l.cuentaDeCobroId,
      importe: importeAJson(l.importe),
    })),
  });
}
