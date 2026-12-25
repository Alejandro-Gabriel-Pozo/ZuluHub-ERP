"use client";

import { useState } from "react";
import type { Respuesta } from "../../../../../../src/capacidades/experiencia/respuesta";
import { Boton } from "../../../componentes/Boton.cliente";
import { Superposicion } from "../../../patrones/Superposicion";
import { armarLasOpcionesDeAltaRapida } from "../../catalogo/modelo-de-alta-rapida";
import { NuevoProductoEnLaHoja } from "../../recetas/NuevoProductoEnLaHoja.cliente";
import type { ProductosParaElegir } from "./modelo-de-nueva-compra";
import type { TextosDeNuevaCompra } from "./textos-de-nueva-compra";

type ProductoDeLaCompra = ProductosParaElegir["productos"][number];

/** Lo que ofrece «Nuevo producto», según el servidor: qué clases y qué alícuotas. */
export type AltaDeProducto = Readonly<{
  clases: readonly string[];
  alicuotas: readonly string[];
}>;

export type CrearProductoDeLaCompra = (
  datos: FormData,
) => Promise<Respuesta<Readonly<{ producto: ProductoDeLaCompra; sinControlar: boolean }>>>;

/**
 * «Nuevo producto» de «Nueva compra» (DEC-COM-210): el botón, la hoja con el alta rápida de siempre más la alícuota opcional, y el aviso si quedó sin controlar el stock. La hoja se arma al abrirla:
 * cada apertura trae su clave de creación. Lo creado sale de lo que devuelve el servidor. Chequeo: `PantallaDeNuevaCompra.test.tsx` («Nuevo producto desde la compra»).
 */
export function AltaDeProductoEnLaCompra({
  alta,
  textos,
  nombreInicial,
  deshabilitado,
  crear,
  alCrear,
}: Readonly<{
  alta: AltaDeProducto;
  textos: TextosDeNuevaCompra;
  nombreInicial: string;
  deshabilitado: boolean;
  crear: CrearProductoDeLaCompra;
  alCrear: (producto: ProductoDeLaCompra) => void;
}>) {
  const [abierta, setAbierta] = useState(false);
  const [sinControlar, setSinControlar] = useState(false);
  const cerrar = () => {
    setAbierta(false);
  };
  return (
    <>
      <Boton
        ancho="completo"
        variante="secundaria"
        deshabilitado={deshabilitado}
        alTocar={() => {
          setSinControlar(false);
          setAbierta(true);
        }}
      >
        {textos.nuevoProducto}
      </Boton>
      {sinControlar ? <p role="status">{textos.sinControlDeStock}</p> : null}
      <Superposicion
        abierta={abierta}
        titulo={textos.nuevoProducto}
        proposito="editar"
        alCerrar={cerrar}
        cerrable
        etiquetaDeCerrar={textos.cerrar}
      >
        {abierta ? (
          <NuevoProductoEnLaHoja
            textos={textos}
            altaRapida={armarLasOpcionesDeAltaRapida({}, alta.clases)}
            nombreInicial={nombreInicial}
            alicuota={{
              etiqueta: textos.alicuotaDeIva,
              sinElegir: textos.sinElegir,
              opciones: alta.alicuotas.map((a) => ({
                valor: a,
                etiqueta: textos.alicuotas[a] ?? a,
              })),
            }}
            crear={async (datos) => {
              const r = await crear(datos);
              return r.ok ? { error: null, producto: r.dato } : { error: r.error };
            }}
            alCrear={(creado) => {
              setSinControlar(creado.sinControlar);
              cerrar();
              alCrear(creado.producto);
            }}
            alCancelar={cerrar}
          />
        ) : null}
      </Superposicion>
    </>
  );
}
