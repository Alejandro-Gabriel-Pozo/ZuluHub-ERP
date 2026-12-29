"use client";

import { useEffect, useMemo, useState } from "react";
import type { Respuesta } from "../../../../../../src/capacidades/experiencia/respuesta";
import {
  AvisoDeCambiosSinGuardar,
  hayCambios,
} from "../../../patrones/AvisoDeCambiosSinGuardar.cliente";
import { Aviso } from "../../../componentes/Aviso";
import { Boton } from "../../../componentes/Boton.cliente";
import { BuscadorEnLista } from "../../../componentes/BuscadorEnLista";
import { ErrorDelDetalle } from "../../../patrones/ErrorDelDetalle";
import { Texto } from "../../../primitivas/Texto";
import { BloqueDeFactura } from "../nueva/BloqueDeFactura.cliente";
import { irAPorDefecto } from "../nueva/apoyo-de-nueva-compra";
import {
  FACTURA_VACIA,
  loEscritoEnLaFactura,
  facturaParaCotizar,
  sinLinea,
  type FacturaCotizada,
  type FacturaEscrita,
} from "../nueva/modelo-de-factura";
import {
  idSiguiente,
  nombreDeUnidad,
  renglonNuevo,
  sinLosYaAgregados,
  type ProductosParaElegir,
  type ProveedorParaElegir,
  type RenglonCotizado,
  type RenglonEscrito,
} from "../nueva/modelo-de-nueva-compra";
import {
  anuncioDeBusqueda,
  anuncioDeResultados,
  type TextosDeNuevaCompra,
} from "../nueva/textos-de-nueva-compra";
import { useEnvioDeLaCompra } from "../nueva/useEnvioDeLaCompra.cliente";
import { useBusquedaEnLista } from "../nueva/useBusquedaEnLista";
import { useLecturaDemorada } from "../nueva/useLecturaDemorada";
import { esPedidoDelMotivo } from "../modelo-del-motivo-de-la-diferencia";
import { rutaDeLaFactura } from "../rutas-de-compras";
import { comoRegistro } from "./apoyo-de-facturas";
import { armarElPedidoDeFactura } from "./modelo-de-cargar-factura";
import { AvisoDeCbuFaltante, type AvisoDeCbu } from "../proveedor/AvisoDeCbuFaltante";
import { conConfirmado, conElImporteEnPesos, useConfirmaciones } from "../confirmaciones-de-carga";
import estilos from "../nueva/NuevaCompra.module.css";
import type { AccionesDePuntoDeVenta } from "../SelectorDePuntoDeVenta.cliente";

export type PropsDePantallaDeCargarFactura = Readonly<{
  /** 0281: avisa si el proveedor elegido no tiene CBU cargado. */
  avisoDeCbu?: AvisoDeCbu | null | undefined;
  /** Los textos del formulario de la factura (los mismos de «Nueva compra»: la factura es el mismo bloque). */
  textos: TextosDeNuevaCompra;
  /** El día de hoy en Argentina (`AAAA-MM-DD`, lo calcula el servidor): con él se precarga el período cuando la fecha de la factura es de un mes anterior. */
  hoy: string;
  /** Los puntos de venta del proveedor: se elige uno de su ficha o se da de alta otro. */
  puntosDeVenta: AccionesDePuntoDeVenta;
  /** El texto del botón («Cargar factura»). */
  textoDelBoton: string;
  buscarProductos: (texto: string) => Promise<Respuesta<ProductosParaElegir>>;
  buscarProveedores: (texto: string) => Promise<Respuesta<readonly ProveedorParaElegir[]>>;
  /** Las cuentas de la factura que hace el servidor con lo escrito. */
  cotizarFactura: (factura: unknown) => Promise<Respuesta<FacturaCotizada>>;
  /** `registrarFacturaAccion`: el pedido sale con la clave del intento y vuelve la factura hecha (o el rechazo ya traducido). */
  registrar: (
    pedido: unknown,
  ) => Promise<Respuesta<Readonly<{ comprobanteId: string; yaExistia: boolean }>>>;
  /** Adónde va al terminar. Por defecto, una navegación completa al detalle de la factura. */
  irA?: (ruta: string) => void;
  esperaEntreVerificacionesMs?: number | undefined;
  esperaDeLaLecturaMs?: number | undefined;
}>;

const SIN_COTIZADOS: ReadonlyMap<string, RenglonCotizado> = new Map();

/**
 * «Cargar factura» (Compras 4; maqueta `compra-conciliar.html`, estado `cargar`): la factura de la EMPRESA, sin sucursal: se elige el proveedor, se agregan los productos de la factura y por cada uno su cantidad
 * facturada, su precio neto y su IVA (el mismo bloque de la factura de «Nueva compra»), más las percepciones y el total según la factura. No toca stock: la conciliación con lo recibido es otro acto. Lo que se muestra
 * de importes lo calcula el SERVIDOR (`cotizarFactura`); la pantalla no suma nada. El envío es idempotente por intento (`useEnvioDeLaCompra`): el botón se apaga al primer toque y un reintento manda la misma clave con
 * el mismo pedido, así que no hay dos facturas. Al terminar abre el detalle de la factura.
 */
