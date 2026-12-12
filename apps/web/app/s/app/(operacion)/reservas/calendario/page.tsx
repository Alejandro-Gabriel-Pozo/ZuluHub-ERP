import { pantallaDeOperacion } from "../../../../../../pantallas/operacion";
import { ofertasDeReservas } from "../../../../../../servidor/ofertas-de-reservas";
import { cargarElCalendario } from "../../../../../../servidor/reservas";
import { ErrorDelDetalle } from "../../../../../../ui/patrones/ErrorDelDetalle";
import { armarElCalendario } from "../../../../../../ui/plantillas/reservas/modelo-del-calendario";
import { PantallaDelCalendario } from "../../../../../../ui/plantillas/reservas/PantallaDelCalendario";

// `/reservas/calendario` (maqueta v8 del dueño, DEC-RES-041): el calendario de habitaciones de la sucursal con la que se trabaja, por semana o por mes. Solo lee, y solo cuando se pide: de la dirección se
// toman `vista` y `desde` (cualquier día de la semana o del mes que se quiere ver); el rango, su tope y la sucursal los fija el servidor. La empresa y la persona, también. El permiso (`habitaciones.ver`) y el
// módulo los decide la lectura; cada parte (estadías, bloqueos, armados, camas) exige el suyo y, sin él, no sale. «Bloquear una habitación» sale solo con `bloqueos.crear`.
export default async function PaginaDelCalendario({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { vista, desde } = await searchParams;
  return pantallaDeOperacion({ titulo: "reservas.calendario.titulo" }, async ({ contexto }) => {
    const respuesta = await cargarElCalendario(contexto, { vista, desde });
    const calendario = respuesta.ok
      ? armarElCalendario(respuesta.dato, await ofertasDeReservas(contexto))
      : null;
    return (
      <PantallaDelCalendario
        calendario={calendario}
        error={respuesta.ok ? null : <ErrorDelDetalle error={respuesta.error} />}
      />
    );
  });
}
