"use client";

import { useState, type ReactNode } from "react";
import { FamiliaDesplegable } from "./FamiliaDesplegable.cliente";
import estilos from "./VentaRapida.module.css";
import { type ProductoDeLaVenta, type TextosDeLaVenta } from "./modelo-de-venta-rapida";
import { precioDeLaFamilia, type GrupoDeSeccion } from "./modelo-de-familias-en-el-pos";

export type PropsDeRenglonesDeLaSeccion = Readonly<{
  grupo: GrupoDeSeccion;
  textos: TextosDeLaVenta;
  /** La tarjeta de un producto, con el comportamiento de cada pantalla; `etiqueta` es lo que se lee (el nombre en la familia dentro del desplegable) y `enFamilia` dice que está en el desplegable (con medidas, las muestra con su precio). Lo que se agrega a la cuenta es siempre el producto, con su nombre completo. */
  tarjeta: (producto: ProductoDeLaVenta, etiqueta: string, enFamilia: boolean) => ReactNode;
}>;

/**
 * Los renglones de una sección del POS (FAM-3), los de la venta rápida y los de la mesa: cada producto suelto es una tarjeta y cada familia con «Agrupar en el POS» es un renglón que se despliega
 * (uno abierto a la vez por sección). Solo presentación: abrir o cerrar no agrega nada a la cuenta ni cambia precio ni stock.
 */
export function RenglonesDeLaSeccion({ grupo, textos, tarjeta }: PropsDeRenglonesDeLaSeccion) {
  const [abierta, setAbierta] = useState<string | null>(null);
  return (
    <ul className={estilos["grilla"]}>
      {grupo.renglones.map((r) =>
        r.tipo === "PRODUCTO" ? (
          <li key={r.producto.id}>{tarjeta(r.producto, r.producto.nombre, false)}</li>
        ) : (
          <FamiliaDesplegable
            key={r.familiaId}
            nombre={r.nombre}
            precio={precioDeLaFamilia(r.miembros, textos)}
            abierta={abierta === r.familiaId}
            alAlternar={() => {
              setAbierta((actual) => (actual === r.familiaId ? null : r.familiaId));
            }}
          >
            {r.miembros.map((p) => (
              <li key={p.id}>{tarjeta(p, p.nombreEnLaFamilia ?? p.nombre, true)}</li>
            ))}
          </FamiliaDesplegable>
        ),
      )}
    </ul>
  );
}