export function PantallaDeCargarFactura({
  textos,
  hoy,
  puntosDeVenta,
  textoDelBoton,
  buscarProductos,
  buscarProveedores,
  avisoDeCbu,
  cotizarFactura,
  registrar,
  irA = irAPorDefecto,
  esperaEntreVerificacionesMs,
  esperaDeLaLecturaMs,
}: PropsDePantallaDeCargarFactura) {
  const [proveedor, setProveedor] = useState<ProveedorParaElegir | null>(null);
  const [consultaDeProveedor, setConsultaDeProveedor] = useState("");
  const [consultaDeProducto, setConsultaDeProducto] = useState("");
  const [renglones, setRenglones] = useState<readonly RenglonEscrito[]>([]);
  const [factura, setFactura] = useState<FacturaEscrita>(FACTURA_VACIA);
  const { envio, comprar, inesperado } = useEnvioDeLaCompra({
    accion: comoRegistro(registrar, (f) => f.comprobanteId),
    diccionario: {},
    esperaEntreVerificacionesMs,
  });

  const proveedores = useLecturaDemorada(
    proveedor === null && consultaDeProveedor.trim() !== "" ? consultaDeProveedor : null,
    buscarProveedores,
    esperaDeLaLecturaMs,
  );
  const productos = useBusquedaEnLista(consultaDeProducto, buscarProductos, esperaDeLaLecturaMs);
  const cuentas = useLecturaDemorada(
    facturaParaCotizar(factura, renglones, SIN_COTIZADOS),
    cotizarFactura,
    esperaDeLaLecturaMs,
  );
  const pideCuit = proveedor !== null && !proveedor.tieneCuit;
  const pedido =
    proveedor === null
      ? null
      : armarElPedidoDeFactura(proveedor.id, factura, renglones, pideCuit, cuentas.dato);

  const { estado } = envio;
  const confirmar = useConfirmaciones(envio.estado);
  const pideElMotivo = estado.tipo === "rechazado" && esPedidoDelMotivo(estado.rechazo);
  const hecho = estado.tipo === "hecho";
  const incierto = estado.tipo === "incierto";
  const editable = !envio.enCurso && !incierto && !hecho;
  const comprobanteId = estado.tipo === "hecho" ? estado.valor.recepcionId : null;
  useEffect(() => {
    if (comprobanteId !== null) irA(rutaDeLaFactura(comprobanteId));
  }, [comprobanteId, irA]);

  /** Cualquier cambio de lo escrito descarta el resultado anterior (un rechazo): el próximo toque es otro intento. */
  const editado = () => {
    envio.reiniciar();
  };

  const opcionesDeProveedor = (proveedores.dato ?? []).map((p) => ({
    valor: p.id,
    etiqueta: p.nombre,
  }));
  const opcionesDeProducto = useMemo(
    () =>
      sinLosYaAgregados(productos.dato?.productos ?? [], renglones).map((p) => ({
        valor: p.productoId,
        etiqueta: p.nombre,
        detalle: nombreDeUnidad(p.unidadBase),
      })),
    [productos.dato, renglones],
  );

  const tocar = () => {
    if (!editable || pedido === null) return;
    confirmar(proveedor?.id ?? "", (c) => comprar(conConfirmado(pedido, "factura", c)));
  };

  const sinGuardar =
    !hecho &&
    hayCambios<Record<string, unknown>>(
      { proveedor: proveedor?.id ?? "", renglones, factura: loEscritoEnLaFactura(factura) },
      { proveedor: "", renglones: [], factura: loEscritoEnLaFactura(FACTURA_VACIA) },
    );

  return (
    <div className={estilos["pantalla"]}>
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
      </div>

      <BuscadorEnLista
        dato="producto-de-compra"
        etiqueta={textos.agregarProducto}
        consulta={consultaDeProducto}
        alCambiarLaConsulta={setConsultaDeProducto}
        valor=""
        alElegir={(productoId) => {
          const elegido = productos.dato?.productos.find((p) => p.productoId === productoId);
          if (elegido === undefined) return;
          setRenglones([...renglones, renglonNuevo(idSiguiente(renglones), elegido)]);
          setConsultaDeProducto("");
          editado();
        }}
        opciones={opcionesDeProducto}
        anuncio={anuncioDeBusqueda(
          productos,
          consultaDeProducto,
          opcionesDeProducto.length,
          textos,
        )}
        alAbrirSinTexto={productos.alAbrirSinTexto}
        deshabilitado={!editable}
      />

      <BloqueDeFactura
        puntosDeVenta={puntosDeVenta}
        proveedorId={proveedor?.id ?? null}
        factura={factura}
        alCambiar={(nueva) => {
          setFactura(nueva);
          if (nueva.motivo === factura.motivo) editado();
        }}
        renglones={renglones}
        cotizados={SIN_COTIZADOS}
        cuentas={cuentas.dato}
        pideElMotivo={pideElMotivo}
        pideCuit={pideCuit}
        textos={textos}
        hoy={hoy}
        deshabilitado={!editable}
      />
      {renglones.map((r) => (
        <Boton
          key={r.id}
          ancho="completo"
          variante="secundaria"
          deshabilitado={!editable}
          alTocar={() => {
            setRenglones(renglones.filter((x) => x.id !== r.id));
            setFactura(sinLinea(factura, r.id));
            editado();
          }}
        >
          {`${textos.quitar} ${r.nombre}`}
        </Boton>
      ))}

      {estado.tipo === "rechazado" ? (
        <ErrorDelDetalle error={conElImporteEnPesos(estado.rechazo)} />
      ) : null}
      {estado.tipo !== "rechazado" && (cuentas.error ?? productos.error) !== null ? (
        <ErrorDelDetalle error={(cuentas.error ?? productos.error)!} />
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
        alTocar={tocar}
        enviando={envio.enCurso || hecho}
        textoEnviando={textos.enviando}
        deshabilitado={!envio.enCurso && !hecho && (pedido === null || envio.bloqueado)}
        motivo={incierto ? undefined : envio.motivoQueNoPuede}
      >
        {textoDelBoton}
      </Boton>
    </div>
  );
}
