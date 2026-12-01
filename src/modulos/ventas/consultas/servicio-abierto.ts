import { exigirSucursal, type ErrorDeAlcance } from "../../../capacidades/permisos/alcance";
import type { DeclaracionDeCaso } from "../../../capacidades/permisos/declaracion";
import { exigirAccion } from "../../../capacidades/permisos/exigir";
import type { MotivoDeRechazo } from "../../../capacidades/permisos/guard";
import type { ContextoOperativo } from "../../../contexto/contexto";
import type { EmpresaNoOpera } from "../../../contexto/estados";
import { sucursalId } from "../../../primitivas/identificadores/marca";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import type { ErrorDePersistencia } from "../../../puertos/transacciones";
import { esUuid } from "../casos-de-uso/calculo";
import { previo } from "./consultas";
import type { DependenciasDeConsultasDeVentas } from "./contrato";

/**
 * «Servicio abierto» (SAL-SRV): lo que muestra la franja «abrir/cerrar el servicio» de la venta rápida y del salón. El servicio ABIERTO de una sucursal, o `null` si no hay ninguno. Solo lee y no
 * toma bloqueos: el guard es `servicio.ver` (los tres roles) y, como toda consulta de ventas, que la empresa opere y que la sucursal esté en el alcance de quien pide (reusa su `previo`). Vive aparte de
 * `crearConsultasDeVentas` porque ese archivo está en su tope de líneas. Chequeo: `test/integracion/servicio-de-sucursal.test.ts`.
 */
export type ServicioAbierto = Readonly<{
  servicioId: string;
  numero: number;
  fechaNegocio: string;
  abiertoEn: Date;
  abiertoPor: string;
}>;

export type ErrorDeServicioAbierto =
  | MotivoDeRechazo
  | EmpresaNoOpera
  | ErrorDeAlcance
  | ErrorDePersistencia
  | "IDENTIFICADOR_INVALIDO";

/** La acción que la lectura exige al guard. */
export const DECLARACIONES_DE_SERVICIO_ABIERTO = {
  servicioAbierto: { accion: "servicio.ver" },
} as const satisfies Record<string, DeclaracionDeCaso>;

export function crearServicioAbierto(dependencias: DependenciasDeConsultasDeVentas) {
  return {
    servicioAbierto: (
      contexto: ContextoOperativo,
      entrada: Readonly<{ sucursalId: string }>,
    ): Promise<Resultado<ServicioAbierto | null, ErrorDeServicioAbierto>> =>
      dependencias.transacciones.ejecutar(
        { contexto, aislamiento: "read committed", soloLectura: true },
        async (tx): Promise<Resultado<ServicioAbierto | null, ErrorDeServicioAbierto>> => {
          const permiso = await exigirAccion(dependencias.reglas, "servicio.ver", () =>
            tx.autorizacion.delActor(contexto),
          );
          if (!permiso.ok) return permiso;
          const p = await previo(tx, contexto, dependencias);
          if (!p.ok) return p;
          if (!esUuid(entrada.sucursalId)) return err("IDENTIFICADOR_INVALIDO");
          const sucursal = sucursalId(entrada.sucursalId);
          const alcance = exigirSucursal(p.valor.alcance, sucursal);
          if (!alcance.ok) return alcance;
          const abierto = await tx.servicios.abiertoDeLaSucursal(
            contexto.empresaId,
            sucursal,
            "VER",
          );
          return ok(
            abierto === null
              ? null
              : {
                  servicioId: abierto.id,
                  numero: abierto.numero,
                  fechaNegocio: abierto.fechaNegocio,
                  abiertoEn: abierto.abiertoEn,
                  abiertoPor: abierto.abiertoPor,
                },
          );
        },
      ),
  };
}
