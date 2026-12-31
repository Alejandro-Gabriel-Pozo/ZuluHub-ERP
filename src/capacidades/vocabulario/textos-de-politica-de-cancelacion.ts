import type { FuenteDeTexto } from "./uso-y-fuente-de-texto";

/**
 * Los textos de la pantalla «Política de cancelación» (prefijo `reservas.politica.`). SUPUESTO (DEC-RES-161): los que hablan de plata están pendientes del dueño; los de validación son descriptivos.
 * «Retener» y «Dejar a favor del cliente» los aprobó el dueño (acta A-103 punto 7). Quién los consume lo declara la ficha (`ficha-de-reservas.ts`).
 */
const DE_POLITICA: FuenteDeTexto = { decision: "DEC-RES-161" };
const texto = (porDefecto: string) =>
  ({ porDefecto, usos: ["DE_FICHA"], fuente: DE_POLITICA }) as const;

export const TEXTOS_DE_POLITICA_DE_CANCELACION = {
  "reservas.politica.titulo": texto("Política de cancelación"),
  "reservas.politica.tramo": { ...texto("Tramo {numero}"), marcadores: ["numero"] },
  "reservas.politica.dias": texto("Días antes de la entrada"),
  "reservas.politica.porcentaje": texto("Porcentaje que se devuelve"),
  "reservas.politica.destino": texto("Lo que no se devuelve"),
  "reservas.politica.retener": texto("Retener"),
  "reservas.politica.a_favor": texto("Dejar a favor del cliente"),
  "reservas.politica.agregar": texto("Agregar tramo"),
  "reservas.politica.quitar": { ...texto("Quitar tramo {numero}"), marcadores: ["numero"] },
  "reservas.politica.texto": texto("Texto para mostrar"),
  "reservas.politica.error.dias": texto("Poné un número entero de días, entre 0 y 365."),
  "reservas.politica.error.porcentaje": texto("Poné un porcentaje entero, entre 0 y 100."),
  "reservas.politica.error.destino": texto("Elegí qué pasa con lo que no se devuelve."),
  "reservas.politica.error.repetidos": texto("Hay dos tramos con los mismos días. Dejá uno."),
  "reservas.politica.error.caracter": texto("El texto tiene un carácter que no se admite."),
  "reservas.politica.error.largo": texto("El texto es demasiado largo."),
  "reservas.error.politica_cambio": texto(
    "Otra persona cambió la política. Revisá la vigente y volvé a guardar.",
  ),
  "reservas.error.politica_otra_sucursal": {
    ...texto(
      "Cambiaste de sucursal y esta pantalla es de la anterior. Volvé a esa sucursal para guardar, o recargá para ver la actual.",
    ),
    largoMaximo: 160,
  },
} as const;
