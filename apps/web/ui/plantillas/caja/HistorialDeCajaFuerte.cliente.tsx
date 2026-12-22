"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { texto } from "../../../../../src/capacidades/vocabulario/vocabulario";
import { fechaYHoraParaMostrar } from "../../../../../src/primitivas/tiempo/instante-para-mostrar";
import { Boton } from "../../componentes/Boton.cliente";
import { Campo } from "../../componentes/Campo";
import { EnlaceDeAccion } from "../../componentes/EnlaceDeAccion";
import { Insignia } from "../../componentes/Insignia";
import { formatearImporte } from "../../patrones/formato-fiscal";
import { Texto } from "../../primitivas/Texto";
import { CuerpoDeFormularioDeCaja } from "./CuerpoDeFormularioDeCaja";
import { rutaDelHistorial, type AccionDeCajaFuerte } from "./modelo-de-caja-fuerte";
import estilos from "./PantallaDeCaja.module.css";
import { useEnvioDeCaja } from "./useEnvioDeCaja";

export type FilaDelHistorialEnPantalla = Readonly<{
  id: string;
  clase: string;
  importe: string;
  saldo: string;
  contado: string | null;
  motivo: string | null;
  registradoEn: string;
  quien: string | null;
  anulado: boolean;
  anulable: boolean;
}>;

/** El rótulo de cada movimiento, desde la caja fuerte (lo que recibió y lo que entregó). */
function rotulo(clase: string): string {
  if (clase === "SALDO_INICIAL") return texto({}, "caja.fuerte.saldo_inicial");
  if (clase === "DESDE_LA_CAJA") return texto({}, "caja.fuerte.mov.guardado");
  if (clase === "HACIA_LA_CAJA") return texto({}, "caja.fuerte.mov.sacado");
  if (clase === "CONTEO") return texto({}, "caja.movimiento.ajuste");
  return texto({}, "caja.movimiento.anulacion");
}

/**
 * El historial de una caja fuerte, del más nuevo al más viejo: qué fue, cuándo (hora de Argentina), quién, el importe y el saldo que dejó. «Anular» solo en lo que el servidor dice que se puede (un traspaso
 * con su caja todavía abierta); pide motivo y deja el registro espejo: nada se borra. Repetir el toque no anula dos veces.
 */
export function HistorialDeCajaFuerte({
  cajaFuerteId,
  nombre,
  filas,
  siguiente,
  anular,
}: Readonly<{
  cajaFuerteId: string;
  nombre: string;
  filas: readonly FilaDelHistorialEnPantalla[];
  siguiente: Readonly<{ registradoEn: string; id: string }> | null;
  anular: AccionDeCajaFuerte;
}>) {
  const [anulando, setAnulando] = useState<string | null>(null);
  return (
    <section className={estilos["raiz"]} aria-label={nombre}>
      <strong>{nombre}</strong>
      <ol className={estilos["lista"]}>
        {filas.map((f) => (
          <li key={f.id} className={estilos["linea"]}>
            <div className={estilos["cabecera"]}>
              <strong>{rotulo(f.clase)}</strong>
              <span>{formatearImporte(f.importe)}</span>
            </div>
            <Texto variante="suave">
              {[fechaYHoraParaMostrar(f.registradoEn), f.quien].filter(Boolean).join(" · ")}
            </Texto>
            <Texto variante="suave">
              {`${texto({}, "cuenta_corriente.lista.saldo")}: ${formatearImporte(f.saldo)}`}
            </Texto>
            {f.contado === null ? null : (
              <Texto variante="suave">
                {`${texto({}, "caja.arqueo.contado")}: ${formatearImporte(f.contado)}`}
              </Texto>
            )}
            {f.motivo === null ? null : <Texto variante="suave">{f.motivo}</Texto>}
            {f.anulado ? (
              <Insignia tono="aviso">{texto({}, "caja.estado.anulado")}</Insignia>
            ) : null}
            {f.anulable && anulando !== f.id ? (
              <div className={estilos["acciones"]}>
                <Boton
                  variante="secundaria"
                  alTocar={() => {
                    setAnulando(f.id);
                  }}
                >
                  {texto({}, "ventas.ticket.anular")}
                </Boton>
              </div>
            ) : null}
            {anulando === f.id ? (
              <FormularioDeAnulacion
                movimientoId={f.id}
                anular={anular}
                cerrar={() => {
                  setAnulando(null);
                }}
              />
            ) : null}
          </li>
        ))}
      </ol>
      {siguiente === null ? null : (
        <EnlaceDeAccion
          href={`${rutaDelHistorial(cajaFuerteId)}?antes=${encodeURIComponent(siguiente.registradoEn)}&id=${siguiente.id}`}
          variante="secundaria"
        >
          {texto({}, "ventas.servicio.ver_mas")}
        </EnlaceDeAccion>
      )}
    </section>
  );
}

function FormularioDeAnulacion({
  movimientoId,
  anular,
  cerrar,
}: Readonly<{ movimientoId: string; anular: AccionDeCajaFuerte; cerrar: () => void }>) {
  const router = useRouter();
  const [motivo, setMotivo] = useState("");
  const { envio, enviarCon, rechazo, referenciaIncierta, ocupado } = useEnvioDeCaja<string>(
    (enviado) => anular({ movimientoId, motivo: enviado }),
    () => {
      cerrar();
      router.refresh();
    },
  );
  return (
    <CuerpoDeFormularioDeCaja
      alEnviar={() => {
        enviarCon(motivo);
      }}
      textoDeEnviar={texto({}, "ventas.ticket.anular")}
      puedeEnviar={motivo.trim() !== "" && !envio.bloqueado}
      textoDeCancelar={texto({}, "caja.accion.cancelar")}
      alCancelar={cerrar}
      ocupado={ocupado}
      enCurso={envio.enCurso}
      incierto={envio.estado.tipo === "incierto"}
      referenciaIncierta={referenciaIncierta}
      rechazo={rechazo}
      motivoQueNoPuede={envio.motivoQueNoPuede}
    >
      <Campo
        dato="motivo-de-anulacion-de-traspaso-de-caja-fuerte"
        etiqueta={texto({}, "ventas.ticket.motivo")}
        valor={motivo}
        alCambiar={setMotivo}
        deshabilitado={ocupado}
      />
    </CuerpoDeFormularioDeCaja>
  );
}
