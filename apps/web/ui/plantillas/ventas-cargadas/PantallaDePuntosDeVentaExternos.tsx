import { cuitParaMostrar } from "../../../../../src/primitivas/identificacion-fiscal/cuit";
import { Insignia } from "../../componentes/Insignia";
import type { AccionDeFormulario } from "../../patrones/FormularioDeAccion.cliente";
import { formatearPuntoDeVenta } from "../../patrones/formato-fiscal";
import { Pila } from "../../primitivas/Pila";
import { FormularioDeAltaDePunto } from "./FormularioDeAltaDePunto.cliente";
import {
  nombreDelTipo,
  puntosEnOrdenDeLista,
  type EmisorParaElAlta,
  type PuntoDeLaLista,
  type SucursalParaElAlta,
  type TextosDeVentasCargadas,
} from "./modelo-de-ventas-cargadas";
import estilos from "./VentasCargadas.module.css";

/** Lo que el servidor deja hacer con el alta: sin él (el operador, o sin emisor o sucursal que ofrecer) la pantalla es de solo lectura. */
type AltaDePuntoOfrecida = Readonly<{
  accion: AccionDeFormulario;
  emisor: EmisorParaElAlta;
  sucursales: readonly SucursalParaElAlta[];
}>;

export type PropsDePantallaDePuntosDeVentaExternos = Readonly<{
  puntos: readonly PuntoDeLaLista[];
  /** Los emisores de la empresa, por id, para mostrar «Emisor»; los conoce solo quien administra los puntos. Sin el emisor de un punto no se muestra su línea. */
  emisoresPorId: ReadonlyMap<string, EmisorParaElAlta>;
  /** `null` = sin permiso de administrar los puntos: la pantalla no ofrece el alta. */
  alta: AltaDePuntoOfrecida | null;
  textos: TextosDeVentasCargadas;
}>;

/**
 * «Puntos de venta externos» (CVC-3a-2): el alta arriba (solo para quien administra los puntos, `ventas_cargadas.administrar_puntos_de_venta`) y debajo la lista: cada punto con su número, la marca «Activo» o
 * «Desactivado», su emisor y el número inicial de cada tipo. Los desactivados no se borran: quedan a la vista al final. La maqueta v14 no trae «Desactivar», «Reactivar» ni «Corregir número inicial» de un
 * punto, ni un texto de lista vacía (ficha CVC-3a-2, S-3): no se dibujan. Sin ningún texto propio: todos llegan resueltos y son los aprobados.
 */
export function PantallaDePuntosDeVentaExternos({
  puntos,
  emisoresPorId,
  alta,
  textos,
}: PropsDePantallaDePuntosDeVentaExternos) {
  return (
    <div className={estilos["raiz"]}>
      {alta === null ? null : (
        <FormularioDeAltaDePunto
          accion={alta.accion}
          emisor={alta.emisor}
          sucursales={alta.sucursales}
          textos={textos}
        />
      )}
      <Pila separacion={3}>
        <ul className={estilos["lista"]} aria-label={textos.puntosTitulo}>
          {puntosEnOrdenDeLista(puntos).map((punto) => {
            const emisor = emisoresPorId.get(punto.emisorId);
            return (
              <li key={punto.id} className={estilos["fila"]}>
                <span
                  className={`${estilos["nombre"] ?? ""} ${punto.activo ? "" : (estilos["desactivado"] ?? "")}`.trim()}
                >
                  {formatearPuntoDeVenta(punto.numero)}
                </span>
                <Insignia tono={punto.activo ? "exito" : "neutro"}>
                  {punto.activo ? textos.activo : textos.desactivado}
                </Insignia>
                <dl className={estilos["datos"]}>
                  {emisor === undefined ? null : (
                    <div>
                      <dt>{textos.emisor}</dt>
                      <dd>{cuitParaMostrar(emisor.cuit)}</dd>
                    </div>
                  )}
                  {punto.numerosIniciales.map((inicial) => {
                    const nombre = nombreDelTipo(inicial.tipo);
                    if (nombre === null) return null;
                    const rotulo =
                      textos.numeroInicialDe[inicial.tipo as keyof typeof textos.numeroInicialDe];
                    return (
                      <div key={inicial.tipo}>
                        <dt>{rotulo}</dt>
                        <dd>{inicial.numero}</dd>
                      </div>
                    );
                  })}
                </dl>
              </li>
            );
          })}
        </ul>
      </Pila>
    </div>
  );
}
