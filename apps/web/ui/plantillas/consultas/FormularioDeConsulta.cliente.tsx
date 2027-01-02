"use client";

import { useState } from "react";
import { Boton } from "../../componentes/Boton.cliente";
import { Campo } from "../../componentes/Campo";
import { BotonDeEnvio } from "../../patrones/BotonDeEnvio.cliente";
import {
  FormularioDeAccion,
  type AccionDeFormulario,
} from "../../patrones/FormularioDeAccion.cliente";
import type { TextosDeConsultas } from "./textos-de-consultas";

const ID_DEL_ERROR = "error-de-la-consulta";

/** Cargar una consulta que llegó por teléfono o en persona. Lo escrito no se pierde si el servidor la rechaza. */
export function FormularioDeConsulta({
  accion,
  textos,
}: Readonly<{ accion: AccionDeFormulario; textos: TextosDeConsultas }>) {
  const [datos, setDatos] = useState({
    nombre: "",
    telefono: "",
    email: "",
    entrada: "",
    salida: "",
    adultos: "2",
    menores: "0",
    mensaje: "",
  });
  const [rechazo, setRechazo] = useState<string | null>(null);
  const poner = (campo: keyof typeof datos) => (valor: string) => {
    setDatos((previo) => ({ ...previo, [campo]: valor }));
  };
  const marca = (clave: string) =>
    rechazo === clave ? { invalido: true, descritoPor: ID_DEL_ERROR } : {};
  const completo = datos.nombre.trim() !== "" && datos.entrada !== "" && datos.salida !== "";
  return (
    <FormularioDeAccion
      accion={accion}
      idDelError={ID_DEL_ERROR}
      alResponder={(error) => {
        setRechazo(error?.clave ?? null);
      }}
    >
      <Campo
        dato="nombre-de-quien-consulta"
        etiqueta={textos.nombre}
        nombre="nombre"
        valor={datos.nombre}
        alCambiar={poner("nombre")}
        autoComplete="off"
        largoMaximo={120}
        {...marca("reservas.error.consulta_nombre")}
      />
      <Campo
        dato="telefono-de-quien-consulta"
        etiqueta={textos.telefono}
        nombre="telefono"
        valor={datos.telefono}
        alCambiar={poner("telefono")}
        inputMode="tel"
        autoComplete="off"
        largoMaximo={40}
        {...marca("reservas.error.consulta_contacto")}
      />
      <Campo
        dato="email-de-quien-consulta"
        etiqueta={textos.email}
        nombre="email"
        valor={datos.email}
        alCambiar={poner("email")}
        inputMode="email"
        autoComplete="off"
        autoCapitalize="off"
        largoMaximo={254}
        {...marca("reservas.error.consulta_contacto")}
      />
      <Campo
        dato="entrada-consultada"
        etiqueta={textos.entrada}
        nombre="entrada"
        tipo="date"
        valor={datos.entrada}
        alCambiar={poner("entrada")}
        {...marca("reservas.error.consulta_fechas")}
      />
      <Campo
        dato="salida-consultada"
        etiqueta={textos.salida}
        nombre="salida"
        tipo="date"
        valor={datos.salida}
        alCambiar={poner("salida")}
        {...marca("reservas.error.consulta_fechas")}
      />
      <Campo
        dato="adultos-consultados"
        etiqueta={textos.adultos}
        nombre="adultos"
        valor={datos.adultos}
        alCambiar={poner("adultos")}
        inputMode="numeric"
        autoComplete="off"
        largoMaximo={2}
        {...marca("reservas.error.consulta_personas")}
      />
      <Campo
        dato="menores-consultados"
        etiqueta={textos.menores}
        nombre="menores"
        valor={datos.menores}
        alCambiar={poner("menores")}
        inputMode="numeric"
        autoComplete="off"
        largoMaximo={2}
        {...marca("reservas.error.consulta_personas")}
      />
      <Campo
        dato="mensaje-de-la-consulta"
        etiqueta={textos.mensaje}
        nombre="mensaje"
        valor={datos.mensaje}
        alCambiar={poner("mensaje")}
        autoComplete="off"
        largoMaximo={500}
      />
      {completo ? (
        <BotonDeEnvio>{textos.guardar}</BotonDeEnvio>
      ) : (
        <Boton deshabilitado>{textos.guardar}</Boton>
      )}
    </FormularioDeAccion>
  );
}
