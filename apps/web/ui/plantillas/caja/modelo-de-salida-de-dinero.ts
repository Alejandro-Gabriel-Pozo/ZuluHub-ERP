import type { ClaveDeTexto } from "../../../../../src/capacidades/vocabulario/catalogo";
import { texto } from "../../../../../src/capacidades/vocabulario/vocabulario";

/**
 * El modelo de la pantalla «Salida de dinero» de la caja (maqueta M2 `salida-de-dinero.html`): lo que se arma con lo que se escribió y NADA más. Puro: sin React ni servidor. La UI no importa
 * `src/modulos`: las categorías llegan de la página (que las lee del dominio) y acá solo se les pone su texto; una prueba (`test/web/modelo-de-salida-de-dinero.test.ts`) compara esta tabla con la lista
 * cerrada del dominio. El dinero viaja como TEXTO decimal sin signo (el servidor pone el signo y la moneda). La pantalla no valida el negocio (categoría, tope, motivo): lo decide el servidor
 * dentro de su transacción; el botón apagado es solo una ayuda.
 */

/** La ruta de la pantalla «Salida de dinero» (la fila del menú, la ficha y los enlaces la importan de acá). */
export const RUTA_DE_SALIDA_DE_DINERO = "/caja/salida-de-dinero";

/** El texto aprobado de cada categoría elegible (DEC-VEN-007): la clave de la tabla es el código del dominio. */
export const TEXTO_DE_CATEGORIA_DE_SALIDA = {
  RETIRO_DEL_DUENO: "caja.salida.categoria.retiro_del_dueno",
  GASTO_MENOR: "caja.salida.categoria.gasto_menor",
  ADELANTO_DE_SUELDO: "caja.salida.categoria.adelanto_de_sueldo",
  PROPINA_ENTREGADA: "caja.salida.categoria.propina_entregada",
  OTRO: "caja.salida.categoria.otro",
} as const satisfies Readonly<Record<string, ClaveDeTexto>>;

export type OpcionDeCategoria = Readonly<{ valor: string; etiqueta: string }>;

/**
 * Las categorías que ofrece el selector, en el orden en que las entrega el dominio. Una categoría sin texto aprobado NO se ofrece (todo nace cerrado: no se muestra un código crudo).
 */
export function opcionesDeCategoria(codigos: readonly string[]): readonly OpcionDeCategoria[] {
  return codigos.flatMap((codigo) =>
    Object.hasOwn(TEXTO_DE_CATEGORIA_DE_SALIDA, codigo)
      ? [
          {
            valor: codigo,
            etiqueta: texto(
              {},
              TEXTO_DE_CATEGORIA_DE_SALIDA[codigo as keyof typeof TEXTO_DE_CATEGORIA_DE_SALIDA],
            ),
          },
        ]
      : [],
  );
}

/** Lo que se escribió en el formulario. */
export type ValoresDeLaSalida = Readonly<{
  categoria: string;
  importe: string;
  motivo: string;
  quienRecibio: string;
  referencia: string;
}>;

export const SALIDA_VACIA: ValoresDeLaSalida = {
  categoria: "",
  importe: "",
  motivo: "",
  quienRecibio: "",
  referencia: "",
};

/** Un importe positivo escrito como texto decimal canónico (`"250.50"`): lo que entrega `CampoImporte`; cero no se envía. */
const ES_IMPORTE_POSITIVO = /^(?!0+(\.0+)?$)[0-9]+(\.[0-9]{1,2})?$/;

/** Si hay con qué enviar: categoría elegida, importe positivo y motivo escrito. Es solo una ayuda (el servidor decide al enviar). */
export function puedeRegistrarLaSalida(valores: ValoresDeLaSalida): boolean {
  return (
    valores.categoria !== "" &&
    ES_IMPORTE_POSITIVO.test(valores.importe) &&
    valores.motivo.trim() !== ""
  );
}

/**
 * El pedido de «Registrar salida»: solo viaja lo que la frontera lee (`entradaDeSalidaDeDinero`); la empresa, la persona y la sucursal las pone el servidor. La clave la genera la pantalla por
 * intento (`useEnvioConClave`): repetirlo no duplica la salida.
 */
export const armarElPedidoDeSalida = (
  claveDeIdempotencia: string,
  cajaId: string,
  medioDePagoId: string,
  valores: ValoresDeLaSalida,
) => ({
  claveDeIdempotencia,
  cajaId,
  medioDePagoId,
  cuentaDeCobroId: null,
  categoria: valores.categoria,
  importe: valores.importe,
  motivo: valores.motivo,
  quienRecibio: valores.quienRecibio,
  referencia: valores.referencia,
});

/** El pedido de anular una salida (registro espejo con motivo). */
export const armarElPedidoDeAnulacionDeSalida = (
  claveDeIdempotencia: string,
  movimientoId: string,
  motivo: string,
) => ({ claveDeIdempotencia, movimientoId, motivo });
