import type { TextosDeUnPlatoACero } from "./useConfirmarPlatoACero.cliente";
import type { Respuesta } from "../../../../../src/capacidades/experiencia/respuesta";
import type { armarLosTextosDeImprimir } from "../../patrones/papel/textos-de-imprimir";
import type { CotizacionDeLaVenta } from "../venta/modelo-de-la-cuenta";
import type {
  ProductoDeLaVenta,
  SeccionDeLaVenta,
  TextosDeLaVenta,
} from "../venta/modelo-de-venta-rapida";
import type { TextosDeDividir } from "./textos-de-dividir";
import type { MesaArmada, MesaParaUnir, MesaLibre, TextosDeLaMesa } from "./modelo-de-la-mesa";
import type { AccionesDelServidorDeLaMesa } from "./acciones-de-la-mesa";
import type { PromocionesDeLaMesa } from "./useAgregarPromocion.cliente";
import type { CapacidadDeLaMesa } from "./modelo-de-la-capacidad";

/** Lo que recibe la ficha de la mesa, en su propio archivo para que la pantalla no pase del tope de líneas. */
export type PropsDePantallaDeLaMesa = Readonly<{
  mesaId: string;
  mesa: MesaArmada;
  textos: TextosDeLaMesa;
  textosDeDividir: TextosDeDividir;
  acciones: AccionesDelServidorDeLaMesa;
  /** El id de la cuenta de UN intento de «Tomar pedido»: lo fija la página al abrirse (recargar es otro intento). */
  cuentaNuevaId: string;
  /** Las mesas libres a las que se puede pasar la cuenta; `null` si la persona no puede cambiar de mesa (el botón no se ofrece). */
  mesasLibres: readonly MesaLibre[] | null;
  /** Los textos de imprimir ya resueltos (los aprobados de `comandas.texto.imprimir_*`). */
  textosDeImprimir: ReturnType<typeof armarLosTextosDeImprimir>;
  /** Lo que la persona puede hacer con la cocina (solo ayudas: el servidor decide). `enviar` abre enviar, pedir que salga y anular; `reimprimir`, las copias; `imprimir`, el botón de imprimir. */
  puede: Readonly<{
    enviar: boolean;
    imprimir: boolean;
    reimprimir: boolean;
    cobrar: boolean;
    unir: boolean;
    dividir: boolean;
    cerrarSinConsumo: boolean;
  }>;
  /** Las mesas a las que se puede unir esta (`mesasParaUnir`); `null` si no se pudieron leer: no se ofrece unir. */
  mesasParaUnir: readonly MesaParaUnir[] | null;
  /** El largo máximo del motivo al quitar o anular un plato: lo dice la primitiva del dato, la pantalla lo recibe. */
  largoMaximoDelMotivo: number;
  /** Adónde lleva «Configurar impresoras»; `null` si la persona no puede ir (el enlace no se ofrece). */
  rutaDeImpresoras: string | null;
  /** Los comensales y las sillas (capacidad operativa): al abrir, al corregir y al unir. */
  capacidad: CapacidadDeLaMesa;
  /** Lo que se ofrece para agregar; `null` si no se pudo leer (entonces no se ofrece agregar). */
  catalogo: Readonly<{
    secciones: readonly SeccionDeLaVenta[];
    productos: readonly ProductoDeLaVenta[];
    textos: TextosDeLaVenta;
    cotizar: (pedido: unknown) => Promise<Respuesta<CotizacionDeLaVenta>>;
    textosDeCero: TextosDeUnPlatoACero;
    promociones?: PromocionesDeLaMesa;
  }> | null;
}>;
