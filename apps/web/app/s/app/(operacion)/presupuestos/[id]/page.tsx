import { pantallaDeOperacion, conTitulo } from "../../../../../../pantallas/operacion";
import {
  cargarLasReferencias,
  cargarUnPresupuesto,
  nuevaClaveDePresupuesto,
} from "../../../../../../servidor/presupuestos";
import { ErrorDelDetalle } from "../../../../../../ui/patrones/ErrorDelDetalle";
import { t } from "../../../../../../ui/plantillas/presupuestos/modelo-de-presupuestos";
import { PantallaDelPresupuesto } from "../../../../../../ui/plantillas/presupuestos/PantallaDelPresupuesto";
import {
  aceptarPresupuestoAccion,
  aceptarPresupuestoVencidoAccion,
  anularPresupuestoAccion,
  firmarPresupuestoAccion,
  rechazarPresupuestoAccion,
  registrarReferenciaAccion,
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
    const cargadas = await cargarLasReferencias(contexto, ficha.id);
    if (!cargadas.ok) return <ErrorDelDetalle error={cargadas.error} />;
    // Con el presupuesto rechazado o anulado solo se mira lo que haya.
    const admite = ficha.estado !== "RECHAZADO" && ficha.estado !== "ANULADO";
    const referencias = (
      [
        ["ORDEN_DE_COMPRA", cargadas.dato.ordenDeCompra],
        ["EXPEDIENTE", cargadas.dato.expediente],
      ] as const
    )
      .filter(([, r]) => admite || r.situacion !== "SIN_CARGAR")
      .map(([clase, referencia]) => {
        // Cada botón lleva su clave: un doble clic es una sola fila.
        const accion = (situacion: "ARCHIVO" | "CONFIRMADA" | "SIN_CARGAR") =>
          registrarReferenciaAccion.bind(null, {
            id: nuevaClaveDePresupuesto(),
            presupuestoId: ficha.id,
            clase,
            situacion,
            versionEsperada: referencia.version,
          });
        return {
          clase,
          referencia,
          acciones: admite
            ? {
                adjuntar: accion("ARCHIVO"),
                confirmar: accion("CONFIRMADA"),
                quitar: accion("SIN_CARGAR"),
              }
            : null,
        };
      });
    return conTitulo(
      `${t("presupuestos.campo.numero")} ${ficha.numero}`,
      <PantallaDelPresupuesto
        ficha={ficha}
        referencias={referencias}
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
