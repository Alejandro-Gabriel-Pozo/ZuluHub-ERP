import { useContext, useRef, useState } from "react";
import { horaParaMostrar } from "../../../../src/primitivas/tiempo/instante-para-mostrar";
import { texto } from "../../../../src/capacidades/vocabulario/vocabulario";
import { Aviso } from "../componentes/Aviso";
import { Boton } from "../componentes/Boton.cliente";
import { ErrorDeRespuesta } from "./ErrorDeRespuesta";
import { Texto } from "../primitivas/Texto";
import { RevisarSiEntro, type ResultadoDeRevisar } from "./revisar-si-entro";
import { useEnLinea } from "./useEnLinea";

/** Las operaciones de dinero cuyo envío puede quedar sin confirmar, cada una con sus textos (dueño, 28/12/2026; DEC-VEN-168). */
export type OperacionEnviada =
  "cobro" | "devolucion" | "anulacion_de_devolucion" | "venta_a_cuenta" | "cargo_a_habitacion";

function textosDelEnvio(operacion: OperacionEnviada) {
  return {
    verificando: texto({}, `ventas.envio.${operacion}_verificando`),
    noFigura: texto({}, `ventas.envio.${operacion}_no_figura`),
    noEntregar: texto({}, "ventas.envio.no_entregues_la_plata"),
  };
}

/**
 * Lo que se dice en la hoja mientras un envío no está confirmado y HAY conexión: primero «Verificando…», y cuando se agotan los reintentos «Todavía no figura… Volvé a tocar…». Sin conexión lo dice la
 * franja. Va junto al botón, para que se vea en un teléfono.
 */
export function AvisoDeEnvio({
  operacion,
  envio,
  enEfectivo = false,
}: Readonly<{
  operacion: OperacionEnviada;
  envio: Readonly<{ estado: Readonly<{ tipo: string }>; sinRespuesta: boolean }>;
  /** La devolución sale en efectivo: además, que no se entregue la plata todavía. */
  enEfectivo?: boolean;
}>) {
  const enLinea = useEnLinea();
  const revisar = useContext(RevisarSiEntro);
  if (envio.estado.tipo !== "incierto") return null;
  // Sin conexión lo dice la franja, pero con efectivo por entregar además se avisa acá: la franja queda detrás de la hoja.
  if (!enLinea) {
    return enEfectivo ? (
      <Aviso tono="aviso">
        <Texto>{textosDelEnvio(operacion).noEntregar}</Texto>
      </Aviso>
    ) : null;
  }
  const t = textosDelEnvio(operacion);
  const dicho = envio.sinRespuesta ? t.noFigura : t.verificando;
  const completo = enEfectivo ? `${dicho} ${t.noEntregar}` : dicho;
  // Solo las ventas se pueden preguntar, y solo cuando ya no reintenta sola.
  if (envio.sinRespuesta && revisar !== undefined && SE_PUEDE_PREGUNTAR.has(operacion)) {
    return <AvisoConRevision dicho={completo} revisar={revisar} />;
  }
  return (
    <Aviso tono="aviso">
      <Texto>{completo}</Texto>
    </Aviso>
  );
}

const SE_PUEDE_PREGUNTAR: ReadonlySet<OperacionEnviada> = new Set([
  "cobro",
  "venta_a_cuenta",
  "cargo_a_habitacion",
]);

/** El aviso con «Ver si entró» (DEC-VEN-170): pregunta sin reenviar y dice a qué hora revisó. Se desmonta si se vuelve a mandar, y con eso olvida lo revisado. */
function AvisoConRevision({
  dicho,
  revisar,
}: Readonly<{ dicho: string; revisar: () => Promise<ResultadoDeRevisar> }>) {
  const [revision, setRevision] = useState<Readonly<{
    resultado: ResultadoDeRevisar;
    hora: string;
  }> | null>(null);
  const [preguntando, setPreguntando] = useState(false);
  const enVuelo = useRef(false);
  const alRevisar = async () => {
    if (enVuelo.current) return;
    enVuelo.current = true;
    setPreguntando(true);
    const resultado = await revisar();
    enVuelo.current = false;
    setPreguntando(false);
    setRevision({ resultado, hora: horaParaMostrar(new Date().toISOString()) });
  };
  return (
    <Aviso
      tono="aviso"
      accion={
        <Boton variante="secundaria" enviando={preguntando} alTocar={() => void alRevisar()}>
          {texto({}, "ventas.envio.ver_si_entro")}
        </Boton>
      }
    >
      <Texto>
        {dicho}
        {revision?.resultado.tipo === "NO_FIGURA"
          ? ` ${texto({}, "ventas.envio.revisado_a_las", { hora: revision.hora })}`
          : null}
      </Texto>
      {revision?.resultado.tipo === "SIN_RESPUESTA" ? (
        <Texto>{texto({}, "ventas.cobro.no_se_pudo_revisar")}</Texto>
      ) : null}
      {revision?.resultado.tipo === "RECHAZADA" ? (
        <ErrorDeRespuesta error={revision.resultado.error} />
      ) : null}
    </Aviso>
  );
}
