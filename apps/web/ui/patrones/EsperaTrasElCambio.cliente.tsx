"use client";

import { useState, type ReactNode } from "react";
import { useEsperaTrasElAviso } from "./useEsperaTrasElAviso";

/**
 * Para un botón que, hecho el cambio, deja en el mismo lugar el botón contrario: justo después de que cambia `pide` los toques no cuentan (decisión 171). Previene: que un toque de más deshaga lo
 * recién hecho. Chequeo: `EstadoDeLaFichaDeProducto.test.tsx` y `ClaseDeLaFichaDeProducto.test.tsx`.
 */
export function EsperaTrasElCambio({
  pide,
  children,
}: Readonly<{ pide: string; children: ReactNode }>) {
  const [visto, setVisto] = useState<{ pide: string; cambio: object | null }>({
    pide,
    cambio: null,
  });
  if (visto.pide !== pide) setVisto({ pide, cambio: { pide } });
  const recienCambiado = useEsperaTrasElAviso(visto.cambio);
  return (
    <div
      onClickCapture={(evento) => {
        if (!recienCambiado()) return;
        evento.preventDefault();
        evento.stopPropagation();
      }}
    >
      {children}
    </div>
  );
}
