import {
  texto,
  type DiccionarioResuelto,
} from "../../../../../src/capacidades/vocabulario/vocabulario";
import {
  importeAJson,
  importeDesdeJson,
  sumar,
} from "../../../../../src/primitivas/dinero/importe";
import { formatearImporte } from "../../patrones/formato-fiscal";
import {
  lineasParaDividir,
  type CuentaHijaArmada,
  type LineaParaDividir,
} from "./modelo-de-dividir";
import {
  armarLosPlatos,
  type GrupoArmado,
  type LineaDeLaFichaDeLaPantalla,
} from "./modelo-de-platos";
import { conNumero } from "./textos-de-dividir";

export { type LineaDeLaFichaDeLaPantalla, type PlatoArmado } from "./modelo-de-platos";

/**
 * El modelo de vista de la ficha de la mesa (SAL-B; maqueta `salon.html`, orden de salida `salida.html`, aprobadas el 09/11/2026): de lo que entrega el servidor (`cargarLaFichaDeLaMesa`), lo que se ve y NADA más.
 * Puro: sin React ni servidor. Los textos salen del catálogo (`salon.texto.*`, `comandas.texto.*`, `ventas.venta.*`); no se arma ningún texto nuevo, solo se eligen los aprobados.
 * Reglas (cada una con su prueba en `test/web/salon-mesa-modelo.test.ts`):
 *  - **Tres modos y solo uno ofrece acciones**: mesa libre («Tomar pedido»), mesa con UNA cuenta (agregar, quitar, orden de salida, liberar, cambiar de mesa) y mesa de solo lectura (unida o dividida). En una dividida, a cada cuenta sin cobrar se le agregan productos y se opera lo agregado (DEC-SAL-016); la división no se rehace. Cualquier otra forma (varias cuentas sin ser hijas, estado desconocido) también es de solo lectura: ante la duda no se ofrece nada.
 *  - **Los platos se agrupan por su estado de comanda**: «Para enviar», «Esperan para después» y «Enviadas», en ese orden y solo los grupos que tienen platos. Solo un plato todavía no enviado se puede quitar
 *    o cambiar de «Sale ahora» a «Sale después»; uno enviado no ofrece ni lo uno ni lo otro (para eso, anular el ítem enviado: SAL-C).
 *  - **«Liberar mesa» solo con la cuenta sin ningún plato**; con platos no se ofrece (el servidor también lo rechaza).
 *  - **El dinero llega como texto decimal con su moneda** y se muestra con `formatearImporte`; la cantidad, con `formatearCantidad`. Nunca pasa por `number`. Una moneda distinta de ARS no se muestra como pesos. **Nada de precios calculados acá**: el importe de cada plato y el total son los que da el servidor.
 */

type Importe = Readonly<{ moneda: string; monto: string }>;

type CuentaDeLaFichaDeLaPantalla = Readonly<{
  cuentaId: string;
  parte: number | null;
  cobrada: boolean;
  total: Importe;
  lineas: readonly LineaDeLaFichaDeLaPantalla[];
}>;

/** La ficha de la mesa como la entrega la composición (la UI no importa los módulos). */
export type FichaDeLaMesaDeLaPantalla = Readonly<{
  mesaId: string;
  numero: number;
  estado: string;
  unidaAMesa: number | null;
  cuentaDeLaDivision: string | null;
  cuentas: readonly CuentaDeLaFichaDeLaPantalla[];
}>;

const MONEDA = "ARS";

const importeDe = (i: Importe | undefined): string | null =>
  i === undefined || i.moneda !== MONEDA ? null : formatearImporte(i.monto);

