"use client";

import { useEffect, useRef } from "react";
import { REGLA_DE_PORCENTAJE_DE_LA_PARTE } from "../../../../../../src/capacidades/experiencia/reglas-de-cantidad";
import { Boton } from "../../../componentes/Boton.cliente";
import { Campo } from "../../../componentes/Campo";
import { CampoDeDocumento } from "../../../componentes/CampoDeDocumento";
import { CampoImporte } from "../../../componentes/CampoImporte";
import { CampoNumero } from "../../../componentes/CampoNumero";
import { Selector } from "../../../componentes/Selector";
import { ErrorDelDetalle } from "../../../patrones/ErrorDelDetalle";
import { formatearImporte } from "../../../patrones/formato-fiscal";
import { Texto } from "../../../primitivas/Texto";
import { CamposDePercepciones } from "../CamposDePercepciones.cliente";
import { CampoDelMotivoDeLaDiferencia } from "../CampoDelMotivoDeLaDiferencia.cliente";
import {
  conElPeriodoElegido,
  conLaFechaDelComprobante,
  hayAvisoDePeriodoTardio,
} from "../modelo-de-periodo";
import {
  ALICUOTAS_PARA_ELEGIR,
  TIPOS_DE_FACTURA,
  discriminaIva,
  type FacturaCotizada,
} from "../nueva/modelo-de-factura";
import type { TextosDeNuevaCompra } from "../nueva/textos-de-nueva-compra";
import {
  SIN_SUCURSAL,
  conElImporteEnPesos,
  conRenglon,
  huellaDelGasto,
  idSiguienteDeRenglon,
  renglonDeGastoNuevo,
  type GastoEscrito,
} from "./modelo-de-nuevo-gasto";
import type { TextosDeGastos } from "./textos-de-gastos";
import estilos from "../nueva/NuevaCompra.module.css";
import {
  SelectorDePuntoDeVenta,
  type AccionesDePuntoDeVenta,
} from "../SelectorDePuntoDeVenta.cliente";

export type RubroParaElegir = Readonly<{ id: string; nombre: string }>;
export type SucursalParaElegir = Readonly<{ id: string; nombre: string }>;

export type PropsDeBloqueDeGasto = Readonly<{
  gasto: GastoEscrito;
  alCambiar: (gasto: GastoEscrito) => void;
  rubros: readonly RubroParaElegir[];
  sucursales: readonly SucursalParaElegir[];
  /** Las cuentas que hizo el servidor con lo escrito (`cotizarGasto`); `null` mientras falta algo. La pantalla no suma ni redondea. */
  cuentas: FacturaCotizada | null;
  /** El servidor rechazó el último intento por falta del motivo de la diferencia con el total del papel (COM-02b): el campo aparece aunque la cotización todavía no lo avise. */
  pideElMotivo?: boolean;
  /** El intento que el alta rechazó con el mismo aviso que está junto al total: cada rechazo nuevo lo trae a la vista. `null` si no hubo. */
  rechazadoPorRepartir?: object | null;
  /** El proveedor elegido todavía no tiene CUIT: el primer gasto lo pide acá y queda guardado en su ficha. */
  pideCuit: boolean;
  textos: TextosDeNuevaCompra;
  deGastos: TextosDeGastos;
  /** El día de hoy en Argentina (`AAAA-MM-DD`, lo calcula el servidor): con él se precarga el período cuando la fecha de la factura es de un mes anterior. */
  hoy: string;
  deshabilitado: boolean;
  /** Los puntos de venta del proveedor: se elige uno de su ficha o se da de alta otro. */
  puntosDeVenta: AccionesDePuntoDeVenta;
  proveedorId: string | null;
}>;

/**
 * La factura del gasto de «Nuevo gasto» (Compras GS-2): el comprobante (tipo, punto de venta, número, fecha, vencimiento y período), un renglón por rubro con su neto y su IVA (una factura A; una B o C no discrimina),
 * las percepciones, el total según la factura y el reparto entre sucursales por porcentaje (una fila por sucursal y «sin sucursal»). Lo que muestra de importes lo calcula el SERVIDOR (`cotizarGasto`, la misma cuenta
 * del alta): la pantalla no suma nada, ni siquiera los porcentajes (que sumen 100 lo decide el servidor). Un total que no coincide avisa y deja guardar «tal como vino». Mostrar no es autorizar: el servidor decide.
 */
