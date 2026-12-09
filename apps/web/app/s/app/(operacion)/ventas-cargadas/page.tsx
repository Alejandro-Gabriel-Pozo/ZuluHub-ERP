import { errorDeCodigo } from "../../../../../../../src/capacidades/experiencia/respuesta";
import { pantallaDeOperacion } from "../../../../../pantallas/operacion";
import { ofertasDeVentasCargadas } from "../../../../../servidor/ofertas-de-venta_sin_emision";
import { ErrorDelDetalle } from "../../../../../ui/patrones/ErrorDelDetalle";
import { PantallaDeComprobantesDeVentaCargados } from "../../../../../ui/plantillas/ventas-cargadas/PantallaDeComprobantesDeVentaCargados.cliente";
import {
  RUTA_DE_CONCEPTOS_DE_VENTA_CARGADA,
  RUTA_DE_PUNTOS_DE_VENTA_EXTERNOS,
} from "../../../../../ui/plantillas/ventas-cargadas/rutas-de-ventas-cargadas";
import { textosDeVentasCargadas } from "../../../../../ui/plantillas/ventas-cargadas/textos-de-ventas-cargadas";

// `/ventas-cargadas`: «Comprobantes de venta cargados», página PROVISORIA (CVC-3a-2, DEC-CVC-036; vence en CVC-3b, que le suma la lista sin tocar el botón): solo el botón «Administrar» y su panel. Se ve con
// `ventas_cargadas.ver` (los tres roles, DEC-CVC-034); sin esa acción (o con el módulo todavía en desarrollo, o sin poder leer los permisos) sale el genérico «sin permiso». No lleva nada de la dirección.
export default async function PaginaDeComprobantesDeVentaCargados() {
  return pantallaDeOperacion({ titulo: "roles.modulo.venta_sin_emision" }, async ({ contexto }) => {
    const ofertas = await ofertasDeVentasCargadas(contexto);
    if (!ofertas.ver) return <ErrorDelDetalle error={errorDeCodigo("SIN_PERMISO")} />;
    return (
      <PantallaDeComprobantesDeVentaCargados
        ofertas={ofertas}
        textos={textosDeVentasCargadas()}
        rutas={{
          puntos: RUTA_DE_PUNTOS_DE_VENTA_EXTERNOS,
          conceptos: RUTA_DE_CONCEPTOS_DE_VENTA_CARGADA,
        }}
      />
    );
  });
}
