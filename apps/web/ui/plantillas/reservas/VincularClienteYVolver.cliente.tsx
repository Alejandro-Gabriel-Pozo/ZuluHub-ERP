"use client";

import { useEffect, useRef, useState } from "react";
import type { ErrorPublico } from "../../../../../src/capacidades/experiencia/respuesta";
import { irA } from "../../navegacion/ir-a";
import { EnlaceDeAccion } from "../../componentes/EnlaceDeAccion";
import { ErrorDeRespuesta } from "../../patrones/ErrorDeRespuesta";

/**
 * La página de vuelta de Clientes (DEC-RES-048): al montarse ejecuta UNA vez la acción de servidor que vincula la reserva con el cliente recién creado (ya ligada por la página con los dos ids; repetirla es
 * inocuo) y navega a la ficha de la reserva. No dibuja nada mientras tanto. Si el servidor rechaza (permiso, cliente inválido, la reserva ya tiene otro cliente), muestra el mensaje general de siempre
 * con el enlace a la ficha en lugar de navegar. Con `accion` que nunca responde, la persona se queda en blanco: la ficha es la única salida y la reserva sigue como estaba.
 */
export function VincularClienteYVolver({
  accion,
  destino,
  textoDeVolver,
}: Readonly<{
  accion: () => Promise<Readonly<{ error: ErrorPublico | null }>>;
  /** La ficha de la reserva. */
  destino: string;
  textoDeVolver: string;
}>) {
  const [error, setError] = useState<ErrorPublico | null>(null);
  const empezo = useRef(false);

  useEffect(() => {
    if (empezo.current) return;
    empezo.current = true;
    accion().then(
      (resultado) => {
        if (resultado.error === null) irA(destino);
        else setError(resultado.error);
      },
      () => {
        irA(destino);
      },
    );
  }, [accion, destino]);

  if (error === null) return null;
  return (
    <ErrorDeRespuesta
      error={error}
      accion={<EnlaceDeAccion href={destino}>{textoDeVolver}</EnlaceDeAccion>}
    />
  );
}
