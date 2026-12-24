import { resolverElTopeDeLaDiferencia } from "./tope-de-la-diferencia";
import type { ContextoOperativo } from "../../../contexto/contexto";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import { CLASES_COMPRABLES, productoId } from "../../catalogo/publico";
import { calcularComprobante, type ComprobanteCalculado } from "../dominio/comprobante";
import {
  evaluarDiferenciaDelTotal,
  type DiferenciaDelTotal,
} from "../dominio/diferencia-del-total";
import { leerPercepciones, tributosDeLaPantalla } from "../dominio/factura";
import { totalDeCompra } from "../dominio/importe-vigente";
import { leerRenglonesDeCompra } from "../dominio/registrar-compra";
import type { TxDeConsultasDeCompras } from "./contrato";
import type { ControlDeStockParaComprar } from "./control-de-stock-para-comprar";
import type { ErrorDeCompras } from "./errores";
import { nivelDeComprasDentro } from "./lectura-nivel";
import { calcularRenglon } from "./registrar-compra-apoyo";

/**
 * «Productos para comprar» (E9 §3.3, INV §7): lo que la pantalla «Nueva compra» ofrece para elegir. Solo lectura: no escribe ni audita, y no lee el nivel de compras (esa lectura
 * crea la fila y es de otra pantalla). Vive acá y no en `consultas/` por la misma razón que el resto de las lecturas de compras.
 *
 * Reglas (cada una con su prueba en `test/integracion/compras-productos-para-comprar.test.ts`):
 *  - **Qué se compra**: productos ACTIVOS de la empresa del contexto y de las clases que `registrarCompra` acepta (`CLASES_COMPRABLES`: materia prima, insumo y reventa; el
 *    elaborado y el vendible no se compran). Es la lista del catálogo, no una copia: si el catálogo cambia qué se compra, esta lectura cambia con él.
 *  - **Cómo se busca**: en cualquier parte del nombre, con la regla del catálogo (`tx.productos.listar`); no se repite acá. El texto llega ya validado por la composición.
 *  - **Tope y orden fijos**: hasta `TOPE_DE_PRODUCTOS_PARA_COMPRAR`, por nombre y luego por id. El tope lo pone el servidor, nunca el pedido. `hayMas` dice que quedaron productos afuera (se pide uno
 *    de más para saberlo), para que la pantalla invite a escribir en vez de parecer que no hay otros.
 *  - **Uno solo**: con `productoId` devuelve ese producto si es de la empresa, está activo y se compra (lo usa el alta desde la compra para mostrar lo recién creado). La pantalla no puede pedirlo: su entrada solo lee `texto`.
 *  - **Presentaciones**: solo las ACTIVAS de cada producto, en UNA lectura para toda la página, con su cantidad en la unidad base. Un producto sin presentaciones se compra en su unidad base.
 *  - **Peso variable**: es dato de la presentación (el producto no lo tiene): cada una dice si se pesa al recibir. Se informa; el caso de uso exige el peso real al registrar.
 *  - **Nada de dinero ni de stock**: ni precios ni costos ni existencias (los costos piden `costos.ver`, que esta lectura no declara).
 */

/** Cuántos productos trae como máximo una búsqueda: para un buscador que se escribe, no para listar el catálogo. */
export const TOPE_DE_PRODUCTOS_PARA_COMPRAR = 50;

export type PresentacionParaComprar = Readonly<{
  id: string;
  nombre: string;
  /** Texto decimal de 4 decimales, en la unidad base del producto (en peso variable es solo el aproximado). */
  cantidad: string;
  dePesoVariable: boolean;
}>;

export type ProductoParaComprar = Readonly<{
  productoId: string;
  nombre: string;
  /** El código de la unidad base (`kg`, `un`…): la pantalla lo muestra con la lista de unidades que ya tiene. */
  unidadBase: string;
  clase: string;
  /** La alícuota de IVA guardada en la ficha; `null` si no tiene (materia prima e insumo nunca la tienen). Propone la de la factura: manda el comprobante. */
  alicuota: string | null;
  presentaciones: readonly PresentacionParaComprar[];
}>;

