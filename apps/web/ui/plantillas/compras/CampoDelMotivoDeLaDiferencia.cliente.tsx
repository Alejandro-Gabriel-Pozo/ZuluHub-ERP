"use client";

import { useEffect, useRef } from "react";
import { AreaDeTexto } from "../../componentes/AreaDeTexto";
import {
  conElMotivoEscrito,
  conElMotivoPedido,
  elCampoSeVe,
  motivoVigente,
  type EstadoDeLaDiferencia,
  type MotivoEscrito,
} from "./modelo-del-motivo-de-la-diferencia";

export type PropsDelCampoDelMotivoDeLaDiferencia = Readonly<{
  motivo: MotivoEscrito;
  /** La huella del contenido que el motivo justifica (`huellaDelContenido`). */
  huella: string;
  /** Lo que dice el servidor de la diferencia al cotizar (`null` donde no hay cotización: las notas). */
  estado: EstadoDeLaDiferencia | null;
  /** El servidor rechazó el último intento por falta de este motivo. */
  pideElServidor: boolean;
  alCambiar: (motivo: MotivoEscrito) => void;
  etiqueta: string;
  /** El texto aprobado del rechazo («La diferencia con el total de la factura es mayor que la permitida. Escribí el motivo.»). */
  textoDelRechazo: string;
}>;

const esUnCampoDeEscritura = (elemento: Element | null): boolean =>
  elemento !== null && ["INPUT", "TEXTAREA", "SELECT"].includes(elemento.tagName);

/**
 * El campo «Motivo de la diferencia» (DEC-COM-175): el mismo en las cinco pantallas que cargan un comprobante del proveedor, debajo del total que dice el papel. Solo se ve cuando hace falta (el servidor dice que la diferencia pasa del tope, o
 * rechazó al guardar por falta del motivo) y no decide nada: la pantalla no calcula el tope. Un motivo vale para el contenido sobre el que se escribió; si cambia el contenido se descarta (`motivoVigente`). Al aparecer toma el foco, salvo que
 * la persona esté escribiendo en otro campo (no se le roba el foco a mitad de un importe). El rechazo se muestra debajo del campo y lo escrito no se pierde.
 */
export function CampoDelMotivoDeLaDiferencia({
  motivo,
  huella,
  estado,
  pideElServidor,
  alCambiar,
  etiqueta,
  textoDelRechazo,
}: PropsDelCampoDelMotivoDeLaDiferencia) {
  const vigente = motivoVigente(motivo, huella);
  const visible = elCampoSeVe(motivo, huella, estado, pideElServidor);
  const contenedor = useRef<HTMLDivElement>(null);
  const yaSeVio = useRef(false);

  // Cambió el contenido: lo escrito se DESCARTA de verdad (no solo se oculta), así que volver a un contenido anterior tampoco trae el motivo viejo.
  useEffect(() => {
    if (motivo.sobre !== huella) alCambiar(vigente);
  }, [motivo.sobre, huella, alCambiar, vigente]);

  // El servidor lo pidió: queda pedido para este contenido aunque después se borre el aviso del rechazo (al escribir).
  useEffect(() => {
    if (pideElServidor && !vigente.pedidoPorElServidor)
      alCambiar(conElMotivoPedido(motivo, huella));
  }, [pideElServidor, vigente.pedidoPorElServidor, alCambiar, motivo, huella]);

  useEffect(() => {
    if (visible && !yaSeVio.current && !esUnCampoDeEscritura(document.activeElement)) {
      contenedor.current?.querySelector("textarea")?.focus();
    }
    yaSeVio.current = visible;
  }, [visible]);

  if (!visible) return null;
  return (
    <div ref={contenedor}>
      <AreaDeTexto
        dato="motivo-de-la-diferencia"
        etiqueta={etiqueta}
        valor={vigente.texto}
        alCambiar={(texto) => {
          alCambiar(conElMotivoEscrito(motivo, huella, texto));
        }}
        error={pideElServidor && vigente.texto.trim() === "" ? textoDelRechazo : undefined}
      />
    </div>
  );
}
