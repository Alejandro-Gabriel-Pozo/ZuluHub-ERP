"use client";

import { useEffect, useRef, useState } from "react";
import type { ErrorPublico, Respuesta } from "../../../../../src/capacidades/experiencia/respuesta";
import { Boton } from "../../componentes/Boton.cliente";
import { ErrorDeRespuesta } from "../../patrones/ErrorDeRespuesta";
import { HojaDeCerrarSinConsumo } from "./HojaDeCerrarSinConsumo.cliente";
import {
  ImpresionDelDocumento,
  type AccionesDeImpresion,
  type PropsDeImpresionDelDocumento,
} from "./ImpresionDelDocumento.cliente";
import type { PlatoArmado, TextosDeLaMesa } from "./modelo-de-la-mesa";
import estilos from "./PantallaDeLaMesa.module.css";

/** Lo que devuelve el servidor al cerrar: un aviso «no preparar» por cada plato que ya estaba en cocina. */
export type CierreHecho = Readonly<{
  avisos: readonly Readonly<{ avisoId: string; trabajoId: string; sinImpresora: boolean }>[];
  yaExistia: boolean;
}>;
type Accion = (pedido: unknown) => Promise<Respuesta<CierreHecho>>;

type Ejecutar = <R>(
  accion: (pedido: unknown) => Promise<Respuesta<R>>,
  pedido: unknown,
  alTerminar: (dato: R) => void,
) => Promise<void>;

type Cuenta = Readonly<{ cuentaId: string; platos: readonly PlatoArmado[] }>;

export type PropsDeCerrarSinConsumo = Readonly<{
  /** `null`: la persona no tiene el permiso (ayuda: el servidor decide). */
  accion: Accion | null;
  textos: TextosDeLaMesa;
  ocupado: boolean;
  error: ErrorPublico | null;
  /** Se llama al abrir la confirmación: lo que volvió mal de OTRA acción no es de esta. */
  olvidarElError: () => void;
  ejecutar: Ejecutar;
  recargar: () => void;
  impresion: Pick<
    PropsDeImpresionDelDocumento,
    "textos" | "acciones" | "deshabilitado" | "configurarImpresoras"
  >;
}>;

/**
 * «Cerrar cuenta sin consumo» (DEC-SAL-021): el botón de una cuenta con platos, su confirmación y los avisos a cocina que salen. Vive en la pantalla de la mesa (no dentro de la cuenta) para que los avisos
 * sigan a la vista cuando la cuenta ya no está. Los avisos se imprimen DE A UNO: el siguiente aparece cuando el dispositivo declaró el anterior (sin impresora, todos a la vista). Sin textos propios.
 */
export function useCerrarSinConsumo({
  accion,
  textos,
  ocupado,
  error,
  olvidarElError,
  ejecutar,
  recargar,
  impresion,
}: PropsDeCerrarSinConsumo) {
  const [cerrando, setCerrando] = useState<Cuenta | null>(null);
  const [avisos, setAvisos] = useState<CierreHecho["avisos"]>([]);
  const [aLaVista, setALaVista] = useState(1);
  // Los avisos a cocina se ven y reciben el foco apenas salen: quien cierra tiene que saber si la cocina se enteró.
  const losAvisos = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (avisos.length > 0) losAvisos.current?.focus();
  }, [avisos]);
  // Cerrada la confirmación, el «la cuenta cambió» se lee arriba, a la vista y con el foco (no abajo, junto al botón que quedó).
  const cambio = cerrando === null && error?.codigo === "SALON_CUENTA_CAMBIO" ? error : null;
  const elCambio = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (cambio !== null) elCambio.current?.focus();
  }, [cambio]);
  // Si la cuenta cambió mientras se confirmaba, se cierra la confirmación (lo que mostraba es viejo) y se recarga: al reabrirla se mandan los platos de ahora.
  const cerrar: Accion | null =
    accion === null
      ? null
      : async (pedido) => {
          const respuesta = await accion(pedido);
          if (!respuesta.ok && respuesta.error.codigo === "SALON_CUENTA_CAMBIO") {
            setCerrando(null);
            recargar();
          }
          return respuesta;
        };

  const boton = (cuentaId: string | null, platos: readonly PlatoArmado[]) =>
    accion === null ||
    cuentaId === null ||
    platos.length === 0 ||
    // Con la parte de un plato compartido todavía no se ofrece (el servidor también lo rechaza).
    platos.some((p) => p.compartida) ? null : (
      <div>
        <Boton
          variante="secundaria"
          deshabilitado={ocupado}
          alTocar={() => {
            olvidarElError();
            setCerrando({ cuentaId, platos });
          }}
        >
          {textos.cerrarSinConsumo}
        </Boton>
      </div>
    );

  const acciones: AccionesDeImpresion = {
    ...impresion.acciones,
    declarar: async (pedido) => {
      const respuesta = await impresion.acciones.declarar(pedido);
      const hecho = (pedido as { trabajoId?: unknown }).trabajoId;
      const i = avisos.findIndex((a) => a.trabajoId === hecho);
      if (i >= 0) setALaVista((n) => Math.max(n, i + 2));
      return respuesta;
    },
  };
  const sinImpresora = avisos.every((a) => a.sinImpresora);

  const hoja = (
    <>
      {cambio === null ? null : (
        <div ref={elCambio} tabIndex={-1}>
          <ErrorDeRespuesta error={cambio} />
        </div>
      )}
      {avisos.length === 0 ? null : (
        <div ref={losAvisos} tabIndex={-1} className={estilos["impresion"]}>
          {avisos.slice(0, sinImpresora ? avisos.length : aLaVista).map((a) => (
            <ImpresionDelDocumento
              key={a.avisoId}
              {...impresion}
              acciones={acciones}
              textoDeLaCopia={textos.reimprimir}
              documento={{
                clave: a.avisoId,
                tipo: "ANULACION",
                documentoId: a.avisoId,
                trabajoId: a.trabajoId,
                titulo: textos.itemAnulado,
                sinImpresora: a.sinImpresora,
                copia: false,
              }}
            />
          ))}
        </div>
      )}
      {cerrando === null || cerrar === null ? null : (
        <HojaDeCerrarSinConsumo
          textos={textos}
          ocupado={ocupado}
          error={error}
          alCancelar={() => {
            setCerrando(null);
          }}
          alConfirmar={(motivo) => {
            void ejecutar(
              cerrar,
              {
                cuentaId: cerrando.cuentaId,
                motivo,
                lineasVistas: cerrando.platos.map((p) => p.id),
              },
              (dato) => {
                setCerrando(null);
                setALaVista(1);
                setAvisos(dato.avisos);
                recargar();
              },
            );
          }}
        />
      )}
    </>
  );
  // `muestraElError`: el error general ya se lee acá; la pantalla no lo repite.
  return { boton, hoja, muestraElError: cambio !== null };
}
