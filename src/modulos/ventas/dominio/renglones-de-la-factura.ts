import {
  cantidadConSignoATexto,
  cantidadConSignoDesdeTexto,
  sumarConSigno,
} from "../../../primitivas/cantidad/con-signo";
import { ErrorDeValor } from "../../../primitivas/cantidad/errores";
import {
  precioUnitarioATexto,
  precioUnitarioDesdeTexto,
} from "../../../primitivas/dinero/precio-unitario";
import {
  descripcionDelRenglon,
  unidadDelRenglon,
  type RenglonParaFacturar,
} from "./factura-de-ticket";
import type { PeriodoDeServicio } from "./periodo-de-servicio";

/**
 * Cómo salen los renglones de la factura de un ticket (brief `PR-FIS-precio-en-factura-y-formato-configurable`, pieza PF-3; decisión del dueño
 * del 12/12/2026, Q-PF-4): una estadía se factura con **cantidad = noches × precio por noche**, **una línea por cada precio distinto**. El ticket
 * puede traer una línea por noche (reservas T2); acá las noches de igual descripción, unidad, precio unitario y alícuota se juntan en UN renglón con
 * la cantidad sumada, en el orden en que aparece cada precio por primera vez («2 × A, 1 × B» aunque las noches no sean contiguas).
 *
 * - **Solo las líneas con período** (las de una estadía). Un ticket sin período sale renglón por renglón, byte por byte como antes: dos líneas
 *   iguales de pan NO se juntan.
 * - **No cambia el total**: `precio × (a + b) = precio × a + precio × b` en aritmética exacta, así que fiscal recalcula la misma suma y el mismo total.
 * - **La promoción no se desglosa ni se agrupa**: sale como lo armó quien la creó (un renglón, cantidad 1, total del paquete). No se la reconoce por
 *   su forma sino por su descripción: la de la promoción lleva habitación, nombre y fechas, así que dos renglones de promoción nunca son iguales y
 *   nunca se juntan.
 * - **Una noche sin cargo no sale en la factura** (PF-4, decisión del dueño, Q-PF-6): el renglón de una estadía con precio unitario EXACTAMENTE cero
 *   no se manda a fiscal. Se omite solo de lo que se factura e imprime: la línea y el ejemplar del ticket y la auditoría de la cortesía siguen
 *   existiendo, nada se borra. Como aporta cero al total y al IVA, el total que fiscal recalcula es el mismo. Se mira el precio y no el importe ya
 *   redondeado: un renglón de precio mínimo cuyo importe redondea a cero SÍ se manda, para no cambiar el total exacto. Solo estadías: un ticket
 *   sin período no se toca (perfil `GENERAL` del brief).
 * - **Falla cerrado**: si la suma de cantidades se saliera del rango, esas líneas quedan separadas; jamás se pierde ni se trunca una línea.
 * - El precio se compara en su forma canónica (`100` y `100.000000` son el mismo precio) y los renglones que no se juntan conservan sus textos tal
 *   como llegaron de la base.
 * Previene: una estadía de 30 noches impresa en 30 renglones iguales cuando el dueño pidió ver «30 × precio por noche» (la empresa a la que factura se lo
 * exige), y un total que cambie por juntar líneas. Chequeo: `renglones-de-la-factura.test.ts` (golden de casos, violaciones inyectadas y propiedad
 * del total con `calcularTicket`).
 */

/** Un renglón del ticket tal como se lee para facturar (lo cumple por forma el de persistencia: el dominio no importa la persistencia). */
export type RenglonLeidoParaFacturar = RenglonParaFacturar &
  Readonly<{
    cantidad: string;
    precioUnitario: string;
    alicuota: string;
    /** El código del producto en el catálogo al leer el ticket (0203); `null` si el producto no tiene o la línea no viene de uno. */
    codigo: string | null;
    /** El período de servicio del renglón (0165); `null` en un renglón de siempre. */
    periodo: PeriodoDeServicio | null;
    /** El producto es un servicio (0426). */
    esServicio: boolean;
  }>;

