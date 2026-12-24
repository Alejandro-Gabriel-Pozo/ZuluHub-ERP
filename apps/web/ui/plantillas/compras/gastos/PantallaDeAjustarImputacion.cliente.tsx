"use client";

import { useEffect, useState } from "react";
import type { Respuesta } from "../../../../../../src/capacidades/experiencia/respuesta";
import { REGLA_DE_PORCENTAJE_DE_LA_PARTE } from "../../../../../../src/capacidades/experiencia/reglas-de-cantidad";
import { Aviso } from "../../../componentes/Aviso";
import { Boton } from "../../../componentes/Boton.cliente";
import { Campo } from "../../../componentes/Campo";
import { CampoNumero } from "../../../componentes/CampoNumero";
import { ErrorDelDetalle } from "../../../patrones/ErrorDelDetalle";
import { Texto } from "../../../primitivas/Texto";
import { irAPorDefecto } from "../nueva/apoyo-de-nueva-compra";
import { useEnvioDeLaCompra } from "../nueva/useEnvioDeLaCompra.cliente";
import { rutaDelGasto } from "../rutas-de-compras";
import {
  armarElPedidoDelAjuste,
  porcentajesIniciales,
  type ImputacionVigente,
} from "./modelo-de-ajuste";
import { SIN_SUCURSAL, conElImporteEnPesos } from "./modelo-de-nuevo-gasto";
import type { TextosDeGastos } from "./textos-de-gastos";
import estilos from "../nueva/NuevaCompra.module.css";

export type PropsDePantallaDeAjustarImputacion = Readonly<{
  textos: TextosDeGastos;
  comprobanteId: string;
  /** El número del ajuste cuya imputación se ve (0 = la original): viaja en el pedido para detectar que otra persona ajustó antes. */
  ajusteVigente: number;
  /** El reparto vigente: lo que se ve al abrir y se corrige. */
  vigente: readonly ImputacionVigente[];
  /** Las sucursales que se pueden elegir para repartir (las del alcance de la persona). */
  sucursales: readonly Readonly<{ id: string; nombre: string }>[];
  /** `ajustarImputacionAccion`: el pedido sale con la clave del intento y vuelve el ajuste hecho (o el rechazo ya traducido). */
  ajustar: (
    pedido: unknown,
  ) => Promise<
    Respuesta<
      Readonly<{ comprobanteId: string; numero: number; yaExistia: boolean; yaEstaba: boolean }>
    >
  >;
  /** Adónde va al terminar. Por defecto, una navegación completa a la ficha del gasto. */
  irA?: (ruta: string) => void;
  esperaEntreVerificacionesMs?: number | undefined;
}>;

/**
 * «Ajustar imputación» (Compras GS-3): corrige cómo se reparte un gasto ya guardado entre las sucursales, con un motivo obligatorio. Avisa que el ajuste NO cambia el cargo, el IVA ni lo que se le debe al
 * proveedor por sucursal. La pantalla no suma ni valida nada: que los porcentajes sumen 100, el motivo y el alcance los decide el servidor. El envío es idempotente por intento (`useEnvioDeLaCompra`): el botón se apaga
 * al primer toque y un reintento manda la misma clave con el mismo pedido, así que no hay dos ajustes. Si otra persona ajustó mientras se miraba, el servidor lo dice y hay que recargar la vigente.
 */
export function PantallaDeAjustarImputacion({
  textos,
  comprobanteId,
  ajusteVigente,
  vigente,
  sucursales,
  ajustar,
  irA = irAPorDefecto,
  esperaEntreVerificacionesMs,
}: PropsDePantallaDeAjustarImputacion) {
  const [porcentajes, setPorcentajes] = useState<Readonly<Record<string, string>>>(
    porcentajesIniciales(vigente),
  );
  const [motivo, setMotivo] = useState("");
  const { envio, comprar, inesperado } = useEnvioDeLaCompra({
    accion: async (entrada) => {
      const r = await ajustar(entrada);
      if (!r.ok) return r;
      return { ok: true, dato: { recepcionId: r.dato.comprobanteId, yaExistia: r.dato.yaExistia } };
    },
    diccionario: {},
    esperaEntreVerificacionesMs,
  });
  const pedido = armarElPedidoDelAjuste(comprobanteId, ajusteVigente, porcentajes, motivo);

  const { estado } = envio;
  const hecho = estado.tipo === "hecho";
  const incierto = estado.tipo === "incierto";
  const editable = !envio.enCurso && !incierto && !hecho;
  useEffect(() => {
    if (hecho) irA(rutaDelGasto(comprobanteId));
  }, [hecho, comprobanteId, irA]);

  /** Cualquier cambio de lo escrito descarta el resultado anterior (un rechazo): el próximo toque es otro intento. */
  const editado = () => {
    envio.reiniciar();
  };

  return (
    <div className={estilos["pantalla"]}>
      <Aviso tono="aviso">
        <Texto>{textos.ajusteNoCambiaDeuda}</Texto>
      </Aviso>
      <fieldset className={estilos["remito"]} disabled={!editable}>
        <legend>{textos.porcentaje}</legend>
        {sucursales.map((s) => (
          <CampoNumero
            key={s.id}
            dato="porcentaje-de-la-imputacion"
            etiqueta={s.nombre}
            valor={porcentajes[s.id] ?? ""}
            alCambiar={(porcentaje) => {
              setPorcentajes({ ...porcentajes, [s.id]: porcentaje });
              editado();
            }}
            regla={REGLA_DE_PORCENTAJE_DE_LA_PARTE}
          />
        ))}
        <CampoNumero
          dato="porcentaje-de-la-imputacion"
          etiqueta={textos.sinSucursal}
          valor={porcentajes[SIN_SUCURSAL] ?? ""}
          alCambiar={(porcentaje) => {
            setPorcentajes({ ...porcentajes, [SIN_SUCURSAL]: porcentaje });
            editado();
          }}
          regla={REGLA_DE_PORCENTAJE_DE_LA_PARTE}
        />
      </fieldset>
      <Campo
        dato="motivo-del-ajuste-de-imputacion"
        etiqueta={textos.motivoDelAjuste}
        valor={motivo}
        alCambiar={(nuevo) => {
          setMotivo(nuevo);
          editado();
        }}
        deshabilitado={!editable}
      />

      {estado.tipo === "rechazado" ? (
        <ErrorDelDetalle error={conElImporteEnPesos(estado.rechazo)} />
      ) : null}
      {incierto ? (
        <Aviso
          tono="aviso"
          accion={
            envio.enCurso ? undefined : (
              <Boton ancho="completo" variante="secundaria" alTocar={envio.enviar}>
                {textos.reintentar}
              </Boton>
            )
          }
        >
          <Texto>{envio.motivoQueNoPuede ?? ""}</Texto>
          {inesperado?.referencia === undefined ? null : <Texto>{inesperado.referencia}</Texto>}
        </Aviso>
      ) : null}

      <Boton
        ancho="completo"
        alTocar={() => {
          if (editable && pedido !== null) comprar(pedido);
        }}
        enviando={envio.enCurso || hecho}
        textoEnviando={textos.enviando}
        deshabilitado={!envio.enCurso && !hecho && (pedido === null || envio.bloqueado)}
        motivo={incierto ? undefined : envio.motivoQueNoPuede}
      >
        {textos.guardar}
      </Boton>
    </div>
  );
}
