"use client";

import { SucursalDelTotal } from "../../patrones/SucursalDelArmazon.cliente";
import { useEffect, useRef, useState } from "react";
import {
  texto,
  type DiccionarioResuelto,
} from "../../../../../src/capacidades/vocabulario/vocabulario";
import { Aviso } from "../../componentes/Aviso";
import { Boton } from "../../componentes/Boton.cliente";
import { Texto } from "../../primitivas/Texto";
import estilos from "./PantallaDeEmitirFactura.module.css";
import { ErrorDelDetalle } from "../../patrones/ErrorDelDetalle";
import {
  calcularLaEmision,
  clienteInicial,
  clienteParaIdentificar,
  conRenglon,
  esElAvisoDelTope,
  idSiguiente,
  renglonVacio,
  sinRenglon,
  camposDelClienteInvalidos,
  type ClienteEscrito,
  type RenglonEscrito,
} from "./eleccion-de-emision";
import { direccionDelDetalle } from "./filtros-del-listado";
import {
  aPuntosParaEmitir,
  puntoDeVentaElegido,
  vistaDeLaRevision,
  vistaDeLosPasos,
  vistaDeLosRenglones,
  vistaDelCliente,
  type PuntoParaEmitir,
} from "./modelo-de-emision";
import { armarElPedido } from "./pedido-de-emision";
import type { BuscarClientesDelDirectorio } from "./ClienteDelDirectorio.cliente";
import { useACuentaDeLaFactura } from "./useACuentaDeLaFactura.cliente";
import { CampoDeCondicionDeVenta } from "./CampoDeCondicionDeVenta";
import { condicionDeVentaVisible, vistaDeCondicionDeVenta } from "./condicion-de-venta";
import {
  PasoDeLosRenglones,
  PasoDeRevisar,
  PasoDelCliente,
  type CamposConError,
} from "./PasosDeEmision";
import { useEnvioDeLaEmision, type EmitirLaFactura } from "./useEnvioDeLaEmision.cliente";

export type PropsDePantallaDeEmitirFactura = Readonly<{
  /** Si la empresa discrimina IVA: se pide la alícuota de cada renglón. Lo lee el servidor (`discriminaIvaAlEmitir`); la letra no se muestra (D-26). */
  discriminaIva: boolean;
  /** Los puntos de venta ACTIVOS de la sucursal (D-86), de menor a mayor número. Vacío: no hay con cuál emitir. */
  puntosDeVenta: readonly PuntoParaEmitir[];
  /** La acción del servidor que emite la factura (la página pasa `emitirFacturaAccion`). */
  emitir: EmitirLaFactura;
  /** La búsqueda en el directorio, para una factura a cuenta corriente. */
  buscarClientes: BuscarClientesDelDirectorio;
  /** Adónde va al terminar. Por defecto, una navegación completa al detalle del comprobante. */
  irA?: (ruta: string) => void;
  /** Espera entre las verificaciones automáticas de un envío incierto (para las pruebas). */
  esperaEntreVerificacionesMs?: number;
  diccionario?: DiccionarioResuelto;
}>;

const irAPorDefecto = (ruta: string): void => {
  window.location.assign(ruta);
};

/**
 * Emitir una factura (8B, por pasos; aprobada por el dueño: «Si 7C y 8B»): paso 1 «Cliente», paso 2 «Renglones» y paso 3 «Revisar», que es
 * la confirmación. Los tres viven en una ruta, con el estado en el cliente («Siguiente» y «Volver» no guardan nada). La pantalla arma
 * el pedido de la factura y el servidor valida todo lo demás (permiso, módulo, punto de venta, receptor, renglones). El envío es
 * idempotente por intento y el botón se bloquea al primer toque (`useEnvioDeLaEmision`). Al terminar abre el detalle del comprobante,
 * donde ya se ve su estado. Los botones van al final del contenido (SUPUESTO (DEC-0052) heredado de Anular: ya hay una barra inferior fija).
 */
