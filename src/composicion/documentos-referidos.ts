import type { ReferenciaADocumento } from "../capacidades/experiencia/vista-de-referencias";
import type { ClaveAccion } from "../capacidades/modulos/catalogo";
import type { ReglasDeEmpresa } from "../capacidades/permisos/empresa";
import { exigirAcciones } from "../capacidades/permisos/exigir";
import type { ContextoOperativo } from "../contexto/contexto";
import {
  ORIGEN_DEL_CARGO_DE_COMPROBANTE_CARGADO,
  ORIGEN_DEL_CARGO_DE_FACTURA,
  ORIGEN_DEL_CARGO_DE_VENTA,
} from "../modulos/cuenta_corriente/publico";
import {
  comprobanteId,
  exigirComprobanteEnAlcance,
  numeroImpreso,
} from "../modulos/fiscal/publico";
import { exigirSucursal } from "../capacidades/permisos/alcance";
import { sucursalId } from "../primitivas/identificadores/marca";
import type {
  RepositorioDeComprobantes,
  TxParaElAlcanceDeUnComprobante,
} from "../modulos/fiscal/publico";
import type { LecturaDeNumerosDeComprobantesCargados } from "../modulos/venta_sin_emision/publico";
import type { LecturaDeTicketsParaCuentas } from "../modulos/ventas/publico";
import type { CargaDeAutorizacion } from "../puertos/autorizacion";

/**
 * QUÉ DOCUMENTO es el origen de un cargo y si la persona puede ir a él (dueño: «que al apretar te lleve hacia ese lugar»). Una sola regla para la ficha de la cuenta y el cierre del día.
 * El número se ve siempre (quien llama ya exigió el permiso de SU pantalla); el enlace solo con el permiso y el alcance del destino. Solo lectura.
 */
export type OrigenDeUnDocumento = Readonly<{ origenTipo: string; origenId: string }>;

export type PiezasDeDocumentos = TxParaElAlcanceDeUnComprobante &
  Readonly<{
    autorizacion: CargaDeAutorizacion;
    comprobantes: Pick<RepositorioDeComprobantes, "obtener">;
    ticketsParaCuentas: Pick<LecturaDeTicketsParaCuentas, "paraMostrar">;
    numerosDeComprobantesCargados: LecturaDeNumerosDeComprobantesCargados;
  }>;

export const claveDelOrigen = (o: OrigenDeUnDocumento): string => `${o.origenTipo}:${o.origenId}`;

export async function documentosReferidos(
  tx: PiezasDeDocumentos,
  reglas: ReglasDeEmpresa,
  contexto: ContextoOperativo,
  origenes: readonly OrigenDeUnDocumento[],
): Promise<ReadonlyMap<string, ReferenciaADocumento>> {
  const puede = async (accion: ClaveAccion): Promise<boolean> =>
    (await exigirAcciones(reglas, [accion], () => tx.autorizacion.delActor(contexto))).ok;
  const de = (tipo: string): string[] => [
    ...new Set(origenes.filter((o) => o.origenTipo === tipo).map((o) => o.origenId)),
  ];
  const { empresaId } = contexto;
  const referencias = new Map<string, ReferenciaADocumento>();
  const anotar = (origenTipo: string, r: ReferenciaADocumento): void => {
    referencias.set(claveDelOrigen({ origenTipo, origenId: r.id }), r);
  };

  const facturas = de(ORIGEN_DEL_CARGO_DE_FACTURA);
  if (facturas.length > 0) {
    const ve = await puede("comprobantes.ver");
    for (const id of facturas) {
      const c = await tx.comprobantes.obtener(empresaId, comprobanteId(id));
      if (c === null) continue;
      anotar(ORIGEN_DEL_CARGO_DE_FACTURA, {
        destino: "FACTURA",
        id,
        tipo: c.tipo,
        numero: c.numero === null ? null : numeroImpreso(c.emisor.puntoDeVentaNumero, c.numero),
        enlace: ve && (await exigirComprobanteEnAlcance(tx, contexto, comprobanteId(id))).ok,
      });
    }
  }

  const cargados = de(ORIGEN_DEL_CARGO_DE_COMPROBANTE_CARGADO);
  if (cargados.length > 0) {
    const ve = await puede("ventas_cargadas.ver");
    const alcance = await tx.autorizacion.sucursalesDelActor(contexto, {
      incluirDesactivadas: true,
    });
    for (const c of await tx.numerosDeComprobantesCargados.numerosDe(empresaId, cargados)) {
      anotar(ORIGEN_DEL_CARGO_DE_COMPROBANTE_CARGADO, {
        destino: "FACTURA_CARGADA",
        id: c.id,
        tipo: c.tipo,
        numero: numeroImpreso(c.puntoDeVenta, BigInt(c.numero)),
        enlace: ve && exigirSucursal(alcance, sucursalId(c.sucursalId)).ok,
      });
    }
  }

  const tickets = de(ORIGEN_DEL_CARGO_DE_VENTA);
  if (tickets.length > 0) {
    const ve = await puede("ventas.ver");
    // La misma regla que la ficha del ticket: permiso Y sucursal del alcance, o se ve sin enlace.
    const alcance = await tx.autorizacion.sucursalesDelActor(contexto);
    for (const t of await tx.ticketsParaCuentas.paraMostrar(empresaId, tickets)) {
      anotar(ORIGEN_DEL_CARGO_DE_VENTA, {
        destino: "TICKET",
        id: t.ticketId,
        tipo: null,
        numero: String(t.numero),
        enlace: ve && exigirSucursal(alcance, sucursalId(t.sucursalId)).ok,
      });
    }
  }
  return referencias;
}
