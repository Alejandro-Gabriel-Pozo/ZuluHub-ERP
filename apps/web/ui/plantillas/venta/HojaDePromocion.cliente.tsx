"use client";

import { useMemo, useRef, useState, type FormEvent } from "react";
import { Boton } from "../../componentes/Boton.cliente";
import { GrupoDeOpciones } from "../../componentes/GrupoDeOpciones";
import { formatearImporte } from "../../patrones/formato-fiscal";
import estilos from "./VentaRapida.module.css";
import type { TextosDeLaVenta } from "./modelo-de-venta-rapida";
import {
  claveDeLaUnidad,
  elegirMedida,
  elegirOpciones,
  elegirPlato,
  platoElegido,
  promocionElegida,
  SIN_ELEGIR,
  type EstadoDeLaHoja,
  type PlatoDeLaPromocion,
  type PromocionElegida,
  type PromocionParaLaVenta,
} from "./modelo-de-venta-de-promocion";
import type { TextosDeVentaDePromocion } from "./textos-de-venta-de-promocion";

export type PropsDeHojaDePromocion = Readonly<{
  promocion: PromocionParaLaVenta;
  textos: TextosDeLaVenta;
  textosDePromocion: TextosDeVentaDePromocion;
  alAgregar: (elegida: PromocionElegida) => void;
  alCancelar: () => void;
}>;

/**
 * La hoja de una promoción (E8-T10, PR-E1b): la MISMA para el salón y el mostrador (una sola puerta). Cada lugar fijo se ve como «Incluido»; cada unidad de un lugar a elegir pide un plato (y su medida,
 * si ofrece varias) entre los que el servidor dice que se pueden vender hoy; las opciones que la promoción dejó sin decidir se piden por plato. «Agregar» queda apagado hasta que todo lo obligatorio
 * esté decidido (el propio control lo comunica, sin un aviso aparte). El precio es el del combo, tal cual lo trae el servidor; la hoja no calcula nada. Un segundo toque sobre «Agregar» no repite.
 */
export function HojaDePromocion({
  promocion,
  textos,
  textosDePromocion,
  alAgregar,
  alCancelar,
}: PropsDeHojaDePromocion) {
  const [estado, setEstado] = useState<EstadoDeLaHoja>({});
  const enviada = useRef(false);
  const elegida = useMemo(() => promocionElegida(promocion, estado), [promocion, estado]);

  const alEnviar = (evento: FormEvent) => {
    evento.preventDefault();
    if (elegida === null || enviada.current) return;
    enviada.current = true;
    alAgregar(elegida);
  };

  const gruposDelPlato = (plato: PlatoDeLaPromocion, clave: string) =>
    plato.grupos.map((g) => (
      <GrupoDeOpciones
        key={`${clave}-${g.id}`}
        dato="eleccion-de-opcion-de-venta"
        nombre={g.nombre}
        aclaracion={g.obligatorio ? textos.obligatorio : textos.opcional}
        varias={g.admiteVarias}
        valor={estado[clave]?.opciones[g.id] ?? []}
        alCambiar={(valor) => {
          setEstado((e) => elegirOpciones(e, clave, g.id, valor));
        }}
        etiquetaSinElegir={g.admiteVarias || g.obligatorio ? undefined : textos.sinElegir}
        opciones={g.opciones.map((o) => ({ id: o.id, etiqueta: o.nombre }))}
      />
    ));

  return (
    <form className={estilos["hoja"]} onSubmit={alEnviar} noValidate>
      <p className={estilos["precioDeLaHoja"]}>{formatearImporte(promocion.precio)}</p>
      {promocion.lugares.map((lugar, i) =>
        Array.from({ length: lugar.cantidad }, (_, u) => {
          const clave = claveDeLaUnidad(i + 1, u + 1);
          const eleccion = estado[clave] ?? SIN_ELEGIR;
          const plato = platoElegido(lugar, eleccion);
          if (lugar.fijo) {
            return (
              <div key={clave}>
                <p>
                  {plato?.nombre} · {textos.incluido}
                </p>
                {plato === null ? null : gruposDelPlato(plato, clave)}
              </div>
            );
          }
          return (
            <div key={clave}>
              <GrupoDeOpciones
                dato="eleccion-de-opcion-de-venta"
                nombre={
                  lugar.cantidad > 1
                    ? `${textosDePromocion.eligeUno} · ${u + 1}`
                    : textosDePromocion.eligeUno
                }
                varias={false}
                valor={eleccion.productoId === null ? [] : [eleccion.productoId]}
                alCambiar={(valor) => {
                  const id = valor[0];
                  if (id !== undefined) setEstado((e) => elegirPlato(e, clave, id));
                }}
                opciones={lugar.elegibles.map((p) => ({ id: p.productoId, etiqueta: p.nombre }))}
              />
              {plato !== null && plato.medidas.length > 0 ? (
                <GrupoDeOpciones
                  dato="eleccion-de-opcion-de-venta"
                  nombre={textos.medida}
                  ocultarNombre
                  varias={false}
                  valor={eleccion.medidaId === null ? [] : [eleccion.medidaId]}
                  alCambiar={(valor) => {
                    setEstado((e) => elegirMedida(e, clave, valor[0] ?? null));
                  }}
                  opciones={plato.medidas.map((m) => ({ id: m.id, etiqueta: m.nombre }))}
                />
              ) : null}
              {plato === null ? null : gruposDelPlato(plato, clave)}
            </div>
          );
        }),
      )}
      <div className={estilos["pie"]}>
        <Boton tipo="submit" deshabilitado={elegida === null} ancho="completo">
          {`${textos.agregar} · ${formatearImporte(promocion.precio)}`}
        </Boton>
        <Boton variante="secundaria" alTocar={alCancelar} ancho="completo">
          {textos.cancelar}
        </Boton>
      </div>
    </form>
  );
}
