import "server-only";
import type { ReactNode } from "react";
import type { ContextoOperativo } from "../../../src/contexto/contexto";
import { ponerAgenciaAccion, quitarAgenciaAccion } from "../app/s/app/acciones-de-agencias";
import { BloqueDeAgencia } from "../ui/plantillas/agencias/BloqueDeAgencia.cliente";
import { textosDeAgencias } from "../ui/plantillas/agencias/textos-de-agencias";
import { cargarAgenciasDeLaReserva, cargarAgenciasParaElegir } from "./agencias";
import { ofertaConNombreDelPermiso } from "./permisos-de-la-persona";

/**
 * El bloque «Agencia» de la ficha de una reserva. Solo si la empresa tiene el módulo y la persona puede poner agencias (`agencias.asignar`): en cualquier otro caso, o ante un fallo al leer, no se dibuja
 * nada y la ficha queda como siempre. Lo que se ve de porcentajes e importes lo decide la consulta, no la pantalla.
 */
export async function bloqueDeAgencia(
  contexto: ContextoOperativo,
  habitaciones: readonly Readonly<{ id: string; habitacion: string; estado: string }>[],
): Promise<ReactNode> {
  const primera = habitaciones[0];
  if (primera === undefined) return null;
  if (!(await ofertaConNombreDelPermiso(contexto, "agencias.asignar")).permitida) return null;
  const [deLaReserva, paraElegir] = [
    await cargarAgenciasDeLaReserva(contexto, primera.id),
    await cargarAgenciasParaElegir(contexto),
  ];
  if (!deLaReserva.ok || !paraElegir.ok) return null;
  const textos = textosDeAgencias();
  return (
    <BloqueDeAgencia
      habitaciones={habitaciones.map((h) => {
        const dato = deLaReserva.dato.find((x) => x.estadiaId === h.id);
        const agencia = dato?.agencia ?? null;
        return {
          estadiaId: h.id,
          habitacion: h.habitacion,
          vigente: h.estado !== "CANCELADA" && h.estado !== "NO_SHOW",
          agencia: agencia === null ? null : (agencia.nombre ?? textos.sinNombre),
          liquidada: dato?.liquidada ?? false,
          comision: dato?.comision ?? null,
          accionDeQuitar:
            agencia === null || dato?.liquidada === true
              ? null
              : quitarAgenciaAccion.bind(null, h.id),
        };
      })}
      agencias={paraElegir.dato.map((a) => ({ id: a.id, nombre: a.nombre ?? textos.sinNombre }))}
      accionDePoner={ponerAgenciaAccion.bind(
        null,
        habitaciones.map((h) => h.id),
      )}
      textos={textos}
    />
  );
}
