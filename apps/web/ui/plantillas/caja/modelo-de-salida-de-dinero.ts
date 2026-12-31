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
  /** El rubro elegido (`""`: ninguno). Solo viaja con una categoría que lo lleva. */
  rubroId: string;
  /** La sucursal a la que se imputa el gasto (`""`: ninguna, el servidor toma la de la caja). Solo viaja con una categoría que lleva rubro. */
  sucursalImputadaId: string;
  /** El medio por el que sale (`""`: el efectivo de la sesión) y su cuenta (`""`: ninguna). */
  medioDePagoId: string;
  cuentaDeCobroId: string;
}>;

export const SALIDA_VACIA: ValoresDeLaSalida = {
  categoria: "",
  importe: "",
  motivo: "",
  quienRecibio: "",
  referencia: "",
  rubroId: "",
  sucursalImputadaId: "",
  medioDePagoId: "",
  cuentaDeCobroId: "",
};

/** Una opción de los selectores de rubro y de sucursal: el id que viaja y el nombre que se ve. */
export type OpcionDeImputacion = Readonly<{ id: string; nombre: string }>;

/** Las opciones de un selector (rubro o sucursal) con la forma de `Selector`. */
export const opcionesDeImputacion = (opciones: readonly OpcionDeImputacion[]) =>
  opciones.map((opcion) => ({ valor: opcion.id, etiqueta: opcion.nombre }));

/** Un importe positivo escrito como texto decimal canónico (`"250.50"`): lo que entrega `CampoImporte`; cero no se envía. */
const ES_IMPORTE_POSITIVO = /^(?!0+(\.0+)?$)[0-9]+(\.[0-9]{1,2})?$/;

/**
 * Si hay con qué enviar: categoría elegida, importe positivo, motivo escrito y, en una categoría que lleva rubro (las que declara el dominio, que la página lee), el rubro elegido. Es solo una ayuda
 * (el servidor decide al enviar).
 */
export function puedeRegistrarLaSalida(
  valores: ValoresDeLaSalida,
  categoriasConRubro: readonly string[],
): boolean {
  return (
    valores.categoria !== "" &&
    ES_IMPORTE_POSITIVO.test(valores.importe) &&
    valores.motivo.trim() !== "" &&
    (!categoriasConRubro.includes(valores.categoria) || valores.rubroId !== "")
  );
}

/**
 * El pedido de «Registrar salida»: solo viaja lo que la frontera lee (`entradaDeSalidaDeDinero`); la empresa, la persona y la sucursal de la caja las pone el servidor. La clave la genera la pantalla por
 * intento (`useEnvioConClave`): repetirlo no duplica la salida. El rubro y la sucursal imputada viajan SOLO con una categoría que lleva rubro: lo que se eligió antes de cambiar de categoría no se manda.
 */
export const armarElPedidoDeSalida = (
  claveDeIdempotencia: string,
  cajaId: string,
  medioDePagoId: string,
  valores: ValoresDeLaSalida,
  categoriasConRubro: readonly string[],
  confirmaEfectivoNegativo = false,
) => ({
  claveDeIdempotencia,
  cajaId,
  medioDePagoId: valores.medioDePagoId === "" ? medioDePagoId : valores.medioDePagoId,
  cuentaDeCobroId: valores.cuentaDeCobroId === "" ? null : valores.cuentaDeCobroId,
  categoria: valores.categoria,
  importe: valores.importe,
  motivo: valores.motivo,
  quienRecibio: valores.quienRecibio,
  referencia: valores.referencia,
  ...(categoriasConRubro.includes(valores.categoria)
    ? { rubroId: valores.rubroId, sucursalImputadaId: valores.sucursalImputadaId }
    : {}),
  ...(confirmaEfectivoNegativo ? { confirmaEfectivoNegativo: true } : {}),
});

/** El pedido de anular una salida (registro espejo con motivo). */
export const armarElPedidoDeAnulacionDeSalida = (
  claveDeIdempotencia: string,
  movimientoId: string,
  motivo: string,
) => ({ claveDeIdempotencia, movimientoId, motivo });
