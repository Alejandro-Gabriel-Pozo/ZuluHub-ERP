"use client";

import { useState } from "react";
import type { ErrorPublico, Respuesta } from "../../../../../src/capacidades/experiencia/respuesta";
import { texto } from "../../../../../src/capacidades/vocabulario/vocabulario";
import { Boton } from "../../componentes/Boton.cliente";
import { Campo } from "../../componentes/Campo";
import { CampoImporte } from "../../componentes/CampoImporte";
import { Selector } from "../../componentes/Selector";
import { ErrorDelDetalle } from "../../patrones/ErrorDelDetalle";
import { Superposicion } from "../../patrones/Superposicion";
import { BotonDeAccionDelCierre, type AccionDelCierre } from "./BotonDeAccionDelCierre.cliente";
import {
  armarElPedidoDeLaDiferencia,
  diferenciaVacia,
  puedeRegistrarLaDiferencia,
  type SentidoDeLaDiferencia,
  type ValoresDeLaDiferencia,
} from "./modelo-de-la-diferencia";
import type { ModeloDelCierre } from "./modelo-del-cierre";
import estilos from "./PantallaDelCierre.module.css";

type Props = Readonly<{
  /** Solo se ofrece con cajas en el día (lo pone la lectura con el día CERRADO); sin el permiso el botón sale apagado (el servidor lo vuelve a exigir). */
  modelo: Pick<ModeloDelCierre, "fechaDeNegocio" | "cajasDelDia" | "medios" | "acciones">;
  registrar: AccionDelCierre;
  alRegistrar: () => void;
}>;

/**
 * «Registrar diferencia» en un día cerrado (DEC-CAJ-115): un sobrante o faltante que se anota como registro nuevo; el día cerrado no se modifica. Sin cajas ese día no se ofrece. Idempotente: la clave
 * del intento la pone `BotonDeAccionDelCierre`; si el servidor rechaza, el aviso se ve acá y el diálogo sigue abierto.
 */
export function RegistrarDiferencia(props: Props) {
  const [abierta, setAbierta] = useState(false);
  if (props.modelo.cajasDelDia.length === 0) return null;
  return (
    <>
      <Boton
        variante="secundaria"
        ancho="completo"
        deshabilitado={!props.modelo.acciones.registrarDiferencia}
        alTocar={() => {
          setAbierta(true);
        }}
      >
        {texto({}, "cierre.diferencia.registrar")}
      </Boton>
      {abierta ? (
        <HojaDeLaDiferencia
          {...props}
          alCerrar={() => {
            setAbierta(false);
          }}
        />
      ) : null}
    </>
  );
}

function HojaDeLaDiferencia({
  modelo,
  registrar,
  alRegistrar,
  alCerrar,
}: Props & Readonly<{ alCerrar: () => void }>) {
  const { fechaDeNegocio, cajasDelDia: cajas, medios } = modelo;
  const [valores, setValores] = useState<ValoresDeLaDiferencia>(() => diferenciaVacia(cajas));
  const [error, setError] = useState<ErrorPublico | null>(null);
  const cambiar = (cambio: Partial<ValoresDeLaDiferencia>) => {
    setValores((anteriores) => ({ ...anteriores, ...cambio }));
  };
  const cuentas = medios.find((m) => m.medioDePagoId === valores.medioDePagoId)?.cuentas ?? [];
  const elegir = texto({}, "selector.elegir_una_opcion");

  const responder = (respuesta: Respuesta<unknown>) => {
    if (!respuesta.ok) {
      setError(respuesta.error);
      return;
    }
    alCerrar();
    alRegistrar();
  };

  return (
    <Superposicion
      abierta
      proposito="editar"
      titulo={texto({}, "cierre.diferencia.registrar")}
      alCerrar={alCerrar}
      cerrable
      etiquetaDeCerrar={texto({}, "vidriera.producto.cerrar")}
    >
      <div className={estilos["formulario"]}>
        {cajas.length === 1 ? null : (
          <Selector
            dato="caja-de-la-diferencia"
            etiqueta={texto({}, "caja.pantalla.titulo")}
            textoDeElegir={elegir}
            valor={valores.sesionId}
            alCambiar={(sesionId) => {
              cambiar({ sesionId });
            }}
            opciones={cajas.map((c) => ({ valor: c.sesionId, etiqueta: c.cajaNombre }))}
          />
        )}
        <Selector
          dato="sentido-de-la-diferencia"
          etiqueta={texto({}, "caja.arqueo.diferencia")}
          textoDeElegir={elegir}
          valor={valores.sentido}
          alCambiar={(sentido) => {
            cambiar({ sentido: sentido as SentidoDeLaDiferencia });
          }}
          opciones={[
            { valor: "SOBRANTE", etiqueta: texto({}, "cierre.diferencia.sobrante") },
            { valor: "FALTANTE", etiqueta: texto({}, "cierre.diferencia.faltante") },
          ]}
        />
        <Selector
          dato="medio-de-cobro"
          etiqueta={texto({}, "ventas.cobro.medio")}
          textoDeElegir={elegir}
          valor={valores.medioDePagoId}
          alCambiar={(medioDePagoId) => {
            cambiar({ medioDePagoId, cuentaDeCobroId: "" });
          }}
          opciones={medios.map((m) => ({ valor: m.medioDePagoId, etiqueta: m.titulo }))}
        />
        {cuentas.length === 0 ? null : (
          <Selector
            dato="cuenta-de-cobro"
            etiqueta={texto({}, "ventas.cobro.cuenta_de_cobro")}
            textoDeElegir={texto({}, "caja.sin_cuenta")}
            valor={valores.cuentaDeCobroId}
            alCambiar={(cuentaDeCobroId) => {
              cambiar({ cuentaDeCobroId });
            }}
            opciones={cuentas.map((c) => ({ valor: c.id, etiqueta: c.nombre }))}
          />
        )}
        <CampoImporte
          dato="importe-de-la-diferencia"
          etiqueta={texto({}, "ventas.cobro.importe")}
          valor={valores.importe}
          alCambiar={(importe) => {
            cambiar({ importe });
          }}
        />
        <Campo
          dato="motivo-de-diferencia-de-jornada"
          etiqueta={texto({}, "ventas.ticket.motivo")}
          valor={valores.motivo}
          alCambiar={(motivo) => {
            cambiar({ motivo });
          }}
        />
        {error === null ? null : <ErrorDelDetalle error={error} />}
        <div className={estilos["botones"]}>
          <Boton variante="secundaria" ancho="completo" alTocar={alCerrar}>
            {texto({}, "catalogo.accion.cancelar")}
          </Boton>
          <BotonDeAccionDelCierre
            deshabilitado={!puedeRegistrarLaDiferencia(valores)}
            accion={registrar}
            conClave
            armarPedido={() => armarElPedidoDeLaDiferencia(fechaDeNegocio, valores)}
            alResponder={responder}
          >
            {texto({}, "cierre.diferencia.registrar")}
          </BotonDeAccionDelCierre>
        </div>
      </div>
    </Superposicion>
  );
}
