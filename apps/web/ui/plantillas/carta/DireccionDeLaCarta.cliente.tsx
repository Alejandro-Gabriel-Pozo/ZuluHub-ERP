"use client";

import { useEffect, useRef, useState } from "react";
import { Boton } from "../../componentes/Boton.cliente";
import { Pila } from "../../primitivas/Pila";
import { Qr } from "../facturacion/impresion/PiezasDeLaHoja";
import { entregarArchivo, qrComoPng } from "./qr-a-png";
import estilos from "./PantallaDeCartaEnLinea.module.css";
import type { CartaEnLineaArmada } from "./modelo-de-carta-en-linea";

export type PropsDeDireccionDeLaCarta = Readonly<{
  direccion: NonNullable<CartaEnLineaArmada["direccion"]>;
  /** El nombre del archivo que baja «Descargar QR»; por defecto el de la carta (el portal usa el suyo). */
  archivo?: string;
}>;

/**
 * La dirección pública de la carta, el QR y sus dos botones (maqueta `carta-en-linea.html`). «Copiar» copia la dirección y avisa «Enlace copiado» (si el navegador no deja copiar, no avisa: no
 * se dice algo que no pasó). «Descargar QR» baja el QR como PNG (en iPhone, por la hoja de compartir para «Guardar imagen»): el PNG se arma en el navegador desde el SVG ya recibido, apenas se muestra el QR, y cada toque entrega un archivo; no escribe nada en el servidor. El QR se
 * muestra como imagen, nunca como HTML. El logo del centro (si lo hay) lo pone el servidor al armar el QR.
 */
export function DireccionDeLaCarta({
  direccion,
  archivo = "qr-de-la-carta.png",
}: PropsDeDireccionDeLaCarta) {
  const [copiado, setCopiado] = useState(false);
  const copiar = () => {
    // Sin API del portapapeles (o sin permiso) no se avisa: no se dice «copiado» si no se copió.
    navigator.clipboard
      ?.writeText(direccion.valor)
      .then(() => setCopiado(true))
      .catch(() => setCopiado(false));
  };
  const png = usePngDelQr(direccion.qrSvg, archivo);
  return (
    <Pila separacion={3}>
      <h2 className={estilos["subtitulo"]}>{direccion.titulo}</h2>
      <p className={estilos["direccion"]}>{direccion.valor}</p>
      <div className={estilos["acciones"]}>
        <Boton variante="secundaria" alTocar={copiar}>
          {direccion.copiar}
        </Boton>
      </div>
      <p role="status" className={estilos["aviso"]}>
        {copiado ? direccion.copiado : ""}
      </p>
      {direccion.qrSvg === null ? null : (
        <>
          <Qr qrSvg={direccion.qrSvg} clase={estilos["qr"] ?? ""} />
          <div className={estilos["acciones"]}>
            <Boton variante="secundaria" alTocar={png.descargar}>
              {direccion.descargar}
            </Boton>
          </div>
        </>
      )}
      {direccion.noDisponible === null ? null : <p>{direccion.noDisponible}</p>}
    </Pila>
  );
}

/**
 * El PNG del QR, armado ni bien se muestra (y al cambiar el SVG) para que el toque lo entregue en el acto: la hoja de compartir de Safari exige empezar dentro del toque, sin esperas.
 * Si el navegador no puede armar el PNG, el toque baja el SVG (mismo nombre con `.svg`): mejor un archivo que ninguno.
 */
function usePngDelQr(qrSvg: string | null, archivo: string) {
  const listo = useRef<File | null>(null);
  const pendiente = useRef<Promise<File> | null>(null);
  useEffect(() => {
    if (qrSvg === null) return;
    let vigente = true;
    const nombreSvg = archivo.replace(/\.png$/, ".svg");
    const armado = qrComoPng(qrSvg).then(
      (blob) => new File([blob], archivo, { type: "image/png" }),
      () => new File([qrSvg], nombreSvg, { type: "image/svg+xml" }),
    );
    pendiente.current = armado;
    void armado.then((file) => {
      if (vigente) listo.current = file;
    });
    return () => {
      vigente = false;
      listo.current = null;
      pendiente.current = null;
    };
  }, [qrSvg, archivo]);
  const descargar = () => {
    // Con el PNG ya armado se entrega en el mismo turno del toque (lo que pide Safari para compartir); si todavía se está armando, se espera.
    if (listo.current !== null) void entregarArchivo(listo.current);
    else void pendiente.current?.then(entregarArchivo);
  };
  return { descargar };
}
