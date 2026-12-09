import { pantallaDeOperacion } from "../../../../../../pantallas/operacion";
import { ofertasDeVentasCargadas } from "../../../../../../servidor/ofertas-de-venta_sin_emision";
import { sucursalesAbiertasParaElegir } from "../../../../../../servidor/sucursal-elegida";
import {
  cargarLosEmisoresParaElAlta,
  cargarLosPuntosDeVentaExternos,
  nuevoIdDeAltaDeVentaCargada,
} from "../../../../../../servidor/ventas-cargadas";
import { ErrorDelDetalle } from "../../../../../../ui/patrones/ErrorDelDetalle";
import { PantallaDePuntosDeVentaExternos } from "../../../../../../ui/plantillas/ventas-cargadas/PantallaDePuntosDeVentaExternos";
import { textosDeVentasCargadas } from "../../../../../../ui/plantillas/ventas-cargadas/textos-de-ventas-cargadas";
import { darDeAltaElPuntoAccion } from "../../../acciones-de-ventas-cargadas";

// `/ventas-cargadas/puntos-de-venta`: «Puntos de venta externos» (CVC-3a-2): la lista y, para quien administra los puntos (`ventas_cargadas.administrar_puntos_de_venta`: gerente y administrador), el alta. Mirar es de
// `ventas_cargadas.ver` (los tres roles, DEC-CVC-034): sin ella la lectura rechaza y sale el genérico. El operador ve la lista de solo lectura. Con el alta ofrecida la página fija UN id al abrirse y lo liga a la acción
// (doble toque y reintento son un solo alta; recargar es otro intento). El emisor es el principal de la empresa (la maqueta lo muestra como valor); sin emisor activo o sin sucursal abierta no se ofrece el alta. Nada de
// esto sale de la dirección: la empresa y la persona las decide el servidor.
export default async function PaginaDePuntosDeVentaExternos() {
  return pantallaDeOperacion({ titulo: "ventas_cargadas.puntos.titulo" }, async ({ contexto }) => {
    const puntos = await cargarLosPuntosDeVentaExternos(contexto);
    if (!puntos.ok) return <ErrorDelDetalle error={puntos.error} />;
    const ofertas = await ofertasDeVentasCargadas(contexto);
    const emisores = ofertas.administrarPuntos ? await cargarLosEmisoresParaElAlta(contexto) : null;
    const sucursales = ofertas.administrarPuntos
      ? await sucursalesAbiertasParaElegir(contexto)
      : null;
    const emisoresDeLaEmpresa = emisores !== null && emisores.ok ? emisores.dato : [];
    const elegido =
      emisoresDeLaEmpresa.find((e) => e.esPrincipal) ?? emisoresDeLaEmpresa[0] ?? null;
    const abiertas = sucursales !== null && sucursales.ok ? sucursales.dato : [];
    const alta =
      elegido === null || abiertas.length === 0
        ? null
        : {
            accion: darDeAltaElPuntoAccion.bind(null, nuevoIdDeAltaDeVentaCargada(), elegido.id),
            emisor: { id: elegido.id, cuit: elegido.cuit, esPrincipal: elegido.esPrincipal },
            sucursales: abiertas.map((s) => ({ id: s.id, nombre: s.nombre })),
          };
    return (
      <PantallaDePuntosDeVentaExternos
        puntos={puntos.dato}
        emisoresPorId={new Map(emisoresDeLaEmpresa.map((e) => [e.id, e]))}
        alta={alta}
        textos={textosDeVentasCargadas()}
      />
    );
  });
}
