"use client";

import { useState } from "react";
import { Aviso } from "../../componentes/Aviso";
import { Boton } from "../../componentes/Boton.cliente";
import { Campo } from "../../componentes/Campo";
import {
  esCantidadDePersonas,
  pasaDeLasSillas,
  type OcupacionDeLaMesa,
  type TextosDeLaCapacidad,
} from "./modelo-de-la-capacidad";
import estilos from "./PantallaDeLaMesa.module.css";

export type PropsDeComensalesDeLaCuenta = Readonly<{
  textos: TextosDeLaCapacidad;
  /** La ocupación vigente; `null` si la cuenta es anterior a la capacidad operativa (se carga acá). */
  ocupacion: OcupacionDeLaMesa | null;
  /** Las sillas de la mesa, para avisar al escribir si la cuenta todavía no tiene ocupación. */
  sillasDeLaMesa: number | null;
  ocupado: boolean;
  /** Guarda los comensales (texto de dígitos) con la versión que se vio (`null` si no había ocupación). */
  alGuardar: (comensales: string, versionEsperada: number | null) => void;
}>;

/**
 * Los comensales de la cuenta abierta, corregibles (dueño, 02/12/2026: «Sí, corregir comensales; aprobado»): el campo muestra lo vigente, «Guardar» solo aparece encendido con un número distinto y el aviso
 * «Hay más comensales que sillas» sale mientras se escribe (y queda registrado al guardar). La corrección lleva la versión que se vio: si otra persona guardó antes, el servidor rechaza y la pantalla recarga.
 */
export function ComensalesDeLaCuenta({
  textos,
  ocupacion,
  sillasDeLaMesa,
  ocupado,
  alGuardar,
}: PropsDeComensalesDeLaCuenta) {
  const vigente = ocupacion === null ? "" : String(ocupacion.comensales);
  const [comensales, setComensales] = useState(vigente);
  const sillas = ocupacion === null ? sillasDeLaMesa : ocupacion.sillas;
  return (
    <>
      <div className={estilos["comensales"]}>
        <Campo
          dato="comensales-de-la-cuenta"
          etiqueta={textos.comensales}
          nombre="comensales"
          valor={comensales}
          alCambiar={setComensales}
          inputMode="numeric"
          autoComplete="off"
          deshabilitado={ocupado}
        />
        <Boton
          variante="secundaria"
          enviando={ocupado}
          deshabilitado={!esCantidadDePersonas(comensales) || comensales === vigente}
          alTocar={() => {
            alGuardar(comensales, ocupacion === null ? null : ocupacion.version);
          }}
        >
          {textos.guardar}
        </Boton>
      </div>
      {pasaDeLasSillas(comensales, sillas) ? (
        <Aviso tono="aviso">{textos.hayMasComensalesQueSillas}</Aviso>
      ) : null}
    </>
  );
}
