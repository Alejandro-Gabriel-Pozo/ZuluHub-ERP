"use client";

import { useState } from "react";
import type { Respuesta } from "../../../../../src/capacidades/experiencia/respuesta";
import { useEnLinea } from "../../patrones/useEnLinea";
import { useEsperaTrasElAviso } from "../../patrones/useEsperaTrasElAviso";
import type { TextosDeCobrar } from "../cobrar/textos-de-cobrar";
import { ConfirmarVentaACero } from "../venta/ConfirmarVentaACero.cliente";
import type { LineaElegida } from "../venta/HojaDeProducto.cliente";
import {
  agregarALaCuenta,
  esImporteEnCero,
  pedidoDeCotizacion,
  type CotizacionDeLaVenta,
} from "../venta/modelo-de-la-cuenta";
import type { ProductoDeLaVenta } from "../venta/modelo-de-venta-rapida";

export type TextosDeUnPlatoACero = Pick<
  TextosDeCobrar,
  "total" | "confirmar" | "cancelar" | "enviando" | "cerrar" | "noSePuedeEnviar"
>;

/** ¿El catálogo dice que puede salir a $ 0? Solo entonces vale la pena cotizar antes de agregar. */
const puedeSerACero = (p: ProductoDeLaVenta): boolean =>
  (p.precio.tipo === "BASE" && esImporteEnCero(p.precio.importe)) ||
  (p.variante?.opciones.some((o) => esImporteEnCero(o.precio)) ?? false);

/**
 * Cargar a la mesa un plato a $ 0 pide el mismo aviso que la venta rápida, porque el servidor exige la confirmación (DEC-VEN-192). El precio lo dice la cotización del servidor; si no contesta, la línea
 * va sin confirmar y el servidor la rechaza como siempre. Devuelve qué hacer con lo elegido y el aviso a dibujar.
 */
export function useConfirmarPlatoACero(
  cotizar: (pedido: unknown) => Promise<Respuesta<CotizacionDeLaVenta>>,
  textos: TextosDeUnPlatoACero,
  agregar: (linea: LineaElegida) => void,
) {
  const enLinea = useEnLinea();
  const [porConfirmar, setPorConfirmar] = useState<Readonly<{
    linea: LineaElegida;
    nombre: string;
    total: string;
  }> | null>(null);
  // «Confirmar» aparece donde se estaba tocando «Agregar»: la espera del cobro ignora el toque rápido de quien todavía no leyó el aviso.
  const recienAbierto = useEsperaTrasElAviso(porConfirmar);

  const elegir = (producto: ProductoDeLaVenta, linea: LineaElegida) => {
    if (!puedeSerACero(producto)) {
      agregar(linea);
      return;
    }
    void cotizar(pedidoDeCotizacion(agregarALaCuenta([], linea))).then(
      (r) => {
        const cotizada = r.ok ? r.dato.lineas[0] : undefined;
        if (cotizada !== undefined && esImporteEnCero(cotizada.precioUnitario.monto)) {
          setPorConfirmar({ linea, nombre: producto.nombre, total: cotizada.importe.monto });
        } else agregar(linea);
      },
      () => {
        agregar(linea);
      },
    );
  };

  const aviso =
    porConfirmar === null ? null : (
      <ConfirmarVentaACero
        total={porConfirmar.total}
        lineasACero={[{ lineaId: "plato", nombre: porConfirmar.nombre }]}
        textos={textos}
        alConfirmar={() => {
          if (recienAbierto()) return;
          setPorConfirmar(null);
          agregar({ ...porConfirmar.linea, confirmaCero: true });
        }}
        alCancelar={() => {
          setPorConfirmar(null);
        }}
        ocupado={false}
        bloqueado={!enLinea}
        motivo={enLinea ? undefined : textos.noSePuedeEnviar}
      />
    );

  return { elegir, aviso };
}
