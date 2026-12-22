import { pantallaDeOperacion } from "../../../../../pantallas/operacion";
import { cargarLaListaDePresupuestos } from "../../../../../servidor/presupuestos";
import { ErrorDelDetalle } from "../../../../../ui/patrones/ErrorDelDetalle";
import { PantallaDeLista } from "../../../../../ui/plantillas/presupuestos/PantallaDeLista";
import { RUTA_DE_PRESUPUESTOS } from "../../../../../ui/plantillas/presupuestos/rutas-de-presupuestos";

// `/presupuestos` (P3): los de las sucursales del alcance de quien mira, del número más alto al más bajo. El permiso y el módulo los decide la consulta.
const POR_PAGINA = 100;

export default async function PaginaDePresupuestos({
  searchParams,
}: Readonly<{ searchParams: Promise<{ estado?: string; antes?: string }> }>) {
  const { estado, antes } = await searchParams;
  return pantallaDeOperacion({ titulo: "presupuestos.menu.titulo" }, async ({ contexto }) => {
    const antesDeNumero = antes === undefined ? undefined : Number(antes);
    const respuesta = await cargarLaListaDePresupuestos(contexto, {
      ...(estado === undefined || estado === "" ? {} : { estado }),
      ...(antesDeNumero === undefined ? {} : { antesDeNumero }),
    });
    if (!respuesta.ok) return <ErrorDelDetalle error={respuesta.error} />;
    const ultimo = respuesta.dato.at(-1);
    const query = new URLSearchParams({
      ...(estado === undefined || estado === "" ? {} : { estado }),
      antes: String(ultimo?.numero ?? 0),
    });
    return (
      <PantallaDeLista
        filas={respuesta.dato}
        estado={estado ?? ""}
        siguiente={
          respuesta.dato.length < POR_PAGINA ? null : `${RUTA_DE_PRESUPUESTOS}?${query.toString()}`
        }
      />
    );
  });
}
