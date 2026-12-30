"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import type { Respuesta } from "../../../../../src/capacidades/experiencia/respuesta";
import { Aviso } from "../../componentes/Aviso";
import { Boton } from "../../componentes/Boton.cliente";
import { Campo } from "../../componentes/Campo";
import { CampoImporte } from "../../componentes/CampoImporte";
import { EnlaceDeAccion } from "../../componentes/EnlaceDeAccion";
import { ErrorDeRespuesta } from "../../patrones/ErrorDeRespuesta";
import { formatearFecha, formatearImporte } from "../../patrones/formato-fiscal";
import { esImporteValido } from "../cobrar/modelo-de-cobro";
import { useEnvioDelPedido } from "../cobrar/useEnvioDelPedido.cliente";
import estilos from "./CuentaCorriente.module.css";

type Hecho = Readonly<{ yaExistia: boolean }>;
type Accion = (pedido: unknown) => Promise<Respuesta<Hecho>>;

export type PropsDePantallaDeSaldoInicial = Readonly<{
  clienteId: string;
  nombre: string;
  /** El saldo inicial vigente; `null`: todavía no se cargó. */
  vigente: Readonly<{ importe: string; fecha: string; conCobros: boolean }> | null;
  textos: Readonly<{
    titulo: string;
    cargar: string;
    anular: string;
    conCobros: string;
    importe: string;
    motivo: string;
    verCuenta: string;
  }>;
  conexion: Readonly<{ sinConexion: string; verificando: string; enviando: string }>;
  cargar: Accion;
  anular: Accion;
  hrefDeLaFicha: string;
  esperaEntreVerificacionesMs?: number | undefined;
}>;

/**
 * «Saldo inicial» de un cliente (0277): lo que ya debía al empezar a usar el sistema. Se carga una vez; si está mal, se anula con motivo y se carga de nuevo (nada se borra). Cada envío lleva su clave de
 * idempotencia y, al terminar (bien o rechazado, porque otra persona pudo haberlo cargado), la página se relee. El servidor decide todo.
 */
export function PantallaDeSaldoInicial(props: PropsDePantallaDeSaldoInicial) {
  // Cada estado releído es un formulario nuevo, con su clave nueva.
  return <Formulario key={props.vigente?.fecha ?? "sin-cargar"} {...props} />;
}

function Formulario({
  clienteId,
  nombre,
  vigente,
  textos,
  conexion,
  cargar,
  anular,
  hrefDeLaFicha,
  esperaEntreVerificacionesMs,
}: PropsDePantallaDeSaldoInicial) {
  const router = useRouter();
  const [escrito, setEscrito] = useState("");
  const { envio, enviar, inesperado } = useEnvioDelPedido<Hecho>({
    mandar: vigente === null ? cargar : anular,
    textos: conexion,
    esperaEntreVerificacionesMs,
  });
  const terminado = envio.estado.tipo === "hecho" || envio.estado.tipo === "rechazado";
  useEffect(() => {
    if (terminado) router.refresh();
  }, [terminado, router]);
  const hecho = envio.estado.tipo === "hecho";
  const congelado = envio.enCurso || envio.estado.tipo === "incierto" || hecho;
  const puede =
    vigente === null
      ? esImporteValido(escrito) && Number(escrito) > 0
      : !vigente.conCobros && escrito.trim() !== "";

  return (
    <div className={estilos["cuerpo"]}>
      <dl className={estilos["condiciones"]}>
        <div>
          <dt>{nombre}</dt>
          <dd>
            {vigente === null
              ? textos.titulo
              : `${textos.titulo} ${formatearImporte(vigente.importe)} · ${formatearFecha(vigente.fecha)}`}
          </dd>
        </div>
      </dl>
      {vigente === null ? (
        <CampoImporte
          dato="importe-del-saldo-inicial"
          etiqueta={textos.importe}
          valor={escrito}
          alCambiar={setEscrito}
          deshabilitado={congelado}
        />
      ) : vigente.conCobros ? (
        <Aviso tono="aviso">{textos.conCobros}</Aviso>
      ) : (
        <Campo
          dato="motivo-de-anulacion-del-saldo-inicial"
          etiqueta={textos.motivo}
          valor={escrito}
          alCambiar={setEscrito}
          autoComplete="off"
          deshabilitado={congelado}
        />
      )}
      {envio.estado.tipo === "rechazado" ? <ErrorDeRespuesta error={envio.estado.rechazo} /> : null}
      {inesperado === null ? null : <ErrorDeRespuesta error={inesperado} />}
      <div className={estilos["acciones"]}>
        <EnlaceDeAccion href={hrefDeLaFicha} variante="secundaria">
          {textos.verCuenta}
        </EnlaceDeAccion>
        <Boton
          variante={vigente === null ? "primaria" : "peligro"}
          deshabilitado={!puede || hecho || envio.bloqueado}
          motivo={envio.motivoQueNoPuede}
          enviando={envio.enCurso}
          textoEnviando={conexion.enviando}
          alTocar={() => {
            if (!puede) return;
            enviar(
              vigente === null
                ? { clienteId, monto: escrito }
                : { clienteId, motivo: escrito.trim() },
            );
          }}
        >
          {vigente === null ? textos.cargar : textos.anular}
        </Boton>
      </div>
    </div>
  );
}
