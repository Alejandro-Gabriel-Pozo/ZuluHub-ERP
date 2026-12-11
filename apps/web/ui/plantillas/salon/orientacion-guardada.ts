import { giroDeLaLectura, type Giro } from "./modelo-de-orientacion";

/**
 * La orientación que eligió el mozo en ESTE dispositivo. Vive en `localStorage`: no viaja al servidor ni a otro dispositivo (decisión del dueño, 11/12/2026: es solo de pantalla). Si el almacenamiento falta o falla
 * (ventana privada, sitio bloqueado, cuota llena) no se guarda y la pantalla anda igual con la orientación de siempre; un valor guardado que no es uno de los cuatro giros vale 0.
 */

const CLAVE = "pd:salon:orientacion";

export function leerLaOrientacionGuardada(): Giro {
  try {
    const crudo = localStorage.getItem(CLAVE);
    return crudo === null ? 0 : giroDeLaLectura(Number(crudo));
  } catch {
    return 0;
  }
}

export function guardarLaOrientacion(giro: Giro): void {
  try {
    localStorage.setItem(CLAVE, String(giro));
  } catch {
    // Sin almacenamiento: no se recuerda; el plano ya cambió en pantalla.
  }
}
