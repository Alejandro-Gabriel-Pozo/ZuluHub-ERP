"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Campo } from "../../../componentes/Campo";
import { CampoImporte } from "../../../componentes/CampoImporte";
import { Aviso } from "../../../componentes/Aviso";
import { Casilla } from "../../../componentes/Casilla";
import { ProveedorDeEnvioDeFormulario } from "../../../patrones/EnvioDeFormulario.cliente";
import { ErrorDeRespuesta } from "../../../patrones/ErrorDeRespuesta";
import { formatearImporte } from "../../../patrones/formato-fiscal";
import { sinReiniciar } from "../../../patrones/sin-reinicio";
import { useFormularioConReintento } from "../../../patrones/useFormularioConReintento";
import { Pila } from "../../../primitivas/Pila";
import { Texto } from "../../../primitivas/Texto";
import { BotonesDeGuardarConReintento } from "../cuenta/BotonesDeGuardarConReintento.cliente";
import { esPositivo, sumaDeImportes } from "../cuenta/modelo-de-cuenta";
import type { TextosDePedirPago } from "./textos-de-pedir-pago";

export type FacturaPedible = Readonly<{
  comprobanteId: string;
  /** El nombre ya armado («Factura A 0001-00000123»). */
  nombre: string;
  /** El vencimiento ya con formato; `null` si no tiene. */
  vence: string | null;
  /** Lo que falta pagar, texto decimal canónico. */
  pendiente: string;
  /** El pedido cerrado en el que ya se pidió («PP-000001»); se avisa y se puede pedir igual. */
  pedidoCerrado?: string | null;
}>;

export type ResultadoDePedirPago =
  | Readonly<{ estado: "INICIAL" }>
  | Readonly<{ estado: "HECHO"; ruta: string }>
  | Readonly<{ estado: "ERROR"; error: Parameters<typeof ErrorDeRespuesta>[0]["error"] }>;

export type PropsDeFormularioDePedirPago = Readonly<{
  /** La acción del servidor con el proveedor y la CLAVE de este intento ya ligados (`.bind`): no viajan en el formulario. */
  accion: (previo: ResultadoDePedirPago, datos: FormData) => Promise<ResultadoDePedirPago>;
  facturas: readonly FacturaPedible[];
  /** A dónde vuelve «Cancelar» (la ficha del proveedor). */
  rutaDeVuelta: string;
  textos: TextosDePedirPago;
}>;

const INICIAL: ResultadoDePedirPago = { estado: "INICIAL" };

/** «factura A 0001-…» o «nota de débito A 0001-…», para seguir a «La»; sin tipo o número (una raya) se llama factura. */
const comprobanteDelAviso = (nombre: string): string =>
  nombre === "—" ? "factura —" : nombre.charAt(0).toLocaleLowerCase("es-AR") + nombre.slice(1);

/**
 * Elegir facturas, cuánto pedir de cada una (arranca en lo pendiente), una nota y «Enviar pedido». El total es una vista previa exacta (sin decimales flotantes): el servidor vuelve a hacer la cuenta y a validar cada
 * importe contra lo que se debe. La clave del intento viene ligada a la acción, así que un doble toque o un reintento es UN pedido y UN correo. Sin conexión o con el envío incierto no se manda otro distinto.
 */
export function FormularioDePedirPago({
  accion,
  facturas,
  rutaDeVuelta,
  textos,
}: PropsDeFormularioDePedirPago) {
  const router = useRouter();
  const [importes, setImportes] = useState<Readonly<Record<string, string>>>({});
  const [elegidas, setElegidas] = useState<Readonly<Record<string, boolean>>>({});
  const [nota, setNota] = useState("");
  const envio = useFormularioConReintento(accion, INICIAL);
  const resultado = envio.resultado;
  const ruta = resultado.estado === "HECHO" ? resultado.ruta : null;
  const huboError = resultado.estado === "ERROR";
  useEffect(() => {
    if (ruta !== null) window.location.assign(ruta);
  }, [ruta]);
  useEffect(() => {
    // Un rechazo puede ser porque otra persona ya actuó: la página se vuelve a leer (y la clave del intento se renueva).
    if (huboError) router.refresh();
  }, [huboError, resultado, router]);

  const marcadas = facturas.filter((f) => elegidas[f.comprobanteId] === true);
  const importeDe = (f: FacturaPedible) => importes[f.comprobanteId] ?? f.pendiente;
  const listo = marcadas.length > 0 && marcadas.every((f) => esPositivo(importeDe(f)));
  return (
    <form action={envio.enviar} onReset={sinReiniciar}>
      <ProveedorDeEnvioDeFormulario value={envio.enviando}>
        <Pila separacion={3}>
          <Texto>{textos.elegirFacturas}</Texto>
          {facturas.map((f) => (
            <Pila key={f.comprobanteId} separacion={2}>
              <Casilla
                dato="factura-elegida-del-pedido-de-pago"
                etiqueta={`${f.nombre} · ${textos.pendiente} ${formatearImporte(f.pendiente)}${f.vence === null ? "" : ` · ${textos.vence} ${f.vence}`}`}
                marcada={elegidas[f.comprobanteId] === true}
                alCambiar={(marcada) => {
                  setElegidas((actuales) => ({ ...actuales, [f.comprobanteId]: marcada }));
                }}
              />
              {elegidas[f.comprobanteId] === true ? (
                <CampoImporte
                  dato="importe-a-pedir-de-una-factura"
                  etiqueta={`${textos.importeAPagar} · ${f.nombre}`}
                  nombre={`factura:${f.comprobanteId}`}
                  valor={importeDe(f)}
                  alCambiar={(importe) => {
                    setImportes((actuales) => ({ ...actuales, [f.comprobanteId]: importe }));
                  }}
                />
              ) : null}
            </Pila>
          ))}
          <Campo
            dato="nota-del-pedido-de-pago"
            etiqueta={textos.nota}
            nombre="nota"
            valor={nota}
            alCambiar={setNota}
            autoComplete="off"
          />
          <Texto>
            {textos.total}: {formatearImporte(sumaDeImportes(marcadas.map(importeDe)))}
          </Texto>
          {marcadas.map((f) =>
            f.pedidoCerrado == null ? null : (
              <Aviso key={f.comprobanteId} tono="aviso">
                <Texto>
                  {textos.yaPedida
                    // El texto aprobado ya dice «La factura»: del nombre va lo que sigue.
                    .replace("{comprobante}", comprobanteDelAviso(f.nombre))
                    .replace("{pedido}", f.pedidoCerrado)}
                </Texto>
              </Aviso>
            ),
          )}
          {resultado.estado === "ERROR" ? <ErrorDeRespuesta error={resultado.error} /> : null}
          <BotonesDeGuardarConReintento
            listo={listo}
            envio={envio}
            navegando={ruta !== null}
            alCancelar={() => {
              router.push(rutaDeVuelta);
            }}
            textos={textos}
          />
        </Pila>
      </ProveedorDeEnvioDeFormulario>
    </form>
  );
}
