"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useState,
  type ReactNode,
} from "react";
import { Aviso } from "../../componentes/Aviso";
import estilos from "./PantallaDeLaFamilia.module.css";

/**
 * «Hay cambios sin guardar» en la ficha de una familia: cada formulario de la ficha (los interruptores y el nombre dentro de la familia de cada producto) dice si lo que se ve difiere de lo guardado, y el aviso
 * sale si alguno difiere. Va junto a «Agregar producto» y, mientras la persona está más arriba, queda pegado al borde de abajo: se ve antes de salir por cualquier lado. Solo avisa: nada se frena. Sin
 * JavaScript no hay aviso.
 */
type Avisar = (formulario: string, hayCambios: boolean) => void;

const ContextoDeCambios = createContext<Readonly<{ hay: boolean; avisar: Avisar }>>({
  hay: false,
  avisar: () => undefined,
});

export function ProveedorDeCambiosDeLaFamilia({ children }: Readonly<{ children: ReactNode }>) {
  const [pendientes, setPendientes] = useState<ReadonlySet<string>>(() => new Set());
  const avisar = useCallback<Avisar>((formulario, hayCambios) => {
    setPendientes((antes) => {
      if (antes.has(formulario) === hayCambios) return antes;
      const despues = new Set(antes);
      if (hayCambios) despues.add(formulario);
      else despues.delete(formulario);
      return despues;
    });
  }, []);
  return (
    <ContextoDeCambios value={{ hay: pendientes.size > 0, avisar }}>{children}</ContextoDeCambios>
  );
}

/** Lo usa cada formulario: informa si tiene cambios; al sacarlo de la pantalla («Quitar») deja de contar. */
export function useAvisarCambiosDeLaFamilia(hayCambios: boolean): void {
  const { avisar } = useContext(ContextoDeCambios);
  const formulario = useId();
  useEffect(() => {
    avisar(formulario, hayCambios);
    return () => {
      avisar(formulario, false);
    };
  }, [avisar, formulario, hayCambios]);
}

/** Al aparecer pegado abajo no puede tapar el campo en el que se está escribiendo: si lo tapa, la pantalla corre lo justo. */
function dejarVisibleElCampo(aviso: HTMLDivElement | null): void {
  const campo = document.activeElement;
  if (aviso === null || !(campo instanceof HTMLInputElement)) return;
  if (campo.getBoundingClientRect().bottom > aviso.getBoundingClientRect().top)
    campo.scrollIntoView({ block: "nearest" });
}

export function AvisoDeCambiosDeLaFamilia({ texto }: Readonly<{ texto: string }>) {
  return useContext(ContextoDeCambios).hay ? (
    <div ref={dejarVisibleElCampo} className={estilos["sinGuardar"]}>
      <Aviso tono="aviso">{texto}</Aviso>
    </div>
  ) : null;
}
