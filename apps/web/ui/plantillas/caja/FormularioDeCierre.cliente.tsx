"use client";

import { useLayoutEffect, useRef, useState } from "react";
import type { Respuesta } from "../../../../../src/capacidades/experiencia/respuesta";
import { texto } from "../../../../../src/capacidades/vocabulario/vocabulario";
import { Aviso } from "../../componentes/Aviso";
import { Boton } from "../../componentes/Boton.cliente";
import { Campo } from "../../componentes/Campo";
import { CampoImporte } from "../../componentes/CampoImporte";
import { CampoNumero } from "../../componentes/CampoNumero";
import { formatearImporteSinCortes } from "../../patrones/formato-fiscal";
import { limitarElTexto } from "./modelo-de-la-caja";
import {
  CONTEO_EN_BLANCO,
  conBilletes,
  conConformeAlternado,
  conConformeGeneral,
  conContado,
  conMonedas,
  diferenciaDeUnMedio,
  diferenciaDelEfectivo,
  subtotalDeBilletes,
  totalContadoDelEfectivo,
  vistaDelConteo,
  type ConteoDeLaCaja,
  type EstadoDelConteo,
} from "./modelo-de-conteo-de-caja";
import { armarElPedidoDeCancelacion, armarElPedidoDeCierre } from "./pedidos-de-caja";
import { useConteoCiego } from "./useConteoCiego";
import { useSalidaDelConteo } from "./useSalidaDelConteo";
import { CuerpoDeFormularioDeCaja } from "./CuerpoDeFormularioDeCaja";
import estilos from "./PantallaDeCaja.module.css";
import { useEnvioDeCaja } from "./useEnvioDeCaja";

export type PropsDeFormularioDeCierre = Readonly<{
  conteo: ConteoDeLaCaja;
  /** Las acciones del servidor `cerrarCajaAccion` y `cancelarCierreDeCajaAccion`. */
  cerrar: (pedido: unknown) => Promise<Respuesta<unknown>>;
  cancelarCierre: (pedido: unknown) => Promise<Respuesta<unknown>>;
  /** La acción del servidor `anotarConteoDeCajaAccion`: lo contado, mientras se cuenta. */
  anotarConteo: (pedido: unknown) => Promise<Respuesta<unknown>>;
  /** La acción del servidor `confirmarConteoDeCajaAccion` (conteo ciego). */
  confirmarConteo: (pedido: unknown) => Promise<Respuesta<unknown>>;
  /** Lo que el servidor deja hacer hoy (solo una ayuda: el guard decide al enviar). */
  puedeCerrar: boolean;
  puedeCancelarCierre: boolean;
  /** Por qué no puede, cuando la caja es de otra persona y falta el permiso. */
  motivoDeCerrar?: string | undefined;
  motivoDeCancelar?: string | undefined;
  /** El largo máximo de la observación: lo dice la primitiva del dato, la pantalla lo recibe. */
  largoMaximoDeLaObservacion: number;
  alCerrar: () => void;
  alCancelarElCierre: () => void;
  /** Solo para quien no puede cancelar el cierre: vuelve a la vista anterior sin tocar nada. */
  alVolver: () => void;
  /** Rótulos de las mesas con cuenta abierta: avisa, no traba. Lo que se cobre después entra en la caja abierta en ese momento (DEC-CAJ-157). */
  mesasAbiertas?: readonly string[] | undefined;
}>;

/**
 * «Contar» y «Cerrar caja» (maqueta `caja.html`, `vCierre`): el efectivo se cuenta por billetes (denominación por cantidad) y monedas, y el sistema suma; los demás medios se cuentan contra
 * lo esperado: se escribe el total contado o se toca «Conforme» (por línea) o «Conforme general». La pantalla PREVISUALIZA el total contado y la diferencia; el esperado lo trae el servidor y
 * la cuenta definitiva la hace el servidor al cerrar. Lo que el servidor rechaza (falta contar el efectivo, una línea sin declarar) sale como su error traducido. Lo escrito se conserva
 * mientras la persona vuelve a la vista anterior y regresa.
 */
