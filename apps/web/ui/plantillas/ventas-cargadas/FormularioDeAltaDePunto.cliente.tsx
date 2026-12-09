"use client";

import { useActionState, useState } from "react";
import type { ErrorPublico } from "../../../../../src/capacidades/experiencia/respuesta";
import { cuitParaMostrar } from "../../../../../src/primitivas/identificacion-fiscal/cuit";
import { Boton } from "../../componentes/Boton.cliente";
import { Campo } from "../../componentes/Campo";
import { Selector } from "../../componentes/Selector";
import { BotonDeEnvio } from "../../patrones/BotonDeEnvio.cliente";
import { ErrorDeRespuesta } from "../../patrones/ErrorDeRespuesta";
import { ProveedorDeEnvioDeFormulario } from "../../patrones/EnvioDeFormulario.cliente";
import type { AccionDeFormulario } from "../../patrones/FormularioDeAccion.cliente";
import { sinReiniciar } from "../../patrones/sin-reinicio";
import { Pila } from "../../primitivas/Pila";
import {
  TIPOS_CON_NUMERO_INICIAL,
  sePuedeGuardarElPunto,
  type EmisorParaElAlta,
  type SucursalParaElAlta,
  type TextosDeVentasCargadas,
} from "./modelo-de-ventas-cargadas";
import estilos from "./VentasCargadas.module.css";

export type PropsDeFormularioDeAltaDePunto = Readonly<{
  /** `darDeAltaElPuntoDeVentaExternoAccion` con el id de este intento y el emisor ya ligados (`.bind`): no viajan en un campo. */
  accion: AccionDeFormulario;
  /** El emisor de la empresa, que se muestra como valor (la maqueta no lo deja elegir). */
  emisor: EmisorParaElAlta;
  /** Las sucursales abiertas dentro del alcance de la persona. */
  sucursales: readonly SucursalParaElAlta[];
  textos: Pick<
    TextosDeVentasCargadas,
    | "altaTitulo"
    | "numeroDelPunto"
    | "emisor"
    | "sucursal"
    | "elegir"
    | "unaSolaSucursal"
    | "guardar"
    | "numeroInicialDe"
  >;
}>;

const SIN_ERROR: Readonly<{ error: ErrorPublico | null }> = { error: null };

/**
 * El alta de un punto de venta externo (maqueta v14): el número, el emisor como valor, la sucursal y el número inicial de cada tipo. Repetir el envío no duplica: el id del intento va ligado a la acción y el botón
 * ignora el segundo toque. Los números iniciales en blanco no se mandan (el servidor admite a lo sumo uno por tipo). «Guardar» está apagado sin número o sin sucursal. Sin permiso el servidor rechaza y sale el
 * genérico (mostrar no es autorizar).
 */
export function FormularioDeAltaDePunto({
  accion,
  emisor,
  sucursales,
  textos,
}: PropsDeFormularioDeAltaDePunto) {
  const [resultado, enviar, enviando] = useActionState(accion, SIN_ERROR);
  const [numero, setNumero] = useState("");
  const [sucursalId, setSucursalId] = useState("");
  const [iniciales, setIniciales] = useState<Readonly<Record<string, string>>>({});
  return (
    <form action={enviar} onReset={sinReiniciar}>
      <ProveedorDeEnvioDeFormulario value={enviando}>
        <Pila separacion={3}>
          <h2>{textos.altaTitulo}</h2>
          <Campo
            dato="numero-del-punto-de-venta-externo"
            etiqueta={textos.numeroDelPunto}
            nombre="numero"
            valor={numero}
            alCambiar={setNumero}
            inputMode="numeric"
            autoComplete="off"
          />
          <dl className={estilos["datos"]}>
            <div>
              <dt>{textos.emisor}</dt>
              <dd>{cuitParaMostrar(emisor.cuit)}</dd>
            </div>
          </dl>
          <Selector
            dato="sucursal-del-punto-de-venta-externo"
            etiqueta={textos.sucursal}
            nombre="sucursal"
            valor={sucursalId}
            alCambiar={setSucursalId}
            ayuda={textos.unaSolaSucursal}
            opciones={sucursales.map((s) => ({ valor: s.id, etiqueta: s.nombre }))}
            textoDeElegir={textos.elegir}
          />
          {TIPOS_CON_NUMERO_INICIAL.map((tipo) => (
            <Campo
              key={tipo}
              dato="numero-inicial-del-punto-de-venta-externo"
              etiqueta={textos.numeroInicialDe[tipo]}
              nombre={`inicial-${tipo}`}
              valor={iniciales[tipo] ?? ""}
              alCambiar={(valor) => {
                setIniciales((previos) => ({ ...previos, [tipo]: valor }));
              }}
              inputMode="numeric"
              autoComplete="off"
            />
          ))}
          {resultado.error === null ? null : <ErrorDeRespuesta error={resultado.error} />}
          {sePuedeGuardarElPunto(numero, sucursalId) ? (
            <BotonDeEnvio>{textos.guardar}</BotonDeEnvio>
          ) : (
            <Boton deshabilitado>{textos.guardar}</Boton>
          )}
        </Pila>
      </ProveedorDeEnvioDeFormulario>
    </form>
  );
}
