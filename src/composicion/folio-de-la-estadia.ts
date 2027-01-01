import type { FolioDeLaEstadia, LineaDelFolio } from "../capacidades/experiencia/vista-del-folio";
import type { ReglasDeEmpresa } from "../capacidades/permisos/empresa";
import { exigirSucursal } from "../capacidades/permisos/alcance";
import { exigirAccion, exigirAcciones } from "../capacidades/permisos/exigir";
import type { MotivoDeRechazo } from "../capacidades/permisos/guard";
import type { ContextoOperativo } from "../contexto/contexto";
import { numeroImpreso } from "../modulos/fiscal/publico";
import { importeATexto } from "../primitivas/dinero/importe";
import { sucursalId as aSucursalId } from "../primitivas/identificadores/marca";
import { err, ok, type Resultado } from "../primitivas/resultado/resultado";
import type { ErrorDePersistencia, Transacciones } from "../puertos/transacciones";
import type { TxDeApp } from "./conexiones";
import {
  estadoDelFolioEnTx,
  faltaCobrarDeReservas,
  type FaltaCobrarDirecto,
} from "./estado-del-folio";
import { motivosVisibles, type MotivoVisible } from "./motivos-del-folio";

/**
 * El folio de una estadía listo para mostrar (`folios.ver`, en una sucursal del alcance). Sin `cuenta_corriente.ver` no sale del servidor ni el cliente, ni la factura, ni el importe de lo que está a
 * cuenta; sin `comprobantes.ver` la factura va sin enlace. Una sola foto `serializable`; no escribe.
 */
export type ErrorAlVerElFolio =
  MotivoDeRechazo | "SUCURSAL_FUERA_DE_ALCANCE" | "ESTADIA_NO_ENCONTRADA" | ErrorDePersistencia;

const ES_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type DependenciasDelFolio = Readonly<{
  transacciones: () => Transacciones<TxDeApp>;
  reglas: ReglasDeEmpresa;
  faltaCobrarDirecto?: FaltaCobrarDirecto;
}>;

async function nuncaHuboPlata(
  tx: TxDeApp,
  contexto: ContextoOperativo,
  estadiaId: string,
): Promise<boolean> {
  const { empresaId } = contexto;
  const estadia = await tx.estadias.porId(empresaId, estadiaId);
  if (estadia?.estado !== "CANCELADA" && estadia?.estado !== "NO_SHOW") return false;
  const cuenta = await tx.cuentasDeEstadia.principalDe(empresaId, estadiaId);
  if (cuenta !== null && (await tx.cuentasDeEstadia.cargos(empresaId, cuenta.id)).length > 0) {
    return false;
  }
  // Un cobro anulado o devuelto también cuenta: por esa habitación pasó plata.
  if ((await tx.cobrosDeEstadia.deLaEstadia(empresaId, estadiaId)).length > 0) return false;
  return (await tx.facturacionDeEstadia.comprobantesVigentes(empresaId, estadiaId)).length === 0;
}

/** El motivo ya recortado, con los nombres para mostrar. La usa también «Cuentas abiertas». */
export async function lineaDe(
  tx: TxDeApp,
  contexto: ContextoOperativo,
  motivo: MotivoVisible,
  veComprobantes: boolean,
): Promise<LineaDelFolio> {
  if (motivo.tipo === "FALTA_COBRAR" || motivo.tipo === "A_FAVOR") {
    return { tipo: motivo.tipo, importe: importeATexto(motivo.importe) };
  }
  if (motivo.tipo !== "A_CUENTA") return motivo;
  const { comprobanteId, clienteId, pendiente } = motivo.factura;
  const cliente =
    clienteId === null ? null : await tx.partes.obtener(contexto.empresaId, clienteId);
  const [n] = await tx.lecturasDeFacturasParaCargar.numerosDe(contexto.empresaId, [comprobanteId]);
  return {
    tipo: "A_CUENTA",
    cliente: cliente?.nombre ?? null,
    numero: n === undefined ? null : numeroImpreso(n.puntoDeVenta, BigInt(n.numero)),
    importe: importeATexto(pendiente),
    comprobanteId: veComprobantes ? comprobanteId : null,
  };
}

export function crearVerElFolio(d: DependenciasDelFolio) {
  return function verElFolio(
    contexto: ContextoOperativo,
    entrada: Readonly<{ estadiaId: string; sucursalId: string }>,
  ): Promise<Resultado<FolioDeLaEstadia, ErrorAlVerElFolio>> {
    if (!ES_UUID.test(entrada.estadiaId) || !ES_UUID.test(entrada.sucursalId)) {
      return Promise.resolve(err("ESTADIA_NO_ENCONTRADA"));
    }
    return d
      .transacciones()
      .ejecutar(
        { contexto, aislamiento: "serializable", soloLectura: true },
        async (
          tx,
        ): Promise<
          Resultado<FolioDeLaEstadia, Exclude<ErrorAlVerElFolio, ErrorDePersistencia>>
        > => {
          const actor = () => tx.autorizacion.delActor(contexto);
          const permiso = await exigirAccion(d.reglas, "folios.ver", actor);
          if (!permiso.ok) return permiso;
          const alcance = exigirSucursal(
            await tx.autorizacion.sucursalesDelActor(contexto),
            aSucursalId(entrada.sucursalId),
          );
          if (!alcance.ok) return alcance;
          const estado = await estadoDelFolioEnTx(
            tx,
            contexto,
            entrada,
            d.faltaCobrarDirecto ?? faltaCobrarDeReservas,
          );
          if (estado === null) return err("ESTADIA_NO_ENCONTRADA");
          const puede = async (accion: "cuenta_corriente.ver" | "comprobantes.ver") =>
            (await exigirAcciones(d.reglas, [accion], actor)).ok;
          const veCuenta = await puede("cuenta_corriente.ver");
          const veComprobantes = await puede("comprobantes.ver");
          const lineas: LineaDelFolio[] = [];
          // De a una: la transacción no admite consultas a la vez.
          for (const motivo of motivosVisibles(estado.motivos, veCuenta)) {
            lineas.push(await lineaDe(tx, contexto, motivo, veComprobantes));
          }
          const sinPlata =
            estado.cerrado && (await nuncaHuboPlata(tx, contexto, entrada.estadiaId));
          return ok({
            cerrado: estado.cerrado,
            lineas,
            ...(sinPlata ? { nuncaTuvoPlata: true as const } : {}),
          });
        },
      );
  };
}
