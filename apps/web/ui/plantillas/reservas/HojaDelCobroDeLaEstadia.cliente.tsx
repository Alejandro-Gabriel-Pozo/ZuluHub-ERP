"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { ErrorPublico, Respuesta } from "../../../../../src/capacidades/experiencia/respuesta";
import { MAXIMO_DE_COBROS_POR_TICKET } from "../../../../../src/primitivas/dinero/limites-de-cobro";
import { Aviso } from "../../componentes/Aviso";
import { Boton } from "../../componentes/Boton.cliente";
import { EnlaceDeAccion } from "../../componentes/EnlaceDeAccion";
import { GrupoDeOpciones } from "../../componentes/GrupoDeOpciones";
import { Selector } from "../../componentes/Selector";
import { AvisoDeEnvio } from "../../patrones/AvisoDeEnvio";
import { ErrorDeRespuesta } from "../../patrones/ErrorDeRespuesta";
import { conImportesDeLaPantalla } from "../../patrones/importes-del-rechazo";
import { formatearImporte } from "../../patrones/formato-fiscal";
import { RevisarSiEntro, type ResultadoDeRevisar } from "../../patrones/revisar-si-entro";
import { useEnvioConClave } from "../../patrones/useEnvioConClave";
import { FilaDeCobro } from "../cobrar/FilaDeCobro.cliente";
import { LineaDelEstado } from "../cobrar/LineaDelEstado";
import {
  datosParaEnviar,
  estadoDelCobro,
  lineaDeEstado,
  medioInicial,
  pagoAdicional,
  pagoNuevo,
  filasQueEntranEnCaja,
  type OpcionesParaCobrar,
  type PagoEnEdicion,
} from "../cobrar/modelo-de-cobro";
import type { TextosDeCobrar } from "../cobrar/textos-de-cobrar";
import { cobrarImporte, entraEnLaCaja } from "../cuenta-corriente/textos-de-cobrar-a-cuenta";
import {
  FICHA_NUEVA,
  fichaElegida,
  pedidoDelCobro,
  seCobraDe,
  type CajaDelCobro,
  type FichaParaElegir,
} from "./modelo-del-cobro-de-la-estadia";
import estilos from "./Reserva.module.css";

type TextosDeLaHoja = Readonly<{
  saldo: string;
  caja: string;
  sinElegirCaja: string;
  sinCaja: string;
  verificando: string;
  vincular: string;
  verCuenta: string;
  fichasParecidas: string;
  fichaNueva: string;
  elegirUna: string;
}>;

export type PropsDeHojaDelCobro = Readonly<{
  quien: string;
  saldo: string;
  conCliente: boolean;
  /** Fichas de clientes parecidas al huésped: con alguna, hay que elegir antes de cobrar. Nunca se elige sola. */
  parecidas?: readonly FichaParaElegir[];
  cajas: readonly CajaDelCobro[];
  opciones: OpcionesParaCobrar | null;
  textos: TextosDeLaHoja;
  textosDeCobrar: TextosDeCobrar;
  /** Sin permiso «Cobrar» sale apagado y dice cuál pedir. */
  motivoSinPermiso: string | null;
  reserva: string;
  cuenta: string;
  cobrar: (pedido: unknown) => Promise<Respuesta<Readonly<{ yaEstaba: boolean }>>>;
  preguntar: (pedido: unknown) => Promise<Respuesta<Readonly<{ entro: boolean }>>>;
  nuevoId?: () => string;
  esperaEntreVerificacionesMs?: number | undefined;
}>;

const uuid = (): string => crypto.randomUUID();

/**
 * «Registrar cobro» de una estadía: el saldo, la caja, uno o varios medios y «Cobrar {importe}». Se puede cobrar una parte. Con el pedido en vuelo o sin confirmar nada se edita y la clave es una
 * por intento: un doble toque o un reintento tras un corte no cobra dos veces, y «Ver si entró» pregunta sin reenviar (DEC-VEN-170). El tope, los permisos y la caja los decide el servidor.
 */
