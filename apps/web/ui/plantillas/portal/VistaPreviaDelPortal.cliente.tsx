"use client";

import { useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { RegionDeEstado } from "../../patrones/RegionDeEstado";
import { aplicarEstilos } from "../../primitivas/aplicar-estilos";
import {
  cajaDeLaZona,
  cambiarTamanoA,
  conFlecha,
  moverA,
  PASO_CHICO,
  PASO_GRANDE,
  textoDelPorcentaje,
  type CajaDeZona,
} from "./arrastre-de-zonas";
import estilos from "./PantallaDePortal.module.css";
import type { VistaPreviaArmada } from "./modelo-de-sucursales-del-portal";

type ZonaVista = VistaPreviaArmada["zonas"][number];
/** Cuántos movimientos se pueden deshacer con Ctrl+Z. */
const PASOS_PARA_DESHACER = 20;
const FLECHAS: Readonly<Record<string, readonly [number, number]>> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};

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
  /**
   * Si la persona puede cambiar el portal. Con permiso Y con la imagen guardada a la vista, las zonas se mueven y se redimensionan arrastrándolas (mouse, dedo o lápiz) o con el teclado (flechas; con Alt el
   * tamaño; con Mayúscula de a 5), y Ctrl+Z deshace (dueño, 03/12/2026: «está muy bien»). Sin la imagen a la vista los porcentajes serían a ciegas: quedan solo los números.
   */
  editable?: boolean;
  /** Cambia la zona de una sucursal (la pantalla escribe sus campos: arrastrar y escribir dan lo mismo). */
  alCambiarZona?: (sucursalId: string, caja: CajaDeZona) => void;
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
  editable = false,
  alCambiarZona,
}: PropsDeVistaPreviaDelPortal) {
  // La ruta cuya carga falló (el servidor la corta con 404 si la cuenta ya no vale o el proveedor no responde): el lienzo vuelve a su proporción fija en vez de colapsar.
  const [fallida, setFallida] = useState<string | null>(null);
  const ruta =
    imagenGuardada !== null &&
    imagen.trim() === imagenGuardada.direccion &&
    fallida !== imagenGuardada.ruta
      ? imagenGuardada.ruta
      : null;
  const arrastrable = editable && ruta !== null && alCambiarZona !== undefined;
  const lienzo = useRef<HTMLDivElement>(null);
  const arrastre = useRef<Readonly<{
    id: string;
    modo: "mover" | "tamano";
    inicio: CajaDeZona;
    dx: number;
    dy: number;
  }> | null>(null);
  const historia = useRef<{ id: string; caja: CajaDeZona }[]>([]);
  const [moviendo, setMoviendo] = useState<string | null>(null);
  const [anuncio, setAnuncio] = useState("");

  const guardarPaso = (id: string, caja: CajaDeZona) => {
    historia.current.push({ id, caja });
    if (historia.current.length > PASOS_PARA_DESHACER) historia.current.shift();
  };
  const anunciar = (z: ZonaVista, caja: CajaDeZona) => {
    setAnuncio(`${z.nombre} ${textoDelPorcentaje(caja.x)} %, ${textoDelPorcentaje(caja.y)} %`);
  };
  const alBajar = (ev: PointerEvent<HTMLElement>, z: ZonaVista) => {
    const caja = cajaDeLaZona(z);
    const lienzoCaja = lienzo.current?.getBoundingClientRect();
    if (!arrastrable || caja === null || lienzoCaja === undefined || ev.button !== 0) return;
    const zonaCaja = ev.currentTarget.getBoundingClientRect();
    const modo = (ev.target as Element).closest("[data-manija]") === null ? "mover" : "tamano";
    arrastre.current = {
      id: z.sucursalId,
      modo,
      inicio: caja,
      dx: ((ev.clientX - zonaCaja.left) / lienzoCaja.width) * 100,
      dy: ((ev.clientY - zonaCaja.top) / lienzoCaja.height) * 100,
    };
    guardarPaso(z.sucursalId, caja);
    setMoviendo(z.sucursalId);
    ev.currentTarget.setPointerCapture(ev.pointerId);
  };
  const alMover = (ev: PointerEvent<HTMLElement>, z: ZonaVista) => {
    const a = arrastre.current;
    const lienzoCaja = lienzo.current?.getBoundingClientRect();
    if (a === null || a.id !== z.sucursalId || lienzoCaja === undefined) return;
    const px = ((ev.clientX - lienzoCaja.left) / lienzoCaja.width) * 100;
    const py = ((ev.clientY - lienzoCaja.top) / lienzoCaja.height) * 100;
    alCambiarZona?.(
      z.sucursalId,
      a.modo === "mover"
        ? moverA(a.inicio, px - a.dx, py - a.dy)
        : cambiarTamanoA(a.inicio, px - a.inicio.x, py - a.inicio.y),
    );
  };
  const alSoltar = (z: ZonaVista) => {
    if (arrastre.current === null) return;
    arrastre.current = null;
    setMoviendo(null);
    const caja = cajaDeLaZona(z);
    if (caja !== null) anunciar(z, caja);
  };
  const alTeclear = (ev: KeyboardEvent<HTMLElement>, z: ZonaVista) => {
    const caja = cajaDeLaZona(z);
    if (ev.key === "Escape" && arrastre.current !== null) {
      // Cancela el arrastre: la zona vuelve a donde estaba antes de empezar.
      alCambiarZona?.(arrastre.current.id, arrastre.current.inicio);
      historia.current.pop();
      arrastre.current = null;
      setMoviendo(null);
      return;
    }
    if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === "z") {
      // Deshace el último movimiento (hasta `PASOS_PARA_DESHACER`), también el de otra zona.
      ev.preventDefault();
      const paso = historia.current.pop();
      if (paso !== undefined) alCambiarZona?.(paso.id, paso.caja);
      return;
    }
    const flecha = FLECHAS[ev.key];
    if (flecha === undefined || caja === null) return;
    ev.preventDefault();
    guardarPaso(z.sucursalId, caja);
    const nueva = conFlecha(
      caja,
      flecha[0],
      flecha[1],
      ev.shiftKey ? PASO_GRANDE : PASO_CHICO,
      ev.altKey,
    );
    alCambiarZona?.(z.sucursalId, nueva);
    anunciar(z, nueva);
  };
  return (
    <section className={estilos["grupo"]} aria-label={titulo}>
      <h2 className={estilos["leyenda"]}>{titulo}</h2>
      {variante === "B" ? (
        <>
          <div
            ref={lienzo}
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
            {vista.zonas.map((z) => {
              const clases = [
                estilos["zona"],
                z.pisada ? estilos["pisada"] : "",
                arrastrable ? estilos["arrastrable"] : "",
                moviendo === z.sucursalId ? estilos["arrastra"] : "",
              ]
                .filter((c) => c !== "")
                .join(" ");
              // La posición va por CSSOM, nunca como atributo `style=`: la CSP real de la app (`style-src` sin `unsafe-inline`) lo bloquea y las zonas quedaban todas amontonadas arriba a la izquierda.
              const posicionar = (zona: HTMLElement | null) => {
                aplicarEstilos(zona, {
                  left: `${z.izquierda}%`,
                  top: `${z.arriba}%`,
                  width: `${z.ancho}%`,
                  height: `${z.alto}%`,
                });
              };
              return arrastrable ? (
                <button
                  key={z.sucursalId}
                  type="button"
                  className={clases}
                  data-pisada={z.pisada ? "si" : "no"}
                  ref={posicionar}
                  onPointerDown={(ev) => {
                    alBajar(ev, z);
                  }}
                  onPointerMove={(ev) => {
                    alMover(ev, z);
                  }}
                  onPointerUp={() => {
                    alSoltar(z);
                  }}
                  onPointerCancel={() => {
                    alSoltar(z);
                  }}
                  onKeyDown={(ev) => {
                    alTeclear(ev, z);
                  }}
                >
                  {z.nombre}
                  <span className={estilos["manija"]} data-manija="" aria-hidden="true" />
                </button>
              ) : (
                <div
                  key={z.sucursalId}
                  className={clases}
                  data-pisada={z.pisada ? "si" : "no"}
                  ref={posicionar}
                >
                  {z.nombre}
                </div>
              );
            })}
          </div>
          <RegionDeEstado visible={false}>{anuncio}</RegionDeEstado>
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