/** Un renglón de la factura, como lo recibe el facturador: texto decimal exacto (ADR-006). */
export type RenglonDeLaFactura = Readonly<{
  descripcion: string;
  cantidad: string;
  unidad: string | null;
  precioUnitario: string;
  alicuota: string;
  /** El código del producto, para congelarlo en el comprobante (0203). */
  codigo: string | null;
}>;

/**
 * El precio leído una sola vez: su forma canónica (`100` y `100.000000` son el mismo precio) y si es exactamente cero. `null` si no se puede leer
 * (no debería pasar: viene de la base): un precio ilegible no se pierde ni se oculta, no se omite ni se junta con otro, y fiscal lo rechazará con
 * `DATO_DE_FACTURA_INVALIDO`. Cualquier otro fallo es un defecto y se propaga.
 */
function leerElPrecio(texto: string): Readonly<{ canonico: string; esCero: boolean }> | null {
  try {
    const precio = precioUnitarioDesdeTexto(texto);
    return { canonico: precioUnitarioATexto(precio), esCero: precio.unidades === 0n };
  } catch (error) {
    if (!(error instanceof ErrorDeValor)) throw error;
    return null;
  }
}

/** La suma de dos cantidades en texto; `null` si alguna no se puede leer o la suma se sale del rango (entonces no se juntan). */
function sumarCantidades(a: string, b: string): string | null {
  const x = cantidadConSignoDesdeTexto(a);
  const y = cantidadConSignoDesdeTexto(b);
  if (!x.ok || !y.ok) return null;
  const suma = sumarConSigno(x.valor, y.valor);
  return suma.ok ? cantidadConSignoATexto(suma.valor) : null;
}

export function renglonesDeLaFactura(
  renglones: readonly RenglonLeidoParaFacturar[],
  largoMaximoDeLaDescripcion: number,
): readonly RenglonDeLaFactura[] {
  const salida: RenglonDeLaFactura[] = [];
  /** Dónde quedó, en `salida`, el renglón de estadía que ya tiene esa clave. */
  const dondeQuedo = new Map<string, number>();
  for (const r of renglones) {
    const renglon: RenglonDeLaFactura = {
      descripcion: descripcionDelRenglon(r, largoMaximoDeLaDescripcion),
      cantidad: r.cantidad,
      unidad: unidadDelRenglon(r),
      precioUnitario: r.precioUnitario,
      alicuota: r.alicuota,
      codigo: r.codigo,
    };
    if (r.periodo === null) {
      salida.push(renglon);
      continue;
    }
    const precio = leerElPrecio(r.precioUnitario);
    if (precio?.esCero === true) continue;
    const clave = JSON.stringify([
      renglon.descripcion,
      renglon.unidad,
      precio?.canonico ?? r.precioUnitario,
      renglon.alicuota,
      renglon.codigo,
    ]);
    const posicion = dondeQuedo.get(clave);
    if (posicion !== undefined) {
      const anterior = salida[posicion] as RenglonDeLaFactura;
      const suma = sumarCantidades(anterior.cantidad, renglon.cantidad);
      if (suma !== null) {
        salida[posicion] = { ...anterior, cantidad: suma };
        continue;
      }
    }
    dondeQuedo.set(clave, salida.length);
    salida.push(renglon);
  }
  return salida;
}

/**
 * Lo que los productos del ticket le dicen a la factura (WSFE, concepto 2 o 3): `null` si no hay ningún servicio (sale como
 * «productos», como siempre); si hay, el día del servicio es la fecha de negocio del ticket y `incluyeProductos` dice si además hay bienes.
 */
export function servicioDelTicket(
  renglones: readonly Readonly<{ esServicio: boolean }>[],
  fechaDeNegocio: string,
): Readonly<{ fecha: string; incluyeProductos: boolean }> | null {
  const servicios = renglones.filter((r) => r.esServicio).length;
  if (servicios === 0) return null;
  return { fecha: fechaDeNegocio, incluyeProductos: servicios < renglones.length };
}
