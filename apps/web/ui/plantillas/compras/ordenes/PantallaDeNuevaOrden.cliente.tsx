"use client";

import { useEffect, useMemo, useState } from "react";
import { REGLA_DE_CANTIDAD } from "../../../../../../src/capacidades/experiencia/reglas-de-cantidad";
import type { Respuesta } from "../../../../../../src/capacidades/experiencia/respuesta";
import {
  AvisoDeCambiosSinGuardar,
  hayCambios,
} from "../../../patrones/AvisoDeCambiosSinGuardar.cliente";
import { Boton } from "../../../componentes/Boton.cliente";
import { BuscadorEnLista } from "../../../componentes/BuscadorEnLista";
import { Campo } from "../../../componentes/Campo";
import { CampoImporte } from "../../../componentes/CampoImporte";
import { CampoNumero } from "../../../componentes/CampoNumero";
import { Selector } from "../../../componentes/Selector";
import { ErrorDelDetalle } from "../../../patrones/ErrorDelDetalle";
import { irAPorDefecto } from "../nueva/apoyo-de-nueva-compra";
import { AvisoDeEnvioIncierto } from "../nueva/AvisoDeEnvioIncierto.cliente";
import {
  nombreDeUnidad,
  type ProductosParaElegir,
  type ProveedorParaElegir,
} from "../nueva/modelo-de-nueva-compra";
import { anuncioDeBusqueda, anuncioDeResultados } from "../nueva/textos-de-nueva-compra";
import { useEnvioDeLaCompra, type RegistrarLaCompra } from "../nueva/useEnvioDeLaCompra.cliente";
import { useBusquedaEnLista } from "../nueva/useBusquedaEnLista";
import { useLecturaDemorada } from "../nueva/useLecturaDemorada";
import { rutaDeLaOrden } from "../rutas-de-compras";
import {
  armarElPedidoDeLaOrden,
  conLinea,
  idSiguienteDeLinea,
  lineaNueva,
  ordenCompleta,
  sinLosYaPedidos,
  type LineaEscrita,
} from "./modelo-de-nueva-orden";
import type { TextosDeOrdenes } from "./textos-de-ordenes";
import estilos from "../nueva/NuevaCompra.module.css";

export type PropsDePantallaDeNuevaOrden = Readonly<{
  textos: TextosDeOrdenes;
  /** Las acciones del servidor (la página pasa las de `acciones-de-comprar.ts`): buscar es una lectura. */
  buscarProductos: (texto: string) => Promise<Respuesta<ProductosParaElegir>>;
  buscarProveedores: (texto: string) => Promise<Respuesta<readonly ProveedorParaElegir[]>>;
  /** `crearOrdenAccion`: guarda el borrador. Recibe el pedido con la clave del intento. */
  crear: (pedido: unknown) => Promise<Respuesta<Readonly<{ ordenId: string; yaExistia: boolean }>>>;
  /** Las sucursales ABIERTAS entre las que se elige el destino (opcional) y la de este dispositivo, que viene elegida. */
  sucursales: readonly Readonly<{ id: string; nombre: string }>[];
  sucursalInicial: string;
  /** Adónde va al terminar. Por defecto, una navegación completa al detalle de la orden. */
  irA?: (ruta: string) => void;
  esperaEntreVerificacionesMs?: number | undefined;
  esperaDeLaLecturaMs?: number | undefined;
}>;

/**
 * «Nueva orden» (N4; maqueta `orden.html`, estado `nueva`): se elige el proveedor, la sucursal de destino y la entrega prevista (opcionales), se agregan los productos (cada uno con su cantidad y, si se quiere,
 * su precio) y se guarda como BORRADOR; recién al «Pedir» (en el detalle) recibe su número. La cantidad va en la unidad base del producto y el precio en blanco es «Sin precio». El envío es idempotente por intento: el
 * botón se bloquea al primer toque y un reintento (doble toque, red cortada) manda la misma clave con el mismo pedido (`useEnvioDeLaCompra`), así que no hay dos borradores. Sin conexión no se envía (la franja de la
 * aplicación avisa) y lo escrito se conserva. Al terminar abre el detalle de la orden. El servidor decide el permiso, el nivel y que todo sirva: la pantalla no replica ninguna regla.
 */
