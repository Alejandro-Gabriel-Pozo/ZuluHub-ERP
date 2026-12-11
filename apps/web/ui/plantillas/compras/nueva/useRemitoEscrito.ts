import { useState } from "react";
import { REMITO_VACIO, type RemitoEscrito } from "./modelo-de-nueva-compra";
import { alEscribirElRemito, remitoAMedias } from "./modelo-del-remito";

/**
 * El remito que se escribe en «Nueva compra» y en «Recibir»: nace en blanco («sin remito») y la fecha propone hoy al empezar a escribirlo (ver `alEscribirElRemito`). `escribir` es para el punto de venta y el
 * número (puede proponer o quitar la fecha propuesta); `escribirLaFecha` es la fecha escrita por la persona, que desde ahí no se toca. `aMedias` dice si el remito quedó a medio llenar (ver `remitoAMedias`).
 */
export function useRemitoEscrito(hoy: string) {
  const [remito, setRemito] = useState<RemitoEscrito>(REMITO_VACIO);
  const [fechaSugerida, setFechaSugerida] = useState(false);
  const escribir = (nuevo: RemitoEscrito) => {
    const siguiente = alEscribirElRemito(nuevo, fechaSugerida, hoy);
    setRemito(siguiente.remito);
    setFechaSugerida(siguiente.fechaSugerida);
  };
  const escribirLaFecha = (fecha: string) => {
    setRemito({ ...remito, fecha });
    setFechaSugerida(false);
  };
  return { remito, escribir, escribirLaFecha, aMedias: remitoAMedias(remito) };
}