export type ProductosParaComprar = Readonly<{
  productos: readonly ProductoParaComprar[];
  hayMas: boolean;
}>;

export type EntradaDeProductosParaComprar = Readonly<{
  /** Prefijo del nombre, ya validado; `undefined` = sin filtro. */
  texto?: string | undefined;
  productoId?: string | undefined;
}>;

/** El producto pedido, si es de la empresa, está activo y se compra; si no, nada. */
async function elComprable(tx: TxDeConsultasDeCompras, contexto: ContextoOperativo, id: string) {
  const producto = await tx.productos.obtener(contexto.empresaId, productoId(id));
  const sirve =
    producto?.activo === true && CLASES_COMPRABLES.some((c) => c === producto.claseDeUso);
  return sirve ? [producto] : [];
}

export async function productosParaComprarDentro(
  tx: TxDeConsultasDeCompras,
  contexto: ContextoOperativo,
  entrada: EntradaDeProductosParaComprar,
): Promise<ProductosParaComprar> {
  const pedidos =
    entrada.productoId === undefined
      ? (
          await tx.productos.listar(contexto.empresaId, {
            claseDeUso: CLASES_COMPRABLES,
            activo: true,
            limite: TOPE_DE_PRODUCTOS_PARA_COMPRAR + 1,
            ...(entrada.texto === undefined ? {} : { texto: entrada.texto }),
          })
        ).map((fila) => fila.producto)
      : await elComprable(tx, contexto, entrada.productoId);
  const productos = pedidos.slice(0, TOPE_DE_PRODUCTOS_PARA_COMPRAR);
  const hayMas = pedidos.length > productos.length;
  if (productos.length === 0) return { productos: [], hayMas };
  const presentaciones = await tx.presentacionesDeProducto.deLosProductos(
    contexto.empresaId,
    productos.map((p) => p.id),
  );
  const armados = productos.map((producto) => ({
    productoId: producto.id,
    nombre: producto.nombre,
    unidadBase: producto.unidadBaseId,
    clase: producto.claseDeUso,
    alicuota: producto.alicuota,
    presentaciones: presentaciones
      .filter((x) => x.productoId === producto.id)
      .map((x) => ({
        id: x.id,
        nombre: x.nombre,
        cantidad: x.cantidad,
        dePesoVariable: x.dePesoVariable,
      })),
  }));
  return { productos: armados, hayMas };
}

/**
 * `cotizarCompra`: lo que va a pasar con los renglones de una compra ANTES de guardarla (cuánto entra al stock, el importe y el costo por unidad de stock). Es la MISMA cuenta
 * que hace el alta (`calcularRenglon` → `calcularLinea`), sobre el mismo renglón leído por el mismo lector (`leerRenglonesDeCompra`): una regla, un lugar. Reglas:
 *  - **No escribe**: ni filas, ni auditoría, ni bloqueos (el alta bloquea el producto; acá se lee). Sin clave de idempotencia porque no hay nada que repetir.
 *  - **Misma validación que el alta**: producto de la empresa, activo y comprable; cantidad, unidades y precio válidos; peso real si corresponde. Un renglón que el alta rechazaría
 *    se rechaza igual y con el mismo error (el primero, en orden). Otra empresa o un producto que no existe son indistinguibles.
 *  - **Sin precio** (`precio: null`) el importe y el costo son `null` juntos, nunca cero. Dinero y cantidades como texto decimal (importe 2 decimales, costo 6, stock 4).
 *  - Cotiza una compra SIN factura (N1): el IVA que entra al costo por una factura A de un monotributista lo decide la factura, que esta cotización no trae.
 */
export type RenglonCotizado = Readonly<{
  productoId: string;
  /** Texto decimal de 4 decimales, en la unidad base del producto. */
  cantidadEnStock: string;
  /** Texto decimal de 2 decimales; `null` sin precio. */
  importe: string | null;
  /** Texto decimal de 6 decimales; `null` sin precio. */
  costoPorUnidadDeStock: string | null;
  dePesoVariable: boolean;
  /** Si este renglón entra de verdad al stock al guardar (E1-01): el producto controla stock y el módulo opera. Si no, la compra se registra igual pero no mueve existencias. */
  entraAlStock: boolean;
}>;

