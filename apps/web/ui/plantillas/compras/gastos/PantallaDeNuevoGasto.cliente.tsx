"use client";

import { useEffect, useRef, useState } from "react";
import type { Respuesta } from "../../../../../../src/capacidades/experiencia/respuesta";
import { Aviso } from "../../../componentes/Aviso";
import {
  AvisoDeCambiosSinGuardar,
  hayCambios,
} from "../../../patrones/AvisoDeCambiosSinGuardar.cliente";
import { Boton } from "../../../componentes/Boton.cliente";
import { BuscadorEnLista } from "../../../componentes/BuscadorEnLista";
import { ErrorDelDetalle } from "../../../patrones/ErrorDelDetalle";
import { Texto } from "../../../primitivas/Texto";
import { HojaDeNuevoProveedor, type AgregarProveedor } from "../nueva/HojaDeNuevoProveedor.cliente";
import { irAPorDefecto } from "../nueva/apoyo-de-nueva-compra";
import type { FacturaCotizada } from "../nueva/modelo-de-factura";
import type { ProveedorParaElegir } from "../nueva/modelo-de-nueva-compra";
import { anuncioDeResultados, type TextosDeNuevaCompra } from "../nueva/textos-de-nueva-compra";
import { useEnvioDeLaCompra } from "../nueva/useEnvioDeLaCompra.cliente";
import { useLecturaDemorada } from "../nueva/useLecturaDemorada";
import { esPedidoDelMotivo } from "../modelo-del-motivo-de-la-diferencia";
import { rutaDelGasto } from "../rutas-de-compras";
import {
  BloqueDeGasto,
  type RubroParaElegir,
  type SucursalParaElegir,
} from "./BloqueDeGasto.cliente";
import {
  GASTO_VACIO,
  armarElPedidoDelGasto,
  gastoParaCotizar,
  type GastoEscrito,
} from "./modelo-de-nuevo-gasto";
import type { TextosDeGastos } from "./textos-de-gastos";
import { AvisoDeCbuFaltante, type AvisoDeCbu } from "../proveedor/AvisoDeCbuFaltante";
import { conConfirmado, conElImporteEnPesos, useConfirmaciones } from "../confirmaciones-de-carga";
import estilos from "../nueva/NuevaCompra.module.css";
import type { AccionesDePuntoDeVenta } from "../SelectorDePuntoDeVenta.cliente";

export type PropsDePantallaDeNuevoGasto = Readonly<{
  /** 0281: avisa si el proveedor elegido no tiene CBU cargado. */
  avisoDeCbu?: AvisoDeCbu | null | undefined;
  /** Los textos de la factura (los mismos de «Nueva compra»: el comprobante es el mismo bloque). */
  textos: TextosDeNuevaCompra;
  deGastos: TextosDeGastos;
  /** El día de hoy en Argentina (`AAAA-MM-DD`, lo calcula el servidor): con él se precarga el período cuando la fecha de la factura es de un mes anterior. */
  hoy: string;
  /** Los puntos de venta del proveedor: se elige uno de su ficha o se da de alta otro. */
  puntosDeVenta: AccionesDePuntoDeVenta;
  /** Los rubros ACTIVOS de la empresa (`gastos.registrar`) y las sucursales que se pueden elegir para repartir. */
  rubros: readonly RubroParaElegir[];
  sucursales: readonly SucursalParaElegir[];
  buscarProveedores: (texto: string) => Promise<Respuesta<readonly ProveedorParaElegir[]>>;
  /** El mismo alta rápida de proveedor de «Nueva compra»; solo se ofrece si la persona puede (`partes.crear`). */
  agregarProveedor: AgregarProveedor;
  puedeAgregarProveedor: boolean;
  /** Las cuentas del gasto que hace el servidor con lo escrito. */
  cotizarGasto: (gasto: unknown) => Promise<Respuesta<FacturaCotizada>>;
  /** `registrarGastoAccion`: el pedido sale con la clave del intento y vuelve el gasto hecho (o el rechazo ya traducido). */
  registrar: (
    pedido: unknown,
  ) => Promise<
    Respuesta<Readonly<{ comprobanteId: string; yaExistia: boolean; repetidoDe: string | null }>>
  >;
  /** Adónde va al terminar. Por defecto, una navegación completa a la ficha del gasto. */
  irA?: (ruta: string) => void;
  esperaEntreVerificacionesMs?: number | undefined;
  esperaDeLaLecturaMs?: number | undefined;
}>;