export function PantallaDeNuevaOrden({
  textos,
  buscarProductos,
  buscarProveedores,
  crear,
  sucursales,
  sucursalInicial,
  irA = irAPorDefecto,
  esperaEntreVerificacionesMs,
  esperaDeLaLecturaMs,
}: PropsDePantallaDeNuevaOrden) {
  const [proveedor, setProveedor] = useState<ProveedorParaElegir | null>(null);
  const [consultaDeProveedor, setConsultaDeProveedor] = useState("");
  const [consultaDeProducto, setConsultaDeProducto] = useState("");
  const [lineas, setLineas] = useState<readonly LineaEscrita[]>([]);
  const [sucursalId, setSucursalId] = useState(sucursalInicial);
  const [entrega, setEntrega] = useState("");
  // El envío comparte el mecanismo de «Nueva compra»: la respuesta de crear se adapta a la forma que espera (`recepcionId` = id de lo creado).
  const registrar: RegistrarLaCompra = async (pedido) => {
    const r = await crear(pedido);
    return r.ok
      ? { ok: true, dato: { recepcionId: r.dato.ordenId, yaExistia: r.dato.yaExistia } }
      : r;
  };
  const { envio, comprar, inesperado } = useEnvioDeLaCompra({
    accion: registrar,
    diccionario: {},
    esperaEntreVerificacionesMs,
  });

  const proveedores = useLecturaDemorada(
    proveedor === null && consultaDeProveedor.trim() !== "" ? consultaDeProveedor : null,
    buscarProveedores,
    esperaDeLaLecturaMs,
  );
  const productos = useBusquedaEnLista(consultaDeProducto, buscarProductos, esperaDeLaLecturaMs);

  const { estado } = envio;
  const hecho = estado.tipo === "hecho";
  const incierto = estado.tipo === "incierto";
  // Mientras se envía, hay un resultado incierto o ya se hizo, nada se edita: lo que se ve es lo que salió.
  const editable = !envio.enCurso && !incierto && !hecho;

  const ordenId = estado.tipo === "hecho" ? estado.valor.recepcionId : null;
  useEffect(() => {
    if (ordenId !== null) irA(rutaDeLaOrden(ordenId));
  }, [ordenId, irA]);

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
      sinLosYaPedidos(productos.dato?.productos ?? [], lineas).map((p) => ({
        valor: p.productoId,
        etiqueta: p.nombre,
        detalle: nombreDeUnidad(p.unidadBase),
      })),
    [productos.dato, lineas],
  );

  const listo = ordenCompleta(proveedor?.id ?? null, lineas);

  const tocarGuardar = () => {
    if (!editable || !listo || proveedor === null) return;
    comprar(armarElPedidoDeLaOrden(proveedor.id, sucursalId, entrega, lineas));
  };

  const agregarElProducto = (productoId: string) => {
    const elegido = productos.dato?.productos.find((p) => p.productoId === productoId);
    if (elegido === undefined) return;
    setLineas([...lineas, lineaNueva(idSiguienteDeLinea(lineas), elegido)]);
    setConsultaDeProducto("");
    editado();
  };

  // Lo escrito contra lo que había al abrir (la sucursal de este dispositivo viene elegida). Guardada, se apaga antes de salir al detalle.
  const sinGuardar =
    !hecho &&
    hayCambios<Record<string, unknown>>(
      { proveedor: proveedor?.id ?? "", sucursalId, entrega, lineas },
      { proveedor: "", sucursalId: sucursalInicial, entrega: "", lineas: [] },
    );

  return (
    <div className={estilos["pantalla"]}>
      <AvisoDeCambiosSinGuardar hayCambios={sinGuardar} />
      <div className={estilos["proveedor"]}>
        <BuscadorEnLista
          dato="proveedor-de-la-orden"
          etiqueta={textos.proveedor}
          consulta={consultaDeProveedor}
          alCambiarLaConsulta={(consulta) => {
            setConsultaDeProveedor(consulta);
            setProveedor(null);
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
      </div>

      <Selector
        dato="sucursal-de-destino-de-la-orden"
        etiqueta={textos.sucursalDeDestino}
        valor={sucursalId}
        alCambiar={(id) => {
          setSucursalId(id);
          editado();
        }}
        opciones={sucursales.map((s) => ({ valor: s.id, etiqueta: s.nombre }))}
        textoDeElegir={textos.sinElegir}
        deshabilitado={!editable}
      />
      <Campo
        dato="entrega-prevista-de-la-orden"
        etiqueta={textos.entregaPrevista}
        tipo="date"
        valor={entrega}
        alCambiar={(fecha) => {
          setEntrega(fecha);
          editado();
        }}
        deshabilitado={!editable}
      />

      {lineas.map((linea) => (
        <section key={linea.id} className={estilos["tarjeta"]} aria-label={linea.nombre}>
          <h3 className={estilos["producto"]}>{linea.nombre}</h3>
          <CampoNumero
            dato="cantidad-pedida-de-la-orden"
            etiqueta={`${textos.cantidad} (${nombreDeUnidad(linea.unidadBase)})`}
            valor={linea.cantidad}
            alCambiar={(cantidad) => {
              setLineas(conLinea(lineas, linea.id, { cantidad }));
              editado();
            }}
            regla={REGLA_DE_CANTIDAD}
            deshabilitado={!editable}
          />
          <CampoImporte
            dato="precio-pedido-de-la-orden"
            etiqueta={textos.precio}
            valor={linea.precio}
            alCambiar={(precio) => {
              setLineas(conLinea(lineas, linea.id, { precio }));
              editado();
            }}
            deshabilitado={!editable}
          />
          <Boton
            variante="secundaria"
            ancho="completo"
            deshabilitado={!editable}
            alTocar={() => {
              setLineas(lineas.filter((l) => l.id !== linea.id));
              editado();
            }}
          >
            {textos.quitar}
          </Boton>
        </section>
      ))}

      <BuscadorEnLista
        dato="producto-de-la-orden"
        etiqueta={textos.agregarProducto}
        consulta={consultaDeProducto}
        alCambiarLaConsulta={setConsultaDeProducto}
        valor=""
        alElegir={agregarElProducto}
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

      {estado.tipo === "rechazado" ? <ErrorDelDetalle error={estado.rechazo} /> : null}
      {productos.error === null ? null : <ErrorDelDetalle error={productos.error} />}
      {incierto ? (
        <AvisoDeEnvioIncierto
          motivo={envio.motivoQueNoPuede}
          referencia={inesperado?.referencia}
          enCurso={envio.enCurso}
          alReintentar={envio.enviar}
          textoDeReintentar={textos.reintentar}
        />
      ) : null}

      <Boton
        ancho="completo"
        alTocar={tocarGuardar}
        enviando={envio.enCurso || hecho}
        textoEnviando={textos.enviando}
        deshabilitado={!envio.enCurso && !hecho && (!listo || envio.bloqueado)}
        motivo={incierto ? undefined : envio.motivoQueNoPuede}
      >
        {textos.guardar}
      </Boton>
    </div>
  );
}
