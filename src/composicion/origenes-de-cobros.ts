import type { ReglasDeEmpresa } from "../capacidades/permisos/empresa";
import { exigirAcciones } from "../capacidades/permisos/exigir";
import type { MotivoDeRechazo } from "../capacidades/permisos/guard";
import type { ContextoOperativo } from "../contexto/contexto";
import type { EmpresaId } from "../primitivas/identificadores/marca";
import {
  ORIGEN_DE_LA_COBRANZA_A_CUENTA,
  ORIGEN_DEL_CARGO_DE_VENTA,
} from "../modulos/cuenta_corriente/publico";
import type {
  RepositorioDeAsientos,
  RepositorioDeImputaciones,
} from "../modulos/saldos_de_partes/publico";
import type { LecturasDeVentas } from "../modulos/ventas/publico";
import { ok, type Resultado } from "../primitivas/resultado/resultado";
import type { ErrorDePersistencia, Transacciones } from "../puertos/transacciones";
import type { CargaDeAutorizacion } from "../puertos/autorizacion";

/**
 * DE QUÉ ES cada cobro (hoja 7, punto 3): el ticket que cobró o, si es un cobro a cuenta, TODOS los tickets a los que se aplicó. Une caja, ventas y cuenta corriente sin que se importen entre sí.
 * Los números los ve quien ve la caja (`cajas.ver`); `puedeVerTickets` (`ventas.ver`) decide en el SERVIDOR si la pantalla los enlaza. Solo lectura.
 */
export type OrigenDeUnCobro = Readonly<{
  /** El cobro de una cobranza a cuenta del cliente (Cuenta corriente). */
  aCuenta: boolean;
  /** Ordenados por número. */
  tickets: readonly Readonly<{ id: string; numero: number }>[];
}>;

export type OrigenesDeCobros = Readonly<{
  puedeVerTickets: boolean;
  /** Por `origen.id`; el que no es de un ticket ni de una cobranza a cuenta no figura. */
  porOrigen: ReadonlyMap<string, OrigenDeUnCobro>;
}>;

/** Lo que usa de la transacción de la aplicación, y nada más. */
type TxDeOrigenes = Readonly<{
  autorizacion: CargaDeAutorizacion;
  lecturasDeVentas: Pick<
    LecturasDeVentas,
    "ticketsPorCobranzaDelContexto" | "numerosDeTicketsDelContexto"
  >;
  asientos: Pick<RepositorioDeAsientos, "porOrigen" | "obtener">;
  imputaciones: Pick<RepositorioDeImputaciones, "paresVigentesDe">;
}>;

/** El origen de los cobros de un ticket (`cobro.origen_tipo`): el id es el de su cobranza. */
const ORIGEN_DEL_COBRO_DE_TICKET = "ventas.cobranza_de_ticket";
/** Los dos asientos que puede dejar una cobranza a cuenta: la cobranza (1) y el excedente a favor (2), que después puede aplicarse a un ticket. */
const ORDENES_DE_LA_COBRANZA = [1, 2] as const;

export type ErrorAlLeerOrigenesDeCobros = MotivoDeRechazo | ErrorDePersistencia;

/**
 * De cada ingreso que fue una cobranza a cuenta, los tickets a los que se aplicó (vacío: quedó a favor). Un ingreso sin asiento de cobranza no figura.
 * La usan esta lectura y la planilla de cobros de la caja del día: una regla, un lugar.
 */
export async function ticketsDeLasCobranzasACuenta(
  tx: Pick<TxDeOrigenes, "asientos" | "imputaciones">,
  empresaId: EmpresaId,
  ingresoIds: readonly string[],
): Promise<ReadonlyMap<string, readonly string[]>> {
  const porIngreso = new Map<string, readonly string[]>();
  for (const ingresoId of new Set(ingresoIds)) {
    let aCuenta = false;
    const cargos = new Set<string>();
    for (const orden of ORDENES_DE_LA_COBRANZA) {
      const asiento = await tx.asientos.porOrigen(
        empresaId,
        ORIGEN_DE_LA_COBRANZA_A_CUENTA,
        ingresoId,
        orden,
      );
      if (asiento === null) continue;
      aCuenta = true;
      for (const par of await tx.imputaciones.paresVigentesDe(empresaId, asiento.id)) {
        if (par.saldanteId === asiento.id) cargos.add(par.saldadoId);
      }
    }
    if (!aCuenta) continue;
    const ticketIds = new Set<string>();
    for (const cargoId of cargos) {
      const cargo = await tx.asientos.obtener(empresaId, cargoId);
      if (cargo !== null && cargo.origenTipo === ORIGEN_DEL_CARGO_DE_VENTA) {
        ticketIds.add(cargo.origenId);
      }
    }
    porIngreso.set(ingresoId, [...ticketIds]);
  }
  return porIngreso;
}

export function crearLecturaDeOrigenesDeCobros(
  d: Readonly<{ transacciones: () => Transacciones<TxDeOrigenes>; reglas: ReglasDeEmpresa }>,
) {
  return function origenesDeCobros(
    contexto: ContextoOperativo,
    origenes: readonly Readonly<{ tipo: string; id: string }>[],
  ): Promise<Resultado<OrigenesDeCobros, ErrorAlLeerOrigenesDeCobros>> {
    return d
      .transacciones()
      .ejecutar(
        { contexto, aislamiento: "read committed", soloLectura: true },
        async (tx): Promise<Resultado<OrigenesDeCobros, MotivoDeRechazo>> => {
          const permiso = await exigirAcciones(d.reglas, ["cajas.ver"], () =>
            tx.autorizacion.delActor(contexto),
          );
          if (!permiso.ok) return permiso;
          const puedeVerTickets = (
            await exigirAcciones(d.reglas, ["ventas.ver"], () => tx.autorizacion.delActor(contexto))
          ).ok;
          const { empresaId } = contexto;
          const porOrigen = new Map<string, OrigenDeUnCobro>();

          const deTicket = origenes.filter((o) => o.tipo === ORIGEN_DEL_COBRO_DE_TICKET);
          for (const t of await tx.lecturasDeVentas.ticketsPorCobranzaDelContexto(
            deTicket.map((o) => o.id),
          )) {
            porOrigen.set(t.cobranzaId, {
              aCuenta: false,
              tickets: [{ id: t.ticketId, numero: t.numero }],
            });
          }

          const aCuenta = await ticketsDeLasCobranzasACuenta(
            tx,
            empresaId,
            origenes.filter((o) => o.tipo === ORIGEN_DE_LA_COBRANZA_A_CUENTA).map((o) => o.id),
          );
          for (const [ingresoId, ticketIds] of aCuenta) {
            const numeros = await tx.lecturasDeVentas.numerosDeTicketsDelContexto([...ticketIds]);
            porOrigen.set(ingresoId, {
              aCuenta: true,
              tickets: [...numeros]
                .map(([id, numero]) => ({ id, numero }))
                .sort((a, b) => a.numero - b.numero),
            });
          }
          return ok({ puedeVerTickets, porOrigen });
        },
      );
  };
}
