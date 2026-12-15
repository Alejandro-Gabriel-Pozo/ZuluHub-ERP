"use client";

import { useState } from "react";
import { Boton } from "../../componentes/Boton.cliente";
import { EnlaceDeAccion } from "../../componentes/EnlaceDeAccion";
import { Pila } from "../../primitivas/Pila";
import { Superposicion } from "../../patrones/Superposicion";
import {
  opcionesDelPanel,
  seOfreceAdministrar,
  type OfertasDeVentasCargadas,
  type TextosDeVentasCargadas,
} from "./modelo-de-ventas-cargadas";
import estilos from "./VentasCargadas.module.css";

export type PropsDePantallaDeComprobantesDeVentaCargados = Readonly<{
  ofertas: OfertasDeVentasCargadas;
  textos: Pick<
    TextosDeVentasCargadas,
    | "administrar"
    | "cargar"
    | "importar"
    | "exportar"
    | "cerrar"
    | "puntosTitulo"
    | "conceptosTitulo"
  >;
  rutas: Readonly<{
    puntos: string;
    conceptos: string;
    cargar: string;
    importar: string;
    /** La descarga del período aplicado; `null` si la lista no tiene período (no se ofrece). */
    exportar: string | null;
  }>;
}>;

/**
 * La página provisoria de «Comprobantes de venta cargados» (CVC-3a-2; DEC-CVC-036, vence en CVC-3b, que le suma la lista sin tocar el botón): SOLO el botón «Administrar», que abre un panel lateral
 * (`Superposicion`, propósito `detalle`) con dos opciones, «Puntos de venta externos» y «Conceptos»; cada una lleva a su pantalla y el panel se cierra al navegar. Se ve con `ventas_cargadas.ver` (los tres roles,
 * DEC-CVC-034): sin esa oferta, o si no se pudieron leer los permisos, no se dibuja nada. Escape y «Cerrar» cierran y el foco vuelve a «Administrar»; tocar afuera NO cierra (S-5). Mostrar no es autorizar:
 * cada pantalla vuelve a pasar por el guard del servidor.
 */
export function PantallaDeComprobantesDeVentaCargados({
  ofertas,
  textos,
  rutas,
}: PropsDePantallaDeComprobantesDeVentaCargados) {
  const [abierto, setAbierto] = useState(false);
  const opciones = opcionesDelPanel(ofertas, textos, rutas);
  const sePuedeExportar = ofertas.exportar && rutas.exportar !== null;
  if (!seOfreceAdministrar(ofertas) && !ofertas.cargar && !ofertas.importar && !sePuedeExportar) {
    return null;
  }
  return (
    <Pila direccion="fila" separacion={2} envolver>
      {ofertas.cargar ? <EnlaceDeAccion href={rutas.cargar}>{textos.cargar}</EnlaceDeAccion> : null}
      {ofertas.importar ? (
        <EnlaceDeAccion href={rutas.importar} variante="secundaria">
          {textos.importar}
        </EnlaceDeAccion>
      ) : null}
      {sePuedeExportar ? (
        <EnlaceDeAccion href={rutas.exportar ?? ""} variante="secundaria">
          {textos.exportar}
        </EnlaceDeAccion>
      ) : null}
      {seOfreceAdministrar(ofertas) ? (
        <div>
          <Boton
            variante="secundaria"
            alTocar={() => {
              setAbierto(true);
            }}
          >
            {textos.administrar}
          </Boton>
          <Superposicion
            abierta={abierto}
            titulo={textos.administrar}
            proposito="detalle"
            cerrable
            etiquetaDeCerrar={textos.cerrar}
            alCerrar={() => {
              setAbierto(false);
            }}
          >
            <ul className={estilos["opciones"]}>
              {opciones.map((opcion) => (
                <li key={opcion.clave}>
                  <EnlaceDeAccion href={opcion.href} variante="secundaria">
                    {opcion.etiqueta}
                  </EnlaceDeAccion>
                </li>
              ))}
            </ul>
          </Superposicion>
        </div>
      ) : null}
    </Pila>
  );
}
