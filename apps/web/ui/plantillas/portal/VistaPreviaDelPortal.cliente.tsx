"use client";

import { useState } from "react";
import { aplicarEstilos } from "../../primitivas/aplicar-estilos";
import estilos from "./PantallaDePortal.module.css";
import type { VistaPreviaArmada } from "./modelo-de-sucursales-del-portal";

export type PropsDeVistaPreviaDelPortal = Readonly<{
  titulo: string;
  variante: string;
  /** La dirección de la imagen de la variante B tal como se escribió (vacía: sin imagen). */
  imagen: string;
  /**
   * La imagen GUARDADA y dónde pedirla a esta misma aplicación (la CSP de la app solo deja imágenes propias, así que la dirección externa escrita no se puede dibujar): se muestra solo si la dirección escrita
   * es la guardada; si no (todavía sin guardar, o cambiada), el lienzo queda en proporción 16/9 sin imagen y al guardar aparece. `null`: no hay imagen guardada.
   */
  imagenGuardada: Readonly<{ direccion: string; ruta: string }> | null;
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
  imagenGuardada,
  vista,
}: PropsDeVistaPreviaDelPortal) {
  // La ruta cuya carga falló (el servidor la corta con 404 si la cuenta ya no vale o el proveedor no responde): el lienzo vuelve a su proporción fija en vez de colapsar.
  const [fallida, setFallida] = useState<string | null>(null);
  const ruta =
    imagenGuardada !== null &&
    imagen.trim() === imagenGuardada.direccion &&
    fallida !== imagenGuardada.ruta
      ? imagenGuardada.ruta
      : null;
  return (
    <section className={estilos["grupo"]} aria-label={titulo}>
      <h2 className={estilos["leyenda"]}>{titulo}</h2>
      {variante === "B" ? (
        <>
          <div
            className={
              ruta === null ? `${estilos["lienzo"]} ${estilos["sinImagen"]}` : estilos["lienzo"]
            }
          >
            {ruta === null ? null : (
              // Imagen de esta misma aplicación (la guardada, traída por el servidor); es una vista previa, sin texto alternativo propio.
              <img
                className={estilos["imagen"]}
                src={ruta}
                alt=""
                onError={() => {
                  setFallida(ruta);
                }}
              />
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