export function HojaDelCobroDeLaEstadia({
  quien,
  saldo,
  conCliente,
  parecidas = [],
  cajas,
  opciones,
  textos,
  textosDeCobrar,
  motivoSinPermiso,
  reserva,
  cuenta,
  cobrar,
  preguntar,
  nuevoId = uuid,
  esperaEntreVerificacionesMs,
}: PropsDeHojaDelCobro) {
  const router = useRouter();
  const medios = opciones?.medios ?? [];
  const [cajaId, setCajaId] = useState(() =>
    cajas.length === 1 ? (cajas[0] as CajaDelCobro).cajaId : "",
  );
  const [eleccion, setEleccion] = useState("");
  const [pagos, setPagos] = useState<readonly PagoEnEdicion[]>(() => {
    const medio = medioInicial(medios);
    // Sin nada que cobrar no se propone un importe.
    const propuesto = saldo === "0.00" ? "" : saldo;
    return medio === null ? [] : [pagoNuevo(nuevoId(), medio.id, propuesto)];
  });
  // Lo que se mandó y la clave con la que salió: el reintento repite lo mismo aunque la pantalla cambie.
  const mandado = useRef<Readonly<Record<string, unknown>> | null>(null);
  const clave = useRef("");
  const envio = useEnvioConClave<Readonly<{ yaEstaba: boolean }>, ErrorPublico>({
    enviar: async (claveIdempotencia) => {
      const r = await cobrar({ ...mandado.current, claveIdempotencia });
      if (r.ok) {
        router.push(cuenta);
        return { ok: true, valor: r.dato };
      }
      // Un error inesperado no dice si entró: queda sin confirmar, con la misma clave.
      if (r.error.presentacion === "INESPERADO") throw new Error("sin respuesta");
      router.refresh();
      return { ok: false, rechazo: r.error };
    },
    textos: { sinConexion: textosDeCobrar.noSePuedeEnviar, verificando: textos.verificando },
    nuevaClave: () => (clave.current = nuevoId()),
    ...(esperaEntreVerificacionesMs === undefined ? {} : { esperaEntreVerificacionesMs }),
  });

  const revisar = async (): Promise<ResultadoDeRevisar> => {
    let r;
    try {
      r = await preguntar({ claveIdempotencia: clave.current });
    } catch {
      return { tipo: "SIN_RESPUESTA" };
    }
    if (!r.ok) {
      return r.error.presentacion === "INESPERADO"
        ? { tipo: "SIN_RESPUESTA" }
        : { tipo: "RECHAZADA", error: r.error };
    }
    if (!r.dato.entro) return { tipo: "NO_FIGURA" };
    envio.resuelto();
    router.push(cuenta);
    return { tipo: "ENTRO" };
  };

  const calculo = estadoDelCobro({ moneda: "ARS", monto: saldo }, pagos, medios);
  const seCobra = seCobraDe(saldo, calculo);
  const congelado =
    envio.enCurso || envio.estado.tipo === "incierto" || envio.estado.tipo === "hecho";
  const linea = lineaDeEstado(calculo.vuelto);
  const fecha = cajas.find((c) => c.cajaId === cajaId)?.fecha;
  const elegida = fichaElegida(parecidas, eleccion);
  const puede = motivoSinPermiso === null && cajaId !== "" && seCobra !== null && elegida !== "";

  const alCobrar = () => {
    if (!puede || congelado) {
      if (envio.estado.tipo === "incierto") envio.enviar();
      return;
    }
    const filas = filasQueEntranEnCaja(
      pagos,
      medios,
      calculo.vuelto as NonNullable<typeof calculo.vuelto>,
    );
    if (filas === null) return;
    mandado.current = pedidoDelCobro(
      cajaId,
      filas.map(({ pago, medio, monto }) => ({
        medioDePagoId: pago.medioId,
        cuentaDeCobroId: pago.cuentaId === "" ? null : pago.cuentaId,
        importe: { moneda: "ARS", monto },
        ...datosParaEnviar(pago, medio),
      })),
      elegida,
    );
    envio.enviar();
  };

  return (
    <div className={estilos["raiz"]}>
      <p className={estilos["encabezado"]}>{quien}</p>
      <p className={estilos["saldo"]}>
        <strong>{textos.saldo}</strong>
        <strong className={estilos["importe"]}>{formatearImporte(saldo)}</strong>
      </p>
      {conCliente ? null : (
        <EnlaceDeAccion variante="secundaria" href={reserva}>
          {textos.vincular}
        </EnlaceDeAccion>
      )}
      {parecidas.length === 0 ? null : (
        <GrupoDeOpciones
          dato="ficha-para-el-cobro"
          nombre={textos.fichasParecidas}
          notaDelGrupo={elegida === "" ? textos.elegirUna : undefined}
          varias={false}
          opciones={[
            // Lo que coincide va en la etiqueta: como nota a la derecha no baja de renglón y corre la pantalla con letra grande.
            ...parecidas.map((f) => ({
              id: f.parteId,
              etiqueta: `${f.nombre} · ${f.coincide}`,
              deshabilitada: f.indistinguible === true,
            })),
            { id: FICHA_NUEVA, etiqueta: textos.fichaNueva },
          ]}
          valor={elegida === undefined || elegida === "" ? [] : [elegida]}
          alCambiar={(valor) => {
            setEleccion(valor[0] ?? "");
          }}
          deshabilitado={congelado}
        />
      )}
      {cajas.length === 0 ? (
        <>
          <Aviso tono="aviso">{textos.sinCaja}</Aviso>
          <EnlaceDeAccion variante="secundaria" href="/caja">
            {textosDeCobrar.abrirCaja}
          </EnlaceDeAccion>
        </>
      ) : (
        <Selector
          dato="caja-de-cobro-a-cuenta"
          etiqueta={textos.caja}
          textoDeElegir={textos.sinElegirCaja}
          valor={cajaId}
          alCambiar={setCajaId}
          opciones={cajas.map((c) => ({ valor: c.cajaId, etiqueta: c.etiqueta }))}
          deshabilitado={congelado}
        />
      )}
      {opciones === null
        ? null
        : pagos.map((pago, indice) => (
            <FilaDeCobro
              key={pago.clave}
              pago={pago}
              estado={
                calculo.filas[indice] ?? {
                  clave: pago.clave,
                  importeNoValido: true,
                  erroresDeDatos: {},
                }
              }
              opciones={opciones}
              textos={textosDeCobrar}
              alCambiar={(nuevo) => {
                setPagos((previos) => previos.map((p) => (p.clave === pago.clave ? nuevo : p)));
              }}
              alQuitar={
                indice === 0
                  ? null
                  : () => {
                      setPagos((previos) => previos.filter((p) => p.clave !== pago.clave));
                    }
              }
              deshabilitado={congelado}
            />
          ))}
      {opciones !== null && pagos.length > 0 && pagos.length < MAXIMO_DE_COBROS_POR_TICKET ? (
        <Boton
          variante="secundaria"
          deshabilitado={congelado}
          alTocar={() => {
            const otro = pagoAdicional(nuevoId(), medios, pagos, null);
            if (otro !== null) setPagos((previos) => [...previos, otro]);
          }}
        >
          {textosDeCobrar.agregarOtroMedio}
        </Boton>
      ) : null}
      {saldo === "0.00" ||
      linea === null ||
      linea.tipo === "COMPLETO" ||
      linea.tipo === "FALTA" ? null : (
        <LineaDelEstado linea={linea} textos={textosDeCobrar} />
      )}
      {fecha === undefined ? null : <p className={estilos["suave"]}>{entraEnLaCaja(fecha)}</p>}
      <RevisarSiEntro value={revisar}>
        <AvisoDeEnvio operacion="cobro" envio={envio} />
      </RevisarSiEntro>
      {envio.estado.tipo === "rechazado" ? (
        <ErrorDeRespuesta error={conImportesDeLaPantalla(envio.estado.rechazo)} />
      ) : null}
      <Boton
        ancho="completo"
        deshabilitado={
          envio.estado.tipo === "incierto" ? envio.apagado : !puede || congelado || envio.apagado
        }
        motivo={
          envio.estado.tipo === "incierto"
            ? envio.motivoDelBoton
            : (motivoSinPermiso ?? envio.motivoDelBoton)
        }
        enviando={envio.enCurso}
        alTocar={alCobrar}
      >
        {cobrarImporte(formatearImporte(seCobra ?? saldo))}
      </Boton>
      <EnlaceDeAccion variante="secundaria" href={cuenta}>
        {textos.verCuenta}
      </EnlaceDeAccion>
    </div>
  );
}
