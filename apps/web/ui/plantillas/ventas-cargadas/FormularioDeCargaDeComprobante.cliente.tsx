"use client";

import { useActionState, useState } from "react";
import { Boton } from "../../componentes/Boton.cliente";
import { Campo } from "../../componentes/Campo";
import { CampoImporte } from "../../componentes/CampoImporte";
import { EnlaceDeAccion } from "../../componentes/EnlaceDeAccion";
import { Selector } from "../../componentes/Selector";
import { BotonDeEnvio } from "../../patrones/BotonDeEnvio.cliente";
import { ErrorDeRespuesta } from "../../patrones/ErrorDeRespuesta";
import { ProveedorDeEnvioDeFormulario } from "../../patrones/EnvioDeFormulario.cliente";
import { sinReiniciar } from "../../patrones/sin-reinicio";
import { Pila } from "../../primitivas/Pila";
import { Texto } from "../../primitivas/Texto";
import {
  COBRO_PENDIENTE,
  letrasDelPunto,
  numeroSugerido,
  renglonNuevo,
  sePuedeAgregarUnRenglon,
  sePuedeGuardarLaCarga,
  totalesDeLaCarga,
  type DatosDeLaCarga,
  type LetraDeLaCarga,
  type RenglonDeLaCarga,
  type ResultadoDeLaCarga,
} from "./modelo-de-carga-de-comprobante";
import type { TextosDeLaCargaDeComprobante } from "./textos-de-la-carga-de-comprobante";

export type PropsDeFormularioDeCargaDeComprobante = Readonly<{
  /** `cargarFacturaAccion` con el id del intento y la sucursal ya ligados (`.bind`): el id es la clave de idempotencia y no viaja en un campo. */
  accion: (previo: ResultadoDeLaCarga, datos: FormData) => Promise<ResultadoDeLaCarga>;
  datos: DatosDeLaCarga;
  textos: TextosDeLaCargaDeComprobante;
  /** Adónde lleva «Cargar otro»: la misma pantalla, que abre con otro id de intento. */
  rutaDeCargar: string;
}>;

const SIN_RESULTADO: ResultadoDeLaCarga = { error: null, guardado: null };
const textoDeLaSugerencia = (plantilla: string, numero: number): string =>
  plantilla.replace("{numero}", String(numero));

/**
 * El formulario de carga de una FACTURA (CVC-3c-2): sucursal (solo lectura), punto, letra (solo las permitidas), fecha, número (el sugerido, editable), conceptos con su alícuota e importe, los totales (vista: el
 * servidor recalcula y manda), el cobro (un medio o «Pendiente de cobro»), documento, nombre y CAE. «Guardar» se apaga mientras envía y la clave del intento viaja ligada a la acción: el clic doble no duplica. Lo
 * escrito se conserva si el servidor rechaza. Mostrar no es autorizar: el servidor valida todo.
 */
