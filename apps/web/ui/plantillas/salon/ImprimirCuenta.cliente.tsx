"use client";

import { useRef, useState, type ReactNode } from "react";
import type { Respuesta } from "../../../../../src/capacidades/experiencia/respuesta";
import { Boton } from "../../componentes/Boton.cliente";
import { ErrorDeRespuesta } from "../../patrones/ErrorDeRespuesta";
import type { armarLosTextosDeImprimir } from "../../patrones/papel/textos-de-imprimir";
import {
  ImpresionDelDocumento,
  type AccionesDeImpresion,
  type DocumentoAImprimir,
} from "./ImpresionDelDocumento.cliente";
import estilos from "./PantallaDeLaMesa.module.css";
import { useMarcarSinConfirmar } from "../../patrones/envios-sin-confirmar";
import { ERROR_SIN_RESPUESTA } from "./useUnaAccionALaVez.cliente";

/** Lo que responde «Imprimir cuenta». */
export type PrecuentaImpresa = Readonly<{
  precuentaId: string;
  numero: number;
  trabajoId: string;
  sinImpresora: boolean;
}>;

export type ImpresionDeCuentas = Readonly<{
  imprimirCuenta: (pedido: unknown) => Promise<Respuesta<PrecuentaImpresa>>;
  textos: ReturnType<typeof armarLosTextosDeImprimir>;
  acciones: AccionesDeImpresion;
  /** Sin permiso para imprimir el botón no sale (el servidor igual decide). */
  puede: boolean;
  configurarImpresoras: ReactNode;
}>;

export type PropsDeImprimirCuenta = Readonly<{
  cuentaId: string;
  /** «Imprimir cuenta» o «Toda la mesa». */
  rotulo: string;
  impresion: ImpresionDeCuentas;
  /** El servidor respondió bien a la impresión (no se llama si falló o se cortó la red). */
  alImprimir?: (() => void) | undefined;
}>;

/** Un segundo toque dentro de este tiempo desde la respuesta es parte del mismo doble clic: va con la MISMA clave. */
const VENTANA_DEL_DOBLE_CLIC_MS = 1500;

/**
 * Lo que dice una cuenta en la pantalla, para la `key` de «Imprimir cuenta»: si cambia cualquier renglón (aunque el total quede igual) el botón empieza de cero y el papel viejo deja de verse.
 */
export const contenidoDeLaCuenta = (
  platos: readonly Readonly<{ id: string; importe: string | null }>[],
): string => platos.map((p) => `${p.id}:${p.importe ?? ""}`).join("|");

/**
 * «Imprimir cuenta» (dueño, 25/12/2026; DEC-VEN-150): pide la precuenta al servidor y abre el papel por el mismo camino que cualquier documento. No cobra ni cierra nada. La clave se fija por intento y se
 * conserva hasta que el servidor responde: un doble clic o un reintento tras un corte no crean otra impresión; tocar de nuevo después sí (sale «Reimpresión»).
 */
export function ImprimirCuenta({ cuentaId, rotulo, impresion, alImprimir }: PropsDeImprimirCuenta) {
  const [documento, setDocumento] = useState<DocumentoAImprimir | null>(null);
  const [respuesta, setRespuesta] = useState<Respuesta<unknown> | null>(null);
  const [pidiendo, setPidiendo] = useState(false);
  const enVuelo = useRef(false);
  const intento = useRef<{ clave: string; respondidoEn: number | null } | null>(null);
  useMarcarSinConfirmar(
    pidiendo || (respuesta !== null && !respuesta.ok && respuesta.error === ERROR_SIN_RESPUESTA),
  );
  if (!impresion.puede) return null;

  const pedir = async () => {
    if (enVuelo.current) return;
    enVuelo.current = true;
    setPidiendo(true);
    setRespuesta(null);
    const previo = intento.current;
    if (
      previo === null ||
      (previo.respondidoEn !== null &&
        performance.now() - previo.respondidoEn > VENTANA_DEL_DOBLE_CLIC_MS)
    ) {
      intento.current = { clave: crypto.randomUUID(), respondidoEn: null };
    }
    const actual = intento.current as { clave: string; respondidoEn: number | null };
    try {
      const r = await impresion.imprimirCuenta({ cuentaId, claveIdempotencia: actual.clave });
      setRespuesta(r);
      if (r.ok) {
        actual.respondidoEn = performance.now();
        alImprimir?.();
        setDocumento({
          clave: r.dato.precuentaId,
          tipo: "PRECUENTA",
          documentoId: r.dato.precuentaId,
          trabajoId: r.dato.trabajoId,
          titulo: rotulo,
          sinImpresora: r.dato.sinImpresora,
          copia: false,
        });
      }
    } catch {
      // Ni llegó una respuesta (se cortó la red): se avisa; el intento conserva su clave, así que reintentar no imprime dos veces.
      setRespuesta({ ok: false, error: ERROR_SIN_RESPUESTA });
    } finally {
      enVuelo.current = false;
      setPidiendo(false);
    }
  };

  return (
    // El envoltorio deja el botón del ancho de sus vecinos; con el papel a la vista ocupa todo el renglón.
    <div className={estilos["imprimirCuenta"]}>
      <div>
        <Boton
          variante="secundaria"
          // `enviando` y no `deshabilitado`: el foco no se pierde mientras espera.
          enviando={pidiendo}
          alTocar={() => {
            void pedir();
          }}
        >
          {rotulo}
        </Boton>
      </div>
      {respuesta !== null && !respuesta.ok ? <ErrorDeRespuesta error={respuesta.error} /> : null}
      {documento === null ? null : (
        <ImpresionDelDocumento
          key={documento.clave}
          documento={documento}
          textos={impresion.textos}
          textoDeLaCopia={impresion.textos.imprimir}
          acciones={impresion.acciones}
          deshabilitado={false}
          configurarImpresoras={impresion.configurarImpresoras}
          mostrarTitulo={false}
        />
      )}
    </div>
  );
}
