"use client";

import { useId, useState } from "react";
import { LARGO_MAXIMO_DEL_NOMBRE_PARA_MOSTRAR } from "../../../../../src/primitivas/texto/nombre-para-mostrar";
import { Campo } from "../../componentes/Campo";
import { BotonDeEnvio } from "../../patrones/BotonDeEnvio.cliente";
import {
  FormularioDeAccion,
  type AccionDeFormulario,
} from "../../patrones/FormularioDeAccion.cliente";
import type { EditorDeNombreArmado } from "./modelo-de-usuarios";

export type PropsDeFormularioDeNombreDeUsuario = Readonly<{
  /** La acción de servidor con la persona y la versión ya ligadas (`bind`). Recibe `nombre`; vacío lo borra. */
  accion: AccionDeFormulario;
  editor: EditorDeNombreArmado;
  variante?: "primaria" | "secundaria";
}>;

/** El campo «Nombre para mostrar» de la ficha de una persona, con «Guardar». La forma la valida el servidor; el tope del navegador es el de la primitiva. */
export function FormularioDeNombreDeUsuario({
  accion,
  editor,
  variante = "primaria",
}: PropsDeFormularioDeNombreDeUsuario) {
  const [valor, setValor] = useState(editor.valorInicial);
  const [delServidor, setDelServidor] = useState(editor.valorInicial);
  const idDelError = useId();
  const [rechazado, setRechazado] = useState(false);
  // Si el nombre cambió en el servidor y acá no se escribió nada, se muestra el nuevo. Lo escrito no se pisa: tras un rechazo queda para volver a guardar.
  if (editor.valorInicial !== delServidor) {
    setDelServidor(editor.valorInicial);
    if (valor === delServidor) setValor(editor.valorInicial);
  }
  return (
    <FormularioDeAccion
      accion={accion}
      idDelError={idDelError}
      alResponder={(error) => {
        setRechazado(error?.campo === "nombre");
        if (error === null) setValor(editor.valorInicial);
      }}
    >
      <Campo
        dato="nombre-para-mostrar"
        etiqueta={editor.rotulo}
        nombre="nombre"
        valor={valor}
        alCambiar={setValor}
        largoMaximo={LARGO_MAXIMO_DEL_NOMBRE_PARA_MOSTRAR}
        invalido={rechazado}
        descritoPor={rechazado ? idDelError : undefined}
      />
      <BotonDeEnvio variante={variante}>{editor.guardar}</BotonDeEnvio>
    </FormularioDeAccion>
  );
}
