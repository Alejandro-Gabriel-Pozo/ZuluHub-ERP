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
    /** El período de servicio del renglón (0165); `null` en un renglón de siempre. */
    periodo: PeriodoDeServicio | null;
  }>;

/** Un renglón de la factura, como lo recibe el facturador: texto decimal exacto (ADR-006). */
export type RenglonDeLaFactura = Readonly<{
  descripcion: string;
  cantidad: string;
  unidad: string | null;
  precioUnitario: string;
  alicuota: string;
}>;

/**
 * La clave que dice «es el mismo renglón de la estadía»: lo que se imprime y lo que multiplica. El precio se pasa por su forma canónica; si no se
 * pudiera leer (no debería pasar: viene de la base) la clave usa el texto tal cual y no junta nada con otro precio distinto.
 */
function claveDelRenglon(r: RenglonDeLaFactura): string {
  let precio = r.precioUnitario;
  try {
    precio = precioUnitarioATexto(precioUnitarioDesdeTexto(r.precioUnitario));
  } catch (error) {
    // Un precio ilegible no se pierde ni se oculta: la clave usa su texto y fiscal lo rechazará con `DATO_DE_FACTURA_INVALIDO`. Cualquier otro fallo es un defecto.
    if (!(error instanceof ErrorDeValor)) throw error;
  }
  return JSON.stringify([r.descripcion, r.unidad, precio, r.alicuota]);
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
    };
    if (r.periodo === null) {
      salida.push(renglon);
      continue;
    }
    const clave = claveDelRenglon(renglon);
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
