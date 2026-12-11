import { errorDeCodigo } from "../../../../../../../../../../src/capacidades/experiencia/respuesta";
import { pantallaDeOperacion } from "../../../../../../../../pantallas/operacion";
import { cargarLoDeAjustarLaImputacion } from "../../../../../../../../servidor/gastos";
import { ErrorDelDetalle } from "../../../../../../../../ui/patrones/ErrorDelDetalle";
import { PantallaDeAjustarImputacion } from "../../../../../../../../ui/plantillas/compras/gastos/PantallaDeAjustarImputacion.cliente";
import { textosDeGastos } from "../../../../../../../../ui/plantillas/compras/gastos/textos-de-gastos";
import { ajustarImputacionAccion } from "../../../../../acciones-de-gastos";

// `/compras/gastos/[id]/ajustar`: «Ajustar imputación» de un gasto (Compras GS-3): corregir cómo se reparte entre las sucursales, con motivo, sin tocar el cargo ni el IVA. El id es lo único que viene de la dirección: la
// empresa, la persona y el alcance los decide el servidor. Sin permiso para ajustar, o con un gasto que no existe, es de otra empresa, está fuera del alcance de la persona o ya está anulado, sale el genérico: nace cerrada; la
// acción vuelve a decidir. El número del ajuste que se ve viaja en el pedido: si otra persona ajustó antes, el servidor lo dice y no pisa.
export default async function PaginaDeAjustarLaImputacion({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return pantallaDeOperacion(
    { titulo: "compras.gasto.ajustar_imputacion", actual: "gastos" },
    async ({ contexto }) => {
      const previo = await cargarLoDeAjustarLaImputacion(contexto, id);
      if (!previo.ok) return <ErrorDelDetalle error={previo.error} />;
      const { ficha, sucursales } = previo.dato;
      // Un gasto anulado no se ajusta: se ofrece el mismo genérico que un gasto que no existe.
      if (ficha.estado === "ANULADO") {
        return <ErrorDelDetalle error={errorDeCodigo("COMPRAS_ACCION_NO_PERMITIDA")} />;
      }
      return (
        <PantallaDeAjustarImputacion
          textos={textosDeGastos()}
          comprobanteId={ficha.comprobanteId}
          ajusteVigente={ficha.ajusteVigente}
          vigente={ficha.imputaciones.map((i) => ({
            sucursalId: i.sucursalId,
            porcentaje: i.porcentaje,
          }))}
          sucursales={sucursales}
          ajustar={ajustarImputacionAccion}
        />
      );
    },
  );
}
