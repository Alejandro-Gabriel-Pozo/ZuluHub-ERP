"use client";

import { useState } from "react";
import type { Respuesta } from "../../../../../src/capacidades/experiencia/respuesta";
import { texto } from "../../../../../src/capacidades/vocabulario/vocabulario";
import { Campo } from "../../componentes/Campo";
import { CampoImporte } from "../../componentes/CampoImporte";
import { Selector } from "../../componentes/Selector";
import { CuerpoDeFormularioDeCaja } from "./CuerpoDeFormularioDeCaja";
import {
  DEVOLUCION_VACIA,
  armarElPedidoDeDevolucionDeIngreso,
  nombreDelMedioDelIngreso,
  puedeDevolverElIngreso,
  type MedioDelIngreso,
  type ValoresDeLaDevolucion,
} from "./modelo-de-ingreso-de-dinero";
import { useEnvioDeCaja } from "./useEnvioDeCaja";

/**
 * La hoja «Devolver» de un ingreso de dinero: por qué medio sale la plata (cualquiera activo), cuánto y el motivo. El doble toque es una sola devolución (`useEnvioDeCaja`). El permiso, el tope
 * (lo cobrado menos lo ya devuelto) y el efectivo que no alcanza los decide el servidor al enviar.
 */
export function HojaDeDevolverElIngreso({
  cajaId,
  ingresoId,
  medios,
  devolver,
  alDevolver,
  alCancelar,
}: Readonly<{
  cajaId: string;
  ingresoId: string;
  medios: readonly MedioDelIngreso[];
  devolver: (pedido: unknown) => Promise<Respuesta<unknown>>;
  alDevolver: () => void;
  alCancelar: () => void;
}>) {
  const [valores, setValores] = useState<ValoresDeLaDevolucion>(DEVOLUCION_VACIA);
  const { envio, enviarCon, rechazo, referenciaIncierta, ocupado } =
    useEnvioDeCaja<ValoresDeLaDevolucion>(
      (enviado, clave) =>
        devolver(armarElPedidoDeDevolucionDeIngreso(clave, cajaId, ingresoId, enviado)),
      alDevolver,
    );
  const cambiar = (cambio: Partial<ValoresDeLaDevolucion>) => {
    setValores((anteriores) => ({ ...anteriores, ...cambio }));
  };
  const medio = medios.find((m) => m.medioDePagoId === valores.medioDePagoId);
  return (
    <CuerpoDeFormularioDeCaja
      alEnviar={() => {
        enviarCon(valores);
      }}
      textoDeEnviar={texto({}, "ventas.ticket.devolver")}
      puedeEnviar={puedeDevolverElIngreso(valores) && !envio.bloqueado}
      textoDeCancelar={texto({}, "caja.accion.cancelar")}
      alCancelar={alCancelar}
      ocupado={ocupado}
      enCurso={envio.enCurso}
      incierto={envio.estado.tipo === "incierto"}
      referenciaIncierta={referenciaIncierta}
      rechazo={rechazo}
      motivoQueNoPuede={envio.motivoQueNoPuede}
      enfocarAlAbrir
    >
      <Selector
        dato="medio-de-cobro"
        etiqueta={texto({}, "ventas.cobro.medio")}
        textoDeElegir={texto({}, "selector.elegir_una_opcion")}
        valor={valores.medioDePagoId}
        alCambiar={(medioDePagoId) => {
          cambiar({ medioDePagoId, cuentaDeCobroId: "" });
        }}
        opciones={medios.map((m) => ({
          valor: m.medioDePagoId,
          etiqueta: nombreDelMedioDelIngreso(m),
        }))}
        deshabilitado={ocupado}
      />
      {medio === undefined || medio.cuentas.length === 0 ? null : (
        <Selector
          dato="cuenta-de-cobro"
          etiqueta={texto({}, "ventas.cobro.cuenta_de_cobro")}
          textoDeElegir={texto({}, "selector.elegir_una_opcion")}
          valor={valores.cuentaDeCobroId}
          alCambiar={(cuentaDeCobroId) => {
            cambiar({ cuentaDeCobroId });
          }}
          opciones={medio.cuentas.map((c) => ({ valor: c.cuentaDeCobroId, etiqueta: c.nombre }))}
          deshabilitado={ocupado}
        />
      )}
      <CampoImporte
        dato="importe-de-devolucion"
        etiqueta={texto({}, "ventas.cobro.importe")}
        valor={valores.importe}
        alCambiar={(importe) => {
          cambiar({ importe });
        }}
        deshabilitado={ocupado}
      />
      <Campo
        dato="motivo-de-devolucion"
        etiqueta={texto({}, "ventas.ticket.motivo")}
        valor={valores.motivo}
        alCambiar={(motivo) => {
          cambiar({ motivo });
        }}
        deshabilitado={ocupado}
      />
    </CuerpoDeFormularioDeCaja>
  );
}