/** Los textos de la ficha de la mesa ya resueltos: viajan al navegador como datos (una función no cruza esa frontera). */
export type TextosDeLaMesa = Readonly<{
  mesaLibre: string;
  tomarPedido: string;
  sinPedido: string;
  liberar: string;
  cambiarDeMesa: string;
  unirConOtraMesa: string;
  confirmarUnion: string;
  cuantoQueda: string;
  noSeDeshace: string;
  noSePuedenUnir: string;
  pasarALaMesa: string;
  noHayMesasLibres: string;
  agregar: string;
  total: string;
  cuandoSale: string;
  saleAhora: string;
  saleDespues: string;
  quitar: string;
  cancelar: string;
  cerrar: string;
  enviarACocina: string;
  cobrar: string;
  enviarAntesDeCobrar: string;
  pedirAntesDeCobrar: string;
  cerrarSinConsumo: string;
  cerrarSinConsumoAviso: string;
  cerrarSinCobrar: string;
  parteQuedaSinCobrar: string;
  quePaso: string;
  volvio: string;
  sePerdio: string;
  enviadoACocina: string;
  pedirQueSalga: string;
  pedirQueSalgaTodo: string;
  anular: string;
  motivo: string;
  cantidad: string;
  reimprimir: string;
  imprimirCuenta: string;
  todaLaMesa: string;
  cuentaCambio: string;
  sinImpresoraDeCuenta: string;
  seImprimeUnaCopia: string;
  configurarImpresoras: string;
  itemAnulado: string;
  notaParaLaCocina: string;
}>;

export function textosDeLaMesa(d: DiccionarioResuelto = {}): TextosDeLaMesa {
  return {
    mesaLibre: texto(d, "salon.texto.mesa_mesa_libre"),
    tomarPedido: texto(d, "salon.texto.mesa_tomar_pedido"),
    sinPedido: texto(d, "salon.texto.mesa_la_mesa_no_tiene_pedido"),
    liberar: texto(d, "salon.texto.mesa_liberar_mesa"),
    cambiarDeMesa: texto(d, "salon.texto.mesa_cambiar_de_mesa"),
    unirConOtraMesa: texto(d, "salon.texto.unir_unir_con_otra_mesa"),
    confirmarUnion: texto(d, "salon.texto.unir_unir_ahora"),
    cuantoQueda: texto(d, "salon.texto.unir_cuanto_queda"),
    noSeDeshace: texto(d, "salon.texto.unir_esto_no_se_deshace_para_separar_se_divide_la_cuent"),
    noSePuedenUnir: texto(d, "salon.texto.unir_no_se_pueden_unir"),
    pasarALaMesa: texto(d, "salon.texto.mesa_pasar_a_la_mesa"),
    noHayMesasLibres: texto(d, "salon.texto.mesa_no_hay_mesas_libres"),
    agregar: texto(d, "ventas.venta.agregar"),
    total: texto(d, "ventas.venta.total"),
    cuandoSale: texto(d, "comandas.texto.salida_cuando_sale"),
    saleAhora: texto(d, "comandas.texto.salida_sale_ahora"),
    saleDespues: texto(d, "comandas.texto.salida_sale_despues"),
    quitar: texto(d, "comandas.texto.salida_quitar"),
    cancelar: texto(d, "ventas.venta.cancelar"),
    cerrar: texto(d, "vidriera.producto.cerrar"),
    enviarACocina: texto(d, "comandas.texto.envio_enviar_a_cocina"),
    cobrar: texto(d, "ventas.cobro.cobrar"),
    enviarAntesDeCobrar: texto(d, "salon.texto.mesa_enviar_antes_de_cobrar"),
    pedirAntesDeCobrar: texto(d, "salon.texto.mesa_pedir_antes_de_cobrar"),
    cerrarSinConsumo: texto(d, "salon.texto.mesa_cerrar_sin_consumo"),
    cerrarSinConsumoAviso: texto(d, "salon.texto.mesa_cerrar_sin_consumo_aviso"),
    cerrarSinCobrar: texto(d, "salon.texto.mesa_cerrar_sin_cobrar"),
    parteQuedaSinCobrar: texto(d, "salon.texto.mesa_parte_queda_sin_cobrar"),
    enviadoACocina: texto(d, "comandas.texto.envio_enviado_a_cocina"),
    pedirQueSalga: texto(d, "comandas.texto.salida_pedir_que_salga"),
    pedirQueSalgaTodo: texto(d, "comandas.texto.salida_pedir_que_salga_todo"),
    anular: texto(d, "comandas.texto.anulacion_anular"),
    motivo: texto(d, "comandas.texto.anulacion_motivo"),
    quePaso: texto(d, "comandas.texto.anulacion_que_paso"),
    volvio: texto(d, "comandas.texto.anulacion_volvio"),
    sePerdio: texto(d, "comandas.texto.anulacion_se_perdio"),
    cantidad: texto(d, "ventas.venta.cantidad"),
    reimprimir: texto(d, "comandas.texto.envio_reimprimir"),
    imprimirCuenta: texto(d, "salon.texto.cuenta_imprimir_cuenta"),
    todaLaMesa: texto(d, "salon.texto.cuenta_toda_la_mesa"),
    cuentaCambio: texto(d, "salon.texto.cuenta_cambio_desde_la_impresion"),
    sinImpresoraDeCuenta: texto(d, "comandas.texto.imprimir_no_hay_impresoras"),
    seImprimeUnaCopia: texto(
      d,
      "comandas.texto.imprimir_se_imprime_una_copia_con_la_hora_del_envio_origina",
    ),
    configurarImpresoras: texto(d, "comandas.texto.imprimir_configurar_impresoras"),
    itemAnulado: texto(d, "comandas.texto.envio_item_anulado"),
    notaParaLaCocina: texto(d, "comandas.texto.nota_nota_para_la_cocina"),
  };
}

