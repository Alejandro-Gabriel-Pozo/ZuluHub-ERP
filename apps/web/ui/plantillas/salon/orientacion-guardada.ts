import { giroDeLaLectura, type Giro } from "./modelo-de-orientacion";

/**
 * La orientación que eligió el mozo en ESTE dispositivo. Vive en `localStorage`: no viaja al servidor ni a otro dispositivo (decisión del dueño, 11/12/2026: es solo de pantalla). Si el almacenamiento falta o falla
 * (ventana privada, sitio bloqueado, cuota llena) no se guarda de forma permanente: la elección queda en memoria mientras la pantalla esté abierta y anda igual; un valor guardado que no es uno de los cuatro giros vale 0.
 * Es una fuente externa para `useSyncExternalStore` (`suscribirseALaOrientacion`, `leerLaOrientacion`): el primer dibujo usa 0 (igual en el servidor y en el navegador) y después se aplica la elegida.
 */

const CLAVE = "pd:salon:orientacion";

let enMemoria: Giro | null = null;
const oyentes = new Set<() => void>();

function leerDelAlmacenamiento(): Giro {
  try {
    const crudo = localStorage.getItem(CLAVE);
    return crudo === null ? 0 : giroDeLaLectura(Number(crudo));
  } catch {
    return 0;
  }
}

/** La orientación vigente: la elegida en esta visita o, si no hay, la guardada en el dispositivo. */
export function leerLaOrientacion(): Giro {
  return enMemoria ?? leerDelAlmacenamiento();
}

/** Lo que se ve en el servidor y en el primer dibujo del navegador. */
export const orientacionDelServidor = (): Giro => 0;

export function guardarLaOrientacion(giro: Giro): void {
  enMemoria = giro;
  try {
    localStorage.setItem(CLAVE, String(giro));
  } catch {
    // Sin almacenamiento: no se recuerda entre visitas; el plano ya cambió en pantalla.
  }
  for (const oyente of oyentes) oyente();
}

export function suscribirseALaOrientacion(avisar: () => void): () => void {
  oyentes.add(avisar);
  return () => {
    oyentes.delete(avisar);
  };
}

/** Solo para las pruebas: olvida lo elegido en esta visita. */
export function olvidarLaOrientacionDeEstaVisita(): void {
  enMemoria = null;
}
