"use client";

import { CatalogoDeLaMesa, type PropsDeCatalogoDeLaMesa } from "./CatalogoDeLaMesa.cliente";
import estilos from "./PantallaDeLaMesa.module.css";

export type PropsDeAgregarEnLaMesa = Readonly<{
  /** «Agregar productos» (con la cuenta, en una mesa dividida). */
  titulo: string;
  /** La cuenta a la que se agrega: al cambiar, el catálogo empieza de cero. */
  cuentaId: string;
  catalogo: Pick<
    PropsDeCatalogoDeLaMesa,
    "secciones" | "productos" | "textos" | "cotizar" | "textosDeCero"
  >;
}> &
  Pick<PropsDeCatalogoDeLaMesa, "ocupado" | "alAgregar" | "promociones" | "rotuloDeNota">;

/** El título y el catálogo de «agregar» de la ficha de la mesa. */
export function AgregarEnLaMesa({ titulo, cuentaId, catalogo, ...resto }: PropsDeAgregarEnLaMesa) {
  return (
    <>
      <h3 className={estilos["subtitulo"]}>{titulo}</h3>
      <CatalogoDeLaMesa
        key={cuentaId}
        secciones={catalogo.secciones}
        productos={catalogo.productos}
        textos={catalogo.textos}
        cotizar={catalogo.cotizar}
        textosDeCero={catalogo.textosDeCero}
        {...resto}
      />
    </>
  );
}
