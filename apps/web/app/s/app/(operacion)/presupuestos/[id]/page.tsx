import { pantallaDeOperacion, conTitulo } from "../../../../../../pantallas/operacion";
import { cargarUnPresupuesto } from "../../../../../../servidor/presupuestos";
import { ErrorDelDetalle } from "../../../../../../ui/patrones/ErrorDelDetalle";
import { t } from "../../../../../../ui/plantillas/presupuestos/modelo-de-presupuestos";
import { PantallaDelPresupuesto } from "../../../../../../ui/plantillas/presupuestos/PantallaDelPresupuesto";
import {
  aceptarPresupuestoAccion,
  aceptarPresupuestoVencidoAccion,
  anularPresupuestoAccion,
  firmarPresupuestoAccion,
  rechazarPresupuestoAccion,
} from "../../../acciones-de-presupuestos";

// `/presupuestos/[id]` (P3): el detalle. La versión que se ve viaja ligada a cada acción: si otra persona cambió algo, el servidor rechaza y la ficha se vuelve a leer.
export default async function PaginaDelPresupuesto({
  params,
}: Readonly<{ params: Promise<{ id: string }> }>) {
  const { id } = await params;
  return pantallaDeOperacion({ titulo: "presupuestos.menu.titulo" }, async ({ contexto }) => {
    const respuesta = await cargarUnPresupuesto(contexto, id);
    if (!respuesta.ok) return <ErrorDelDetalle error={respuesta.error} />;
    const ficha = respuesta.dato;
    return conTitulo(
      `${t("presupuestos.campo.numero")} ${ficha.numero}`,
      <PantallaDelPresupuesto
        ficha={ficha}
        acciones={{
          firmar: firmarPresupuestoAccion.bind(null, ficha.id, ficha.version),
          anular: anularPresupuestoAccion.bind(null, ficha.id, ficha.version),
          aceptar: (ficha.confirmarAlAceptar
            ? aceptarPresupuestoVencidoAccion
            : aceptarPresupuestoAccion
          ).bind(null, ficha.id, ficha.version),
          rechazar: rechazarPresupuestoAccion.bind(null, ficha.id, ficha.version),
        }}
      />,
    );
  });
}
