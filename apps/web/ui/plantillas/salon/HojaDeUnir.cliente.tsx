"use client";

import { useState } from "react";
import type { ErrorPublico } from "../../../../../src/capacidades/experiencia/respuesta";
import { Aviso } from "../../componentes/Aviso";
import { Boton } from "../../componentes/Boton.cliente";
import { Campo } from "../../componentes/Campo";
import { ErrorDeRespuesta } from "../../patrones/ErrorDeRespuesta";
import { Superposicion } from "../../patrones/Superposicion";
import { pasaDeLasSillas, sumaParaUnir, type CapacidadDeLaMesa } from "./modelo-de-la-capacidad";
import { cuantoQuedaAlUnir, type MesaParaUnir } from "./modelo-de-la-mesa";
import estilos from "./PantallaDeLaMesa.module.css";

export type PropsDeHojaDeUnir = Readonly<{
  /** El total de la mesa que se une (la actual): con el del destino sale «Cuánto queda». */
  total: Readonly<{ moneda: string; monto: string }>;
  candidatas: readonly MesaParaUnir[];
  /** Sillas y comensales de esta mesa y de las demás: se proponen sus sumas y quien une puede corregirlas. */
  capacidad: CapacidadDeLaMesa;
  textos: Readonly<{
    unirConOtraMesa: string;
    confirmarUnion: string;
    cuantoQueda: string;
    noSeDeshace: string;
    noSePuedenUnir: string;
    cancelar: string;
    cerrar: string;
  }>;
  /** Hay un pedido en vuelo: la hoja no se cierra ni se manda otra vez. */
  ocupado: boolean;
  /** El rechazo del servidor, dentro de la hoja (la pantalla de atrás queda inerte). */
  error: ErrorPublico | null;
  /** `corregidas` lleva solo lo que quien une cambió respecto de la suma propuesta: lo demás lo suma el servidor. */
  alConfirmar: (
    destino: MesaParaUnir,
    corregidas: Readonly<{ sillas?: string; comensales?: string }>,
  ) => void;
  alCancelar: () => void;
}>;

/**
 * Unir con otra mesa (SAL-E1, S10; maqueta `unir.html`): se elige la mesa destino, se ve «Cuánto queda» (la suma exacta de las dos cuentas) con el aviso de que no se deshace, y «Confirmar unión». Los motivos de «No se pueden
 * unir» salen del servidor (con su texto aprobado o sin motivo) bajo ese título. Sin textos propios: todos llegan resueltos.
 */
export function HojaDeUnir({
  total,
  candidatas,
  capacidad,
  textos,
  ocupado,
  error,
  alConfirmar,
  alCancelar,
}: PropsDeHojaDeUnir) {
  const [elegida, setElegida] = useState<MesaParaUnir | null>(null);
  const actual = {
    sillas: capacidad.ocupacion === null ? capacidad.sillas : capacidad.ocupacion.sillas,
    comensales: capacidad.ocupacion === null ? null : capacidad.ocupacion.comensales,
  };
  const propuesta =
    elegida === null ? null : sumaParaUnir(actual, capacidad.deLasMesas[elegida.mesaId]);
  const [sillas, setSillas] = useState("");
  const [comensales, setComensales] = useState("");
  const queda = elegida === null ? null : cuantoQuedaAlUnir(total, elegida.total);
  return (
    <Superposicion
      abierta
      titulo={textos.unirConOtraMesa}
      proposito="elegir"
      alCerrar={alCancelar}
      cerrable={!ocupado}
      etiquetaDeCerrar={textos.cerrar}
    >
      <ul className={estilos["destinos"]}>
        {candidatas.map((c) => (
          <li key={c.mesaId}>
            <Boton
              variante={elegida?.mesaId === c.mesaId ? "primaria" : "secundaria"}
              deshabilitado={ocupado}
              alTocar={() => {
                setElegida(c);
                const suma = sumaParaUnir(actual, capacidad.deLasMesas[c.mesaId]);
                setSillas(suma.sillas);
                setComensales(suma.comensales);
              }}
            >
              {c.titulo}
            </Boton>
          </li>
        ))}
      </ul>
      {elegida === null || queda === null ? null : (
        <div className={estilos["hoja"]}>
          <p className={estilos["total"]}>
            <span>{textos.cuantoQueda}</span>
            <strong>{queda}</strong>
          </p>
          <Campo
            dato="sillas-de-la-union"
            etiqueta={capacidad.textos.sillas}
            nombre="sillas"
            valor={sillas}
            alCambiar={setSillas}
            inputMode="numeric"
            autoComplete="off"
            deshabilitado={ocupado}
          />
          <Campo
            dato="comensales-de-la-cuenta"
            etiqueta={capacidad.textos.comensales}
            nombre="comensales"
            valor={comensales}
            alCambiar={setComensales}
            inputMode="numeric"
            autoComplete="off"
            deshabilitado={ocupado}
          />
          {sillas !== "" && pasaDeLasSillas(comensales, Number(sillas)) ? (
            <Aviso tono="aviso">{capacidad.textos.hayMasComensalesQueSillas}</Aviso>
          ) : null}
          <p>{textos.noSeDeshace}</p>
          {error === null ? null : (
            <Aviso tono="peligro" titulo={textos.noSePuedenUnir}>
              <ErrorDeRespuesta error={error} />
            </Aviso>
          )}
          <div className={estilos["acciones"]}>
            <Boton variante="secundaria" deshabilitado={ocupado} alTocar={alCancelar}>
              {textos.cancelar}
            </Boton>
            <Boton
              enviando={ocupado}
              alTocar={() => {
                alConfirmar(elegida, {
                  ...(propuesta !== null && sillas !== propuesta.sillas && sillas !== ""
                    ? { sillas }
                    : {}),
                  ...(propuesta !== null && comensales !== propuesta.comensales && comensales !== ""
                    ? { comensales }
                    : {}),
                });
              }}
            >
              {textos.confirmarUnion}
            </Boton>
          </div>
        </div>
      )}
    </Superposicion>
  );
}