export function FormularioDeCargaDeComprobante({
  accion,
  datos,
  textos,
  rutaDeCargar,
}: PropsDeFormularioDeCargaDeComprobante) {
  const puntoInicial = datos.puntos.length === 1 ? (datos.puntos[0]?.id ?? "") : "";
  const letraInicial = letrasDelPunto(datos, puntoInicial)[0] ?? "";
  const sugeridoInicial =
    letraInicial === "" ? null : numeroSugerido(datos, puntoInicial, letraInicial);
  const [puntoId, setPuntoId] = useState(puntoInicial);
  const [letra, setLetra] = useState<string>(letraInicial);
  const [fecha, setFecha] = useState(datos.fecha);
  const [numero, setNumero] = useState(sugeridoInicial === null ? "" : String(sugeridoInicial));
  const [renglones, setRenglones] = useState<readonly RenglonDeLaCarga[]>([renglonNuevo(datos, 0)]);
  const [cobro, setCobro] = useState("");
  const [documento, setDocumento] = useState("");
  const [nombre, setNombre] = useState("");
  const [cae, setCae] = useState("");
  const letras = letrasDelPunto(datos, puntoId);
  const sugerido = letra === "" ? null : numeroSugerido(datos, puntoId, letra as LetraDeLaCarga);
  const totales = letra === "" ? null : totalesDeLaCarga(letra as LetraDeLaCarga, renglones);
  // El total que se ve es el que viaja (el servidor lo recalcula y rechaza si no cierra); se agrega acá, dentro de la acción, para que el estado del envío siga a la acción de React.
  const [resultado, enviar, enviando] = useActionState(
    (previo: ResultadoDeLaCarga, formData: FormData) => {
      formData.set("total", totales?.total ?? "");
      return accion(previo, formData);
    },
    SIN_RESULTADO,
  );

  const elegirPunto = (nuevo: string) => {
    setPuntoId(nuevo);
    const permitidas = letrasDelPunto(datos, nuevo);
    const nuevaLetra = permitidas.includes(letra as LetraDeLaCarga) ? letra : (permitidas[0] ?? "");
    setLetra(nuevaLetra);
    const siguiente =
      nuevaLetra === "" ? null : numeroSugerido(datos, nuevo, nuevaLetra as LetraDeLaCarga);
    setNumero(siguiente === null ? "" : String(siguiente));
  };
  const elegirLetra = (nueva: string) => {
    setLetra(nueva);
    const siguiente = numeroSugerido(datos, puntoId, nueva as LetraDeLaCarga);
    setNumero(siguiente === null ? "" : String(siguiente));
  };
  const cambiarRenglon = (clave: number, cambios: Partial<RenglonDeLaCarga>) => {
    setRenglones((actuales) => actuales.map((r) => (r.clave === clave ? { ...r, ...cambios } : r)));
  };
  const elegirConcepto = (clave: number, conceptoId: string) => {
    const concepto = datos.conceptos.find((c) => c.id === conceptoId);
    cambiarRenglon(clave, { conceptoId, alicuota: concepto?.alicuotaPorDefecto ?? "21" });
  };
  const agregarRenglon = () => {
    setRenglones((actuales) => [
      ...actuales,
      renglonNuevo(datos, Math.max(...actuales.map((r) => r.clave)) + 1),
    ]);
  };
  const quitarRenglon = (clave: number) => {
    setRenglones((actuales) => actuales.filter((r) => r.clave !== clave));
  };

  if (resultado.guardado !== null) {
    return (
      <Pila separacion={3}>
        <Texto>{textos.guardado}</Texto>
        <EnlaceDeAccion href={rutaDeCargar}>{textos.cargarOtro}</EnlaceDeAccion>
      </Pila>
    );
  }
  return (
    <form action={enviar} onReset={sinReiniciar}>
      <ProveedorDeEnvioDeFormulario value={enviando}>
        <Pila separacion={3}>
          <Texto>{`${textos.sucursal}: ${datos.sucursal.nombre}`}</Texto>
          <Selector
            dato="punto-de-venta-externo-de-la-carga-de-comprobante"
            etiqueta={textos.puntoDeVenta}
            nombre="punto"
            valor={puntoId}
            alCambiar={elegirPunto}
            textoDeElegir={textos.elegir}
            opciones={datos.puntos.map((p) => ({
              valor: p.id,
              etiqueta: String(p.numero).padStart(5, "0"),
            }))}
          />
          <Selector
            dato="letra-de-la-carga-de-comprobante"
            etiqueta={textos.letra}
            nombre="letra"
            valor={letra}
            alCambiar={elegirLetra}
            opciones={letras.map((l) => ({ valor: l, etiqueta: l }))}
          />
          <Campo
            dato="fecha-de-la-carga-de-comprobante"
            etiqueta={textos.fecha}
            nombre="fecha"
            tipo="date"
            maximo={datos.fecha}
            valor={fecha}
            alCambiar={setFecha}
          />
          <Campo
            dato="numero-de-la-carga-de-comprobante"
            etiqueta={textos.numero}
            nombre="numero"
            inputMode="numeric"
            autoComplete="off"
            valor={numero}
            alCambiar={setNumero}
            ayuda={
              sugerido === null ? undefined : textoDeLaSugerencia(textos.numeroSugerido, sugerido)
            }
          />
          <Texto>{textos.conceptos}</Texto>
          {renglones.map((renglon, i) => (
            <Pila key={renglon.clave} separacion={2}>
              <Selector
                dato="concepto-de-la-carga-de-comprobante"
                etiqueta={textos.concepto}
                nombre={`concepto-${i}`}
                valor={renglon.conceptoId}
                alCambiar={(valor) => {
                  elegirConcepto(renglon.clave, valor);
                }}
                opciones={datos.conceptos.map((c) => ({ valor: c.id, etiqueta: c.nombre }))}
              />
              <Selector
                dato="alicuota-de-la-carga-de-comprobante"
                etiqueta={textos.alicuota}
                nombre={`alicuota-${i}`}
                valor={renglon.alicuota}
                alCambiar={(valor) => {
                  cambiarRenglon(renglon.clave, { alicuota: valor });
                }}
                opciones={Object.entries(textos.alicuotas).map(([valor, etiqueta]) => ({
                  valor,
                  etiqueta,
                }))}
              />
              <CampoImporte
                dato="importe-de-la-carga-de-comprobante"
                etiqueta={letra === "B" ? textos.importeConIva : textos.importe}
                nombre={`importe-${i}`}
                valor={renglon.importe}
                alCambiar={(valor) => {
                  cambiarRenglon(renglon.clave, { importe: valor });
                }}
                ayuda={letra === "B" ? textos.importeConIvaAyuda : textos.importeSinIva}
              />
              {renglones.length > 1 ? (
                <Boton
                  variante="secundaria"
                  alTocar={() => {
                    quitarRenglon(renglon.clave);
                  }}
                >
                  {textos.quitar}
                </Boton>
              ) : null}
            </Pila>
          ))}
          {sePuedeAgregarUnRenglon(renglones) ? (
            <Boton variante="secundaria" alTocar={agregarRenglon}>
              {textos.agregarConcepto}
            </Boton>
          ) : null}
          {totales === null ? null : (
            <Pila separacion={1}>
              <Texto>{`${textos.netoGravado}: ${totales.neto}`}</Texto>
              <Texto>{`${textos.iva}: ${totales.iva}`}</Texto>
              <Texto>{`${textos.total}: ${totales.total}`}</Texto>
            </Pila>
          )}
          <Selector
            dato="cobro-de-la-carga-de-comprobante"
            etiqueta={textos.medioDePago}
            nombre="cobro"
            valor={cobro}
            alCambiar={setCobro}
            textoDeElegir={textos.elegir}
            opciones={[
              ...datos.medios.map((m) => ({ valor: m.id, etiqueta: m.nombre ?? m.tipo })),
              { valor: COBRO_PENDIENTE, etiqueta: textos.pendienteDeCobro },
            ]}
          />
          <Campo
            dato="documento-del-receptor-de-la-carga-de-comprobante"
            etiqueta={textos.numeroDeDocumento}
            nombre="documento"
            autoComplete="off"
            valor={documento}
            alCambiar={setDocumento}
          />
          <Campo
            dato="nombre-del-receptor-de-la-carga-de-comprobante"
            etiqueta={textos.nombre}
            nombre="nombre"
            autoComplete="off"
            valor={nombre}
            alCambiar={setNombre}
          />
          <Campo
            dato="cae-de-la-carga-de-comprobante"
            etiqueta={textos.cae}
            nombre="cae"
            inputMode="numeric"
            autoComplete="off"
            valor={cae}
            alCambiar={setCae}
            ayuda={textos.caeAyuda}
          />
          {resultado.error === null ? null : <ErrorDeRespuesta error={resultado.error} />}
          {sePuedeGuardarLaCarga({ puntoId, letra, fecha, numero, cobro, documento, totales }) ? (
            <BotonDeEnvio>{textos.guardar}</BotonDeEnvio>
          ) : (
            <Boton deshabilitado>{textos.guardar}</Boton>
          )}
        </Pila>
      </ProveedorDeEnvioDeFormulario>
    </form>
  );
}
