import type { ErrorPublico } from "../../../../../../src/capacidades/experiencia/respuesta";
import { ErrorDelDetalle } from "../../../patrones/ErrorDelDetalle";
import { conElImporteEnPesos } from "../confirmaciones-de-carga.cliente";
import type { TextosDeNuevaCompra } from "./textos-de-nueva-compra";

/**
 * El rechazo de «Comprar y recibir» con DÓNDE se corrige cuando la factura se frena por puntos de venta sin declarar (E1-03, dueño 05/12/2026, DEC-COM-156): el aviso y la frase «Declaralos en la ficha del
 * proveedor». Cualquier otro error (también el de la cotización) es el aviso de siempre; sin error no dibuja nada.
 */
export function DondeSeCorrige({
  error,
  textos,
}: Readonly<{ error: ErrorPublico | null; textos: TextosDeNuevaCompra }>) {
  if (error === null) return null;
  return (
    <>
      <ErrorDelDetalle error={conElImporteEnPesos(error)} />
      {error.codigo === "COMPRAS_PUNTO_DE_VENTA_NO_DECLARADO" ? (
        <p>{textos.declaralosEnLaFicha}</p>
      ) : null}
    </>
  );
}
