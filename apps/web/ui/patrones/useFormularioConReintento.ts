import { startTransition, useActionState, useCallback, useEffect, useRef, useState } from "react";
import { useEnLinea } from "./useEnLinea";

export type FormularioConReintento<E> = Readonly<{
  /** El último resultado DEFINITIVO de la acción (hecho o rechazo de negocio), o el inicial. */
  resultado: E;
  /** La acción del `<form action>`: manda el formulario; si no se sabe cómo terminó, queda «incierto» en vez de tirar la pantalla. */
  enviar: (datos: FormData) => void;
  /** Hay un envío en vuelo (el primero o un reintento). */
  enviando: boolean;
  /** Se mandó y no volvió una respuesta: el pago pudo haberse registrado o no. */
  incierto: boolean;
  /** Vuelve a mandar EXACTAMENTE el mismo formulario con la misma acción (la misma clave de idempotencia). */
  reintentar: () => void;
  enLinea: boolean;
}>;

type Opciones = Readonly<{
  /** Espera antes de cada reintento automático, en milisegundos. */
  esperaEntreVerificacionesMs?: number | undefined;
  /** Cuántas veces reintenta solo antes de dejar el «Reintentar» a mano. */
  verificacionesAutomaticas?: number | undefined;
}>;

const ESPERA_POR_DEFECTO_MS = 2000;
const VERIFICACIONES_POR_DEFECTO = 3;

/**
 * Una acción de servidor de un formulario que mueve dinero (pagar a un proveedor) que NO tira la pantalla entera si se corta la red o se pierde la respuesta ([01] §6.2 y §6.4). Una acción que lanza (red cortada, respuesta perdida)
 * llevaba al «Algo salió mal» de toda la página: «Reintentar» recargaba la ficha, no reenviaba nada y se perdía lo cargado. Acá:
 *  - lo que lanza es «incierto»: se guarda el formulario tal cual salió y el panel sigue a la vista con lo cargado;
 *  - se reintenta solo (con conexión, unas pocas veces) y a mano con `reintentar`, SIEMPRE con el mismo formulario y la misma acción: la clave de idempotencia viene ligada a la acción (`.bind` de la página), así que
 *    el servidor devuelve el mismo pago («ya estaba») si lo había registrado, o lo registra recién ahora si no;
 *  - un solo envío en vuelo a la vez (guarda síncrona): dos reintentos juntos son uno.
 * Previene: un pago que el usuario cree hecho y no salió, o un pago duplicado por reenviar con otra clave. Chequeo: `Cuenta.test.tsx` (corte de red, respuesta perdida, doble reintento) y `test/recorrido/pago-a-proveedor-sin-red.recorrido.ts`.
 */
export function useFormularioConReintento<E>(
  accion: (previo: E, datos: FormData) => Promise<E>,
  inicial: E,
  opciones: Opciones = {},
): FormularioConReintento<E> {
  const enLinea = useEnLinea();
  const [incierto, setIncierto] = useState(false);
  const pendiente = useRef<FormData | null>(null);
  const enVuelo = useRef(false);
  const automaticos = useRef(0);
  // Siempre la acción de la última pintura (la página puede renovar la clave tras un rechazo).
  const ultima = useRef(accion);
  useEffect(() => {
    ultima.current = accion;
  });

  const [resultado, despachar, enviando] = useActionState<E, FormData>(async (previo, datos) => {
    pendiente.current = datos;
    try {
      const respuesta = await ultima.current(previo as E, datos);
      pendiente.current = null;
      automaticos.current = 0;
      setIncierto(false);
      return respuesta;
    } catch {
      setIncierto(true);
      return previo as E;
    } finally {
      enVuelo.current = false;
    }
  }, inicial as Awaited<E>);

  const enviar = useCallback(
    (datos: FormData) => {
      if (enVuelo.current) return;
      enVuelo.current = true;
      automaticos.current = 0;
      despachar(datos);
    },
    [despachar],
  );

  const reintentar = useCallback(() => {
    const datos = pendiente.current;
    if (datos === null || enVuelo.current || !navigator.onLine) return;
    enVuelo.current = true;
    startTransition(() => {
      despachar(datos);
    });
  }, [despachar]);

  const maximo = opciones.verificacionesAutomaticas ?? VERIFICACIONES_POR_DEFECTO;
  const espera = opciones.esperaEntreVerificacionesMs ?? ESPERA_POR_DEFECTO_MS;
  useEffect(() => {
    if (!incierto || enviando || !enLinea || automaticos.current >= maximo) return;
    const temporizador = setTimeout(() => {
      automaticos.current += 1;
      reintentar();
    }, espera);
    return () => {
      clearTimeout(temporizador);
    };
  }, [incierto, enviando, enLinea, maximo, espera, reintentar]);

  return { resultado, enviar, enviando, incierto, reintentar, enLinea };
}