export function PantallaDeEmitirFactura({
  discriminaIva,
  puntosDeVenta,
  emitir,
  buscarClientes,
  irA = irAPorDefecto,
  esperaEntreVerificacionesMs,
  diccionario = {},
}: PropsDePantallaDeEmitirFactura) {
  const puntos = aPuntosParaEmitir(puntosDeVenta);
  const [pasoElegido, setPaso] = useState<1 | 2 | 3>(1);
  // Se prende al tocar «Siguiente» con el cliente mal escrito: desde ahí los campos inválidos se marcan y la marca se va al corregirlos.
  const [intentoElCliente, setIntentoElCliente] = useState(false);
  // Cuenta los toques de «Siguiente» que quedaron bloqueados: cada uno lleva el foco al primer campo con error.
  const [bloqueos, setBloqueos] = useState(0);
  const [cliente, setCliente] = useState<ClienteEscrito>(clienteInicial);
  const [renglones, setRenglones] = useState<readonly RenglonEscrito[]>([renglonVacio(1)]);
  // DEC-FIS-045: la condición de venta se tilda en el paso 1, sin ninguna marcada de entrada (todo nace cerrado: nadie la elige por la persona).
  const [condicionDeVenta, setCondicionDeVenta] = useState<readonly string[]>([]);
  const [puntoElegido, setPuntoElegido] = useState("");
  const {
    envio,
    emitir: emitirFactura,
    inesperado,
  } = useEnvioDeLaEmision({
    accion: emitir,
    diccionario,
    esperaEntreVerificacionesMs,
  });

  const { estado } = envio;
  // El campo del cliente que el servidor rechazó (dueño, 2026-11-06, Q21): se marca y la pantalla vuelve al paso del cliente.
  // Cualquier edición reinicia el envío (`editado`), y con eso se va el rechazo y vuelve el paso elegido.
  const campoRechazado = estado.tipo === "rechazado" ? (estado.rechazo.campo ?? null) : null;
  // El servidor pidió identificar a quien compra (el total llega al tope): aparecen los campos (tipo «DNI») y el aviso aprobado va debajo, sin perder lo escrito.
  const avisoDelTope =
    estado.tipo === "rechazado" && esElAvisoDelTope(estado.rechazo) ? estado.rechazo : null;
  const clienteElegido = avisoDelTope === null ? cliente : clienteParaIdentificar(cliente);
  // Lo que la persona identificó por pedido del tope vale para ESE total: si cambia un renglón, se limpia y los campos vuelven a ocultarse hasta que el servidor los pida otra vez.
  const [identificadoPorElTope, setIdentificadoPorElTope] = useState(false);
  const invalidos = intentoElCliente ? camposDelClienteInvalidos(clienteElegido) : null;
  const camposConError: CamposConError = {
    numero: campoRechazado === "receptor.documento" || invalidos?.numero === true,
    nombre: campoRechazado === "receptor.nombre" || invalidos?.nombre === true,
    domicilio: campoRechazado === "receptor.domicilio" || invalidos?.domicilio === true,
    condicion: campoRechazado === "receptor.condicionIva",
  };
  const condicionConError =
    campoRechazado === "condicionDeVenta" || (intentoElCliente && condicionDeVenta.length === 0);
  const rechazoDelCliente = [
    campoRechazado === "receptor.documento",
    campoRechazado === "receptor.nombre",
    campoRechazado === "receptor.domicilio",
    campoRechazado === "receptor.condicionIva",
    campoRechazado === "condicionDeVenta",
  ].some(Boolean);
  const paso: 1 | 2 | 3 = rechazoDelCliente ? 1 : pasoElegido;
  function cambioElTotal(): void {
    if (!identificadoPorElTope) return;
    setCliente(clienteInicial);
    setIdentificadoPorElTope(false);
  }
  const hecho = estado.tipo === "hecho";
  const incierto = estado.tipo === "incierto";
  // Mientras se envía, hay un resultado incierto o ya se hizo, nada se edita: lo que se ve es lo que salió.
  const editable = !envio.enCurso && !incierto && !hecho;
  const calculo = calcularLaEmision(renglones);
  const elegido = puntoDeVentaElegido(puntos, puntoElegido);
  const aCuenta = useACuentaDeLaFactura({
    buscar: buscarClientes,
    condicionDeVenta,
    total: calculo?.total ?? "",
    diccionario,
    error: vistaDelCliente(diccionario, clienteElegido).campoInvalido,
    deshabilitado: !editable,
    alCambiar: editado,
  });
  const pasos = vistaDeLosPasos(diccionario);

  // Al terminar, abre el detalle del comprobante. El botón sigue bloqueado hasta que la navegación cambie la página.
  const comprobanteId = estado.tipo === "hecho" ? estado.valor.comprobanteId : null;
  useEffect(() => {
    if (comprobanteId !== null) irA(direccionDelDetalle(comprobanteId));
  }, [comprobanteId, irA]);

  // Al cambiar de paso el foco pasa al comienzo del paso nuevo (si no, queda en un botón que ya no existe).
  const seccion = useRef<HTMLElement>(null);
  const primeraVez = useRef(true);
  useEffect(() => {
    if (primeraVez.current) {
      primeraVez.current = false;
      return;
    }
    seccion.current?.focus();
  }, [paso]);

  // Con un campo del cliente marcado (rechazo del servidor o «Siguiente» bloqueado) el foco va al primero y su aviso se anuncia al
  // enfocarlo (`aria-describedby` de `CajaDeCampo`, el mismo mecanismo que los errores de Datos fiscales y Puntos de venta, D-67). Previene dejar el foco en un botón sin decir qué corregir.
  useEffect(() => {
    if (rechazoDelCliente || bloqueos > 0) {
      seccion.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
    }
  }, [rechazoDelCliente, bloqueos]);

  /** Cualquier cambio de lo escrito descarta el resultado anterior (un rechazo): el próximo toque es otro intento. */
  function editado(): void {
    envio.reiniciar();
  }

  /** «Siguiente» del paso 1: no sigue si lo escrito no cumple la regla de su dato; marca el campo y se queda. */
  function seguirDelCliente(): void {
    if (
      Object.values(camposDelClienteInvalidos(clienteElegido)).some(Boolean) ||
      condicionDeVenta.length === 0
    ) {
      setIntentoElCliente(true);
      setBloqueos((n) => n + 1);
      return;
    }
    irAlPaso(2);
  }

  function irAlPaso(nuevo: 1 | 2 | 3): void {
    editado();
    setPaso(nuevo);
  }

  function tocarEmitir(): void {
    if (!editable || elegido === null || !aCuenta.valido) return;
    emitirFactura(
      armarElPedido(
        clienteElegido,
        renglones,
        elegido.id,
        discriminaIva,
        condicionDeVenta,
        aCuenta.pedido,
      ),
    );
  }

  const nombreDelPaso = pasos.pasos[paso - 1]?.nombre;
  const vistaDeLaCondicion = vistaDeCondicionDeVenta(diccionario);

  return (
    <div className={estilos["raiz"]}>
      <ol className={estilos["pasos"]}>
        {pasos.pasos.map((p, i) => (
          <li
            key={p.nombre}
            className={estilos["etapa"]}
            data-actual={paso === i + 1}
            aria-current={paso === i + 1 ? "step" : undefined}
          >
            <span className={estilos["numero"]}>{i + 1}</span> {p.nombre}
          </li>
        ))}
      </ol>

      <section
        ref={seccion}
        tabIndex={-1}
        aria-label={nombreDelPaso}
        className={estilos["seccion"]}
      >
        {paso === 1 ? (
          <PasoDelCliente
            vista={vistaDelCliente(diccionario, clienteElegido)}
            cliente={clienteElegido}
            conError={camposConError}
            alCambiar={(nuevo) => {
              // Al corregir, la persona se queda en el paso del cliente (el rechazo que la trajo acá se va con la edición).
              if (rechazoDelCliente) setPaso(1);
              if (avisoDelTope !== null) setIdentificadoPorElTope(true);
              setCliente(nuevo);
              editado();
            }}
            aviso={
              avisoDelTope === null ? null : (
                <ErrorDelDetalle error={avisoDelTope} diccionario={diccionario} />
              )
            }
          />
        ) : null}
        {paso === 1 ? (
          <CampoDeCondicionDeVenta
            vista={vistaDeLaCondicion}
            elegidas={condicionDeVenta}
            error={
              condicionConError
                ? vistaDelCliente(diccionario, clienteElegido).campoInvalido
                : undefined
            }
            alCambiar={(elegidas) => {
              if (rechazoDelCliente) setPaso(1);
              setCondicionDeVenta(elegidas);
              editado();
            }}
          />
        ) : null}
        {paso === 1 ? aCuenta.cliente : null}
        {paso === 2 ? (
          <PasoDeLosRenglones
            vista={vistaDeLosRenglones(diccionario, discriminaIva)}
            renglones={renglones}
            alCambiar={(id, cambios) => {
              cambioElTotal();
              setRenglones(conRenglon(renglones, id, cambios));
              editado();
            }}
            alAgregar={() => {
              cambioElTotal();
              setRenglones([...renglones, renglonVacio(idSiguiente(renglones))]);
              editado();
            }}
            alQuitar={(id) => {
              cambioElTotal();
              setRenglones(sinRenglon(renglones, id));
              editado();
            }}
          />
        ) : null}
        {paso === 3 ? (
          <>
            <PasoDeRevisar
              vista={vistaDeLaRevision(diccionario, {
                cliente: clienteElegido,
                renglones,
                calculo,
                discriminaIva,
                puntos,
                puntoElegido,
              })}
              puntoElegido={puntoElegido}
              alElegirPunto={(id) => {
                setPuntoElegido(id);
                editado();
              }}
              deshabilitado={!editable}
              condicionDeVenta={{
                rotulo: vistaDeLaCondicion.nombre,
                valor: condicionDeVentaVisible(diccionario, condicionDeVenta),
              }}
            />
            {aCuenta.importe}
            {/* Dueño, 2026-11-03, cuestionario “Emitir”, «Errores»: el error del servidor se ve en el paso final y se vuelve con «Volver». Lo cambió el dueño el 2026-11-06 (Q21): si el servidor dice qué campo del cliente falló, se vuelve a ese paso y se lo marca; el aviso queda para los errores sin campo. */}
            {estado.tipo === "rechazado" ? (
              <ErrorDelDetalle error={estado.rechazo} diccionario={diccionario} />
            ) : null}
            {incierto ? (
              <Aviso
                tono="aviso"
                accion={
                  envio.enCurso ? undefined : (
                    <Boton ancho="completo" variante="secundaria" alTocar={envio.enviar}>
                      {texto(diccionario, "estado.reintentar")}
                    </Boton>
                  )
                }
              >
                <Texto>{texto(diccionario, "conexion.verificando")}</Texto>
                {inesperado === null ? null : <Texto>{texto(diccionario, inesperado.clave)}</Texto>}
                {inesperado?.referencia === undefined ? null : (
                  <Texto>
                    {texto(diccionario, "error.referencia", { referencia: inesperado.referencia })}
                  </Texto>
                )}
              </Aviso>
            ) : null}
          </>
        ) : null}

        <div className={estilos["acciones"]}>
          {paso === 1 ? null : (
            <div className={estilos["accion"]}>
              <Boton
                ancho="completo"
                variante="secundaria"
                deshabilitado={!editable}
                alTocar={() => {
                  irAlPaso(paso === 3 ? 2 : 1);
                }}
              >
                {pasos.botones.volver}
              </Boton>
            </div>
          )}
          <div className={estilos["accion"]}>
            {paso === 3 ? <SucursalDelTotal /> : null}
            {paso === 3 ? (
              <Boton
                ancho="completo"
                alTocar={tocarEmitir}
                enviando={envio.enCurso || hecho}
                textoEnviando={pasos.botones.enviando}
                deshabilitado={
                  !envio.enCurso &&
                  !hecho &&
                  (elegido === null || !aCuenta.valido || envio.bloqueado)
                }
                // Con el resultado incierto el aviso de arriba ya dice «Verificando…»: no se repite junto al botón (dueño, 2026-11-03, cuestionario “Emitir”, «Verificando»: sin salida de «Verificando si se registró…», texto ya aprobado: D-93).
                motivo={incierto ? undefined : envio.motivoQueNoPuede}
              >
                {pasos.botones.emitir}
              </Boton>
            ) : (
              <Boton
                ancho="completo"
                // En «Renglones» no se sigue sin un total que mostrar: lo que se revisa en el paso 3 tiene que poder calcularse.
                deshabilitado={paso === 2 && calculo === null}
                alTocar={() => {
                  if (paso === 1) seguirDelCliente();
                  else irAlPaso(3);
                }}
              >
                {pasos.botones.siguiente}
              </Boton>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
