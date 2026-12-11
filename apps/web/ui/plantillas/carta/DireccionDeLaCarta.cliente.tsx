"use client";

import { useEffect, useRef, useState, type MouseEvent } from "react";
import { Boton } from "../../componentes/Boton.cliente";
import { Pila } from "../../primitivas/Pila";
import { Qr } from "../facturacion/impresion/PiezasDeLaHoja";
import { compartirArchivo, qrComoPng, sePuedeCompartir } from "./qr-a-png";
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
  const png = usePngDelQr(direccion.qrSvg ?? "", archivo);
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
          <a
            className={estilos["secundario"]}
            href={png.href}
            download={png.nombre}
            onClick={png.alTocar}
          >
            {direccion.descargar}
          </a>
        </>
      )}
      {direccion.noDisponible === null ? null : <p>{direccion.noDisponible}</p>}
    </Pila>
  );
}

/** El enlace de «Descargar QR» mientras el PNG no está listo (y si no se puede armar): el SVG tal cual, que es lo que ya se tenía. */
const comoEnlaceDeSvg = (qrSvg: string, archivo: string) => ({
  href: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(qrSvg)}`,
  nombre: archivo.replace(/\.png$/, ".svg"),
});

/**
 * El PNG del QR, armado ni bien se muestra (y al cambiar el SVG): el enlace pasa a apuntar a ese PNG, así que cada toque baja un archivo con la descarga nativa del navegador. En iPhone el toque abre la hoja de
 * compartir con el PNG ya armado (Safari exige empezar dentro del toque, sin esperas) para «Guardar imagen»; si la hoja falla por otra razón que cerrarla, se baja con el enlace. Si el PNG no se puede armar, el enlace
 * sigue siendo el del SVG: mejor un archivo que ninguno.
 */
function usePngDelQr(qrSvg: string, archivo: string) {
  // El PNG listo lleva el SVG y el nombre de los que salió: si cambian, deja de valer y se vuelve al enlace del SVG hasta armar el nuevo.
  const [listo, setListo] = useState<{
    qrSvg: string;
    archivo: string;
    href: string;
    png: File;
  } | null>(null);
  const sinHoja = useRef(false);
  useEffect(() => {
    let vigente = true;
    let direccion: string | null = null;
    qrComoPng(qrSvg).then(
      (blob) => {
        if (!vigente) return;
        const png = new File([blob], archivo, { type: "image/png" });
        direccion = URL.createObjectURL(png);
        setListo({ qrSvg, archivo, href: direccion, png });
      },
      () => undefined,
    );
    return () => {
      vigente = false;
      if (direccion !== null) URL.revokeObjectURL(direccion);
    };
  }, [qrSvg, archivo]);
  const vigente = listo?.qrSvg === qrSvg && listo.archivo === archivo ? listo : null;
  const enlace =
    vigente === null
      ? { ...comoEnlaceDeSvg(qrSvg, archivo), png: null }
      : { href: vigente.href, nombre: archivo, png: vigente.png };
  const alTocar = (evento: MouseEvent<HTMLAnchorElement>) => {
    const { png } = enlace;
    if (png === null || sinHoja.current || !sePuedeCompartir(png)) return;
    evento.preventDefault();
    const a = evento.currentTarget;
    void compartirArchivo(png).then((resultado) => {
      if (resultado !== "fallo") return;
      sinHoja.current = true;
      a.click();
      sinHoja.current = false;
    });
  };
  return { href: enlace.href, nombre: enlace.nombre, alTocar };
}
