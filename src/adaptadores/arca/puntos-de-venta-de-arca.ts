import type { EmisionElectronica, ErrorDeEmision } from "../../modulos/fiscal/publico";
import { err, ok, type Resultado } from "../../primitivas/resultado/resultado";
import type { FilaDeParametro } from "./leer-respuestas";

// Los tipos salen del puerto: `publico.ts` de fiscal no puede crecer (deuda registrada) y el adaptador no importa del dominio por dentro.
type ListaDePuntosDeVenta = Awaited<ReturnType<EmisionElectronica["puntosDeVenta"]>>;
type PuntoDeVentaDeArca = Extract<ListaDePuntosDeVenta, Readonly<{ ok: true }>>["valor"][number];

const NRO = /^[0-9]{1,5}$/;
/** Los únicos `EmisionTipo` que se entienden: el valor entero o el primer token de «<tipo> - <texto>» (ver `emisionDe`). */
const EMISIONES = ["CAE", "CAEA"] as const;
/**
 * Lo permitido en un `EmisionTipo` que se ACEPTA como «<tipo> - <texto>» (lista de permitidos, de 1 a 60): letras sin y con tilde, ñ,
 * dígitos, espacio, guion y punto.
 */
const FORMA_DE_EMISION_TIPO = /^[A-Za-zÁÉÍÓÚáéíóúÑñ0-9 .-]{1,60}$/;
/**
 * Lo que se COPIA al registro del servidor de un `EmisionTipo` que no se entiende (lista de permitidos, de 1 a 80): lo de
 * `FORMA_DE_EMISION_TIPO` más paréntesis, barra, coma y dos puntos, para diagnosticar sin aceptar nada más. Solo va al log.
 */
// fuente-unica: ajeno — el 80 es el tope del registro de diagnóstico de ARCA, no el nombre de una primitiva
const FORMA_DE_EMISION_TIPO_PARA_EL_REGISTRO = /^[A-Za-zÁÉÍÓÚáéíóúÑñ0-9 .()/,:-]{1,80}$/;
/**
 * SUPUESTO (DEC-FIS-044), hasta tener una grabación real: «CAE - <texto>» o «CAEA - <texto>», con el primer token exacto, exactamente
 * « - » y un texto que empieza con letra o dígito (lo demás del texto lo acota `FORMA_DE_EMISION_TIPO`).
 */
const EMISION_CON_TEXTO = /^(CAEA|CAE) - [A-Za-zÁÉÍÓÚáéíóúÑñ0-9]/;
/** Los blancos que se recortan al principio y al final de `EmisionTipo` antes de mirarlo. */
const BLANCOS_EN_LOS_BORDES = /^[ \t\r\n]+|[ \t\r\n]+$/g;
const FECHA_DE_BAJA = /^[0-9]{8}$/;
/** El texto fijo que ARCA manda en `FchBaja` cuando el punto de venta no está dado de baja (ver el comentario de `aPuntosDeVentaDeArca`). */
const SIN_BAJA_DE_ARCA = "NULL";

const DETALLE_DE_LISTA_ILEGIBLE = "la lista de puntos de venta de ARCA no se pudo leer";
const EMISION_TIPO_SIN_FORMA = "FORMA_INVALIDA";

/** `EmisionTipo` sin los blancos de los bordes; ausente es vacío (que ninguna forma acepta). */
function recortado(recibido: string | undefined): string {
  return (recibido ?? "").replace(BLANCOS_EN_LOS_BORDES, "");
}

/**
 * El tipo de emisión que se entiende de un `EmisionTipo`, o `undefined` si no se entiende. Ya recortado: `CAE` o `CAEA` exactos, o
 * «CAE - <texto>» / «CAEA - <texto>» con el valor entero en `FORMA_DE_EMISION_TIPO`. Cualquier otra forma (otras mayúsculas o
 * minúsculas, `CAE-x`, `CAE  -  x`, `CAEX - x`, más de 60 caracteres, signos fuera de la lista) no se interpreta.
 */
function emisionDe(recibido: string | undefined): (typeof EMISIONES)[number] | undefined {
  const valor = recortado(recibido);
  const exacta = EMISIONES.find((e) => e === valor);
  if (exacta !== undefined) return exacta;
  if (!FORMA_DE_EMISION_TIPO.test(valor)) return undefined;
  const conTexto = EMISION_CON_TEXTO.exec(valor);
  return EMISIONES.find((e) => e === conTexto?.[1]);
}

/** El `EmisionTipo` recibido (recortado), saneado para el registro: si no tiene la forma permitida, un texto fijo (nunca un pedazo de la respuesta). */
function formaDeEmisionTipo(recibido: string | undefined): string {
  const valor = recortado(recibido);
  return FORMA_DE_EMISION_TIPO_PARA_EL_REGISTRO.test(valor) ? valor : EMISION_TIPO_SIN_FORMA;
}

