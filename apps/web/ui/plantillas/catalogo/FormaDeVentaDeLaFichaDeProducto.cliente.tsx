"use client";

import { useState } from "react";
import { Boton } from "../../componentes/Boton.cliente";
import { Casilla } from "../../componentes/Casilla";
import { BotonDeEnvio } from "../../patrones/BotonDeEnvio.cliente";
import {
  FormularioDeAccion,
  type AccionDeFormulario,
} from "../../patrones/FormularioDeAccion.cliente";
import { Pila } from "../../primitivas/Pila";
import { Texto } from "../../primitivas/Texto";
import estilos from "./FormaDeVentaDeLaFichaDeProducto.module.css";
import { type FormaDeVentaArmada } from "./modelo-de-forma-de-venta";

export type PropsDeFormaDeVentaDeLaFichaDeProducto = Readonly<{
  forma: FormaDeVentaArmada;
  /** `cambiarLaFormaDeVentaAccion` con el producto y la versión que se vio ya ligados (`bind`): ninguno viaja en un campo. */
  accion: AccionDeFormulario;
  /** La fracción del paso mínimo de hoy (la de la porción más fina que se ofrece); `null` si se vende por unidad. */
  paso: string | null;
}>;

/**
 * «Cómo se vende» de un producto, de su ficha: las porciones del entero que se ofrecen (½, ¼, ⅛; una o varias; ninguna es «por unidad»). Es un campo con dato (`porciones-de-producto`). No valida
 * nada: el permiso, la perilla del plan y las condiciones los decide el servidor, y su motivo sale debajo del botón con el patrón común (el genérico). Mientras envía no se puede volver a tocar;
 * repetirlo no duplica ni deshace (la acción fija un ESTADO, no alterna). Sin permiso el botón sale apagado.
 */
export function FormaDeVentaDeLaFichaDeProducto({
  forma,
  accion,
  paso,
}: PropsDeFormaDeVentaDeLaFichaDeProducto) {
  const [marcadas, setMarcadas] = useState<readonly number[]>(
    forma.casillas.filter((c) => c.marcada).map((c) => c.porcion),
  );
  return (
    <FormularioDeAccion accion={accion}>
      <fieldset className={estilos["grupo"]}>
        <legend className={estilos["titulo"]}>{forma.titulo}</legend>
        <Pila separacion={2}>
          <Texto como="span" variante="suave">
            {forma.porciones}
          </Texto>
          {forma.casillas.map((c) => (
            <Casilla
              key={c.porcion}
              dato="porciones-de-producto"
              etiqueta={c.rotulo}
              nombre="porciones"
              valor={String(c.porcion)}
              marcada={marcadas.includes(c.porcion)}
              alCambiar={(marcada) => {
                setMarcadas((actuales) =>
                  marcada ? [...actuales, c.porcion] : actuales.filter((p) => p !== c.porcion),
                );
              }}
            />
          ))}
          {paso === null ? null : <Texto variante="suave">{`${forma.pasoMinimo}: ${paso}`}</Texto>}
        </Pila>
      </fieldset>
      {forma.puede ? (
        <BotonDeEnvio variante="secundaria">{forma.guardar}</BotonDeEnvio>
      ) : (
        <Boton variante="secundaria" deshabilitado>
          {forma.guardar}
        </Boton>
      )}
    </FormularioDeAccion>
  );
}
