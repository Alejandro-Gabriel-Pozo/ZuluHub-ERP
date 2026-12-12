"use client";

import { useState } from "react";
import { Campo } from "../../componentes/Campo";
import { CuerpoDeLaFigura, PatronDeRayas, UNIDAD } from "./DibujoDelPlano";
import type { MedidasDelSalon } from "./modelo-del-plano";
import type { Opcion } from "./opciones-del-editor";

/** La miniatura de una figura de la paleta, dibujada como en el plano. */
export function Miniatura({
  opcion,
  medidas,
}: Readonly<{ opcion: Opcion; medidas: MedidasDelSalon }>) {
  const huella =
    opcion.clase === "MESA"
      ? medidas.huellas.find((h) => h.forma === opcion.tipo && h.tamano === opcion.tamano)
      : undefined;
  const ancho = huella?.ancho ?? opcion.ancho;
  const alto = huella?.alto ?? opcion.alto;
  const w = ancho * UNIDAD + 16;
  const h = alto * UNIDAD + 16;
  const id = `mini-${opcion.id}`;
  return (
    <svg
      viewBox={`${String(-8)} ${String(-8)} ${String(w)} ${String(h)}`}
      aria-hidden="true"
      focusable="false"
    >
      <PatronDeRayas id={id} />
      <CuerpoDeLaFigura
        idDeRayas={id}
        e={{
          clave: opcion.id,
          clase: opcion.clase,
          tipo: opcion.tipo,
          tamano: opcion.tamano,
          columna: 1,
          fila: 1,
          ancho,
          alto,
          numero: null,
          version: null,
          estado: null,
          conCuenta: false,
        }}
      />
    </svg>
  );
}

/** El número de la mesa elegida: se escribe y, si es de 1 a 99, se aplica (lo que el servidor valida de nuevo al guardar). */
export function CampoDeNumero({
  valor,
  etiqueta,
  deshabilitado,
  alCambiar,
}: Readonly<{
  valor: number;
  etiqueta: string;
  deshabilitado: boolean;
  alCambiar: (n: number) => void;
}>) {
  const [escrito, setEscrito] = useState(String(valor));
  return (
    <Campo
      dato="numero-de-mesa"
      etiqueta={etiqueta}
      valor={escrito}
      inputMode="numeric"
      deshabilitado={deshabilitado}
      alCambiar={(v) => {
        setEscrito(v);
        if (/^[0-9]{1,2}$/.test(v)) alCambiar(Number(v));
      }}
    />
  );
}