/**
 * «Nuevo gasto» (Compras GS-2): la factura de un servicio o consumo, sin artículo ni stock. Se elige el proveedor (o se agrega en el momento), se carga el comprobante, un renglón por rubro con su neto y su IVA, las
 * percepciones y el total según la factura, y se reparte entre las sucursales con un porcentaje por cada una. Lo que se muestra de importes lo calcula el SERVIDOR (`cotizarGasto`); la pantalla no suma nada, ni los
 * porcentajes: que sumen 100 y todo lo demás lo decide el servidor al guardar y, si no, dice por qué. El envío es idempotente por intento (`useEnvioDeLaCompra`): el botón se apaga al primer toque y un reintento
 * manda la misma clave con el mismo pedido, así que no hay dos gastos. Al terminar abre la ficha del gasto (con el aviso si ya había uno parecido).
 */
export function PantallaDeNuevoGasto({
  textos,
  deGastos,
  hoy,
  puntosDeVenta,
  rubros,
  sucursales,
  buscarProveedores,
  avisoDeCbu,
  agregarProveedor,
  puedeAgregarProveedor,
  cotizarGasto,
  registrar,
  irA = irAPorDefecto,
  esperaEntreVerificacionesMs,
  esperaDeLaLecturaMs,
}: PropsDePantallaDeNuevoGasto) {
  const [proveedor, setProveedor] = useState<ProveedorParaElegir | null>(null);
  const [consultaDeProveedor, setConsultaDeProveedor] = useState("");
  const [hojaAbierta, setHojaAbierta] = useState(false);
  const [gasto, setGasto] = useState<GastoEscrito>(GASTO_VACIO);
  const [repetidoDe, setRepetidoDe] = useState<string | null>(null);
  const { envio, comprar, inesperado } = useEnvioDeLaCompra({
    accion: async (entrada) => {
      const r = await registrar(entrada);
      if (!r.ok) return r;
      setRepetidoDe(r.dato.repetidoDe);
      return { ok: true, dato: { recepcionId: r.dato.comprobanteId, yaExistia: r.dato.yaExistia } };
    },
    diccionario: {},
    esperaEntreVerificacionesMs,
  });

  const proveedores = useLecturaDemorada(
    proveedor === null && consultaDeProveedor.trim() !== "" ? consultaDeProveedor : null,
    buscarProveedores,
    esperaDeLaLecturaMs,
  );
  const cuentas = useLecturaDemorada(gastoParaCotizar(gasto), cotizarGasto, esperaDeLaLecturaMs);
  const pideCuit = proveedor !== null && !proveedor.tieneCuit;
  const pedido =
    proveedor === null ? null : armarElPedidoDelGasto(proveedor.id, gasto, pideCuit, cuentas.dato);

  const { estado } = envio;
  const confirmar = useConfirmaciones(envio.estado);
  const pideElMotivo = estado.tipo === "rechazado" && esPedidoDelMotivo(estado.rechazo);
  const hecho = estado.tipo === "hecho";
  const incierto = estado.tipo === "incierto";
  const editable = !envio.enCurso && !incierto && !hecho;
  const comprobanteId = estado.tipo === "hecho" ? estado.valor.recepcionId : null;
  useEffect(() => {
    if (comprobanteId === null) return;
    irA(
      repetidoDe === null
        ? rutaDelGasto(comprobanteId)
        : `${rutaDelGasto(comprobanteId)}?repetido=${encodeURIComponent(repetidoDe)}`,
    );
  }, [comprobanteId, repetidoDe, irA]);

  /** Cualquier cambio de lo escrito descarta el resultado anterior (un rechazo): el próximo toque es otro intento. */
  const editado = () => {
    envio.reiniciar();
  };

  // Un solo rechazo a la vez (el del envío o, si no, el de la cuenta) y en un solo lugar: junto a los rubros, junto a las sucursales o abajo.
  const error = estado.tipo === "rechazado" ? conElImporteEnPesos(estado.rechazo) : cuentas.error;
  const errorDeRubros = error?.campo === "rubros" ? error : null;
  const errorDeSucursales =
    errorDeRubros === null && error?.codigo === "COMPRAS_GASTO_IMPUTACION_INVALIDA" ? error : null;

  // Al rechazar «Guardar», el aviso de los porcentajes puede quedar arriba de lo que se ve en el celular: se llevan la vista y el foco hasta él. No al cotizar mientras se escribe.
  const pantalla = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (estado.tipo !== "rechazado") return;
    const aviso = pantalla.current?.querySelector<HTMLElement>("[data-aviso-del-reparto]");
    aviso?.scrollIntoView({ block: "center" });
    // El foco también va al aviso: se quedaba en «Guardar», que ya no está a la vista.
    aviso?.focus({ preventScroll: true });
  }, [estado]);

  const opcionesDeProveedor = (proveedores.dato ?? []).map((p) => ({
    valor: p.id,
    etiqueta: p.nombre,
  }));

  const tocar = () => {
    if (!editable || pedido === null) return;
    confirmar(pedido.proveedorId, (c) => comprar(conConfirmado(pedido, "gasto", c)));
  };

  // Lo escrito contra la pantalla recién abierta; ni que el período se haya tocado a mano ni las marcas internas del motivo son datos (solo su texto). Guardado, se apaga antes de salir a la ficha.
  const sinGuardar =
    !hecho &&
    hayCambios<Record<string, unknown>>(
      {
        proveedor: proveedor?.id ?? "",
        gasto: { ...gasto, periodoTocado: false, motivo: gasto.motivo.texto },
      },
      { proveedor: "", gasto: { ...GASTO_VACIO, motivo: "" } },
    );

  return (
    <div className={estilos["pantalla"]} ref={pantalla}>
      <AvisoDeCambiosSinGuardar hayCambios={sinGuardar} />
      <div className={estilos["proveedor"]}>
        <BuscadorEnLista
          dato="proveedor-de-compra"
          etiqueta={textos.proveedor}
          consulta={consultaDeProveedor}
          alCambiarLaConsulta={(consulta) => {
            setConsultaDeProveedor(consulta);
            editado();
          }}
          valor={proveedor?.id ?? ""}
          alElegir={(id) => {
            const elegido = (proveedores.dato ?? []).find((p) => p.id === id) ?? null;
            setProveedor(elegido);
            if (elegido !== null) setConsultaDeProveedor(elegido.nombre);
            editado();
          }}
          opciones={opcionesDeProveedor}
          anuncio={anuncioDeResultados(opcionesDeProveedor.length, textos.sinResultados)}
          deshabilitado={!editable}
        />
        <AvisoDeCbuFaltante proveedorId={proveedor?.id} aviso={avisoDeCbu} />
        {puedeAgregarProveedor ? (
          <Boton
            ancho="completo"
            variante="secundaria"
            deshabilitado={!editable}
            alTocar={() => {
              setHojaAbierta(true);
            }}
          >
            {textos.agregarProveedor}
          </Boton>
        ) : null}
      </div>

      <BloqueDeGasto
        puntosDeVenta={puntosDeVenta}
        proveedorId={proveedor?.id ?? null}
        gasto={gasto}
        alCambiar={(nuevo) => {
          setGasto(nuevo);
          if (nuevo.motivo === gasto.motivo) editado();
        }}
        rubros={rubros}
        sucursales={sucursales}
        cuentas={cuentas.dato}
        pideElMotivo={pideElMotivo}
        pideCuit={pideCuit}
        textos={textos}
        deGastos={deGastos}
        hoy={hoy}
        deshabilitado={!editable}
        errorDeRubros={errorDeRubros}
        errorDeSucursales={errorDeSucursales}
      />

      {error === null || errorDeRubros !== null || errorDeSucursales !== null ? null : (
        <ErrorDelDetalle error={error} />
      )}
      {incierto ? (
        <Aviso
          tono="aviso"
          accion={
            envio.enCurso ? undefined : (
              <Boton ancho="completo" variante="secundaria" alTocar={envio.enviar}>
                {deGastos.reintentar}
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
        alTocar={tocar}
        enviando={envio.enCurso || hecho}
        textoEnviando={deGastos.enviando}
        deshabilitado={!envio.enCurso && !hecho && (pedido === null || envio.bloqueado)}
        motivo={incierto ? undefined : envio.motivoQueNoPuede}
      >
        {deGastos.guardar}
      </Boton>

      <HojaDeNuevoProveedor
        abierta={hojaAbierta}
        alCerrar={() => {
          setHojaAbierta(false);
        }}
        alAgregar={(agregado) => {
          setProveedor(agregado);
          setConsultaDeProveedor(agregado.nombre);
          setHojaAbierta(false);
          editado();
        }}
        accion={agregarProveedor}
        textos={textos}
      />
    </div>
  );
}
