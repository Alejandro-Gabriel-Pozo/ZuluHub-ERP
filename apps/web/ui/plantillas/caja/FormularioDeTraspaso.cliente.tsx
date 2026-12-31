"use client";

import { useState } from "react";
import { texto } from "../../../../../src/capacidades/vocabulario/vocabulario";
import { Campo } from "../../componentes/Campo";
import { CampoImporte } from "../../componentes/CampoImporte";
import { Selector } from "../../componentes/Selector";
import { formatearImporte } from "../../patrones/formato-fiscal";
import { Texto } from "../../primitivas/Texto";
import { CuerpoDeFormularioDeCaja } from "./CuerpoDeFormularioDeCaja";
import type { AccionDeCajaFuerte, CajaAbiertaParaTraspasar } from "./modelo-de-caja-fuerte";
import { useEnvioDeCaja } from "./useEnvioDeCaja";

type Valores = Readonly<{ cajaId: string; importe: string; motivo: string }>;

/**
 * «Guardar en caja fuerte» o «Sacar de la caja fuerte»: caja (solo si hay más de una abierta), importe y motivo. Repetir el toque manda la misma clave: es UN solo traspaso. Que no salga más de lo que hay de
 * ninguno de los dos lados lo decide el servidor (y la base); su rechazo se muestra como viene.
 */
export function FormularioDeTraspaso({
  cajaFuerteId,
  sentido,
  cajas,
  registrar,
  alTerminar,
  alCancelar,
}: Readonly<{
  cajaFuerteId: string;
  sentido: "A_LA_FUERTE" | "A_LA_CAJA";
  /** Las cajas con sesión abierta: al menos una. */
  cajas: readonly CajaAbiertaParaTraspasar[];
  registrar: AccionDeCajaFuerte;
  alTerminar: () => void;
  alCancelar: () => void;
}>) {
  const [valores, setValores] = useState<Valores>({
    cajaId: cajas[0]?.cajaId ?? "",
    importe: "",
    motivo: "",
  });
  const { envio, enviarCon, rechazo, referenciaIncierta, ocupado } = useEnvioDeCaja<Valores>(
    (enviados, clave) =>
      registrar({ claveDeIdempotencia: clave, cajaFuerteId, sentido, ...enviados }),
    alTerminar,
  );
  const caja = cajas.find((c) => c.cajaId === valores.cajaId);
  return (
    <CuerpoDeFormularioDeCaja
      alEnviar={() => {
        enviarCon(valores);
      }}
      textoDeEnviar={texto(
        {},
        sentido === "A_LA_FUERTE" ? "caja.fuerte.guardar" : "caja.fuerte.sacar",
      )}
      puedeEnviar={
        caja !== undefined &&
        valores.importe !== "" &&
        valores.motivo.trim() !== "" &&
        !envio.bloqueado
      }
      textoDeCancelar={texto({}, "caja.accion.cancelar")}
      alCancelar={alCancelar}
      ocupado={ocupado}
      enCurso={envio.enCurso}
      incierto={envio.estado.tipo === "incierto"}
      referenciaIncierta={referenciaIncierta}
      rechazo={rechazo}
      motivoQueNoPuede={envio.motivoQueNoPuede}
    >
      {cajas.length > 1 ? (
        <Selector
          dato="caja-del-traspaso-de-caja-fuerte"
          etiqueta={texto({}, "caja.pantalla.titulo")}
          valor={valores.cajaId}
          alCambiar={(cajaId) => {
            setValores((v) => ({ ...v, cajaId }));
          }}
          opciones={cajas.map((c) => ({ valor: c.cajaId, etiqueta: c.nombre }))}
          deshabilitado={ocupado}
        />
      ) : null}
      {caja === undefined || caja.efectivo === null ? null : (
        <Texto variante="suave">
          {`${texto({}, "caja.fuerte.efectivo_en_la_caja")}: ${formatearImporte(caja.efectivo.monto)}`}
        </Texto>
      )}
      <CampoImporte
        dato="importe-de-traspaso-de-caja-fuerte"
        etiqueta={texto({}, "ventas.cobro.importe")}
        valor={valores.importe}
        alCambiar={(importe) => {
          setValores((v) => ({ ...v, importe }));
        }}
        deshabilitado={ocupado}
      />
      <Campo
        dato="motivo-de-traspaso-de-caja-fuerte"
        etiqueta={texto({}, "ventas.ticket.motivo")}
        valor={valores.motivo}
        alCambiar={(motivo) => {
          setValores((v) => ({ ...v, motivo }));
        }}
        deshabilitado={ocupado}
      />
    </CuerpoDeFormularioDeCaja>
  );
}