export type CompraCotizada = Readonly<{
  renglones: readonly RenglonCotizado[];
  /**
   * El total de la compra: la suma de los importes de los renglones, con la MISMA regla que el total de la lista y de la ficha (`totalDeCompra`: centavos enteros, nunca `number`). `null` si algún
   * renglón no tiene precio: nunca un total parcial ni cero. Coincide EXACTO con el total que muestra la ficha de la compra al guardarla (sin correcciones todavía).
   */
  total: string | null;
}>;

export async function cotizarCompraDentro(
  tx: TxDeConsultasDeCompras,
  contexto: ContextoOperativo,
  entrada: Readonly<{ renglones: unknown }>,
  controlDeStock?: ControlDeStockParaComprar,
): Promise<Resultado<CompraCotizada, ErrorDeCompras>> {
  const leidos = leerRenglonesDeCompra(entrada.renglones);
  if (!leidos.ok) return err(leidos.error);
  const calculados = [];
  for (const renglon of leidos.valor) {
    const calculado = await calcularRenglon(tx, contexto.empresaId, renglon, null, false);
    if (!calculado.ok) return calculado;
    calculados.push(calculado.valor);
  }
  // Qué entra al stock lo decide la misma pregunta que hace el alta; sin ese puerto, nada (cierra).
  const entran =
    controlDeStock === undefined
      ? new Set<string>()
      : await controlDeStock.controla(
          tx,
          contexto,
          calculados.map((c) => c.producto.id),
        );
  const renglones: RenglonCotizado[] = calculados.map((c) => ({
    productoId: c.producto.id,
    cantidadEnStock: c.cantidadEnStock,
    importe: c.importe,
    costoPorUnidadDeStock: c.costoPorUnidadDeStock,
    dePesoVariable: c.dePesoVariable,
    entraAlStock: entran.has(c.producto.id),
  }));
  return ok({ renglones, total: totalDeCompra(renglones.map((r) => r.importe)) });
}

/**
 * `nivelParaComprar`: si la empresa compra «Con factura» (N2), SOLO ese dato, para que «Nueva compra» sepa si dibuja el bloque de la factura. Es de quien carga compras (`recepciones.registrar`, el guard de «Comprar y recibir»):
 * quien opera sigue sin poder VER la configuración ni CAMBIAR el nivel (`compras.configurar`, solo gerente). No devuelve la versión ni la configuración. NO escribe: usa la lectura que no crea la fila (`nivelDeComprasDentro`);
 * una empresa sin fila es el nivel inicial. La empresa sale del contexto. Previene: que quien opera no pueda comprar «Con factura» por no poder leer el nivel, y que leerlo escriba. Chequeo: `test/integracion/compras-nivel-para-comprar.test.ts`.
 */
export type NivelParaComprar = Readonly<{ conFactura: boolean }>;

export async function nivelParaComprarDentro(
  tx: TxDeConsultasDeCompras,
  contexto: ContextoOperativo,
): Promise<NivelParaComprar> {
  const { nivel } = await nivelDeComprasDentro(tx, contexto);
  return { conFactura: nivel === "CON_COMPROBANTE" };
}

/**
 * `cotizarFactura`: las cuentas de la factura ANTES de guardarla (neto e IVA de cada línea, importes por alícuota, tributos y el total calculado contra el que dice el papel). Es la MISMA función del dominio que usa el alta
 * (`calcularComprobante`, con las percepciones leídas por la misma `tributosDeLaPantalla`): una regla, un lugar; lo que ve la pantalla es lo que se guarda. No escribe ni audita. Todo texto decimal, nunca `number`. Un pedido que el
 * alta rechazaría (tipo, alícuota, cantidad, precio, total) se rechaza igual y con el mismo error. La condición de la empresa frente al IVA solo decide el crédito fiscal computable, que esta cotización no muestra, y ningún total depende de
 * ella: se pasa la de un inscripto para que una factura A se calcule igual (la prueba compara con el alta de las dos condiciones). No lee nada de la empresa: solo hace cuentas sobre lo que manda la pantalla.
 */
