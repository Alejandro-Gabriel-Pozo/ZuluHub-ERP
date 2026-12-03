"use client";

import { aplicarEstilos } from "../../primitivas/aplicar-estilos";
import estilos from "./PantallaDePortal.module.css";
import type { VistaPreviaArmada } from "./modelo-de-sucursales-del-portal";

export type PropsDeVistaPreviaDelPortal = Readonly<{
  titulo: string;
  variante: string;
  /** La dirección de la imagen de la variante B tal como se escribió (vacía: sin imagen). */
  imagen: string;
  vista: VistaPreviaArmada;
}>;

/**
 * La vista previa del portal con lo que está escrito en el formulario (todavía sin guardar): la A, el listado de tarjetas visibles; la B, la imagen con las zonas visibles encima. Es solo una ayuda
 * para ver el resultado: lo que se publica lo decide lo guardado. Sin textos propios (el título llega resuelto) y sin datos de entrada.
 */
export function VistaPreviaDelPortal({
  titulo,
  variante,
  imagen,
  vista,
}: PropsDeVistaPreviaDelPortal) {
  return (
    <section className={estilos["grupo"]} aria-label={titulo}>
      <h2 className={estilos["leyenda"]}>{titulo}</h2>
      {variante === "B" ? (
        <>
          <div
            className={
              imagen.trim() === ""
                ? `${estilos["lienzo"]} ${estilos["sinImagen"]}`
                : estilos["lienzo"]
            }
          >
            {imagen.trim() === "" ? null : (
              // La imagen es de un proveedor externo permitido; es una vista previa, sin texto alternativo propio.
              <img className={estilos["imagen"]} src={imagen.trim()} alt="" />
            )}
            {vista.zonas.map((z) => (
              <div
                key={z.sucursalId}
                className={z.pisada ? `${estilos["zona"]} ${estilos["pisada"]}` : estilos["zona"]}
                data-pisada={z.pisada ? "si" : "no"}
                // La posición va por CSSOM, nunca como atributo `style=`: la CSP real de la app (`style-src` sin `unsafe-inline`) lo bloquea y las zonas quedaban todas amontonadas arriba a la izquierda.
                ref={(zona) => {
                  aplicarEstilos(zona, {
                    left: `${z.izquierda}%`,
                    top: `${z.arriba}%`,
                    width: `${z.ancho}%`,
                    height: `${z.alto}%`,
                  });
                }}
              >
                {z.nombre}
              </div>
            ))}
          </div>
          {/* Como en el portal público: la sucursal sin zona se ve como tarjeta debajo de la imagen. */}
          <ul className={estilos["tarjetas"]}>
            {vista.tarjetasSinZona.map((t) => (
              <li key={t.sucursalId} className={estilos["tarjeta"]}>
                <strong>{t.nombre}</strong>
                {t.telefono === "" ? null : <span>{t.telefono}</span>}
              </li>
            ))}
          </ul>
        </>
      ) : (
        <ul className={estilos["tarjetas"]}>
          {vista.tarjetas.map((t) => (
            <li key={t.sucursalId} className={estilos["tarjeta"]}>
              <strong>{t.nombre}</strong>
              {t.telefono === "" ? null : <span>{t.telefono}</span>}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
