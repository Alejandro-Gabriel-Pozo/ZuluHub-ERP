"use client";

import { Boton } from "../../componentes/Boton.cliente";
import { Casilla } from "../../componentes/Casilla";
import { formatearImporte } from "../../patrones/formato-fiscal";
import type { DondeFalla } from "./armado-de-la-promocion";
import {
  entraEnLaLista,
  type CartaParaArmar,
  type ListaArmada,
  type ProductoParaArmar,
} from "./modelo-de-promocion";
import estilos from "./PantallaDePromocion.module.css";
import { llenarMarcadores } from "./plantilla-de-texto";
import { PasoDeCantidad } from "./SeccionDeLaPromocion.cliente";
import type { TextosDePromocion } from "./textos-de-promocion";

/** Lo que un «Lugar a elegir» le pide a la pantalla. */
export type CambiosDeLaLista = Readonly<{
  alternarPlato: (indice: number, productoId: string) => void;
  cantidad: (indice: number, delta: number) => void;
  quitar: (indice: number) => void;
}>;

export type PropsDeListaDeLaPromocion = Readonly<{
  indice: number;
  lista: ListaArmada;
  carta: CartaParaArmar;
  textos: TextosDePromocion;
  cambios: CambiosDeLaLista;
  deshabilitado: boolean;
  /** Dónde falló el último guardado (DEC-CAT-064): este lugar entero, o uno de sus platos, en rojo. */
  falla?: DondeFalla | null;
}>;

const precioDe = (p: ProductoParaArmar, textos: TextosDePromocion): string =>
  p.variante !== null
    ? textos.segunMedida
    : p.precio.tipo === "BASE"
      ? formatearImporte(p.precio.importe)
      : "";

/**
 * Un «Lugar a elegir» (T10b; DEC-CAT-060 y 063): platos de VARIAS secciones entre los que el cliente elige uno, con la cantidad del lugar. Cada plato muestra la sección a la que pertenece (el
 * título de su grupo). Los platos con medidas salen apagados: el lugar no pregunta la medida (DEC-CAT-065). Nada se valida acá: con menos de dos platos el servidor dice que el lugar no está completo.
 */
export function ListaDeLaPromocion({
  indice,
  lista,
  carta,
  textos,
  cambios,
  deshabilitado,
  falla = null,
}: PropsDeListaDeLaPromocion) {
  const fallaAca = falla !== null && falla.lista === indice;
  const elegibles = carta.productos.filter(entraEnLaLista);
  const nombre = `${textos.lugarAElegir} ${String(indice + 1)}`;
  return (
    <li
      className={estilos["seccion"]}
      data-activa={lista.platos.length > 0}
      data-falla={fallaAca && falla.productoId === null}
    >
      <div className={estilos["cabecera"]}>
        <strong>{nombre}</strong>
        <span className={estilos["insignia"]}>
          {llenarMarcadores(textos.nDeM, { n: lista.platos.length, m: elegibles.length })}
        </span>
        <span className={estilos["insignia"]}>{textos.eligeUno}</span>
        <Boton
          variante="secundaria"
          deshabilitado={deshabilitado}
          alTocar={() => {
            cambios.quitar(indice);
          }}
        >
          {textos.quitar}
        </Boton>
      </div>
      <div className={estilos["cuerpo"]}>
        <PasoDeCantidad
          nombre={nombre}
          valor={lista.cantidad}
          textos={textos}
          deshabilitado={deshabilitado}
          alCambiar={(delta) => {
            cambios.cantidad(indice, delta);
          }}
        />
        {carta.secciones.map((seccion) => {
          const platos = carta.productos.filter((p) => p.seccionId === seccion.id);
          if (platos.length === 0) return null;
          return (
            <fieldset key={seccion.id} className={estilos["grupoDeLaLista"]}>
              <legend>{seccion.nombre}</legend>
              <ul className={estilos["lista"]}>
                {platos.map((p) => {
                  const apagado = !entraEnLaLista(p);
                  return (
                    <li
                      key={p.id}
                      className={estilos["plato"]}
                      data-apagado={apagado}
                      data-falta={fallaAca && falla.productoId === p.id}
                    >
                      <div className={estilos["filaDelPlato"]}>
                        <Casilla
                          dato="plato-del-lugar-a-elegir"
                          etiqueta={p.nombre}
                          marcada={lista.platos.includes(p.id)}
                          apagada={apagado || deshabilitado}
                          alCambiar={() => {
                            cambios.alternarPlato(indice, p.id);
                          }}
                        />
                        <span className={estilos["suave"]}>{precioDe(p, textos)}</span>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </fieldset>
          );
        })}
      </div>
    </li>
  );
}