export type EntradaDeCotizarFactura = Readonly<{
  tipo: string;
  lineas: readonly Readonly<{
    cantidadFacturada: string;
    precioNeto: string;
    alicuota: string | null;
  }>[];
  /** Las percepciones por tipo (PERCEP-1), tal como las manda la pantalla: las lee la misma `leerPercepciones` del alta. */
  percepciones:
    readonly Readonly<{ tipo: string; importe: string; descripcion?: string | null }>[] | null;
  totalSegunFactura: string;
  /** Solo un gasto: se va a repartir entre dos o más partes (con ello cambia qué diferencia se puede guardar). */
  seReparte?: boolean | undefined;
}>;

export type FacturaCotizada = Pick<
  ComprobanteCalculado,
  | "lineas"
  | "importesPorAlicuota"
  | "netoGravado"
  | "noGravado"
  | "exento"
  | "iva"
  | "tributosTotal"
  | "totalCalculado"
  | "totalSegunFactura"
  | "totalCoincide"
> &
  Readonly<{
    /** El estado de la diferencia con el total del papel (COM-02b), de la MISMA `evaluarDiferenciaDelTotal` que decide el tope al guardar: la pantalla lee lo que dice el servidor, no lo calcula. */
    diferenciaDelTotal: DiferenciaDelTotal;
    /** El rechazo que daría el alta por querer repartir una diferencia fuera del tope (DEC-COM-232), de la MISMA `resolverElTopeDeLaDiferencia`: ahí el motivo no sirve. `null` si no aplica. */
    rechazoPorRepartirse: RechazoPorRepartirse | null;
  }>;

type RechazoPorRepartirse = Extract<
  ErrorDeCompras,
  { error: "DIFERENCIA_DEL_TOTAL_NO_SE_REPARTE" }
>;

/** Fuera del tope y repartido no entra, con motivo o sin él. Los demás desenlaces del tope (pide motivo, entra) no son de esta respuesta. */
function rechazoPorRepartirse(
  calculado: Parameters<typeof resolverElTopeDeLaDiferencia>[0],
  seReparte: boolean,
): RechazoPorRepartirse | null {
  const tope = resolverElTopeDeLaDiferencia(calculado, null, seReparte);
  if (tope.ok || typeof tope.error !== "object" || !("error" in tope.error)) return null;
  return tope.error.error === "DIFERENCIA_DEL_TOTAL_NO_SE_REPARTE"
    ? (tope.error as RechazoPorRepartirse)
    : null;
}

export function cotizarFacturaDentro(
  entrada: EntradaDeCotizarFactura,
): Resultado<FacturaCotizada, ErrorDeCompras> {
  const percepciones = leerPercepciones(entrada.percepciones);
  if (percepciones === null) return err("TRIBUTO_INVALIDO");
  const calculado = calcularComprobante({
    tipo: entrada.tipo,
    lineas: entrada.lineas,
    tributos: tributosDeLaPantalla(percepciones),
    totalSegunFactura: entrada.totalSegunFactura,
    condicionDeLaEmpresa: "RESPONSABLE_INSCRIPTO",
  });
  if (!calculado.ok) return calculado;
  const c = calculado.valor;
  return ok({
    lineas: c.lineas,
    importesPorAlicuota: c.importesPorAlicuota,
    netoGravado: c.netoGravado,
    noGravado: c.noGravado,
    exento: c.exento,
    iva: c.iva,
    tributosTotal: c.tributosTotal,
    totalCalculado: c.totalCalculado,
    totalSegunFactura: c.totalSegunFactura,
    totalCoincide: c.totalCoincide,
    diferenciaDelTotal: evaluarDiferenciaDelTotal(c),
    rechazoPorRepartirse: rechazoPorRepartirse(c, entrada.seReparte === true),
  });
}
