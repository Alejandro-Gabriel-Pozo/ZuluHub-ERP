"use client";

import { useEffect, useState } from "react";
import { Campo } from "../../componentes/Campo";
import { CampoImporte } from "../../componentes/CampoImporte";
import { Selector } from "../../componentes/Selector";
import { ErrorDeRespuesta } from "../../patrones/ErrorDeRespuesta";
import type { AccionDeFormulario } from "../../patrones/FormularioDeAccion.cliente";
import { VentanaDeReservas } from "./VentanaDeReservas.cliente";
import type {
  PonerPrecioDeLaTarjeta,
  RepartoParaLaVentana,
  TextosDelPrecio,
  VerElReparto,
} from "./vista-de-la-reserva";
import estilos from "./Reserva.module.css";

/** Cuánto se espera tras la última tecla antes de pedir el reparto, en milisegundos. */
const ESPERA_DEL_REPARTO = 300;

/**
 * «Poner precio»: antes de guardar se ve lo que va a quedar, noche por noche. Con una tarifa lo liga la página; «A mano», el servidor reparte el total escrito y «Guardar» recién se enciende
 * con ese reparto a la vista (y viaja con él: si ya no es lo que quedaría, no se guarda).
 */
export function VentanaDePonerPrecio({
  titulo,
  poner,
  accion,
  textos,
  verElReparto,
}: Readonly<{
  titulo: string;
  poner: Extract<PonerPrecioDeLaTarjeta, { tipo: "VENTANA" }>;
  accion: AccionDeFormulario;
  textos: TextosDelPrecio;
  verElReparto: VerElReparto;
}>) {
  // La primera opción que hay: una tarifa o, sin ninguna, «A mano».
  const [elegida, setElegida] = useState(poner.opciones[0]?.valor ?? "");
  const [total, setTotal] = useState("");
  const [motivo, setMotivo] = useState("");
  const pideMotivo = poner.pideMotivo === true;
  const tarifa = poner.tarifas.find((t) => t.tarifaId === elegida);
  const aMano = tarifa === undefined && poner.aMano;
  // El reparto del total escrito. `para` dice de qué total es: uno de otro total no vale.
  const [visto, setVisto] = useState<Readonly<{
    para: string;
    reparto: RepartoParaLaVentana;
  }> | null>(null);
  const [vuelta, setVuelta] = useState(0);
  // El aviso del último rechazo ya se muestra arriba: el reparto que falla por lo mismo no lo repite.
  const [rechazo, setRechazo] = useState<string | null>(null);
  useEffect(() => {
    if (!aMano || !/\d/.test(total)) return;
    // Una respuesta vieja no pisa a la del total que se ve.
    let vigente = true;
    const espera = setTimeout(() => {
      verElReparto(total).then(
        (reparto) => {
          if (vigente) setVisto({ para: total, reparto });
        },
        () => undefined,
      );
    }, ESPERA_DEL_REPARTO);
    return () => {
      vigente = false;
      clearTimeout(espera);
    };
  }, [aMano, total, vuelta, verElReparto]);
  const reparto = aMano && visto?.para === total ? visto.reparto : null;
  const enviar: AccionDeFormulario = async (previo, datos) => {
    if (reparto?.tipo === "REPARTO") datos.set("visto", JSON.stringify(reparto.visto));
    const resultado = await accion(previo, datos);
    setRechazo(resultado.error?.clave ?? null);
    // Rechazado (por ejemplo, otra persona puso precio a una noche): se vuelve a pedir el reparto.
    if (resultado.error !== null) {
      setVisto(null);
      setVuelta((v) => v + 1);
    }
    return resultado;
  };
  const previa = tarifa ?? (reparto?.tipo === "REPARTO" ? reparto : null);
  return (
    <VentanaDeReservas
      abrir={poner.abrir}
      // Con varias habitaciones, cada botón se distingue por la suya (lo oye el lector de pantalla; no se ve).
      abrirDe={titulo}
      titulo={`${poner.abrir} · ${titulo}`}
      accion={enviar}
      confirmar={textos.guardar}
      cancelar={textos.volver}
      cerrar={textos.cerrar}
      completo={previa !== null && (!pideMotivo || motivo.trim() !== "")}
    >
      {/* Sin tarifas no hay nada que elegir: queda solo el importe. */}
      {poner.tarifas.length === 0 ? null : (
        <Selector
          dato="tarifa-del-precio"
          etiqueta={poner.rotuloDeTarifas}
          nombre="tarifaId"
          valor={elegida}
          alCambiar={setElegida}
          opciones={poner.opciones}
        />
      )}
      {!aMano ? null : (
        <CampoImporte
          dato="total-escrito-a-mano"
          etiqueta={poner.etiquetaDelTotal}
          nombre="total"
          valor={total}
          alCambiar={setTotal}
        />
      )}
      {reparto?.tipo === "CERO" ? <p className={estilos["suave"]}>{poner.cero}</p> : null}
      {reparto?.tipo === "ERROR" && reparto.error.clave !== rechazo ? (
        <ErrorDeRespuesta error={reparto.error} />
      ) : null}
      {previa === null ? null : (
        <>
          {tarifa !== undefined ? null : <p className={estilos["suave"]}>{poner.noches}</p>}
          <dl className={estilos["vistaPrevia"]}>
            {previa.noches.map((n) => (
              <div key={n.fecha}>
                <dt>{n.fecha}</dt>
                <dd>{n.importe}</dd>
              </div>
            ))}
            <div>
              <dt>{textos.total}</dt>
              <dd>{previa.totalParaMostrar}</dd>
            </div>
          </dl>
        </>
      )}
      {!pideMotivo ? null : (
        <Campo
          dato="motivo-del-precio"
          etiqueta={textos.motivo}
          nombre="motivo"
          valor={motivo}
          alCambiar={setMotivo}
          autoComplete="off"
        />
      )}
      {poner.nota === null ? null : <p className={estilos["suave"]}>{poner.nota}</p>}
    </VentanaDeReservas>
  );
}
