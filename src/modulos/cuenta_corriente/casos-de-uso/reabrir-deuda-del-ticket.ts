import type { ContextoOperativo } from "../../../contexto/contexto";
import {
  importeATexto,
  importeCero,
  sumar,
  type Importe,
} from "../../../primitivas/dinero/importe";
import { ARS } from "../../../primitivas/dinero/moneda";
import type { EmpresaId } from "../../../primitivas/identificadores/marca";
import { uuidV5DeLista } from "../../../primitivas/identificadores/uuid-determinista";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import {
  anularAsientoEnTx,
  type ErrorDelLibro,
  type TxDeSaldos,
} from "../../saldos_de_partes/publico";
import type {
  NotaAplicadaDelTicket,
  RepositorioDeNotasAplicadas,
} from "../persistencia/repositorio-de-notas-aplicadas";

export type TxDeReaberturaDeDeuda = TxDeSaldos &
  Readonly<{ notasAplicadas: Pick<RepositorioDeNotasAplicadas, "aplicadasDelTicket"> }>;

/** El código del espejo en el libro (no es un texto que vea el cliente). */
export const DETALLE_DE_LA_REAPERTURA = "NUEVA-FACTURA-DEL-TICKET";
// Espacio fijo: cambiarlo reescribiría la identidad de lo ya asentado.
const ESPACIO_DE_LA_REAPERTURA = "e27b4a19-6c53-4d8f-9a02-b5f1c8d36e47";
export const claveDeLaReapertura = (asientoId: string): string =>
  uuidV5DeLista(ESPACIO_DE_LA_REAPERTURA, [asientoId]);

const asientosDe = (n: NotaAplicadaDelTicket): readonly string[] =>
  [n.asientoId, n.excedenteAsientoId].filter((id): id is string => id !== null);

/** Las marcas cuyos asientos siguen vigentes (una nota reabierta ya no cancela nada). */
async function vigentes(
  tx: TxDeReaberturaDeDeuda,
  empresa: EmpresaId,
  ticketId: string,
): Promise<readonly NotaAplicadaDelTicket[]> {
  const salida: NotaAplicadaDelTicket[] = [];
  for (const nota of await tx.notasAplicadas.aplicadasDelTicket(empresa, ticketId)) {
    for (const asientoId of asientosDe(nota)) {
      const estado = await tx.saldos.estadoDeAsiento(empresa, asientoId);
      if (estado !== null && !estado.anulado) {
        salida.push(nota);
        break;
      }
    }
  }
  return salida;
}

/**
 * Lo que las notas de crédito HOY cancelan del cargo del ticket. No cuenta las que se reabrieron al volver a facturar. La usan quien aplica otra nota, quien anula la venta y la pantalla que lo anticipa.
 * Caja NO la usa: para devolver plata, toda nota aplicada alguna vez sigue contando (`asignadoDelTicket`).
 */
export async function asignadoVigenteDelTicketEnTx(
  tx: TxDeReaberturaDeDeuda,
  empresa: EmpresaId,
  ticketId: string,
): Promise<Importe> {
  return (await vigentes(tx, empresa, ticketId)).reduce(
    (suma, nota) => sumar(suma, nota.asignado),
    importeCero(ARS),
  );
}

/**
 * La nota de crédito corrige la FACTURA, no perdona la VENTA: al facturar de nuevo el mismo ticket, lo que las notas habían bajado de la cuenta se vuelve a deber. No se crea otro cargo: se anulan con su
 * espejo (el libro no borra) los asientos de cada nota aplicada, y el MISMO cargo revive; lo ya cobrado sigue aplicado. El saldo a favor que la nota dejó también se anula: si ya se había usado en otra
 * venta, esa vuelve a deber ese importe. DENTRO de la transacción de quien factura, con el ticket y la ficha del cliente ya tomados. Repetir no duplica (clave derivada del asiento).
 */
export async function reabrirDeudaDelTicketEnTx(
  tx: TxDeReaberturaDeDeuda,
  contexto: ContextoOperativo,
  entrada: Readonly<{ ticketId: string }>,
): Promise<Resultado<Readonly<{ reabierto: Importe }>, ErrorDelLibro>> {
  const persona = contexto.personaId;
  if (persona === null) return err("ACTOR_REQUERIDO");
  const { empresaId } = contexto;
  const notas = await vigentes(tx, empresaId, entrada.ticketId);
  let reabierto = importeCero(ARS);
  for (const nota of notas) {
    for (const asientoId of asientosDe(nota)) {
      const estado = await tx.saldos.estadoDeAsiento(empresaId, asientoId);
      if (estado === null || estado.anulado) continue;
      const espejo = await anularAsientoEnTx(tx, contexto, {
        asientoId,
        detalle: DETALLE_DE_LA_REAPERTURA,
        clave: claveDeLaReapertura(asientoId),
      });
      if (!espejo.ok) return espejo;
    }
    reabierto = sumar(reabierto, nota.asignado);
  }
  if (notas.length > 0) {
    await tx.auditoria.registrar({
      empresaId,
      actorPersonaId: persona,
      accion: "cuenta_corriente.deuda_reabierta",
      entidad: "ticket",
      entidadId: entrada.ticketId,
      despues: {
        ticketId: entrada.ticketId,
        comprobantesDeNotas: notas.map((n) => n.comprobanteId),
        importe: importeATexto(reabierto),
      },
    });
  }
  return ok({ reabierto });
}
