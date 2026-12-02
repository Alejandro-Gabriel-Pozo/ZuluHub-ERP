import { err, ok, type Resultado } from "../resultado/resultado";

/**
 * FICHA DEL DATO: REDES DE LA CARTA (DEC-CAT-019). Cuatro enlaces opcionales que la carta muestra como íconos (sólo si hay enlace): Instagram, WhatsApp, ubicación (Google Maps) y Facebook.
 * Instagram, ubicación y Facebook son un enlace `https://` de una LISTA CERRADA de sitios (nunca cualquier dirección; sin usuario, puerto ni fragmento); WhatsApp es sólo el NÚMERO (8 a 15 dígitos, con código de país y sin
 * «+»), y el enlace `https://wa.me/<número>` lo arma `enlaceDeLaRed`. Se guarda como se pegó (el enlace) o como número (WhatsApp). Los topes y las formas son los que copia la base en `red_de_carta_valida` (0125);
 * una prueba falla si difieren. Costo de revertir una forma: cambiar la expresión y la función de la base.
 */
export const REDES_DE_CARTA = ["INSTAGRAM", "WHATSAPP", "UBICACION", "FACEBOOK"] as const;
export type RedDeCarta = (typeof REDES_DE_CARTA)[number];

export type MotivoDeRedDeCarta = "RED_DE_CARTA_INVALIDA";

const FORMAS: Readonly<Record<RedDeCarta, Readonly<{ maximo: number; forma: RegExp }>>> = {
  INSTAGRAM: {
    maximo: 200,
    forma:
      /^https:\/\/(www\.)?instagram\.com\/[A-Za-z0-9._-]{1,60}\/?(\?[A-Za-z0-9._~%=&-]{1,100})?$/,
  },
  FACEBOOK: {
    maximo: 200,
    forma:
      /^https:\/\/(www\.|m\.)?(facebook|fb)\.com\/[A-Za-z0-9._/-]{1,100}(\?[A-Za-z0-9._~%=&-]{1,100})?$/,
  },
  UBICACION: {
    maximo: 500,
    forma:
      /^https:\/\/(maps\.app\.goo\.gl\/[A-Za-z0-9_-]{4,40}|goo\.gl\/maps\/[A-Za-z0-9_-]{4,40}|(www\.)?google\.com\/maps([/?][A-Za-z0-9._~%/@,+=&?:!;-]{0,255})?|maps\.google\.com\/[A-Za-z0-9._~%/@,+=&?:!;-]{0,255})$/,
  },
  WHATSAPP: { maximo: 15, forma: /^[0-9]{8,15}$/ },
};

/** Los separadores que la gente escribe en un teléfono y que se descartan antes de validar (lo demás tiene que ser dígito). */
const SEPARADORES_DE_TELEFONO = /^[0-9 +()-]+$/;

/** El valor de UNA red ya validado y normalizado (WhatsApp: sólo dígitos), o `RED_DE_CARTA_INVALIDA`. Vacío no se valida acá: quien llama lo guarda como «sin esa red». */
export function redDeCartaDesdeTexto(
  red: RedDeCarta,
  texto: string,
): Resultado<string, MotivoDeRedDeCarta> {
  const recortado = texto.trim();
  const valor =
    red === "WHATSAPP" && SEPARADORES_DE_TELEFONO.test(recortado)
      ? recortado.replace(/[ +()-]/g, "")
      : recortado;
  const { maximo, forma } = FORMAS[red];
  if (valor.length > maximo || !forma.test(valor)) return err("RED_DE_CARTA_INVALIDA");
  return ok(valor);
}

/** El enlace que se muestra: el guardado, salvo WhatsApp, que es `https://wa.me/<número>`. */
export function enlaceDeLaRed(red: RedDeCarta, valor: string): string {
  return red === "WHATSAPP" ? `https://wa.me/${valor}` : valor;
}
