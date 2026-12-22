import { pantallaDeOperacion } from "../../../../../../../pantallas/operacion";
import { cargarElHistorialDeLaCajaFuerte } from "../../../../../../../servidor/caja-fuerte";
import { ErrorDelDetalle } from "../../../../../../../ui/patrones/ErrorDelDetalle";
import { HistorialDeCajaFuerte } from "../../../../../../../ui/plantillas/caja/HistorialDeCajaFuerte.cliente";
import { anularTraspasoDeCajaFuerteAccion } from "../../../../acciones-de-caja-fuerte";

type PropsDePagina = Readonly<{
  params: Promise<{ cajaFuerteId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}>;

// `/caja/caja-fuerte/<id>` (E1b-2): el historial de una caja fuerte. La empresa sale de la sesión y el servidor deriva la sucursal de la fuerte y la valida contra el alcance; el id de la dirección solo dice cuál.
export default async function PaginaDelHistorialDeCajaFuerte({
  params,
  searchParams,
}: PropsDePagina) {
  const { cajaFuerteId } = await params;
  const { antes, id } = await searchParams;
  const antesDe =
    typeof antes === "string" && typeof id === "string" ? { registradoEn: antes, id } : null;
  return pantallaDeOperacion({ titulo: "caja.fuerte.titulo" }, async ({ contexto }) => {
    const historial = await cargarElHistorialDeLaCajaFuerte(contexto, cajaFuerteId, antesDe);
    if (!historial.ok) return <ErrorDelDetalle error={historial.error} />;
    return (
      <HistorialDeCajaFuerte
        cajaFuerteId={cajaFuerteId}
        nombre={historial.dato.nombre}
        filas={historial.dato.filas}
        siguiente={historial.dato.siguiente}
        anular={anularTraspasoDeCajaFuerteAccion}
      />
    );
  });
}
