"use client";

import { useRef, useState } from "react";
import type { Respuesta } from "../../../../../src/capacidades/experiencia/respuesta";
import { texto } from "../../../../../src/capacidades/vocabulario/vocabulario";
import { Campo } from "../../componentes/Campo";
import { CampoImporte } from "../../componentes/CampoImporte";
import { Selector } from "../../componentes/Selector";
import { hayCambios } from "../../patrones/AvisoDeCambiosSinGuardar.cliente";
import { CuerpoDeFormularioDeCaja } from "./CuerpoDeFormularioDeCaja";
import {
  INGRESO_VACIO,
  armarElPedidoDeIngreso,
  nombreDelMedioDelIngreso,
  puedeRegistrarElIngreso,
  type MedioDelIngreso,
  type ValoresDelIngreso,
} from "./modelo-de-ingreso-de-dinero";
import { useEnvioDeCaja } from "./useEnvioDeCaja";

/** Lo que el servidor devolvió al registrar: con eso se arma el resultado y se ofrece anular. */
export type IngresoRegistrado = Readonly<{
  movimientoDeDineroId: string;
  sinIdentificar: boolean;
  valores: ValoresDelIngreso;
}>;

export type PropsDeFormularioDeIngresoDeDinero = Readonly<{
  cajaId: string;
  medios: readonly MedioDelIngreso[];
  /** La acción del servidor `registrarIngresoDeDineroAccion`: recibe el pedido con la clave del intento. */
  registrar: (pedido: unknown) => Promise<Respuesta<unknown>>;
  alRegistrar: (ingreso: IngresoRegistrado) => void;
  alCancelar: () => void;
}>;

type Envio = Readonly<{ valores: ValoresDelIngreso; confirma: boolean }>;

/** Lo mínimo que se lee de la respuesta del servidor. */
function leerLaRespuesta(
  dato: unknown,
): { movimientoDeDineroId: string; sinIdentificar: boolean } | null {
  if (typeof dato !== "object" || dato === null) return null;
  const { movimientoDeDineroId, sinIdentificar } = dato as Record<string, unknown>;
  return typeof movimientoDeDineroId === "string"
    ? { movimientoDeDineroId, sinIdentificar: sinIdentificar === true }
    : null;
}

/**
 * «Ingreso de dinero»: medio, cuenta (si el medio tiene), importe, por qué se cobró y quién pagó (los dos opcionales). Sin quién pagó el servidor no escribe nada y avisa «Sin identificar»: el botón
 * pasa a «Confirmar» (y «Cancelar» vacía el formulario). El envío es idempotente por intento (`useEnvioDeCaja`): el doble toque es un solo ingreso. El servidor decide el permiso, la caja abierta,
 * el medio y la cuenta.
 */
export function FormularioDeIngresoDeDinero({
  cajaId,
  medios,
  registrar,
  alRegistrar,
  alCancelar,
}: PropsDeFormularioDeIngresoDeDinero) {
  const [valores, setValores] = useState<ValoresDelIngreso>(INGRESO_VACIO);
  const ultimo = useRef<IngresoRegistrado | null>(null);
  const { envio, enviarCon, rechazo, referenciaIncierta, ocupado } = useEnvioDeCaja<Envio>(
    async (enviado, clave) => {
      const respuesta = await registrar(
        armarElPedidoDeIngreso(clave, cajaId, enviado.valores, enviado.confirma),
      );
      const leida = respuesta.ok ? leerLaRespuesta(respuesta.dato) : null;
      if (leida !== null) ultimo.current = { ...leida, valores: enviado.valores };
      return respuesta;
    },
    () => {
      if (ultimo.current !== null) alRegistrar(ultimo.current);
    },
  );
  const cambiar = (cambio: Partial<ValoresDelIngreso>) => {
    setValores((anteriores) => ({ ...anteriores, ...cambio }));
  };
  // Solo mientras siga sin decirse quién pagó: si se escribe el nombre, es un ingreso común.
  const pideConfirmar =
    rechazo?.codigo === "CAJA_INGRESO_SIN_IDENTIFICAR" && valores.quienPago.trim() === "";
  const medio = medios.find((m) => m.medioDePagoId === valores.medioDePagoId);
  return (
    <CuerpoDeFormularioDeCaja
      alEnviar={() => {
        enviarCon({ valores, confirma: pideConfirmar });
      }}
      textoDeEnviar={
        pideConfirmar ? texto({}, "ventas.venta.validar") : texto({}, "caja.ingreso.guardar")
      }
      puedeEnviar={puedeRegistrarElIngreso(valores) && !envio.bloqueado}
      textoDeCancelar={texto({}, "caja.accion.cancelar")}
      alCancelar={alCancelar}
      ocupado={ocupado}
      enCurso={envio.enCurso}
      incierto={envio.estado.tipo === "incierto"}
      referenciaIncierta={referenciaIncierta}
      rechazo={rechazo}
      motivoQueNoPuede={envio.motivoQueNoPuede}
      conCambiosSinGuardar={hayCambios(valores, INGRESO_VACIO)}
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
        dato="importe-del-ingreso-de-dinero"
        etiqueta={texto({}, "ventas.cobro.importe")}
        valor={valores.importe}
        alCambiar={(importe) => {
          cambiar({ importe });
        }}
        deshabilitado={ocupado}
      />
      <Campo
        dato="concepto-del-ingreso-de-dinero"
        etiqueta={texto({}, "caja.ingreso.concepto")}
        valor={valores.concepto}
        alCambiar={(concepto) => {
          cambiar({ concepto });
        }}
        deshabilitado={ocupado}
      />
      <Campo
        dato="quien-pago-el-ingreso-de-dinero"
        etiqueta={texto({}, "caja.ingreso.quien")}
        valor={valores.quienPago}
        alCambiar={(quienPago) => {
          cambiar({ quienPago });
        }}
        deshabilitado={ocupado}
      />
    </CuerpoDeFormularioDeCaja>
  );
}
