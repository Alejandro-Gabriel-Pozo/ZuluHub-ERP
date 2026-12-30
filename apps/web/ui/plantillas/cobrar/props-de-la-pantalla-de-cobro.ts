import type { ReactNode } from "react";
import type { Respuesta } from "../../../../../src/capacidades/experiencia/respuesta";
import type { LineaDeLaVenta } from "../venta/modelo-de-la-cuenta";
import type { PapelDeTicket } from "./PapelDelTicket.cliente";
import type { PropsDeResultadoDelCobro } from "./ResultadoDelCobro.cliente";
import type { CobroPreparado, TicketAnulado, VentaCobrada } from "./modelo-de-cobro";
import type { VentaACuentaDelCobro } from "./modelo-de-vender-a-cuenta";
import type { TextosDeCobrar } from "./textos-de-cobrar";
import type { TextosDeDividirEnElCobro } from "./textos-de-dividir-en-el-cobro";
import type { CobroRecuperado, RegistroDelCobro } from "./useCobroRegistrado.cliente";

/** Lo que recibe la vista de Cobrar (`PantallaDeCobro`). */
export type PropsDePantallaDeCobro = Readonly<{
  /** La cuenta que armó la venta rápida: lo elegido, no lo que cuesta. */
  cuenta: readonly LineaDeLaVenta[];
  /** El total que el servidor cotizó para ESTA cuenta (`cotizarElCarrito`): es el `totalEsperado` del cobro. */
  total: Readonly<{ moneda: string; monto: string }>;
  /** Lo que la página resolvió en el servidor: la caja y las opciones, o por qué no se puede cobrar. */
  preparado: CobroPreparado;
  textos: TextosDeCobrar;
  /** Las acciones de servidor (`acciones-de-cobrar.ts`). Cobrar mueve dinero y stock: la clave de idempotencia la pone la pantalla por intento. */
  cobrar: (pedido: unknown) => Promise<Respuesta<VentaCobrada>>;
  anular: (pedido: unknown) => Promise<Respuesta<TicketAnulado>>;
  /** El papel del ticket cobrado (lectura): «Imprimir ticket» del resultado. */
  imprimir: (pedido: unknown) => Promise<Respuesta<PapelDeTicket>>;
  /** Vuelve a la cuenta (la flecha «‹» de la barra; solo antes de cobrar). */
  alVolver: () => void;
  /** Termina la venta (tras cobrar o anular): la pantalla de venta empieza una cuenta vacía. */
  alNuevaVenta: () => void;
  /** Genera un identificador. Por defecto, un UUID del navegador. Las pruebas pasan uno propio. */
  nuevoId?: () => string;
  esperaEntreVerificacionesMs?: number | undefined;
  /** Una venta ya cerrada sin cobro (a $ 0, confirmada en la venta): la vista abre directo en el resultado. */
  ventaCobrada?: VentaCobrada | undefined;
  /** La persona confirmó en la venta una línea a $ 0: el cobro manda «VENTA_A_CERO» (y solo entonces). */
  confirmoCero?: boolean | undefined;
  /** Anota qué cuenta se manda a cobrar, para recuperarla si la pantalla se recarga (DEC-VEN-165). */
  registro?: RegistroDelCobro | undefined;
  /** La venta que quedó registrada antes de recargar: la vista abre en su resultado. */
  recuperada?: CobroRecuperado | undefined;
  /** La caja que eligió la persona cuando hay dos: al cambiarla se saca el rechazo del intento anterior. */
  eleccion?: string | undefined;
  /**
   * Cobrar una cuenta que YA existe (SAL-D, la mesa del salón; DEC-1039: la hoja de Cobrar se reutiliza, no se duplica): el id de la cuenta lo fija la página y el pedido no lleva líneas (las lee el servidor de la
   * cuenta). Tras cobrar se ofrece «Anular» como en el mostrador (SAL-C2; la mesa no se reabre) y el botón del resultado vuelve al salón en vez de empezar una venta nueva.
   */
  cuentaExistente?: Readonly<{ cuentaId: string }> | undefined;
  /** Solo al cobrar una cuenta de una mesa dividida (SAL-E2): el rótulo del botón del resultado y, si es la última cuenta, el aviso «Mesa cobrada». */
  deLaDivision?: PropsDeResultadoDelCobro["deLaDivision"];
  /** Solo al cobrar una cuenta de una mesa (SAL-E3): los textos de «Dividir la cuenta» por porcentaje; sin ellos, no se ofrece. Dividir es UN ticket con varios cobros: la hoja solo carga las filas de cobro. */
  dividirPorPorcentaje?: TextosDeDividirEnElCobro | undefined;
  /**
   * «Vender a cuenta corriente» (CC-5 B1b): los clientes que se pueden elegir y las acciones de servidor; ausente si la persona no puede cargar a cuenta o no hay clientes (el cobro no ofrece la hoja). La venta queda
   * cargada a la cuenta del cliente sin pasar por la caja: el resultado es un ticket sin cobros.
   */
  aCuenta?: VentaACuentaDelCobro | undefined;
  /** Por qué no se puede cobrar y qué hacer, para quien entra acá sin pasar por la venta (la mesa): va bajo el total. */
  aviso?: ReactNode;
  /** Vale `true` durante los primeros instantes tras abrir la vista (lo maneja la pantalla de venta): un toque en «Cobrar» entonces se ignora. */
  esperaAlAbrir?: Readonly<{ current: boolean }>;
}>;

/** Lo que la venta rápida recibe para cobrar. */
export type CobroDeLaVentaRapida = Readonly<{
  preparado: CobroPreparado;
  /** Vuelve a preguntar por la caja y el día sin releer la página (con el día o la caja en cierre se arma la cuenta y no se cobra, DEC-VEN-190). */
  releer?: (() => Promise<Respuesta<CobroPreparado>>) | undefined;
  textos: TextosDeCobrar;
  cobrar: (pedido: unknown) => Promise<Respuesta<VentaCobrada>>;
  anular: (pedido: unknown) => Promise<Respuesta<TicketAnulado>>;
  imprimir: (pedido: unknown) => Promise<Respuesta<PapelDeTicket>>;
  /** Adónde lleva «Abrir caja» cuando no hay caja abierta (`RUTA_DE_LA_CAJA`); `null` si la persona no puede abrirla: entonces el aviso va sin botón (DEC-0502). */
  rutaParaAbrirLaCaja: string | null;
  /** «Vender a cuenta corriente» (CC-5 B1b): ausente si la persona no puede cargar a cuenta o no hay clientes con cuenta. */
  aCuenta?: VentaACuentaDelCobro | undefined;
  registro?: RegistroDelCobro | undefined;
}>;
