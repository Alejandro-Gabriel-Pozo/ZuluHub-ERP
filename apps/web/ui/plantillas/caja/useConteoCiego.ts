import { useRouter } from "next/navigation";
import { useState } from "react";
import type { ErrorPublico, Respuesta } from "../../../../../src/capacidades/experiencia/respuesta";
import type { CodigoDeCaja } from "../../../../../src/capacidades/experiencia/respuesta-de-caja";
import { texto } from "../../../../../src/capacidades/vocabulario/vocabulario";
import type { ImporteJson } from "../../../../../src/primitivas/dinero/importe";
import { useEsperaTrasElAviso } from "../../patrones/useEsperaTrasElAviso";
import {
  claveDeLinea,
  type ConteoDeLaCaja,
  type EstadoDelConteo,
  type FilaDeMedio,
} from "./modelo-de-conteo-de-caja";
import { useEnvioDeCaja, type EnvioDeCaja } from "./useEnvioDeCaja";
import { armarElPedidoDeDeclaracion } from "./pedidos-de-caja";

type LineaConfirmada = Readonly<{
  medioDePagoId: string;
  cuentaDeCobroId: string | null;
  esperado: ImporteJson;
}>;

type Confirmado = Readonly<{ arqueo: readonly LineaConfirmada[]; declaraciones: number }>;

type PedidoDeDeclaracion = ReturnType<typeof armarElPedidoDeDeclaracion>;

/** Los rechazos que dicen que la pantalla quedó vieja: se descarta lo confirmado y se vuelve a leer. Lo escrito se conserva. */
const RECHAZOS_DE_PANTALLA_VIEJA: ReadonlySet<string> = new Set([
  "CAJA_CONTEO_CAMBIO",
  "CAJA_FALTA_CONFIRMAR_EL_CONTEO",
] satisfies CodigoDeCaja[]);

export type ConteoCiego = Readonly<{
  /** Lo que se dibuja: antes de confirmar, sin lo esperado; después, con lo esperado que devolvió el servidor. */
  visible: ConteoDeLaCaja;
  /** El conteo ciego está encendido y este conteo todavía no se confirmó: el botón principal es «Confirmar conteo». */
  porConfirmar: boolean;
  confirmado: boolean;
  /** «Falta contar: …» mientras quede algo sin escribir; un cero escrito vale. */
  falta: string | undefined;
  envio: EnvioDeCaja<PedidoDeDeclaracion>;
  confirmar: () => void;
  volverAContar: () => void;
  descartarSiQuedoVieja: (rechazo: ErrorPublico) => void;
  esDePantallaVieja: (rechazo: ErrorPublico | null) => boolean;
  /** Un doble toque en «Confirmar conteo» no cierra: el segundo toque cae sobre «Cerrar caja» antes de que nadie haya leído lo esperado. */
  enEspera: () => boolean;
}>;

export function useConteoCiego({
  conteo,
  sesionId,
  filas,
  estado,
  totalDelEfectivo,
  confirmarConteo,
}: Readonly<{
  conteo: ConteoDeLaCaja;
  sesionId: string;
  filas: readonly FilaDeMedio[];
  estado: EstadoDelConteo;
  totalDelEfectivo: string | null;
  confirmarConteo: (pedido: unknown) => Promise<Respuesta<unknown>>;
}>): ConteoCiego {
  const router = useRouter();
  const ciego = conteo.conteoCiego === true;
  const [confirmacion, setConfirmacion] = useState<Confirmado | null>(null);
  const [anteriores, setAnteriores] = useState(0);
  const confirmado = ciego ? confirmacion : null;
  const enEspera = useEsperaTrasElAviso(confirmado);

  const esDePantallaVieja = (rechazo: ErrorPublico | null) =>
    rechazo !== null && RECHAZOS_DE_PANTALLA_VIEJA.has(rechazo.codigo);
  const descartarSiQuedoVieja = (rechazo: ErrorPublico) => {
    if (!esDePantallaVieja(rechazo)) return;
    setConfirmacion(null);
    router.refresh();
  };
  const envio = useEnvioDeCaja<PedidoDeDeclaracion>(
    async (pedido, intento) => {
      const respuesta = await confirmarConteo({ ...pedido, intento });
      if (respuesta.ok) {
        const dato = respuesta.dato as Confirmado;
        setConfirmacion(dato);
        setAnteriores(dato.declaraciones);
      } else {
        descartarSiQuedoVieja(respuesta.error);
      }
      return respuesta;
    },
    () => undefined,
  );

  const esperados = new Map(
    (confirmado?.arqueo ?? []).map((l) => [
      claveDeLinea(l.medioDePagoId, l.cuentaDeCobroId),
      l.esperado,
    ]),
  );
  const visible: ConteoDeLaCaja = !ciego
    ? conteo
    : {
        ...conteo,
        lineas: conteo.lineas.map((l) => ({
          ...l,
          esperado: esperados.get(claveDeLinea(l.medioDePagoId, l.cuentaDeCobroId)) ?? null,
        })),
      };

  const sinContar = [
    ...(totalDelEfectivo === null ? [texto({}, "caja.medios.tipo.efectivo")] : []),
    ...filas
      .filter((f) => (estado.contados[f.clave] ?? "") === "")
      .map((f) => (f.cuenta === null ? f.titulo : `${f.titulo} · ${f.cuenta}`)),
  ];

  return {
    visible,
    porConfirmar: ciego && confirmado === null,
    confirmado: confirmado !== null,
    falta:
      ciego && confirmado === null && sinContar.length > 0
        ? texto({}, "caja.conteo.falta", { medio: sinContar.join(", ") })
        : undefined,
    envio,
    confirmar: () => {
      envio.enviarCon(
        armarElPedidoDeDeclaracion(
          sesionId,
          conteo.denominaciones,
          filas,
          estado,
          Math.max(anteriores, conteo.declaraciones ?? 0),
        ),
      );
    },
    volverAContar: () => {
      if (enEspera()) return;
      setConfirmacion(null);
    },
    descartarSiQuedoVieja,
    esDePantallaVieja,
    enEspera,
  };
}
