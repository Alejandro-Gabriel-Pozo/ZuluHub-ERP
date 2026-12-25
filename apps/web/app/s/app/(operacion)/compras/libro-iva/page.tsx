import { texto } from "../../../../../../../../src/capacidades/vocabulario/vocabulario";
import { pantallaDeOperacion } from "../../../../../../pantallas/operacion";
import { cargarElLibroDeLaPantalla } from "../../../../../../servidor/libro-iva";
import { ErrorDelDetalle } from "../../../../../../ui/patrones/ErrorDelDetalle";
import { PantallaDelLibroIva } from "../../../../../../ui/plantillas/compras/libro-iva/PantallaDelLibroIva";
import { textosDeCompras } from "../../../../../../ui/plantillas/compras/textos-de-compras";

// `/compras/libro-iva`: «Libro IVA Compras» (PR-LIVA-1), solo lectura: una fila por comprobante de proveedor y una por cada anulación, con los totales por columna y el enlace «Exportar». Quien no tiene `compras.exportar` y
// `costos.ver`, o no ve todas las sucursales, ve el genérico (la lectura rechaza antes de leer). La dirección solo aporta el período (`desde` y `hasta`); sin las dos fechas solo se ve el formulario: no se supone un período.
const primero = (v: string | string[] | undefined): string | null =>
  typeof v === "string" && v !== "" ? v : null;

export default async function PaginaDelLibroIva({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const parametros = await searchParams;
  const desde = primero(parametros["desde"]);
  const hasta = primero(parametros["hasta"]);
  return pantallaDeOperacion(
    { titulo: "compras.libro_iva.titulo", actual: "libro-iva-compras" },
    async ({ contexto }) => {
      const libro =
        desde === null || hasta === null
          ? null
          : await cargarElLibroDeLaPantalla(contexto, { desde, hasta });
      if (libro !== null && !libro.ok) return <ErrorDelDetalle error={libro.error} />;
      return (
        <PantallaDelLibroIva
          libro={libro === null ? null : libro.dato}
          textos={textosDeCompras()}
          titulo={texto({}, "compras.libro_iva.titulo")}
          desde={desde}
          hasta={hasta}
        />
      );
    },
  );
}
