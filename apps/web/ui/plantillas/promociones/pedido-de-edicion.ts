import {
  lugaresDeLaPromocion,
  precioParaEnviar,
  type LugarDelPedido,
} from "./armado-de-la-promocion";
import type { CartaParaArmar, EstadoDeLaPromocion } from "./modelo-de-promocion";

/**
 * El pedido de «Editar»: una versión nueva del contenido de una promoción que ya existe, con su nombre y su precio (DEC-CAT-067). `versionId` y `precioId` los genera la pantalla por intento (repetir el envío
 * no duplica); `nombreEsperado`, `precioIdEsperado` y `versionEsperada` son lo que se vio al abrir (el control de versión de cada cosa).
 */
export type PedidoDeEdicion = Readonly<{
  promocionId: string;
  versionId: string;
  versionEsperada: number;
  componentes: readonly LugarDelPedido[];
  datos: Readonly<{
    nombre: string;
    nombreEsperado: string;
    precio: string;
    precioId: string;
    precioIdEsperado: string | null;
  }>;
}>;

/** Lo que la pantalla vio al abrir la promoción: con esto el servidor sabe si otra persona la cambió mientras tanto. */
export type LoVistoAlEditar = Readonly<{
  promocionId: string;
  versionEsperada: number;
  nombreEsperado: string;
  precioIdEsperado: string | null;
}>;

export const pedidoDeEdicion = (
  e: EstadoDeLaPromocion,
  carta: CartaParaArmar,
  visto: LoVistoAlEditar,
  claves: Readonly<{ versionId: string; precioId: string }>,
): PedidoDeEdicion => ({
  // Campo por campo: lo que viaja al servidor es solo esto (nunca el estado entero de la pantalla).
  promocionId: visto.promocionId,
  versionId: claves.versionId,
  versionEsperada: visto.versionEsperada,
  componentes: lugaresDeLaPromocion(e, carta),
  datos: {
    nombre: e.nombre.trim(),
    nombreEsperado: visto.nombreEsperado,
    precio: precioParaEnviar(e.precio),
    precioId: claves.precioId,
    precioIdEsperado: visto.precioIdEsperado,
  },
});