export function FormularioDeCierre({
  conteo,
  cerrar,
  cancelarCierre,
  anotarConteo,
  confirmarConteo,
  puedeCerrar,
  puedeCancelarCierre,
  largoMaximoDeLaObservacion,
  alCerrar,
  alCancelarElCierre,
  alVolver,
  motivoDeCerrar,
  motivoDeCancelar,
  mesasAbiertas = [],
}: PropsDeFormularioDeCierre) {
  const [estado, setEstado] = useState<EstadoDelConteo>(CONTEO_EN_BLANCO);
  const total = totalContadoDelEfectivo(conteo.denominaciones, estado.billetes, estado.monedas);
  const ciego = useConteoCiego({
    conteo,
    sesionId: conteo.sesionId,
    filas: vistaDelConteo(conteo).otros,
    estado,
    totalDelEfectivo: total,
    confirmarConteo,
  });
  const vista = vistaDelConteo(ciego.visible);
  const { confirmado, porConfirmar } = ciego;
  // Al aparecer lo esperado los botones se corren y el dedo puede quedar sobre «Cancelar cierre»: se lleva la vista a «Esperado», que además es lo que hay que leer.
  const loEsperado = useRef<HTMLParagraphElement>(null);
  useLayoutEffect(() => {
    if (confirmado) loEsperado.current?.scrollIntoView({ block: "start" });
  }, [confirmado]);
  // La misma espera de «Cerrar caja»: el segundo toque de un doble toque tampoco cancela el cierre.
  const cancelarElCierreDesdeLaPantalla = () => {
    if (ciego.enEspera()) return;
    cancelacion.enviarCon({});
  };
  const [observacion, setObservacion] = useState("");
  const pedidoDeSalida = armarElPedidoDeCancelacion(
    conteo.sesionId,
    conteo.denominaciones,
    vista.otros,
    estado,
  );
  const salida = useSalidaDelConteo({
    pedido: pedidoDeSalida,
    anotar: anotarConteo,
    cancelar: cancelarCierre,
    puedeCancelar: puedeCancelarCierre,
  });
  const cierre = useEnvioDeCaja<ReturnType<typeof armarElPedidoDeCierre>>(
    async (pedido) => {
      const respuesta = await cerrar(pedido);
      if (!respuesta.ok) ciego.descartarSiQuedoVieja(respuesta.error);
      return respuesta;
    },
    () => {
      salida.terminar();
      alCerrar();
    },
  );
  const cancelacion = useEnvioDeCaja<object>(
    () => cancelarCierre(pedidoDeSalida),
    () => {
      salida.terminar();
      alCancelarElCierre();
    },
  );
  const ocupado = cierre.ocupado || cancelacion.ocupado || ciego.envio.ocupado;
  // Confirmado el conteo, lo escrito no se cambia sin «Volver a contar»: se cierra exactamente lo confirmado.
  const fijo = ocupado || confirmado;
  const principal = porConfirmar ? ciego.envio : cierre;
  const difDelEfectivo = diferenciaDelEfectivo(total, vista.efectivo.esperado);
  // La vista previa de la pantalla; quién decide si hay diferencia es el servidor al cerrar.
  const hayDiferencia =
    difDelEfectivo.tono !== null ||
    vista.otros.some(
      (fila) =>
        diferenciaDeUnMedio(
          fila,
          estado.contados[fila.clave] ?? "",
          estado.conformes[fila.clave] === true,
        ).tono !== null,
    );
  const sugerida = texto({}, "caja.arqueo.no_se_de_donde_sale");
  // Corregido el conteo hasta que no hay diferencia, la respuesta de un toque ya no dice nada: no se guarda en un cierre sin diferencia.
  if (!hayDiferencia && observacion === sugerida) setObservacion("");
  // El pedido de explicar se va apenas se explica, o si al corregir el conteo ya no hay diferencia.
  // Si apagan el conteo ciego mientras se cuenta, el aviso de «Confirmar conteo» tiene que seguir a la vista aunque la pantalla ya no lo pida.
  // Confirmado el conteo, el «confirmá» o «los datos cambiaron» de un intento de cierre anterior ya no vale.
  const delCierre = confirmado && ciego.esDePantallaVieja(cierre.rechazo) ? null : cierre.rechazo;
  const rechazo =
    cancelacion.rechazo ??
    (porConfirmar ? (ciego.envio.rechazo ?? delCierre) : (delCierre ?? ciego.envio.rechazo));
  const yaResuelta =
    rechazo?.clave === "caja.error.falta_explicar_la_diferencia" &&
    (observacion.trim() !== "" || !hayDiferencia);
  return (
    <CuerpoDeFormularioDeCaja
      alEnviar={() => {
        if (porConfirmar) {
          ciego.confirmar();
          return;
        }
        if (ciego.enEspera()) return;
        cierre.enviarCon(
          armarElPedidoDeCierre(
            conteo.sesionId,
            conteo.denominaciones,
            vista.otros,
            estado,
            observacion,
          ),
        );
      }}
      textoDeEnviar={texto({}, porConfirmar ? "caja.conteo.declarar" : "caja.sesion.cerrar")}
      puedeEnviar={
        puedeCerrar &&
        ciego.falta === undefined &&
        !principal.envio.bloqueado &&
        !cancelacion.ocupado
      }
      textoDeCancelar={texto({}, "caja.sesion.cancelar_cierre")}
      alCancelar={cancelarElCierreDesdeLaPantalla}
      cancelarApagado={!puedeCancelarCierre}
      ocupado={ocupado}
      enCurso={principal.envio.enCurso || cancelacion.envio.enCurso}
      incierto={
        principal.envio.estado.tipo === "incierto" || cancelacion.envio.estado.tipo === "incierto"
      }
      referenciaIncierta={principal.referenciaIncierta ?? cancelacion.referenciaIncierta}
      rechazo={yaResuelta ? null : rechazo}
      motivoQueNoPuede={motivoDeCerrar ?? ciego.falta ?? principal.envio.motivoQueNoPuede}
      motivoDeCancelar={motivoDeCancelar}
    >
      {mesasAbiertas.length === 0 ? null : (
        <Aviso tono="aviso">
          {texto({}, "ventas.servicio.mesas_abiertas")}: {mesasAbiertas.join(", ")}
        </Aviso>
      )}
      <div>
        {/* Volver cancela el cierre para poder seguir cobrando (dueño, DEC-CAJ-176); quien no puede cancelarlo (lo empezó otra persona) solo vuelve. */}
        <Boton
          variante="secundaria"
          alTocar={puedeCancelarCierre ? cancelarElCierreDesdeLaPantalla : alVolver}
          enviando={ocupado}
        >
          {texto({}, "fiscal.pantalla.anular_volver")}
        </Boton>
      </div>
      <fieldset className={estilos["tarjeta"]} disabled={fijo}>
        <legend className={estilos["leyenda"]}>{texto({}, "caja.medios.tipo.efectivo")}</legend>
        {porConfirmar ? null : (
          <p ref={loEsperado} className={estilos["fila"]}>
            <span className={estilos["suave"]}>{texto({}, "caja.arqueo.esperado")}</span>
            <span>{vista.efectivo.esperadoParaMostrar}</span>
          </p>
        )}
        <fieldset className={estilos["billetes"]}>
          <legend className={estilos["etiqueta"]}>
            {texto({}, "caja.arqueo.billetes")} · {texto({}, "caja.arqueo.cantidad")}
          </legend>
          {vista.billetes.map((b) => {
            const subtotal = subtotalDeBilletes(
              b.denominacion,
              estado.billetes[String(b.denominacion)] ?? "",
            );
            return (
              <div key={b.denominacion} className={estilos["billete"]}>
                <CampoNumero
                  dato="cantidad-de-billetes"
                  etiqueta={b.etiqueta}
                  valor={estado.billetes[String(b.denominacion)] ?? ""}
                  alCambiar={(cantidad) => {
                    setEstado(conBilletes(estado, b.denominacion, cantidad));
                  }}
                  regla={vista.reglaDeBilletes}
                />
                <span className={estilos["subtotal"]}>
                  {subtotal === null ? "" : formatearImporteSinCortes(subtotal)}
                </span>
              </div>
            );
          })}
        </fieldset>
        <CampoImporte
          dato="importe-de-monedas-contadas"
          etiqueta={texto({}, "caja.arqueo.monedas")}
          valor={estado.monedas}
          alCambiar={(monedas) => {
            setEstado(conMonedas(estado, monedas));
          }}
        />
        <p className={estilos["fila"]}>
          <span className={estilos["suave"]}>{texto({}, "caja.arqueo.total_contado")}</span>
          <strong>{total === null ? "" : formatearImporteSinCortes(total)}</strong>
        </p>
        {porConfirmar ? null : (
          <p className={estilos["fila"]}>
            <span className={estilos["suave"]}>{texto({}, "caja.arqueo.diferencia")}</span>
            <strong className={estilos["tono"]} data-tono={difDelEfectivo.tono ?? undefined}>
              {difDelEfectivo.texto}
            </strong>
          </p>
        )}
      </fieldset>
      {/* A ciegas no hay «Conforme»: aceptar lo registrado sin verlo no es contar. */}
      {conteo.conteoCiego === true ? null : (
        <div>
          <Boton
            variante="secundaria"
            alTocar={() => {
              setEstado(conConformeGeneral(estado, vista.otros));
            }}
            enviando={ocupado}
          >
            {texto({}, "caja.conforme_general")}
          </Boton>
        </div>
      )}
      {vista.otros.map((fila) => {
        const contado = estado.contados[fila.clave] ?? "";
        const conforme = estado.conformes[fila.clave] === true;
        const dif = diferenciaDeUnMedio(fila, contado, conforme);
        return (
          <fieldset key={fila.clave} className={estilos["tarjeta"]} disabled={fijo}>
            <legend className={estilos["leyenda"]}>
              {fila.cuenta === null ? fila.titulo : `${fila.titulo} · ${fila.cuenta}`}
            </legend>
            {porConfirmar ? null : (
              <p className={estilos["fila"]}>
                <span className={estilos["suave"]}>{texto({}, "caja.arqueo.esperado")}</span>
                <span>{fila.esperadoParaMostrar}</span>
              </p>
            )}
            <CampoImporte
              dato="importe-contado-de-medio"
              etiqueta={texto({}, "caja.arqueo.contado")}
              valor={contado}
              alCambiar={(v) => {
                setEstado(conContado(estado, fila.clave, v));
              }}
            />
            {conteo.conteoCiego === true ? null : (
              <div>
                <Boton
                  variante="secundaria"
                  presionado={conforme}
                  alTocar={() => {
                    setEstado(conConformeAlternado(estado, fila.clave));
                  }}
                  enviando={ocupado}
                >
                  {texto({}, "caja.conforme")}
                </Boton>
              </div>
            )}
            {porConfirmar ? null : (
              <p className={estilos["fila"]}>
                <span className={estilos["suave"]}>{texto({}, "caja.arqueo.diferencia")}</span>
                <strong className={estilos["tono"]} data-tono={dif.tono ?? undefined}>
                  {dif.texto}
                </strong>
              </p>
            )}
          </fieldset>
        );
      })}
      {confirmado ? (
        <div>
          <Boton variante="secundaria" alTocar={ciego.volverAContar} enviando={ocupado}>
            {texto({}, "caja.conteo.volver_a_contar")}
          </Boton>
        </div>
      ) : null}
      <Campo
        dato="observacion-de-cierre-de-caja"
        etiqueta={texto(
          {},
          hayDiferencia
            ? "caja.arqueo.explicacion_de_la_diferencia"
            : "caja.arqueo.observacion_opcional",
        )}
        valor={observacion}
        alCambiar={(v) => {
          setObservacion(limitarElTexto(v, largoMaximoDeLaObservacion));
        }}
        autoComplete="off"
        deshabilitado={ocupado}
      />
      {hayDiferencia ? (
        <div>
          <Boton
            variante="secundaria"
            alTocar={() => {
              // Nunca pisa lo que la persona ya escribió.
              if (observacion.trim() === "") setObservacion(sugerida);
            }}
            enviando={ocupado}
          >
            {sugerida}
          </Boton>
        </div>
      ) : null}
    </CuerpoDeFormularioDeCaja>
  );
}
