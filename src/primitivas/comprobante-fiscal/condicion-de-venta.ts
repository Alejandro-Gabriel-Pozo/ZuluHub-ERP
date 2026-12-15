import { err, ok, type Resultado } from "../resultado/resultado";

/**
 * La condición de venta del comprobante (RG 1415, Anexo II, B.e: «Las condiciones de venta: contado, cuenta corriente, etc.»). La elige quien
 * emite, al emitir, de la lista de Comprobantes en línea (RCEL) de ARCA, que son casillas de selección MÚLTIPLE; no se calcula a partir del
 * cobro (DEC-FIS-045, dueño, 15/12/2026, «B como en Arca»). Fuente de la lista y de su orden: la captura del paso 2 de RCEL
 * (`12-referencias-externas/arca-normas-de-comprobantes/rcel-condiciones-de-venta.md` del repositorio de documentos). Solo es dato del
 * comprobante y de la impresión: WSFE no tiene campo para esto y no cambia el CAE. Vive en las primitivas porque la usan el servidor (fiscal, que la
 * reexporta en `dominio/condicion-de-venta.ts`) y las pantallas de emitir y la hoja impresa, que no pueden importar los módulos: una sola lista.
 *
 * Códigos estables (los textos visibles los da el catálogo, `fiscal.condicion_de_venta.*`), en el orden canónico de RCEL. La base los copia
 * en el CHECK de `comprobante_condicion_de_venta_ck` (0188); `test/integracion/fiscal-condicion-de-venta.test.ts` falla si difieren.
 */
export const CONDICIONES_DE_VENTA = [
  "CONTADO",
  "TARJETA_DEBITO",
  "TARJETA_CREDITO",
  "CUENTA_CORRIENTE",
  "CHEQUE",
  "TRANSFERENCIA_BANCARIA",
  "OTRA",
  "OTROS_MEDIOS_ELECTRONICOS",
] as const;

export type CondicionDeVenta = (typeof CONDICIONES_DE_VENTA)[number];

/** Lo elegido, ya validado: no vacío, sin repetidos y en el orden canónico. Solo lo arma `condicionesDeVentaValidas`. */
export type CondicionesDeVenta = readonly CondicionDeVenta[] & {
  readonly __condiciones: unique symbol;
};

export const esCondicionDeVenta = (valor: string): valor is CondicionDeVenta =>
  (CONDICIONES_DE_VENTA as readonly string[]).includes(valor);

/**
 * Valida lo elegido y lo deja en el orden canónico de la lista (no en el orden en que se tildó): así dos pedidos con lo mismo tildado en
 * otro orden son el mismo pedido para la huella de idempotencia. Vacío, un valor fuera de la lista o uno repetido: `CONDICION_DE_VENTA_INVALIDA`
 * (lista de permitidos: se declara lo que se acepta). Previene: un comprobante sin condición, con un valor que RCEL no tiene o con dos
 * huellas distintas para lo mismo.
 */
export function condicionesDeVentaValidas(
  elegidas: readonly string[],
): Resultado<CondicionesDeVenta, "CONDICION_DE_VENTA_INVALIDA"> {
  if (elegidas.length === 0) return err("CONDICION_DE_VENTA_INVALIDA");
  const vistas = new Set<string>();
  for (const valor of elegidas) {
    if (!esCondicionDeVenta(valor) || vistas.has(valor)) return err("CONDICION_DE_VENTA_INVALIDA");
    vistas.add(valor);
  }
  return ok(
    CONDICIONES_DE_VENTA.filter((c) =>
      vistas.has(c),
    ) as readonly CondicionDeVenta[] as CondicionesDeVenta,
  );
}
