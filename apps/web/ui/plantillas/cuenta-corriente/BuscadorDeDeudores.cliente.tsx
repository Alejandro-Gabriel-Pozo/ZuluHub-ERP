"use client";

import { useState } from "react";
import { Boton } from "../../componentes/Boton.cliente";
import { Campo } from "../../componentes/Campo";
import estilos from "./CuentaCorriente.module.css";
import { RUTA_DE_COBRAR_DEUDA, rutaDeLaDeuda } from "./rutas-de-cuenta-corriente";
import type { TextosDeCobrarDeuda } from "./textos-de-cobrar-deuda";

export type PropsDeBuscadorDeDeudores = Readonly<{
  textos: TextosDeCobrarDeuda;
  /** Lo que se buscó (viaja en la dirección). */
  consulta: string;
  /** `null` si todavía no se buscó o lo escrito es muy corto. */
  clientes: readonly Readonly<{ clienteId: string; nombre: string }>[] | null;
  largoMaximo: number;
  /** Cuántas letras pide el servidor: con menos, «Buscar» está apagado. */
  minimo: number;
}>;

/** «Buscar cliente» de «Cobrar deuda»: un formulario de búsqueda (lo escrito viaja en la dirección) y los clientes con deuda que responden. Solo el nombre: nada más del cliente. */
export function BuscadorDeDeudores({
  textos,
  consulta,
  clientes,
  largoMaximo,
  minimo,
}: PropsDeBuscadorDeDeudores) {
  const [texto, setTexto] = useState(consulta);
  return (
    <div className={estilos["cuerpo"]}>
      <form
        method="get"
        action={RUTA_DE_COBRAR_DEUDA}
        role="search"
        aria-label={textos.buscar}
        className={estilos["cuerpo"]}
      >
        <Campo
          dato="cliente-con-deuda-buscado"
          etiqueta={textos.buscar}
          nombre="q"
          tipo="search"
          autoComplete="off"
          largoMaximo={largoMaximo}
          valor={texto}
          alCambiar={setTexto}
        />
        <div className={estilos["acciones"]}>
          <Boton tipo="submit" deshabilitado={texto.trim().length < minimo}>
            {textos.botonBuscar}
          </Boton>
        </div>
      </form>
      {clientes === null ? null : clientes.length === 0 ? (
        <p role="status">{textos.sinResultados}</p>
      ) : (
        <ul className={estilos["ordenes"]}>
          {clientes.map((c) => (
            <li key={c.clienteId}>
              <a className={estilos["enlace"]} href={rutaDeLaDeuda(c.clienteId)}>
                {c.nombre}
              </a>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