export function BloqueDeGasto({
  gasto,
  alCambiar,
  rubros,
  sucursales,
  cuentas,
  pideElMotivo = false,
  rechazadoPorRepartir = null,
  pideCuit,
  textos,
  deGastos,
  hoy,
  deshabilitado,
  puntosDeVenta,
  proveedorId,
}: PropsDeBloqueDeGasto) {
  const cambiar = (cambios: Partial<GastoEscrito>) => {
    alCambiar({ ...gasto, ...cambios });
  };
  const discrimina = discriminaIva(gasto.tipo);
  // Con varias sucursales «Guardar» queda lejos del aviso: sin esto el botón parece no andar. `nearest` no mueve nada si ya se ve entero.
  const aviso = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (rechazadoPorRepartir !== null) aviso.current?.scrollIntoView({ block: "nearest" });
  }, [rechazadoPorRepartir]);
  const repartir = (clave: string, porcentaje: string) => {
    cambiar({ porcentajes: { ...gasto.porcentajes, [clave]: porcentaje } });
  };
  return (
    <>
      <fieldset className={estilos["remito"]} disabled={deshabilitado}>
        <legend>{textos.comprobante}</legend>
        <Selector
          dato="tipo-de-comprobante-de-compra"
          etiqueta={textos.tipo}
          valor={gasto.tipo}
          alCambiar={(tipo) => {
            cambiar({ tipo });
          }}
          textoDeElegir={textos.sinElegir}
          opciones={TIPOS_DE_FACTURA.map((t) => ({
            valor: t,
            etiqueta: textos.tiposDeFactura[t] ?? t,
          }))}
        />
        <div className={estilos["fila"]}>
          <SelectorDePuntoDeVenta
            acciones={puntosDeVenta}
            proveedorId={proveedorId}
            valor={gasto.puntoDeVenta}
            alCambiar={(puntoDeVenta) => {
              cambiar({ puntoDeVenta });
            }}
            textos={textos}
            deshabilitado={deshabilitado}
          />
          <Campo
            dato="numero-de-factura"
            etiqueta={textos.numero}
            inputMode="numeric"
            autoComplete="off"
            valor={gasto.numero}
            alCambiar={(numero) => {
              cambiar({ numero });
            }}
          />
        </div>
        <Campo
          dato="fecha-de-factura"
          etiqueta={textos.fechaDeLaFactura}
          tipo="date"
          valor={gasto.fecha}
          alCambiar={(fecha) => {
            alCambiar(conLaFechaDelComprobante(gasto, fecha, hoy));
          }}
        />
        <Campo
          dato="vencimiento-de-pago"
          etiqueta={textos.vencimientoDePago}
          tipo="date"
          valor={gasto.vencimientoDePago}
          alCambiar={(vencimientoDePago) => {
            cambiar({ vencimientoDePago });
          }}
        />
        <Campo
          dato="periodo-del-gasto"
          etiqueta={deGastos.periodo}
          tipo="date"
          valor={gasto.periodo}
          alCambiar={(periodo) => {
            alCambiar(conElPeriodoElegido(gasto, periodo));
          }}
        />
        {hayAvisoDePeriodoTardio(gasto.fecha, hoy) ? (
          <Texto>{textos.avisoPeriodoTardio}</Texto>
        ) : null}
        {pideCuit ? (
          <CampoDeDocumento
            dato="cuit-de-proveedor-nuevo"
            etiqueta={textos.cuit}
            tipo="CUIT"
            valor={gasto.cuit}
            alCambiar={(cuit) => {
              cambiar({ cuit });
            }}
          />
        ) : null}
        {gasto.renglones.map((r, i) => (
          <section
            key={r.id}
            className={estilos["tarjeta"]}
            aria-label={`${textos.comprobante}: ${deGastos.rubro} ${String(i + 1)}`}
          >
            <Selector
              dato="rubro-del-renglon-de-gasto"
              etiqueta={deGastos.rubro}
              nombreAccesible={`${deGastos.rubro} ${String(i + 1)}`}
              valor={r.rubroId}
              alCambiar={(rubroId) => {
                alCambiar(conRenglon(gasto, r.id, { rubroId }));
              }}
              textoDeElegir={textos.sinElegir}
              opciones={rubros.map((rubro) => ({ valor: rubro.id, etiqueta: rubro.nombre }))}
            />
            <CampoImporte
              dato="neto-del-renglon-de-gasto"
              etiqueta={textos.netoDeLaLinea}
              valor={r.neto}
              alCambiar={(neto) => {
                alCambiar(conRenglon(gasto, r.id, { neto }));
              }}
            />
            {discrimina ? (
              <Selector
                dato="alicuota-de-linea"
                etiqueta={textos.iva}
                nombreAccesible={`${textos.iva} ${String(i + 1)}`}
                valor={r.alicuota}
                alCambiar={(alicuota) => {
                  alCambiar(conRenglon(gasto, r.id, { alicuota }));
                }}
                opciones={ALICUOTAS_PARA_ELEGIR.map((a) => ({
                  valor: a,
                  etiqueta: textos.alicuotas[a] ?? a,
                }))}
              />
            ) : gasto.tipo === "" ? null : (
              <Texto>{textos.sinIvaDiscriminado}</Texto>
            )}
            {cuentas?.lineas[i] === undefined ? null : (
              <p className={estilos["suave"]}>
                {textos.netoDeLaLinea}: {formatearImporte(cuentas.lineas[i].netoDeLinea)}
              </p>
            )}
            {gasto.renglones.length > 1 ? (
              <Boton
                ancho="completo"
                variante="secundaria"
                deshabilitado={deshabilitado}
                alTocar={() => {
                  alCambiar({ ...gasto, renglones: gasto.renglones.filter((x) => x.id !== r.id) });
                }}
              >
                {`${textos.quitar} ${deGastos.rubro} ${String(i + 1)}`}
              </Boton>
            ) : null}
          </section>
        ))}
        <Boton
          ancho="completo"
          variante="secundaria"
          deshabilitado={deshabilitado}
          alTocar={() => {
            alCambiar({
              ...gasto,
              renglones: [
                ...gasto.renglones,
                renglonDeGastoNuevo(idSiguienteDeRenglon(gasto.renglones)),
              ],
            });
          }}
        >
          {deGastos.agregarRubro}
        </Boton>
        <CamposDePercepciones
          valor={gasto.percepciones}
          alCambiar={(percepciones) => {
            cambiar({ percepciones });
          }}
          textos={textos}
        />
        {cuentas === null ? null : (
          <p className={estilos["total"]}>
            <span>{textos.totalCalculado}</span>{" "}
            <span className={estilos["importe"]}>{formatearImporte(cuentas.totalCalculado)}</span>
          </p>
        )}
        <CampoImporte
          dato="total-segun-la-factura"
          etiqueta={textos.totalSegunLaFactura}
          valor={gasto.totalSegunFactura}
          alCambiar={(totalSegunFactura) => {
            cambiar({ totalSegunFactura });
          }}
        />
        {cuentas === null ? null : (
          <Texto>{cuentas.totalCoincide ? textos.totalCoincide : textos.totalNoCoincide}</Texto>
        )}
        {cuentas?.rechazo ? (
          <div ref={aviso}>
            <ErrorDelDetalle error={conElImporteEnPesos(cuentas.rechazo)} />
          </div>
        ) : (
          <CampoDelMotivoDeLaDiferencia
            motivo={gasto.motivo}
            huella={huellaDelGasto(gasto)}
            estado={cuentas?.diferenciaDelTotal.estado ?? null}
            pideElServidor={pideElMotivo}
            alCambiar={(motivo) => {
              cambiar({ motivo });
            }}
            etiqueta={textos.motivoDeLaDiferencia}
            textoDelRechazo={textos.motivoDeLaDiferenciaRequerido}
          />
        )}
      </fieldset>
      <fieldset className={estilos["remito"]} disabled={deshabilitado}>
        <legend>{deGastos.porcentaje}</legend>
        {sucursales.map((s) => (
          <CampoNumero
            key={s.id}
            dato="porcentaje-de-la-imputacion"
            etiqueta={s.nombre}
            valor={gasto.porcentajes[s.id] ?? ""}
            alCambiar={(porcentaje) => {
              repartir(s.id, porcentaje);
            }}
            regla={REGLA_DE_PORCENTAJE_DE_LA_PARTE}
          />
        ))}
        <CampoNumero
          dato="porcentaje-de-la-imputacion"
          etiqueta={deGastos.sinSucursal}
          valor={gasto.porcentajes[SIN_SUCURSAL] ?? ""}
          alCambiar={(porcentaje) => {
            repartir(SIN_SUCURSAL, porcentaje);
          }}
          regla={REGLA_DE_PORCENTAJE_DE_LA_PARTE}
        />
      </fieldset>
    </>
  );
}
