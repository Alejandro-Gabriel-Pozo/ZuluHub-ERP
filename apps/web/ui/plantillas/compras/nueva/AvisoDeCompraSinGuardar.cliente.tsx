"use client";

import {
  AvisoDeCambiosSinGuardar,
  hayCambios,
} from "../../../patrones/AvisoDeCambiosSinGuardar.cliente";
import { FACTURA_VACIA, loEscritoEnLaFactura, type FacturaEscrita } from "./modelo-de-factura";
import { REMITO_VACIO, type RemitoEscrito, type RenglonEscrito } from "./modelo-de-nueva-compra";
import type { PropsDePantallaDeNuevaCompra } from "./props-de-nueva-compra";

/**
 * El aviso de datos sin guardar de «Nueva compra» y «Recibir»: compara lo escrito contra lo que había al abrir (con orden, lo precargado es lo inicial).
 * Con la compra hecha se apaga: la pantalla sale sola a la ficha.
 */
export function AvisoDeCompraSinGuardar({
  hecho,
  escrito,
  contraOrden,
}: {
  readonly hecho: boolean;
  readonly escrito: {
    readonly proveedor: { readonly id: string } | null;
    readonly renglones: readonly RenglonEscrito[];
    readonly remito: RemitoEscrito;
    readonly depositoId: string;
    readonly factura: FacturaEscrita;
  };
  readonly contraOrden: PropsDePantallaDeNuevaCompra["contraOrden"];
}) {
  const sinGuardar =
    !hecho &&
    hayCambios<Record<string, unknown>>(
      {
        ...escrito,
        proveedor: escrito.proveedor?.id ?? "",
        factura: loEscritoEnLaFactura(escrito.factura),
      },
      {
        proveedor: contraOrden?.proveedor.id ?? "",
        renglones: contraOrden?.renglones ?? [],
        remito: REMITO_VACIO,
        depositoId: "",
        factura: loEscritoEnLaFactura(FACTURA_VACIA),
      },
    );
  return <AvisoDeCambiosSinGuardar hayCambios={sinGuardar} />;
}
