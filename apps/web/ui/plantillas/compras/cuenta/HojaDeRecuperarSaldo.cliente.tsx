"use client";

import { useRouter } from "next/navigation";
import { useActionState, useEffect, useState } from "react";
import { AreaDeTexto } from "../../../componentes/AreaDeTexto";
import { Boton } from "../../../componentes/Boton.cliente";
import { Campo } from "../../../componentes/Campo";
import { CampoImporte } from "../../../componentes/CampoImporte";
import { Selector } from "../../../componentes/Selector";
import { ProveedorDeEnvioDeFormulario } from "../../../patrones/EnvioDeFormulario.cliente";
import { ErrorDeRespuesta } from "../../../patrones/ErrorDeRespuesta";
import { sinReiniciar } from "../../../patrones/sin-reinicio";
import { Superposicion } from "../../../patrones/Superposicion";
import { Pila } from "../../../primitivas/Pila";
import {
  mediosOfrecidos,
  opcionesDeCredito,
  reintegroListo,
  valorDelCredito,
  type CajaParaElegir,
  type CreditoParaElegir,
} from "./modelo-de-reintegro";
import { CUENTA_INICIAL, type ResultadoDeCuenta } from "./resultado-de-cuenta";
import type { TextosDeSaldos } from "./textos-de-saldos";

export type PropsDeHojaDeRecuperarSaldo = Readonly<{
  /** `recuperarSaldoAccion` con el proveedor, la clave de este intento y la ruta de la ficha ya ligados (`.bind`): no viajan en el formulario. */
  accion: (previo: ResultadoDeCuenta, datos: FormData) => Promise<ResultadoDeCuenta>;
  /** Los saldos a favor que el servidor ofrece para reintegrar, del más antiguo al más nuevo; nunca vacío (sin saldos, la página no dibuja el botón). */
  creditos: readonly CreditoParaElegir[];
  /** Las cajas abiertas a las que puede entrar el efectivo (las mismas que ofrece el pago a cuenta); sin ninguna, el efectivo no se ofrece. */
  cajas: readonly CajaParaElegir[];
  /** El día de hoy en Argentina (`AAAA-MM-DD`): la fecha por defecto y la última que ofrece el selector. */
  hoy: string;
  textos: TextosDeSaldos;
}>;

/**
 * «Recuperar saldo a favor» de la cuenta del proveedor (Compras CP-4a; textos aprobados por el dueño el 04/12/2026, DEC-COM-116): un botón abre la ventana con el saldo a favor que el proveedor devolvió (el más antiguo viene
 * elegido), el medio (el efectivo, solo si hay una caja abierta, y entonces la caja a la que entra: CP-4b), el importe, la fecha (hoy por defecto) y el motivo. «Registrar reintegro» queda apagado hasta tener todo y no se vuelve a tocar mientras envía: la clave de este intento (ligada por la página)
 * hace que un doble toque o un reintento sea UN solo reintegro; si el servidor dice que ya estaba, también es éxito. Mostrar no es autorizar: el servidor decide permiso, alcance, tope, medio y fecha, y devuelve el genérico.
 */
export function HojaDeRecuperarSaldo({
  accion,
  creditos,
  cajas,
  hoy,
  textos,
}: PropsDeHojaDeRecuperarSaldo) {
  const router = useRouter();
  const [abierta, setAbierta] = useState(false);
  const [credito, setCredito] = useState(
    creditos[0] === undefined ? "" : valorDelCredito(creditos[0]),
  );
  const [medio, setMedio] = useState("");
  const [caja, setCaja] = useState("");
  const [importe, setImporte] = useState("");
  const [fecha, setFecha] = useState(hoy);
  const [motivo, setMotivo] = useState("");
  const [resultado, enviar, enviando] = useActionState(accion, CUENTA_INICIAL);
  const ruta = resultado.estado === "HECHO" ? resultado.ruta : null;
  const huboError = resultado.estado === "ERROR";
  useEffect(() => {
    if (ruta !== null) window.location.assign(ruta);
  }, [ruta]);
  useEffect(() => {
    // Un rechazo puede ser porque otra persona ya actuó: la ficha de atrás se vuelve a leer (y la clave del intento se renueva).
    if (huboError) router.refresh();
  }, [huboError, resultado, router]);

  const listo = reintegroListo({ credito, medio, caja, importe, fecha, motivo }, creditos, cajas);

  return (
    <>
      <Boton
        variante="secundaria"
        alTocar={() => {
          setAbierta(true);
        }}
      >
        {textos.recuperarSaldoAFavor}
      </Boton>
      <Superposicion
        abierta={abierta}
        proposito="editar"
        titulo={textos.recuperarSaldoAFavor}
        alCerrar={() => {
          setAbierta(false);
        }}
        cerrable={!enviando}
        etiquetaDeCerrar={textos.cerrar}
      >
        <form action={enviar} onReset={sinReiniciar}>
          <ProveedorDeEnvioDeFormulario value={enviando}>
            <Pila separacion={3}>
              <Selector
                dato="credito-del-reintegro-de-proveedor"
                etiqueta={textos.saldoAFavor}
                nombre="credito"
                valor={credito}
                alCambiar={setCredito}
                opciones={opcionesDeCredito(creditos)}
              />
              <Selector
                dato="medio-del-reintegro-de-proveedor"
                etiqueta={textos.medio}
                nombre="medio"
                valor={medio}
                alCambiar={setMedio}
                textoDeElegir={textos.sinElegir}
                opciones={mediosOfrecidos(cajas).map((m) => ({
                  valor: m,
                  etiqueta: textos.medios[m],
                }))}
              />
              {medio === "EFECTIVO" ? (
                <Selector
                  dato="caja-del-reintegro-de-proveedor"
                  etiqueta={textos.caja}
                  nombre="cajaId"
                  valor={caja}
                  alCambiar={setCaja}
                  textoDeElegir={textos.sinElegir}
                  opciones={cajas.map((c) => ({ valor: c.cajaId, etiqueta: c.nombre }))}
                />
              ) : null}
              <CampoImporte
                dato="importe-del-reintegro-de-proveedor"
                etiqueta={textos.importe}
                nombre="importe"
                valor={importe}
                alCambiar={setImporte}
              />
              <Campo
                dato="fecha-del-reintegro-de-proveedor"
                etiqueta={textos.fecha}
                nombre="fecha"
                tipo="date"
                maximo={hoy}
                valor={fecha}
                alCambiar={setFecha}
              />
              <AreaDeTexto
                dato="motivo-del-reintegro-de-proveedor"
                etiqueta={textos.motivo}
                nombre="motivo"
                valor={motivo}
                alCambiar={setMotivo}
              />
              {resultado.estado === "ERROR" ? <ErrorDeRespuesta error={resultado.error} /> : null}
              <Boton
                variante="secundaria"
                alTocar={() => {
                  setAbierta(false);
                }}
              >
                {textos.cancelar}
              </Boton>
              <Boton tipo="submit" enviando={enviando || ruta !== null} deshabilitado={!listo}>
                {textos.registrarReintegro}
              </Boton>
            </Pila>
          </ProveedorDeEnvioDeFormulario>
        </form>
      </Superposicion>
    </>
  );
}
