"use client";

import { useState } from "react";
import { Superposicion } from "../../patrones/Superposicion";
import { HojaDePromocion } from "./HojaDePromocion.cliente";
import { SeccionDePromociones } from "./SeccionDePromociones.cliente";
import type { TextosDeLaVenta } from "./modelo-de-venta-rapida";
import {
  promocionesVisibles,
  type PromocionElegida,
  type PromocionParaLaVenta,
} from "./modelo-de-venta-de-promocion";
import type { TextosDeVentaDePromocion } from "./textos-de-venta-de-promocion";

export type PropsDePromocionesDelMostrador = Readonly<{
  promociones: readonly PromocionParaLaVenta[];
  textosDePromocion: TextosDeVentaDePromocion;
  textos: TextosDeLaVenta;
  busqueda: string;
  /** Sin jornada abierta no se arma la cuenta (igual que las tarjetas de los productos). */
  ocupado: boolean;
  alAgregar: (elegida: PromocionElegida, promocion: PromocionParaLaVenta) => void;
}>;

/**
 * La sección «Promociones» y su hoja en el mostrador (E8-T10, PR-E2b): las MISMAS piezas del salón (`SeccionDePromociones`, `HojaDePromocion`), sin textos ni reglas propias. «Agregar» suma una línea
 * a la cuenta local; nada viaja al servidor hasta cobrar, así que no hay reintento que la duplique.
 */
export function PromocionesDelMostrador({
  promociones,
  textosDePromocion,
  textos,
  busqueda,
  ocupado,
  alAgregar,
}: PropsDePromocionesDelMostrador) {
  const [abierta, setAbierta] = useState<PromocionParaLaVenta | null>(null);
  return (
    <>
      <SeccionDePromociones
        promociones={promocionesVisibles(promociones, busqueda)}
        titulo={textosDePromocion.promociones}
        ocupado={ocupado}
        alAbrir={setAbierta}
      />
      <Superposicion
        abierta={abierta !== null}
        titulo={abierta?.nombre ?? ""}
        proposito="elegir"
        alCerrar={() => {
          setAbierta(null);
        }}
        cerrable
        etiquetaDeCerrar={textos.cerrar}
      >
        {abierta === null ? null : (
          <HojaDePromocion
            key={abierta.id}
            promocion={abierta}
            textos={textos}
            textosDePromocion={textosDePromocion}
            alAgregar={(elegida) => {
              alAgregar(elegida, abierta);
              setAbierta(null);
            }}
            alCancelar={() => {
              setAbierta(null);
            }}
          />
        )}
      </Superposicion>
    </>
  );
}
