"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import type { ErrorPublico, Respuesta } from "../../../../../src/capacidades/experiencia/respuesta";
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
  vigente: Readonly<{ id: string; importe: string; fecha: string; conCobros: boolean }> | null;
  largoDelMotivo: number;
  textos: Readonly<{
    titulo: string;
    cargar: string;
    anular: string;
    conCobros: string;
    cambio: string;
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
  // Cada estado releído es un formulario nuevo, con su clave nueva; el rechazo sobrevive a la relectura, con lo que se veía al mandar.
  const [rechazado, setRechazado] = useState<Rechazado | null>(null);
  return (
    <Formulario
      key={props.vigente?.id ?? "sin-cargar"}
      {...props}
      rechazado={rechazado}
      recordar={setRechazado}
    />
  );
}

type Rechazado = Readonly<{ error: ErrorPublico; visto: string | null }>;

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
  largoDelMotivo,
  rechazado,
  recordar,
}: PropsDePantallaDeSaldoInicial &
  Readonly<{ rechazado: Rechazado | null; recordar: (r: Rechazado | null) => void }>) {
  const router = useRouter();
  const [escrito, setEscrito] = useState("");
  const { envio, enviar, inesperado } = useEnvioDelPedido<Hecho>({
    mandar: vigente === null ? cargar : anular,
    textos: conexion,
    esperaEntreVerificacionesMs,
  });
  const rechazo = envio.estado.tipo === "rechazado" ? envio.estado.rechazo : null;
  const visto = vigente?.id ?? null;
  // El formulario que mandó es el que recuerda: el nuevo (otra clave) nace sin estado de envío.
  useEffect(() => {
    if (rechazo !== null) recordar({ error: rechazo, visto });
  }, [rechazo, visto, recordar]);
  const terminado = envio.estado.tipo === "hecho" || rechazo !== null;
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
          largoMaximo={largoDelMotivo}
          deshabilitado={congelado}
        />
      )}
      {rechazado === null ? null : rechazado.visto !== visto ? (
        // Lo que se veía al mandar ya no es lo que hay: otra persona lo cambió.
        <Aviso tono="aviso">{textos.cambio}</Aviso>
      ) : (
        <ErrorDeRespuesta error={rechazado.error} />
      )}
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
            recordar(null);
            enviar(
              vigente === null
                ? { clienteId, monto: escrito }
                : { clienteId, saldoInicialId: vigente.id, motivo: escrito.trim() },
            );
          }}
        >
          {vigente === null ? textos.cargar : textos.anular}
        </Boton>
      </div>
    </div>
  );
}
