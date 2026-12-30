"use client";

import { useEffect, useState } from "react";
import type { Respuesta } from "../../../../../../src/capacidades/experiencia/respuesta";
import { Aviso } from "../../../componentes/Aviso";
import {
  AvisoDeCambiosSinGuardar,
  hayCambios,
} from "../../../patrones/AvisoDeCambiosSinGuardar.cliente";
import { Boton } from "../../../componentes/Boton.cliente";
import { Campo } from "../../../componentes/Campo";
import { CampoImporte } from "../../../componentes/CampoImporte";
import { Casilla } from "../../../componentes/Casilla";
import { Selector } from "../../../componentes/Selector";
import { ErrorDelDetalle } from "../../../patrones/ErrorDelDetalle";
import { formatearImporte } from "../../../patrones/formato-fiscal";
import { Texto } from "../../../primitivas/Texto";
import { comoRegistro } from "../facturas/apoyo-de-facturas";
import { CamposDelIvaImpreso } from "../CamposDelIvaImpreso.cliente";
import { CampoDelMotivoDeLaDiferencia } from "../CampoDelMotivoDeLaDiferencia.cliente";
import { esPedidoDelMotivo } from "../modelo-del-motivo-de-la-diferencia";
import {
  conElPeriodoElegido,
  conLaFechaDelComprobante,
  hayAvisoDePeriodoTardio,
} from "../modelo-de-periodo";
import { irAPorDefecto } from "../nueva/apoyo-de-nueva-compra";
import { useEnvioDeLaCompra } from "../nueva/useEnvioDeLaCompra.cliente";
import { rutaDeLasNotas, type ClaseDeNotaParaLaRuta } from "../rutas-de-compras";
import { TIPOS_DE_NOTA_POR_CLASE } from "./modelo-de-notas";
import {
  ALICUOTAS_DE_LA_NOTA,
  notaVacia,
  armarElPedidoDeNota,
  alicuotasDeLaNota,
  discriminaIvaLaNota,
  huellaDeLaNota,
  type NotaEscrita,
} from "./modelo-de-pedido-de-nota";
import type { TextosDeNotas } from "./textos-de-notas";
import {
  conConfirmado,
  conElImporteEnPesos,
  esAvisoConfirmable,
  useConfirmaciones,
} from "../confirmaciones-de-carga";
import estilos from "../nueva/NuevaCompra.module.css";
import {
  SelectorDePuntoDeVenta,
  type AccionesDePuntoDeVenta,
} from "../SelectorDePuntoDeVenta.cliente";

export type PropsDeFormularioDeCargarNota = Readonly<{
  /** La clase que pide la dirección: la de la acción es otra función (`registrarNotaDeCredito` o `…Debito`), así que la clase no viaja en el pedido. */
  clase: ClaseDeNotaParaLaRuta;
  /** La factura que la nota corrige: viene de la ruta y el servidor la valida (empresa, proveedor y alcance). */
  facturaId: string;
  /** Las alícuotas de la factura que corrige (leídas en el servidor). */
  alicuotasDeLaFactura: readonly string[];
  textos: TextosDeNotas;
  /** El día de hoy en Argentina (`AAAA-MM-DD`, lo calcula el servidor): con él se precarga el período cuando la fecha de la nota es de un mes anterior. */
  hoy: string;
  /** Los puntos de venta del proveedor: se elige uno de su ficha o se da de alta otro. */
  puntosDeVenta: AccionesDePuntoDeVenta;
  /** El proveedor del comprobante: sus puntos de venta. */
  proveedorId: string | null;
  /** Solo en una nota de crédito: lo que la factura todavía puede acreditar, tal cual lo leyó el servidor al abrir (texto decimal). El servidor lo revalida al guardar, bajo el bloqueo de la factura. */
  todaviaSePuedeAcreditar: string | null;
  /** Solo en una nota de crédito: las devoluciones del proveedor que esperan nota («Devolución · fecha»); sin ninguna no se muestra nada. */
  devolucionesPorCubrir?: readonly Readonly<{ devolucionId: string; etiqueta: string }>[];
  /** `registrarNotaDeCreditoAccion` o `registrarNotaDeDebitoAccion`: el pedido sale con la clave del intento y vuelve la nota hecha (o el rechazo ya traducido). */
  registrar: (
    pedido: unknown,
  ) => Promise<Respuesta<Readonly<{ comprobanteId: string; yaExistia: boolean }>>>;
  /** Adónde va al terminar. Por defecto, una navegación completa a «Notas de la factura». */
  irA?: (ruta: string) => void;
  esperaEntreVerificacionesMs?: number | undefined;
}>;

