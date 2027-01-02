"use client";

import { useState } from "react";
import { MAXIMO_DE_CARACTERES_DEL_PORCENTAJE } from "../../../../../src/primitivas/cantidad/porcentaje-de-comision";
import { Boton } from "../../componentes/Boton.cliente";
import { Campo } from "../../componentes/Campo";
import { Selector } from "../../componentes/Selector";
import { BotonDeEnvio } from "../../patrones/BotonDeEnvio.cliente";
import {
  FormularioDeAccion,
  type AccionDeFormulario,
} from "../../patrones/FormularioDeAccion.cliente";
import type { TextosDeAgencias } from "./textos-de-agencias";

export type ClienteElegible = Readonly<{ id: string; nombre: string }>;

/** El alta: un cliente del directorio y su comisión. El id del intento va ligado a la acción: el doble toque es un solo alta. */
export function FormularioDeNuevaAgencia({
  accion,
  clientes,
  textos,
}: Readonly<{
  accion: AccionDeFormulario;
  clientes: readonly ClienteElegible[];
  textos: TextosDeAgencias;
}>) {
  const [cliente, setCliente] = useState("");
  const [porcentaje, setPorcentaje] = useState("");
  return (
    <FormularioDeAccion accion={accion}>
      <Selector
        dato="cliente-de-la-agencia"
        etiqueta={textos.cliente}
        nombre="parteId"
        valor={cliente}
        alCambiar={setCliente}
        textoDeElegir={textos.elegir}
        opciones={clientes.map((c) => ({ valor: c.id, etiqueta: c.nombre }))}
      />
      <Campo
        dato="porcentaje-de-comision-de-la-agencia"
        etiqueta={textos.porcentaje}
        nombre="porcentaje"
        valor={porcentaje}
        alCambiar={setPorcentaje}
        inputMode="decimal"
        autoComplete="off"
        largoMaximo={MAXIMO_DE_CARACTERES_DEL_PORCENTAJE}
      />
      {cliente !== "" && porcentaje.trim() !== "" ? (
        <BotonDeEnvio>{textos.guardar}</BotonDeEnvio>
      ) : (
        <Boton deshabilitado>{textos.guardar}</Boton>
      )}
    </FormularioDeAccion>
  );
}

/** Cambiar la comisión y dar de baja o reactivar una agencia. Cada botón manda la versión que se vio (ligada a su acción). */
export function FormulariosDeUnaAgencia({
  porcentaje: actual,
  activa,
  accionDeGuardar,
  accionDeEstado,
  textos,
}: Readonly<{
  porcentaje: string;
  activa: boolean;
  accionDeGuardar: AccionDeFormulario;
  accionDeEstado: AccionDeFormulario;
  textos: TextosDeAgencias;
}>) {
  const [porcentaje, setPorcentaje] = useState(actual.replace(".", ","));
  return (
    <>
      <FormularioDeAccion accion={accionDeGuardar}>
        <Campo
          dato="porcentaje-de-comision-de-la-agencia"
          etiqueta={textos.porcentaje}
          nombre="porcentaje"
          valor={porcentaje}
          alCambiar={setPorcentaje}
          inputMode="decimal"
          autoComplete="off"
          largoMaximo={MAXIMO_DE_CARACTERES_DEL_PORCENTAJE}
        />
        <BotonDeEnvio variante="secundaria">{textos.guardar}</BotonDeEnvio>
      </FormularioDeAccion>
      <FormularioDeAccion accion={accionDeEstado}>
        <BotonDeEnvio variante="secundaria">
          {activa ? textos.darDeBaja : textos.reactivar}
        </BotonDeEnvio>
      </FormularioDeAccion>
    </>
  );
}
