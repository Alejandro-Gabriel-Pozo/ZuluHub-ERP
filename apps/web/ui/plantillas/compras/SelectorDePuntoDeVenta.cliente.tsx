"use client";

import { useEffect, useRef, useState } from "react";
import type { ErrorPublico, Respuesta } from "../../../../../src/capacidades/experiencia/respuesta";
import { Boton } from "../../componentes/Boton.cliente";
import { Campo } from "../../componentes/Campo";
import { Selector } from "../../componentes/Selector";
import { ErrorDelDetalle } from "../../patrones/ErrorDelDetalle";
import { Pila } from "../../primitivas/Pila";
import { useLecturaDemorada } from "./nueva/useLecturaDemorada";

type PuntosDeVentaLeidos = Readonly<{
  puntos: readonly number[];
  puedeDarDeAlta: boolean;
}>;

/** Las dos acciones del servidor que usa el selector; el permiso del alta lo decide el servidor. */
export type AccionesDePuntoDeVenta = Readonly<{
  cargar: (proveedorId: string) => Promise<Respuesta<PuntosDeVentaLeidos>>;
  darDeAlta: (
    proveedorId: string,
    numero: number,
  ) => Promise<Respuesta<Readonly<{ yaEstaba: boolean }>>>;
}>;

export type TextosDelPuntoDeVenta = Readonly<{
  puntoDeVenta: string;
  sinElegir: string;
  darDeAltaOtroPuntoDeVenta: string;
  agregarPuntoDeVenta: string;
}>;

const OTRO = "otro";
/** El largo del número como se lee en el papel. */
const comoEnElPapel = (numero: number): string => String(numero).padStart(5, "0");

/**
 * El punto de venta de un comprobante del proveedor: se ELIGE entre los de su ficha o se da de alta otro (dueño, 29/12: «¿para qué le vamos a dejar escribir? O le dé de alta o elija entre los que existen»; DEC-COM-288). Nada viene elegido y no
 * hay número libre en el comprobante. El alta es un acto aparte (queda en la ficha aunque el comprobante no se guarde) y repetirla no duplica. Solo la ve quien puede editar la ficha.
 */
export function SelectorDePuntoDeVenta({
  acciones,
  proveedorId,
  valor,
  alCambiar,
  textos,
  deshabilitado,
}: Readonly<{
  acciones: AccionesDePuntoDeVenta;
  proveedorId: string | null;
  /** El número elegido como texto; vacío si no hay ninguno. */
  valor: string;
  alCambiar: (puntoDeVenta: string) => void;
  textos: TextosDelPuntoDeVenta;
  deshabilitado: boolean;
}>) {
  const lectura = useLecturaDemorada(proveedorId, acciones.cargar, 0);
  // Los que se dieron de alta desde acá, con su proveedor: se suman a lo leído sin volver a pedirlo.
  const [agregados, setAgregados] = useState<Readonly<{ de: string; puntos: readonly number[] }>>({
    de: "",
    puntos: [],
  });
  const [dandoDeAlta, setDandoDeAlta] = useState<string | null>(null);
  const [nuevo, setNuevo] = useState("");
  const [enviando, setEnviando] = useState(false);
  // El estado se ve recién en el próximo dibujo: la traba de dos toques seguidos es esta referencia.
  const enCurso = useRef(false);
  const [rechazo, setRechazo] = useState<ErrorPublico | null>(null);

  const puntos =
    lectura.dato === null
      ? null
      : [
          ...new Set([
            ...lectura.dato.puntos,
            ...(agregados.de === proveedorId ? agregados.puntos : []),
          ]),
        ].sort((a, b) => a - b);
  const conAlta = lectura.dato?.puedeDarDeAlta === true;
  const abierta = proveedorId !== null && dandoDeAlta === proveedorId;

  // Cambió el proveedor y el elegido no es suyo: se descarta, no viaja un punto de otro.
  const ajeno =
    valor !== "" && (proveedorId === null || (puntos !== null && !puntos.includes(Number(valor))));
  useEffect(() => {
    if (ajeno) alCambiar("");
  }, [ajeno, alCambiar]);

  const darDeAlta = async () => {
    if (proveedorId === null || enCurso.current || !/^[0-9]{1,5}$/.test(nuevo)) return;
    const numero = Number(nuevo);
    enCurso.current = true;
    setEnviando(true);
    setRechazo(null);
    try {
      const respuesta = await acciones.darDeAlta(proveedorId, numero);
      if (!respuesta.ok) {
        setRechazo(respuesta.error);
        return;
      }
      setAgregados((a) => ({
        de: proveedorId,
        puntos: [...(a.de === proveedorId ? a.puntos : []), numero],
      }));
      setDandoDeAlta(null);
      setNuevo("");
      alCambiar(String(numero));
    } finally {
      enCurso.current = false;
      setEnviando(false);
    }
  };

  return (
    <Pila separacion={2}>
      <Selector
        dato="punto-de-venta-de-factura"
        etiqueta={textos.puntoDeVenta}
        valor={abierta ? OTRO : ajeno ? "" : valor}
        textoDeElegir={textos.sinElegir}
        deshabilitado={deshabilitado || proveedorId === null || puntos === null}
        alCambiar={(elegido) => {
          setRechazo(null);
          setDandoDeAlta(elegido === OTRO ? proveedorId : null);
          alCambiar(elegido === OTRO ? "" : elegido);
        }}
        opciones={[
          ...(puntos ?? []).map((n) => ({ valor: String(n), etiqueta: comoEnElPapel(n) })),
          ...(conAlta ? [{ valor: OTRO, etiqueta: textos.darDeAltaOtroPuntoDeVenta }] : []),
        ]}
      />
      {lectura.error === null ? null : <ErrorDelDetalle error={lectura.error} />}
      {abierta ? (
        <>
          <Campo
            dato="numero-de-punto-de-venta"
            etiqueta={textos.puntoDeVenta}
            inputMode="numeric"
            autoComplete="off"
            valor={nuevo}
            alCambiar={setNuevo}
          />
          <Boton
            variante="secundaria"
            enviando={enviando}
            deshabilitado={deshabilitado || !/^[0-9]{1,5}$/.test(nuevo)}
            alTocar={() => {
              void darDeAlta();
            }}
          >
            {textos.agregarPuntoDeVenta}
          </Boton>
        </>
      ) : null}
      {rechazo === null ? null : <ErrorDelDetalle error={rechazo} />}
    </Pila>
  );
}