/**
 * «Cargar una nota del proveedor» (NOTAS-2c-1; maqueta `servicios-y-bienes-de-uso.html`, pantalla 10): la nota de crédito o de débito de la factura de la ruta, por los importes que dice el papel (neto y alícuota), con su tipo, punto
 * de venta, número, fecha y total según la nota. NO calcula nada: ni el IVA ni el total ni el tope (los valida el servidor). El envío es idempotente por intento (`useEnvioDeLaCompra`): el botón se apaga al primer toque y un
 * reintento manda la misma clave con el mismo pedido, así que no hay dos notas. Al terminar abre «Notas de la factura». Una sola alícuota por nota en esta versión.
 */
export function FormularioDeCargarNota({
  clase,
  facturaId,
  textos,
  hoy,
  puntosDeVenta,
  proveedorId,
  todaviaSePuedeAcreditar,
  devolucionesPorCubrir = [],
  registrar,
  alicuotasDeLaFactura,
  irA = irAPorDefecto,
  esperaEntreVerificacionesMs,
}: PropsDeFormularioDeCargarNota) {
  const [nota, setNota] = useState<NotaEscrita>(() => notaVacia(alicuotasDeLaFactura));
  const { envio, comprar, inesperado, soltarLaClave } = useEnvioDeLaCompra({
    accion: comoRegistro(registrar, (n) => n.comprobanteId),
    diccionario: {},
    esperaEntreVerificacionesMs,
    // Con un aviso el servidor no escribe nada ni consume la clave: el reenvío confirmado usa la MISMA clave (una sola nota aunque se repita o se mande a la vez).
    conservarLaClaveSi: esAvisoConfirmable,
  });
  const [cubiertas, setCubiertas] = useState<readonly string[]>([]);
  const pedido = armarElPedidoDeNota(facturaId, nota, cubiertas);
  const { estado } = envio;
  const confirmar = useConfirmaciones(envio.estado);
  const pideElMotivo = estado.tipo === "rechazado" && esPedidoDelMotivo(estado.rechazo);
  const hecho = estado.tipo === "hecho";
  const incierto = estado.tipo === "incierto";
  const editable = !envio.enCurso && !incierto && !hecho;
  useEffect(() => {
    if (hecho) irA(rutaDeLasNotas(facturaId));
  }, [hecho, facturaId, irA]);

  /** Cualquier cambio de lo escrito descarta el resultado anterior (un rechazo): el próximo toque es otro intento. */
  const cambiar = (cambios: Partial<NotaEscrita>) => {
    setNota({ ...nota, ...cambios });
    envio.reiniciar();
    soltarLaClave();
  };
  const importe = nota.importes[0];
  const conImporte = (cambios: Partial<NonNullable<typeof importe>>) => {
    if (importe === undefined) return;
    cambiar({ importes: [{ ...importe, ...cambios }] });
  };
  const nombreDelTipo = (tipo: string): string =>
    `${tipo.startsWith("NOTA_CREDITO") ? textos.notaDeCredito : textos.notaDeDebito} ${tipo.slice(-1)}`;

  // Lo escrito contra la nota recién abierta (con la alícuota de la factura ya puesta); ni que el período se haya tocado a mano ni las marcas internas del motivo son datos (solo su texto). Guardada, se apaga antes de salir.
  const sinGuardar =
    !hecho &&
    hayCambios<Record<string, unknown>>(
      { nota: { ...nota, periodoTocado: false, motivo: nota.motivo.texto }, cubiertas },
      { nota: { ...notaVacia(alicuotasDeLaFactura), motivo: "" }, cubiertas: [] },
    );

  return (
    <div className={estilos["pantalla"]}>
      <AvisoDeCambiosSinGuardar hayCambios={sinGuardar} />
      <fieldset className={estilos["remito"]} disabled={!editable}>
        <Selector
          dato="tipo-de-nota-del-proveedor"
          etiqueta={textos.tipo}
          valor={nota.tipo}
          alCambiar={(tipo) => {
            cambiar({ tipo });
          }}
          textoDeElegir={textos.sinElegir}
          opciones={TIPOS_DE_NOTA_POR_CLASE[clase].map((t) => ({
            valor: t,
            etiqueta: nombreDelTipo(t),
          }))}
        />
        <>
          <SelectorDePuntoDeVenta
            acciones={puntosDeVenta}
            proveedorId={proveedorId}
            valor={nota.puntoDeVenta}
            alCambiar={(puntoDeVenta) => {
              cambiar({ puntoDeVenta });
            }}
            textos={textos}
            deshabilitado={!editable}
          />
          <Campo
            dato="numero-de-factura"
            etiqueta={textos.numero}
            inputMode="numeric"
            autoComplete="off"
            valor={nota.numero}
            alCambiar={(numero) => {
              cambiar({ numero });
            }}
          />
        </>
        <Campo
          dato="fecha-de-factura"
          etiqueta={textos.fecha}
          tipo="date"
          valor={nota.fecha}
          alCambiar={(fecha) => {
            setNota(conLaFechaDelComprobante(nota, fecha, hoy));
            envio.reiniciar();
            soltarLaClave();
          }}
        />
        <Campo
          dato="periodo-del-comprobante"
          etiqueta={textos.periodo}
          tipo="date"
          valor={nota.periodo}
          alCambiar={(periodo) => {
            setNota(conElPeriodoElegido(nota, periodo));
            envio.reiniciar();
            soltarLaClave();
          }}
        />
        {hayAvisoDePeriodoTardio(nota.fecha, hoy) ? (
          <Texto>{textos.avisoPeriodoTardio}</Texto>
        ) : null}
        <CampoImporte
          dato="importe-neto-de-nota-por-alicuota"
          etiqueta={textos.neto}
          valor={importe?.neto ?? ""}
          alCambiar={(neto) => {
            conImporte({ neto });
          }}
        />
        {nota.tipo === "" ? null : discriminaIvaLaNota(nota.tipo) ? (
          <Selector
            dato="alicuota-de-linea"
            etiqueta={textos.iva}
            valor={importe?.alicuota ?? ""}
            alCambiar={(alicuota) => {
              conImporte({ alicuota });
            }}
            textoDeElegir={textos.sinElegir}
            opciones={ALICUOTAS_DE_LA_NOTA.map((a) => ({
              valor: a,
              etiqueta: textos.alicuotas[a] ?? a,
            }))}
          />
        ) : (
          <Texto>{textos.sinIvaDiscriminado}</Texto>
        )}
        <CamposDelIvaImpreso
          alicuotas={alicuotasDeLaNota(nota)}
          valor={nota.ivaImpreso}
          alCambiar={(ivaImpreso) => {
            cambiar({ ivaImpreso });
          }}
          textos={textos}
        />
        <CampoImporte
          dato="total-segun-la-factura"
          etiqueta={textos.totalDeLaNota}
          valor={nota.totalSegunNota}
          alCambiar={(totalSegunNota) => {
            cambiar({ totalSegunNota });
          }}
        />
        <CampoDelMotivoDeLaDiferencia
          motivo={nota.motivo}
          huella={huellaDeLaNota(nota)}
          estado={null}
          pideElServidor={pideElMotivo}
          alCambiar={(motivo) => {
            setNota({ ...nota, motivo });
          }}
          etiqueta={textos.motivoDeLaDiferencia}
        />
        {devolucionesPorCubrir.length === 0 ? null : (
          <>
            <Texto>{textos.devolucionesQueCubre}</Texto>
            {devolucionesPorCubrir.map((d) => (
              <Casilla
                key={d.devolucionId}
                dato="devolucion-que-cubre-la-nota"
                etiqueta={d.etiqueta}
                marcada={cubiertas.includes(d.devolucionId)}
                alCambiar={(marcada) => {
                  setCubiertas((actuales) =>
                    marcada
                      ? [...actuales, d.devolucionId]
                      : actuales.filter((id) => id !== d.devolucionId),
                  );
                  envio.reiniciar();
                  soltarLaClave();
                }}
              />
            ))}
          </>
        )}
      </fieldset>
      {clase === "credito" && todaviaSePuedeAcreditar !== null ? (
        <p className={estilos["total"]}>
          <span>{textos.todaviaSePuedeAcreditar}</span>{" "}
          <span className={estilos["importe"]}>{formatearImporte(todaviaSePuedeAcreditar)}</span>
        </p>
      ) : null}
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
          if (!editable || pedido === null) return;
          confirmar(facturaId, (c) => comprar(conConfirmado(pedido, "nota", c)));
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
