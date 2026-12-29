"use client";

import type { PedidoDeEmision } from "./pedido-de-emision";
import { useEffect, useRef, useState } from "react";
import type { ErrorPublico, Respuesta } from "../../../../../src/capacidades/experiencia/respuesta";
import type { EstadiaParaFacturar, Seleccion } from "./modelo-de-factura-de-estadia";

/** Lo que se muestra si el pedido de la vista previa no tuvo respuesta: solo lee, así que reintentar es seguro. */
const SIN_RESPUESTA: ErrorPublico = {
  codigo: "ERROR_INTERNO",
  clave: "error.inesperado",
  presentacion: "INESPERADO",
};
const CAMBIARON_LOS_DATOS = "FISCAL_VERSION_DESACTUALIZADA";
/** En esta pantalla ese código es «lo elegido ya no está pendiente»: lo dice el texto aprobado por el dueño para la estadía. */
const YA_FACTURADA = "fiscal.pantalla.estadia_ya_facturada";

type Opciones = Readonly<{
  estadiaId: string;
  /** La vista previa de todo lo pendiente con la que se abrió la pantalla. */
  estadia: EstadiaParaFacturar;
  verVista: (entrada: unknown) => Promise<Respuesta<EstadiaParaFacturar>>;
  /** El rechazo de la emisión, si lo hay. */
  rechazo: ErrorPublico | null;
  /** Se releyó la cuenta porque otra persona la cambió: la pantalla vuelve a elegir. */
  alCambiarLosDatos: () => void;
}>;

/**
 * Lo que la pantalla de «facturar la estadía» lee del servidor: qué está pendiente, qué se eligió y la vista previa de lo elegido. Si al previsualizar o al emitir resulta que otra persona facturó o
 * anuló algo, vuelve a leer la cuenta, conserva lo que seguía elegido y deja el aviso; sin nada pendiente, se sale.
 */
export function useLecturaDeLaEstadia({
  estadiaId,
  estadia,
  verVista,
  rechazo,
  alCambiarLosDatos,
}: Opciones) {
  const [leida, setLeida] = useState(estadia);
  const [vista, setVista] = useState(estadia);
  const [seleccion, setSeleccion] = useState<Seleccion>({
    noches: estadia.pendientes.noches.map((n) => n.noche),
    consumos: estadia.pendientes.consumos.map((c) => c.cargoId),
  });
  const [leyendo, setLeyendo] = useState(false);
  const [error, setError] = useState<ErrorPublico | null>(null);
  const [todoFacturado, setTodoFacturado] = useState<ErrorPublico | null>(null);

  async function releer(rechazado: ErrorPublico): Promise<void> {
    const aviso: ErrorPublico = { ...rechazado, clave: YA_FACTURADA };
    const respuesta = await verVista({ estadiaId });
    if (!respuesta.ok) {
      setError(respuesta.error);
      return;
    }
    const { noches, consumos } = respuesta.dato.pendientes;
    if (noches.length + consumos.length === 0) {
      setTodoFacturado(aviso);
      return;
    }
    setLeida(respuesta.dato);
    setVista(respuesta.dato);
    setSeleccion((previa) => ({
      noches: previa.noches.filter((n) => noches.some((p) => p.noche === n)),
      consumos: previa.consumos.filter((c) => consumos.some((p) => p.cargoId === c)),
    }));
    alCambiarLosDatos();
    setError(aviso);
  }

  const releerAhora = useRef(releer);
  useEffect(() => {
    releerAhora.current = releer;
  });
  const rechazoPorCambio = rechazo?.codigo === CAMBIARON_LOS_DATOS ? rechazo : null;
  useEffect(() => {
    if (rechazoPorCambio === null) return;
    releerAhora.current(rechazoPorCambio).catch(() => {
      setError(SIN_RESPUESTA);
    });
  }, [rechazoPorCambio]);

  return {
    leida,
    vista,
    seleccion,
    leyendo,
    error,
    /** Al releer no quedó nada por facturar: la pantalla muestra solo este aviso (y «volver», que es de la página). */
    todoFacturado,
    elegir: setSeleccion,
    olvidarElError: () => {
      setError(null);
    },
    /** Pide la vista previa de lo elegido; `true` si quedó lista para revisar. */
    async previsualizar(receptor: PedidoDeEmision["receptor"]): Promise<boolean> {
      setLeyendo(true);
      try {
        const respuesta = await verVista({ estadiaId, ...seleccion, receptor });
        if (respuesta.ok) {
          setVista(respuesta.dato);
          return true;
        }
        if (respuesta.error.codigo === CAMBIARON_LOS_DATOS) await releer(respuesta.error);
        else setError(respuesta.error);
      } catch {
        setError(SIN_RESPUESTA);
      } finally {
        setLeyendo(false);
      }
      return false;
    },
  };
}
