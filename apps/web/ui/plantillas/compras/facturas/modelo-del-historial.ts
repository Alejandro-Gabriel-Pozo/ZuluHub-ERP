import { fechaYHoraParaMostrar } from "../../../../../../src/primitivas/tiempo/instante-para-mostrar";
import type { TextosDelHistorial } from "./textos-del-historial";

/**
 * El historial de una factura ya armado para dibujar (puro, sin reloj ni azar): una fila por hecho, del más nuevo al más viejo (así lo entrega el servidor), con «{hecho}» y debajo «{persona} · {fecha y hora}» o solo la fecha y hora si el hecho no trae persona
 * para esta vista. Los intentos de correo NO se muestran (sin estados de correo hasta que se encienda «enviar», Padre 17/12/2026). Lista de lo PERMITIDO: un tipo que no figura acá no se dibuja (nace cerrado).
 */
/** El historial tal como lo entrega el servidor (la misma forma que `RastroParaLaPantalla` de `src/composicion/rastro-de-factura-web.ts`: la comprueba el compilador en `servidor/facturas.ts`). */
export type RastroParaLaPantalla = Readonly<{
  hechos: readonly Readonly<{
    tipo:
      | "FACTURA_CARGADA"
      | "FACTURA_ANULADA"
      | "CORRECCION"
      | "PEDIDO_DE_PAGO"
      | "PEDIDO_ANULADO"
      | "CORREO_DEL_PEDIDO"
      | "PAGO_DECLARADO"
      | "PAGO_ANULADO"
      | "CONCILIACION"
      | "CONCILIACION_ANULADA";
    /** ISO 8601 (UTC). */
    cuando: string;
    /** El correo de quien lo hizo; `null` si no se puede mostrar. Nunca un identificador. */
    persona: string | null;
    numeroDelPedido: number | null;
    pedidoParaAnular: string | null;
    fechaDePago: string | null;
  }>[];
}>;

export type FilaDelHistorial = Readonly<{
  clave: string;
  hecho: string;
  detalle: string;
  /** El pedido de esta fila que se puede anular (su correo no salió). */
  pedidoParaAnular: string | null;
}>;

type Rotulo = Readonly<{ palabra: "pedido" | "pago" | "conciliaciones"; anulado: boolean }>;

const ROTULOS: Readonly<
  Partial<
    Record<
      RastroParaLaPantalla["hechos"][number]["tipo"],
      Rotulo | "correccion" | "factura" | "cargada"
    >
  >
> = {
  PEDIDO_DE_PAGO: { palabra: "pedido", anulado: false },
  PEDIDO_ANULADO: { palabra: "pedido", anulado: true },
  PAGO_DECLARADO: { palabra: "pago", anulado: false },
  PAGO_ANULADO: { palabra: "pago", anulado: true },
  CONCILIACION: { palabra: "conciliaciones", anulado: false },
  CONCILIACION_ANULADA: { palabra: "conciliaciones", anulado: true },
  CORRECCION: "correccion",
  FACTURA_ANULADA: "factura",
  FACTURA_CARGADA: "cargada",
};

export function armarElHistorial(
  rastro: RastroParaLaPantalla,
  textos: TextosDelHistorial,
): readonly FilaDelHistorial[] {
  return rastro.hechos.flatMap((h, i) => {
    const rotulo = ROTULOS[h.tipo];
    if (rotulo === undefined) return [];
    const hecho =
      rotulo === "cargada"
        ? textos.cargadaPor
        : rotulo === "correccion"
          ? textos.correccion
          : rotulo === "factura"
            ? textos.facturaAnulada
            : rotulo.anulado
              ? `${textos[rotulo.palabra]} · ${textos.anulado}`
              : textos[rotulo.palabra];
    const cuando = fechaYHoraParaMostrar(h.cuando);
    return [
      {
        clave: `${i}-${h.tipo}-${h.cuando}`,
        hecho,
        detalle: h.persona === null ? cuando : textos.quienYCuando(h.persona, cuando),
        pedidoParaAnular: h.pedidoParaAnular,
      },
    ];
  });
}