export type MesaArmada = Readonly<{
  /** «Mesa 7». */
  titulo: string;
  modo: "LIBRE" | "CON_CUENTA" | "SOLO_LECTURA";
  /** «Unida a la mesa 5»; `null` si no está unida. */
  unida: string | null;
  /** Las cuentas de una mesa dividida, por número; vacío si no. */
  cuentasHijas: readonly CuentaHijaArmada[];
  /** Las líneas a repartir en «Dividir la cuenta»; vacío si la mesa no se puede dividir (con platos sin enviar, sin platos o sin total en pesos). */
  paraDividir: readonly LineaParaDividir[];
  cuentaId: string | null;
  /** La cuenta de «Toda la mesa» cuando está dividida; `null` si no. */
  cuentaDeLaDivision: string | null;
  /** «$ 1.234,56»; `null` si no hay cuenta (o su moneda no es ARS). */
  total: string | null;
  /** El total tal como lo guarda la cuenta (texto decimal con su moneda): es el `totalEsperado` de «Cobrar»; `null` si no hay cuenta o su moneda no es ARS. */
  totalACobrar: Importe | null;
  grupos: readonly GrupoArmado[];
  /** Los envíos de la cuenta, por número y sin repetir («Envío 1»): de cada uno se puede pedir una copia. */
  envios: readonly Readonly<{ envioId: string; titulo: string }>[];
  /** Hay platos «Para enviar» (se ofrece «Enviar a cocina»). */
  hayParaEnviar: boolean;
  /** Los platos que esperan (para «Pedir que salga todo»). */
  hayEnEspera: boolean;
  /** Una cuenta sin ningún plato: se muestra «La mesa no tiene pedido» y se ofrece «Liberar mesa». */
  sinPlatos: boolean;
}>;

/** Arma la ficha de la mesa. Una mesa libre, de una sola cuenta o de solo lectura (unida, dividida o de una forma que esta pantalla no conoce). */
export function armarLaMesa(d: DiccionarioResuelto, ficha: FichaDeLaMesaDeLaPantalla): MesaArmada {
  const titulo = texto(d, "salon.texto.admin_mesa_numero", { numero: String(ficha.numero) });
  const base = {
    titulo,
    unida: null,
    cuentasHijas: [],
    paraDividir: [],
    cuentaId: null,
    cuentaDeLaDivision: null,
    total: null,
    totalACobrar: null,
    grupos: [],
    envios: [],
    hayParaEnviar: false,
    hayEnEspera: false,
    sinPlatos: false,
  } as const;
  if (ficha.estado === "UNIDA") {
    return {
      ...base,
      modo: "SOLO_LECTURA",
      unida:
        ficha.unidaAMesa === null
          ? texto(d, "salon.texto.unir_unida_a_la_mesa")
          : `${texto(d, "salon.texto.unir_unida_a_la_mesa")} ${String(ficha.unidaAMesa)}`,
    };
  }
  if (ficha.estado === "LIBRE" && ficha.cuentas.length === 0) return { ...base, modo: "LIBRE" };
  const [unica] = ficha.cuentas;
  const conUnaCuenta =
    (ficha.estado === "EN_PEDIDO" || ficha.estado === "OCUPADA") &&
    ficha.cuentas.length === 1 &&
    unica !== undefined &&
    unica.parte === null;
  if (!conUnaCuenta) {
    return {
      ...base,
      modo: "SOLO_LECTURA",
      cuentaDeLaDivision: ficha.cuentaDeLaDivision,
      cuentasHijas: ficha.cuentas
        .flatMap((c) => (c.parte === null ? [] : [{ c, parte: c.parte }]))
        .sort((a, b) => a.parte - b.parte)
        .map(({ c, parte }) => ({
          cuentaId: c.cuentaId,
          titulo: conNumero(texto(d, "salon.texto.dividir_cuenta_n"), parte),
          importe: importeDe(c.total),
          totalACobrar: c.total.moneda === MONEDA ? c.total : null,
          cobrada: c.cobrada,
          ...armarLosPlatos(d, c.lineas),
          cobrable:
            !c.cobrada &&
            c.total.moneda === MONEDA &&
            c.lineas.length > 0 &&
            c.lineas.every((l) => l.comanda === "ENVIADA"),
        })),
    };
  }
  const { platos, envios, ...cocina } = armarLosPlatos(d, unica.lineas);
  return {
    ...base,
    modo: "CON_CUENTA",
    cuentaId: unica.cuentaId,
    total: importeDe(unica.total),
    totalACobrar:
      unica.total.moneda === MONEDA
        ? { moneda: unica.total.moneda, monto: unica.total.monto }
        : null,
    paraDividir:
      platos.length > 0 &&
      unica.total.moneda === MONEDA &&
      unica.lineas.every((l) => l.comanda === "ENVIADA")
        ? lineasParaDividir(unica.lineas)
        : [],
    ...cocina,
    envios,
  };
}

