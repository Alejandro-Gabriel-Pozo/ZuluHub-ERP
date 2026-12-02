import { exigirSucursal } from "../../../capacidades/permisos/alcance";
import type { ContextoOperativo } from "../../../contexto/contexto";
import { sucursalId } from "../../../primitivas/identificadores/marca";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import { cuentasAbiertasPorAncla, esUuid } from "../../ventas/publico";
import { ANCLA_DE_MESA } from "../casos-de-uso/cuenta-de-mesa";
import { capacidadDeLaSucursal, porcentajeDeOcupacion } from "../dominio/capacidad";
import type { DependenciasDeConsultasDeSalon, TxDeConsultasDeSalon } from "./contrato";
import type { ErrorDeConsultaDeSalon } from "./consultas";

export type EntradaDeCapacidadDelSalon = Readonly<{ sucursalId: string }>;

/** Una mesa activa con lo que se sabe de su cuenta abierta (nulos = sin sillas cargadas, o sin cuenta, o una cuenta anterior a la 0128). */
export type MesaDeLaCapacidad = Readonly<{
  mesaId: string;
  numero: number;
  sillas: number | null;
  cuentaId: string | null;
  comensales: number | null;
  excedeLasSillas: boolean;
}>;

export type CapacidadDelSalon = Readonly<{
  /** La suma de las sillas de las mesas activas con sillas cargadas. */
  sillas: number;
  /** Las mesas activas que todavía no tienen sillas cargadas (no suman). */
  mesasSinSillas: number;
  /** Los comensales de las cuentas de mesa abiertas AHORA (la cuenta de reserva de una unión no cuenta: sus comensales están en el destino; las hijas de una división tampoco). */
  comensales: number;
  /** «45 de 60 = 75 %»: entero, redondeado a mitad hacia arriba; puede pasar de 100. Sin capacidad, `null`. */
  porcentaje: number | null;
  mesas: readonly MesaDeLaCapacidad[];
}>;

type Previo = (
  tx: TxDeConsultasDeSalon,
  contexto: ContextoOperativo,
  dependencias: DependenciasDeConsultasDeSalon,
) => Promise<Resultado<"TODAS" | readonly ReturnType<typeof sucursalId>[], ErrorDeConsultaDeSalon>>;

/**
 * La capacidad y la ocupación del salón de una sucursal AHORA (dueño, 02/12/2026): capacidad = suma de las sillas de las mesas activas; ocupación = los comensales de las cuentas de mesa abiertas.
 * Una sola pasada de lecturas en lote, sin una consulta por mesa. Es de solo lectura y de quien puede mirar mesas (`mesas.ver`). El histórico por jornada no está: la cuenta no guarda su servicio.
 */
export function crearConsultaDeCapacidad(
  previo: Previo,
  dependencias: DependenciasDeConsultasDeSalon,
) {
  return {
    capacidadDelSalon: (
      contexto: ContextoOperativo,
      entrada: EntradaDeCapacidadDelSalon,
    ): Promise<Resultado<CapacidadDelSalon, ErrorDeConsultaDeSalon>> =>
      dependencias.transacciones.ejecutar<CapacidadDelSalon, ErrorDeConsultaDeSalon>(
        { contexto, aislamiento: "read committed", soloLectura: true },
        async (tx) => {
          const alcance = await previo(tx, contexto, dependencias);
          if (!alcance.ok) return alcance;
          if (!esUuid(entrada.sucursalId)) return err("IDENTIFICADOR_INVALIDO");
          const sucursal = sucursalId(entrada.sucursalId);
          const permitida = exigirSucursal(alcance.valor, sucursal);
          if (!permitida.ok) return permitida;
          const { empresaId } = contexto;
          const mesas = await tx.mesas.listar(empresaId, sucursal, false);
          const abiertas = await cuentasAbiertasPorAncla(
            tx,
            empresaId,
            ANCLA_DE_MESA,
            mesas.map((m) => m.id),
          );
          const cuentaIds = abiertas.map((c) => c.cuentaId);
          // La cuenta de reserva de una unión no suma: sus comensales ya están en la cuenta destino.
          const reservas = new Set(
            (await tx.unionesYDivisiones.reservasDeUnion(empresaId, cuentaIds)).map(
              (u) => u.cuentaOrigenId,
            ),
          );
          const ocupaciones = new Map(
            (await tx.ocupaciones.obtenerVarias(empresaId, cuentaIds)).map((o) => [o.cuentaId, o]),
          );
          const cuentaDe = new Map(abiertas.map((c) => [c.anclaId, c.cuentaId]));
          let comensales = 0;
          const filas: MesaDeLaCapacidad[] = mesas.map((mesa) => {
            const cuentaId = cuentaDe.get(mesa.id) ?? null;
            const ocupacion =
              cuentaId === null || reservas.has(cuentaId)
                ? null
                : (ocupaciones.get(cuentaId) ?? null);
            if (ocupacion !== null) comensales += ocupacion.comensales;
            return {
              mesaId: mesa.id,
              numero: mesa.numero,
              sillas: mesa.sillas,
              cuentaId,
              comensales: ocupacion === null ? null : ocupacion.comensales,
              excedeLasSillas: ocupacion !== null && ocupacion.excede,
            };
          });
          const { sillas, mesasSinSillas } = capacidadDeLaSucursal(mesas);
          return ok({
            sillas,
            mesasSinSillas,
            comensales,
            porcentaje: porcentajeDeOcupacion(comensales, sillas),
            mesas: filas,
          });
        },
      ),
  };
}
