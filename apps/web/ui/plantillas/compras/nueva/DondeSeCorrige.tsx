import type { ErrorPublico } from "../../../../../../src/capacidades/experiencia/respuesta";
import { EnlaceDeAccion } from "../../../componentes/EnlaceDeAccion";
import { ErrorDelDetalle } from "../../../patrones/ErrorDelDetalle";
import { RUTAS_DE_CONFIGURACION } from "../../configuracion-fiscal/lista-de-lo-que-falta";
import type { TextosDeNuevaCompra } from "./textos-de-nueva-compra";

/**
 * El rechazo de «Comprar y recibir» con DÓNDE se corrige lo que frenó la factura (E1-03, dueño 05/12/2026, DEC-COM-156): sin los puntos de venta declarados, el aviso y la frase «Declaralos en la ficha del
 * proveedor»; sin los datos fiscales confirmados de la empresa, el aviso y un enlace a «Datos fiscales» SOLO si la persona puede abrirlos (`conEnlace`; si no, queda el aviso sin enlace: todo nace cerrado).
 * Cualquier otro error (también el de la cotización) es el aviso de siempre; sin error no dibuja nada.
 */
export function DondeSeCorrige({
  error,
  textos,
  conEnlace,
}: Readonly<{ error: ErrorPublico | null; textos: TextosDeNuevaCompra; conEnlace: boolean }>) {
  if (error === null) return null;
  return (
    <>
      <ErrorDelDetalle error={error} />
      {error.codigo === "COMPRAS_PUNTO_DE_VENTA_NO_DECLARADO" ? (
        <p>{textos.declaralosEnLaFicha}</p>
      ) : null}
      {error.codigo === "FISCAL_SIN_DATOS_FISCALES" && conEnlace ? (
        <EnlaceDeAccion href={RUTAS_DE_CONFIGURACION.datosFiscales} variante="secundaria">
          {textos.datosFiscales}
        </EnlaceDeAccion>
      ) : null}
    </>
  );
}
