import type { PartesDeDireccion } from "../../../capacidades/activos/direccion-externa";
import type { CaraDeVidriera } from "../../../capacidades/experiencia/vidriera/caras";
import type { ModeloDeVidriera } from "../../../capacidades/experiencia/vidriera/modelos";
import type { EmpresaId, PersonaId, SucursalId } from "../../../primitivas/identificadores/marca";
import type { CartaPublicaId, ProductoId } from "./identificadores";

/**
 * La carta pública y el botón «Ocultar» (carta real, §3.2 y §3.2b de `11-especificaciones/carta-real-especificacion.md`). Lo que el catálogo lee de la
 * base, ya traducido. Ninguno lleva dinero: la carta no guarda precios.
 */

/** «Retirar» una carta conserva su código: el QR impreso vuelve a andar al ponerla en línea otra vez. Nace `FUERA_DE_LINEA`. */
export type EstadoDeCarta = "EN_LINEA" | "FUERA_DE_LINEA";

/** Los enlaces de las redes de la carta (DEC-CAT-019), ya validados: Instagram, ubicación y Facebook como se pegaron; WhatsApp sólo el número (el enlace lo arma la web). `null` = no cargó esa red. */
export type RedesDeCarta = Readonly<{
  instagram: string | null;
  whatsapp: string | null;
  ubicacion: string | null;
  facebook: string | null;
}>;

/** La carta en línea de una sucursal (una por sucursal). El `codigo` es la llave pública del QR y no cambia nunca. */
export type CartaPublica = Readonly<{
  id: CartaPublicaId;
  empresaId: EmpresaId;
  sucursalId: SucursalId;
  codigo: string;
  nombre: string;
  rubro: string | null;
  lugar: string | null;
  /** La tercera línea de la portada (texto libre); nulo = sin mensaje y la pantalla muestra el adorno de siempre. */
  mensajeDePortada: string | null;
  estado: EstadoDeCarta;
  /** Identidad de la carta (0077): lo que ELIGIÓ el gerente. Vacío = «usa lo de la empresa»; los colores ajustados por contraste se calculan al mostrar y no se guardan. */
  modelo: ModeloDeVidriera;
  cara: CaraDeVidriera | null;
  colorPropio: string | null;
  /** Las partes de la imagen en el proveedor (nunca la dirección pegada); nulo = usa el logo de la empresa. */
  logo: PartesDeDireccion | null;
  /** Cómo termina la dirección elegida (`https://<host>/<nombre>`, DEC-CAT-017); nulo = sólo el código. Único por marca. */
  nombreDeDireccion: string | null;
  /** La imagen de portada del Libro (DEC-CAT-018): las partes en el proveedor; nulo = sin portada. */
  portada: PartesDeDireccion | null;
  redes: RedesDeCarta;
  version: number;
}>;

/**
 * «Este producto está oculto (o se volvió a mostrar) en este alcance». `sucursalId` nulo = toda la empresa. Sin fila = visible. La fila no se borra:
 * volver a mostrar es `oculto = false`.
 */
export type Disponibilidad = Readonly<{
  empresaId: EmpresaId;
  productoId: ProductoId;
  sucursalId: SucursalId | null;
  oculto: boolean;
  /** 0174: «hoy no ofrecemos esto»: afecta SOLO la carta pública y el QR (no la venta, los conteos ni las compras). Independiente de `oculto`. */
  fueraDeCarta: boolean;
  actualizadoPor: PersonaId | null;
  actualizadoEn: Date;
  version: number;
}>;

/**
 * LA regla de lectura (§3.2b), una sola vez: un producto está oculto en el local S si hay una fila de la EMPRESA con `oculto` o una fila de S con `oculto`.
 * Un local no puede «mostrar» lo que la empresa oculta. Recibe las filas del producto (las de la empresa y las del local; las de OTROS locales no cuentan
 * aunque lleguen) y devuelve el alcance que lo oculta: `EMPRESA` gana sobre `SUCURSAL` (es el que impide mostrarlo desde el local), `null` si está visible.
 */
export function ocultoPor(
  filas: readonly Pick<Disponibilidad, "sucursalId" | "oculto">[],
  sucursal: SucursalId,
): "EMPRESA" | "SUCURSAL" | null {
  if (filas.some((f) => f.oculto && f.sucursalId === null)) return "EMPRESA";
  if (filas.some((f) => f.oculto && f.sucursalId === sucursal)) return "SUCURSAL";
  return null;
}

/**
 * LA regla de lectura de la CARTA PÚBLICA y el QR (0174), una sola vez: un producto no sale en la carta del local S si está OCULTO en S (la regla de `ocultoPor`: la empresa gana sobre el local) o
 * si está FUERA DE LA CARTA en S («hoy no ofrecemos esto»: una fila de la empresa o de S con `fueraDeCarta`). Devuelve el alcance que lo saca de la carta (`EMPRESA` gana sobre `SUCURSAL`) o
 * `null` si sale. SOLO la leen la carta pública y el QR: la venta, los conteos y la recepción de mercadería siguen leyendo `ocultoPor` y no se enteran de esta marca.
 */
export function fueraDeLaCartaPor(
  filas: readonly Pick<Disponibilidad, "sucursalId" | "oculto" | "fueraDeCarta">[],
  sucursal: SucursalId,
): "EMPRESA" | "SUCURSAL" | null {
  const porOculto = ocultoPor(filas, sucursal);
  if (porOculto === "EMPRESA") return "EMPRESA";
  if (filas.some((f) => f.fueraDeCarta && f.sucursalId === null)) return "EMPRESA";
  if (porOculto === "SUCURSAL") return "SUCURSAL";
  if (filas.some((f) => f.fueraDeCarta && f.sucursalId === sucursal)) return "SUCURSAL";
  return null;
}
