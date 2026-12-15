/**
 * La orientación del plano del salón (etapa 1 del plano vivo; maqueta aprobada «Armar el salón», vista del mozo): cada mozo elige desde qué lado mira el salón y el plano gira en pasos de 90°
 * sobre la cuadrícula. Puro: sin React ni servidor, y solo de pantalla (no se guarda en el servidor).
 *
 * Reglas (cada una con su prueba en `test/web/salon-orientacion.test.ts`):
 *  - **Lista cerrada:** 0, 90, 180 y 270 (sentido del reloj). Todo lo que no sea exactamente uno de esos (texto, vacío, otro número, un valor guardado viejo o adulterado) es 0: cierra ante la duda.
 *  - **Girar no cambia nada más que el lugar (`girarElPlano`, en `modelo-del-plano.ts`):** la mesa conserva su forma, su estado y su enlace; con 90 y 270 el ancho y el alto se intercambian y la cuadrícula pasa de 14 × 9 a 9 × 14.
 *  - **Cuatro giros vuelven al origen**, una mesa dentro de la cuadrícula sigue dentro y dos que no se pisaban siguen sin pisarse (el giro es una biyección de casillas).
 *  - **Los números no giran:** el giro mueve rectángulos, no texto.
 */

export const GIROS = [0, 90, 180, 270] as const;
export type Giro = (typeof GIROS)[number];

/** El giro de un valor leído de cualquier lado (almacenamiento del dispositivo): solo los de la lista cerrada; lo demás, 0. */
export function giroDeLaLectura(crudo: unknown): Giro {
  const hallado = GIROS.find((g) => g === crudo);
  return hallado === undefined ? 0 : hallado;
}

/** Una casilla rectangular del plano: esquina superior izquierda (desde 1) y tamaño en casillas. */
export type Casilla = Readonly<{ columna: number; fila: number; ancho: number; alto: number }>;

/** Gira una casilla `giro` grados en sentido del reloj sobre una cuadrícula de `columnas` × `filas` (la de salida es de `filas` × `columnas` con 90 y 270). */
export function girarLaCasilla(c: Casilla, columnas: number, filas: number, giro: Giro): Casilla {
  const x = c.columna - 1;
  const y = c.fila - 1;
  switch (giro) {
    case 90:
      return { columna: filas - (y + c.alto) + 1, fila: x + 1, ancho: c.alto, alto: c.ancho };
    case 180:
      return {
        columna: columnas - (x + c.ancho) + 1,
        fila: filas - (y + c.alto) + 1,
        ancho: c.ancho,
        alto: c.alto,
      };
    case 270:
      return { columna: y + 1, fila: columnas - (x + c.ancho) + 1, ancho: c.alto, alto: c.ancho };
    case 0:
      return c;
  }
}

/** Posición y tamaño en porcentaje del plano de una casilla en una cuadrícula de `columnas` × `filas`. */
export function enPorcentaje(c: Casilla, columnas: number, filas: number) {
  return {
    izquierda: ((c.columna - 1) / columnas) * 100,
    arriba: ((c.fila - 1) / filas) * 100,
    ancho: (c.ancho / columnas) * 100,
    alto: (c.alto / filas) * 100,
  };
}
