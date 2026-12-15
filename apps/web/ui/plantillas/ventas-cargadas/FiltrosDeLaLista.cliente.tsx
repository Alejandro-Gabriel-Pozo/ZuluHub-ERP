"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Campo } from "../../componentes/Campo";
import { Selector } from "../../componentes/Selector";
import estilos from "./ComprobantesCargados.module.css";
import { direccionDeLaLista, type FiltrosDeLaLista } from "./modelo-de-comprobantes-cargados";
import type { TextosDeComprobantesCargados } from "./textos-de-comprobantes-cargados";

type Opcion = Readonly<{ valor: string; etiqueta: string }>;

export type PropsDeFiltrosDeLaLista = Readonly<{
  filtros: FiltrosDeLaLista;
  /** La sucursal con la que se está mirando (la de la dirección, la del dispositivo o la única); vacía si todavía no hay una. */
  sucursalActiva: string;
  /** Las sucursales del alcance; con una sola no se ofrece el filtro y nunca hay «todas». */
  sucursales: readonly Opcion[];
  puntos: readonly Opcion[];
  textos: Pick<
    TextosDeComprobantesCargados,
    | "sucursal"
    | "puntoDeVenta"
    | "desde"
    | "hasta"
    | "estado"
    | "todos"
    | "elegir"
    | "cargado"
    | "anulado"
  >;
}>;

const FECHA_COMPLETA = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Los filtros de la lista (CVC-3b-2): actúan al CAMBIAR el valor, sin botón «Aplicar» (S-2 de la ficha CVC-3b). Cada cambio lleva a la lista con ese filtro en la dirección (la primera página: el cursor viejo no
 * sirve con otro filtro). Las fechas esperan a estar completas (o vacías) para no recargar con medio día escrito. «Sucursal» solo se ofrece si la persona tiene más de una en su alcance y nunca trae «todas»: el
 * servidor valida la elegida contra el alcance. Los filtros son campos de lectura: no escriben nada.
 */
export function FiltrosDeLaLista({
  filtros,
  sucursalActiva,
  sucursales,
  puntos,
  textos,
}: PropsDeFiltrosDeLaLista) {
  const router = useRouter();
  const [desde, setDesde] = useState(filtros.desde);
  const [hasta, setHasta] = useState(filtros.hasta);
  const cambiar = (parcial: Partial<FiltrosDeLaLista>) => {
    router.push(direccionDeLaLista({ ...filtros, ...parcial }, null));
  };
  return (
    <form
      className={estilos["filtros"]}
      role="search"
      onSubmit={(e) => {
        e.preventDefault();
      }}
    >
      {sucursales.length > 1 ? (
        <Selector
          dato="sucursal-de-la-lista-de-comprobantes-cargados"
          etiqueta={textos.sucursal}
          valor={sucursalActiva}
          alCambiar={(sucursal) => {
            cambiar({ sucursal });
          }}
          opciones={sucursales}
          textoDeElegir={sucursalActiva === "" ? textos.elegir : undefined}
        />
      ) : null}
      <Selector
        dato="punto-de-venta-externo-de-la-lista-de-comprobantes-cargados"
        etiqueta={textos.puntoDeVenta}
        valor={filtros.punto}
        alCambiar={(punto) => {
          cambiar({ punto });
        }}
        textoDeElegir={textos.todos}
        opciones={puntos}
      />
      <Campo
        dato="desde-de-la-lista-de-comprobantes-cargados"
        etiqueta={textos.desde}
        tipo="date"
        valor={desde}
        alCambiar={(valor) => {
          setDesde(valor);
          if (valor === "" || FECHA_COMPLETA.test(valor)) cambiar({ desde: valor });
        }}
      />
      <Campo
        dato="hasta-de-la-lista-de-comprobantes-cargados"
        etiqueta={textos.hasta}
        tipo="date"
        valor={hasta}
        alCambiar={(valor) => {
          setHasta(valor);
          if (valor === "" || FECHA_COMPLETA.test(valor)) cambiar({ hasta: valor });
        }}
      />
      <Selector
        dato="estado-de-la-lista-de-comprobantes-cargados"
        etiqueta={textos.estado}
        valor={filtros.estado}
        alCambiar={(estado) => {
          cambiar({ estado: estado === "CARGADO" || estado === "ANULADO" ? estado : "" });
        }}
        textoDeElegir={textos.todos}
        opciones={[
          { valor: "CARGADO", etiqueta: textos.cargado },
          { valor: "ANULADO", etiqueta: textos.anulado },
        ]}
      />
    </form>
  );
}
