"use client";

import { useState, type ReactNode } from "react";
import type { Respuesta } from "../../../../../src/capacidades/experiencia/respuesta";
import { texto } from "../../../../../src/capacidades/vocabulario/vocabulario";
import { Campo } from "../../componentes/Campo";
import { CampoImporte } from "../../componentes/CampoImporte";
import { Selector } from "../../componentes/Selector";
import { CuerpoDeFormularioDeCaja } from "./CuerpoDeFormularioDeCaja";
import { useAvisoDeEfectivoNegativo } from "./efectivo-negativo";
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
  campoAntes,
}: Readonly<{
  cajaId: string;
  ingresoId: string;
  medios: readonly MedioDelIngreso[];
  devolver: (pedido: unknown) => Promise<Respuesta<unknown>>;
  alDevolver: () => void;
  alCancelar: () => void;
  /** Lo que se elige antes que el medio (la caja, desde la cuenta de una estadía). Con `cajaId` vacío no se envía. */
  campoAntes?: ((ocupado: boolean) => ReactNode) | undefined;
}>) {
  const [valores, setValores] = useState<ValoresDeLaDevolucion>(DEVOLUCION_VACIA);
  const { envio, enviarCon, rechazo, referenciaIncierta, ocupado } = useEnvioDeCaja<
    Readonly<{ valores: ValoresDeLaDevolucion; confirma: boolean }>
  >(
    (enviado, clave) =>
      devolver({
        ...armarElPedidoDeDevolucionDeIngreso(clave, cajaId, ingresoId, enviado.valores),
        ...(enviado.confirma ? { confirmaEfectivoNegativo: true } : {}),
      }),
    alDevolver,
  );
  const aviso = useAvisoDeEfectivoNegativo(rechazo, { ...valores, cajaId });
  const cambiar = (cambio: Partial<ValoresDeLaDevolucion>) => {
    setValores((anteriores) => ({ ...anteriores, ...cambio }));
  };
  const medio = medios.find((m) => m.medioDePagoId === valores.medioDePagoId);
  return (
    <CuerpoDeFormularioDeCaja
      alEnviar={() => {
        if (!aviso.alEnviar()) return;
        enviarCon({ valores, confirma: aviso.activo });
      }}
      textoDeEnviar={
        aviso.activo ? aviso.textoDeRegistrarIgual : texto({}, "ventas.ticket.devolver")
      }
      puedeEnviar={cajaId !== "" && puedeDevolverElIngreso(valores) && !envio.bloqueado}
      textoDeCancelar={aviso.activo ? aviso.textoDeCorregir : texto({}, "caja.accion.cancelar")}
      alCancelar={aviso.activo ? aviso.corregir : alCancelar}
      ocupado={ocupado}
      enCurso={envio.enCurso}
      incierto={envio.estado.tipo === "incierto"}
      referenciaIncierta={referenciaIncierta}
      rechazo={aviso.rechazo}
      despuesDelRechazo={aviso.indicacion}
      motivoQueNoPuede={envio.motivoQueNoPuede}
      enfocarAlAbrir
    >
      {campoAntes?.(ocupado)}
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