function aPuntoDeVenta(fila: FilaDeParametro): PuntoDeVentaDeArca | null {
  // Stryker disable next-line StringLiteral: cualquier texto en lugar del vacío lo rechaza igual `NRO` (el ausente se prueba).
  const numero = fila["Nro"] ?? "";
  // Stryker disable next-line StringLiteral: cualquier texto en lugar del vacío lo rechaza igual la comparación con S y N (el ausente se prueba).
  const bloqueado = fila["Bloqueado"] ?? "";
  const baja = fila["FchBaja"] ?? "";
  const emision = emisionDe(fila["EmisionTipo"]);
  if (emision === undefined) return null;
  if (!NRO.test(numero)) return null;
  if (bloqueado !== "S" && bloqueado !== "N") return null;
  const sinBaja = baja === "" || baja === SIN_BAJA_DE_ARCA;
  if (!sinBaja && !FECHA_DE_BAJA.test(baja)) return null;
  return { numero: Number(numero), bloqueado: bloqueado === "S", dadoDeBaja: !sinBaja, emision };
}

/**
 * De las filas de `FEParamGetPtosVenta` (cada `PtoVenta` con sus campos como texto, ya leídas por el lector de tablas) a los puntos de
 * venta que entiende el puerto. Valor puro. Solo se usa lo que el manual WSFE v4.8 (l. 3107-3114) dice de cada campo:
 *  - `Nro`: entero de hasta 5 dígitos;
 *  - `Bloqueado`: `S` o `N`, nada más;
 *  - `FchBaja`: opcional, de 8 caracteres (una fecha `yyyymmdd`); vacío, ausente o el texto exacto `NULL` es que no está dado de baja.
 *    El `NULL` es lo que ARCA manda cuando no hay baja según conocimiento público (no está en el manual); se acepta SOLO ese texto, en
 *    mayúsculas y sin espacios (`null`, ` NULL`, `Nulo`, 7 dígitos... se rechazan).
 *  - `EmisionTipo`: `CAE` o `CAEA` (manual l. 3112: «identifica si es punto de venta para CAE o CAEA», 8 caracteres), con los blancos
 *    de los bordes recortados, o (SUPUESTO, DEC-FIS-044, hasta tener una grabación real) «CAE - <texto>» / «CAEA - <texto>»: ARCA de
 *    producción mandó a un monotributista un valor que no era ninguno de los dos (registro de Vercel del 14/12/2026) y un ejemplo
 *    público no verificado usa «CAE - Monotributo». Se interpreta el primer token. Vacío, ausente, otras mayúsculas o minúsculas
 *    y cualquier otra forma se rechazan (`emisionDe`). Se lee porque un punto de venta solo CAEA no pasa a producción
 *    (`habilitacion-en-arca.ts`).
 * Lo que no tiene esa forma no se interpreta ni se completa con lo que se supone que ARCA querría decir: toda la respuesta es
 * `SERVICIO_NO_DISPONIBLE` (no se sabe, no se pasa).
 * SIN VERIFICAR contra ARCA real: no hay una grabación de esta operación; el `NULL` de `FchBaja` es conocimiento público, no una
 * grabación nuestra, y los literales de `EmisionTipo` salen de la descripción del manual. Si ARCA manda otra forma, toda consulta se
 * rechaza (fail closed) hasta ajustar este lector. Cuando lo que falla es `EmisionTipo`, el detalle (que solo va al registro del servidor)
 * lleva el valor recibido ya saneado (`formaDeEmisionTipo`), para diagnosticar sin adivinar.
 */
export function aPuntosDeVentaDeArca(
  filas: Resultado<readonly FilaDeParametro[], ErrorDeEmision>,
): ListaDePuntosDeVenta {
  if (!filas.ok) return filas;
  const puntos: PuntoDeVentaDeArca[] = [];
  for (const fila of filas.valor) {
    const punto = aPuntoDeVenta(fila);
    if (punto === null) {
      const recibido = fila["EmisionTipo"];
      const emisionInesperada = emisionDe(recibido) === undefined;
      return err({
        codigo: "SERVICIO_NO_DISPONIBLE",
        detalle: emisionInesperada
          ? `${DETALLE_DE_LISTA_ILEGIBLE} (EmisionTipo recibido: ${formaDeEmisionTipo(recibido)})`
          : DETALLE_DE_LISTA_ILEGIBLE,
        causa: "PROBLEMA_DEL_SISTEMA",
      });
    }
    puntos.push(punto);
  }
  return ok(puntos);
}
