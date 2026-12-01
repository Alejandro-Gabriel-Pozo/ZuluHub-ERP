"use client";

import { useState } from "react";
import { Boton } from "../../componentes/Boton.cliente";
import { Insignia } from "../../componentes/Insignia";
import { BotonDeEnvio } from "../../patrones/BotonDeEnvio.cliente";
import {
  FormularioDeAccion,
  type AccionDeFormulario,
} from "../../patrones/FormularioDeAccion.cliente";
import type { FilaDeMiembroArmada } from "./modelo-de-familia";
import estilos from "./PantallaDeLaFamilia.module.css";

export type PropsDeListaDeMiembrosDeFamilia = Readonly<{
  filas: readonly FilaDeMiembroArmada[];
  /** Una acción de servidor por producto (`quitarProductoDeFamiliaAccion` ya ligada a la familia, al producto y a la versión que se vio), por el id del producto. */
  acciones: Readonly<Record<string, AccionDeFormulario>>;
}>;

function FilaDeMiembro({
  fila,
  accion,
}: Readonly<{ fila: FilaDeMiembroArmada; accion: AccionDeFormulario }>) {
  const [confirmando, setConfirmando] = useState(false);
  return (
    <li className={estilos["miembro"]}>
      <div className={estilos["datos"]}>
        <span className={estilos["nombre"]}>{fila.nombre}</span>
        {fila.marca === null ? null : <Insignia tono="aviso">{fila.marca}</Insignia>}
      </div>
      {confirmando ? (
        <FormularioDeAccion accion={accion}>
          <span className={estilos["pregunta"]}>{fila.confirmar}</span>
          <div className={estilos["botones"]}>
            <BotonDeEnvio variante="secundaria">{fila.siQuitar}</BotonDeEnvio>
            <Boton
              variante="secundaria"
              alTocar={() => {
                setConfirmando(false);
              }}
            >
              {fila.noQuitar}
            </Boton>
          </div>
        </FormularioDeAccion>
      ) : (
        <Boton
          variante="secundaria"
          deshabilitado={!fila.puede}
          alTocar={() => {
            setConfirmando(true);
          }}
        >
          {fila.quitar}
        </Boton>
      )}
    </li>
  );
}

/**
 * Los productos de una familia (maqueta `familias.html`): una fila por producto con su nombre, la marca «Desactivado» si lo está y «Quitar». «Quitar» no actúa de inmediato: pregunta «¿Quitar? Sale
 * suelto en la carta y en el POS.» y recién «Sí, quitar» envía; «No» vuelve atrás. Quitar no borra nada ni toca el precio: termina el vínculo (el servidor registra quién y cuándo) y repetirlo es
 * inocuo. Sin permiso «Quitar» sale apagado. Un rechazo (versión vieja, sin permiso) sale debajo con el patrón común.
 */
export function ListaDeMiembrosDeFamilia({ filas, acciones }: PropsDeListaDeMiembrosDeFamilia) {
  return (
    <ul className={estilos["miembros"]}>
      {filas.map((fila) => {
        const accion = acciones[fila.productoId];
        return accion === undefined ? null : (
          <FilaDeMiembro key={fila.productoId} fila={fila} accion={accion} />
        );
      })}
    </ul>
  );
}