/** Una mesa libre para «Cambiar de mesa»: de las que devuelve el mapa con el filtro «Libres», por número. */
export type MesaLibre = Readonly<{ id: string; titulo: string }>;

export function mesasLibresParaElCambio(
  d: DiccionarioResuelto,
  mesas: readonly Readonly<{ mesaId: string; numero: number; estado: string }>[],
  mesaActual: string,
): readonly MesaLibre[] {
  return mesas
    .filter((m) => m.estado === "LIBRE" && m.mesaId !== mesaActual)
    .map((m) => ({
      id: m.mesaId,
      titulo: texto(d, "salon.texto.admin_mesa_numero", { numero: String(m.numero) }),
      numero: m.numero,
    }))
    .sort((a, b) => a.numero - b.numero)
    .map(({ id, titulo }) => ({ id, titulo }));
}

/** Una mesa con cuenta a la que se puede unir la actual: su cuenta (el destino) y su total, para «Cuánto queda». */
export type MesaParaUnir = Readonly<{
  mesaId: string;
  cuentaId: string;
  titulo: string;
  total: Importe;
}>;

/**
 * Las mesas a las que se puede unir la actual: del mapa, las que tienen una cuenta abierta con total en pesos, sin la actual, por número. Las unidas, divididas o libres no se ofrecen (el servidor igual rechaza cada caso).
 * Ayuda de pantalla: la regla es del servidor.
 */
export function mesasParaUnir(
  d: DiccionarioResuelto,
  mesas: readonly Readonly<{
    mesaId: string;
    numero: number;
    estado: string;
    cuentaId?: string | undefined;
    total?: Importe | undefined;
  }>[],
  mesaActual: string,
): readonly MesaParaUnir[] {
  return mesas
    .filter(
      (m) =>
        (m.estado === "EN_PEDIDO" || m.estado === "OCUPADA") &&
        m.mesaId !== mesaActual &&
        m.cuentaId !== undefined &&
        m.total?.moneda === MONEDA,
    )
    .sort((a, b) => a.numero - b.numero)
    .map((m) => ({
      mesaId: m.mesaId,
      cuentaId: m.cuentaId as string,
      titulo: texto(d, "salon.texto.admin_mesa_numero", { numero: String(m.numero) }),
      total: m.total as Importe,
    }));
}

/** «Cuánto queda»: la suma EXACTA de las dos cuentas («$ 1.234,56»), sin pasar por `number`; `null` si no se pueden sumar (otra moneda o un monto mal formado). */
export function cuantoQuedaAlUnir(actual: Importe, destino: Importe): string | null {
  try {
    const suma = sumar(importeDesdeJson(actual), importeDesdeJson(destino));
    return formatearImporte(importeAJson(suma).monto);
  } catch {
    return null;
  }
}
