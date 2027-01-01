"use client";

import {
  useHayCargaALaHabitacion,
  useOlvidarLaHabitacionElegida,
} from "../cobrar/useVentaSinCobro.cliente";
import { useEffect, useMemo, useState } from "react";
import { type Respuesta } from "../../../../../src/capacidades/experiencia/respuesta";
import { FORMA_DEL_IMPORTE } from "../../../../../src/primitivas/dinero/forma-del-importe";
import { Boton } from "../../componentes/Boton.cliente";
import { Campo } from "../../componentes/Campo";
import { ErrorDeRespuesta } from "../../patrones/ErrorDeRespuesta";
import { Superposicion } from "../../patrones/Superposicion";
import { formatearImporte } from "../../patrones/formato-fiscal";
import { PantallaDeCobroConCaja } from "../cobrar/PantallaDeCobroConCaja.cliente";
import type { CobroDeLaVentaRapida } from "../cobrar/props-de-la-pantalla-de-cobro";
import { CuentaDeLaVenta } from "./CuentaDeLaVenta.cliente";
import { useAperturaDelCobro } from "./useAperturaDelCobro.cliente";
import { useHojaDelProducto } from "./useHojaDelProducto.cliente";
import { PromocionesDelMostrador } from "./PromocionesDelMostrador.cliente";
import { DialogoDeVentaACero } from "./DialogoDeVentaACero.cliente";
import { FranjaDeCaja } from "./FranjaDeCaja.cliente";
import { RenglonesDeLaSeccion } from "./RenglonesDeLaSeccion.cliente";
import { SeccionesDeLaVenta } from "./SeccionesDeLaVenta.cliente";
import { HojaDeProducto, type LineaElegida } from "./HojaDeProducto.cliente";
import estilos from "./VentaRapida.module.css";
import { useCajaAlDia } from "./useCajaAlDia";
import { useCotizacionDeLaCuenta } from "./useCotizacionDeLaCuenta.cliente";
import { useVentaACero } from "./useVentaACero.cliente";
import type { PromocionElegida, PromocionParaLaVenta } from "./modelo-de-venta-de-promocion";
import type { TextosDeVentaDePromocion } from "./textos-de-venta-de-promocion";
import {
  cantidadParaLeer,
  esProductoSimple,
  formaDeCantidad,
  precioDeLaTarjeta,
  sePuedeAgregar,
  textoSinResultados,
  tieneOpciones,
  type ProductoDeLaVenta,
  type SeccionDeLaVenta,
  type TextosDeLaVenta,
} from "./modelo-de-venta-rapida";
import { precioDelMiembro, productosVisibles } from "./modelo-de-familias-en-el-pos";
import {
  agregarALaCuenta,
  agregarPromocionALaCuenta,
  cambiarCantidad,
  cantidadDelProductoEnLaCuenta,
  confirmacionDeCero,
  moverCantidad,
  quitarDeLaCuenta,
  type CotizacionDeLaVenta,
  type LineaDeLaVenta,
} from "./modelo-de-la-cuenta";

export type PropsDePantallaDeVentaRapida = Readonly<{
  secciones: readonly SeccionDeLaVenta[];
  productos: readonly ProductoDeLaVenta[];
  textos: TextosDeLaVenta;
  /** Las promociones que hoy se pueden vender (E8-T10, PR-E2b): la sección «Promociones» y su hoja; sin ellas no se ofrece nada. */
  promociones?:
    | Readonly<{ lista: readonly PromocionParaLaVenta[]; textos: TextosDeVentaDePromocion }>
    | undefined;
  /** La cotización del servidor: la acción de servidor que llama a `cotizarElCarritoDeLaSucursal`. Es una lectura (repetirla no cambia nada). */
  cotizar: (pedido: unknown) => Promise<Respuesta<CotizacionDeLaVenta>>;
  /**
   * Cobrar la cuenta (pantalla «Cobrar», `../cobrar/`). Sin esto la pantalla solo arma la cuenta: lo que no se declara no se ofrece. La página lo resuelve en el servidor (qué caja, qué opciones o por qué
   * no se puede cobrar); las acciones son las de servidor de cobrar y anular.
   */
  cobro?: CobroDeLaVentaRapida | undefined;
}>;

const DURACION_DEL_AVISO_MS = 2500;
/** El total de una cuenta sin líneas: el cero de «no hay nada que cotizar» (no es un cálculo; con líneas el total es siempre el que da el servidor). */
const TOTAL_SIN_LINEAS = "0.00";

/**
 * La VENTA RÁPIDA del mostrador (maqueta `venta-rapida-v4.html`): los productos de la sucursal por sección, un buscador por nombre, la hoja del producto y la cuenta, con el total siempre a la
 * vista. La cuenta vive en este navegador hasta cobrar (cobrar es otra pantalla): nada se escribe ni se audita acá. **Ningún importe se calcula en el cliente**: cada cambio de la cuenta se
 * manda al servidor (`cotizar`) y el total y el importe de cada línea son los que vuelve a dar; mientras no llegue la cotización de la cuenta ACTUAL no se muestra ninguno (una respuesta vieja
 * se descarta). Sin textos propios: todos llegan resueltos.
 */
export function PantallaDeVentaRapida({
  secciones,
  productos,
  textos,
  promociones,
  cotizar,
  cobro,
}: PropsDePantallaDeVentaRapida) {
  const [busqueda, setBusqueda] = useState("");
  const [seccionId, setSeccionId] = useState<string | null>(null);
  const [cuentaAbierta, setCuentaAbierta] = useState(false);
  const olvidarLaHabitacion = useOlvidarLaHabitacionElegida();
  const hayHabitaciones = useHayCargaALaHabitacion();
  const [cobrando, setCobrando] = useState(false);
  const [cuenta, setCuenta] = useState<readonly LineaDeLaVenta[]>([]);
  const [aviso, setAviso] = useState("");
  const { abierto, abrirHoja, cerrarHoja } = useHojaDelProducto();
  const { esperaAlAbrirElCobro, envolturaDeCobrar, abrirElCobro } = useAperturaDelCobro(
    cobrando,
    () => {
      setCobrando(true);
    },
  );

  const porId = useMemo(() => new Map(productos.map((p) => [p.id, p])), [productos]);
  const visibles = productosVisibles(productos, secciones, busqueda, seccionId);

  const { estado, descartar: descartarLaCotizacion } = useCotizacionDeLaCuenta(cuenta, cotizar);
  const cero = useVentaACero(cuenta);

  useEffect(() => {
    if (aviso === "") return;
    const pasado = setTimeout(() => {
      setAviso("");
    }, DURACION_DEL_AVISO_MS);
    return () => {
      clearTimeout(pasado);
    };
  }, [aviso]);

  /** Suma la línea a la cuenta local (misma configuración = misma clave = la misma línea, que suma cantidad). Nada viaja al servidor hasta cobrar: no hay reintento que pueda duplicarla. */
  const sumar = (linea: LineaElegida) => {
    setCuenta((previa) => agregarALaCuenta(previa, linea));
    setAviso(`${textos.agregado} · ${porId.get(linea.productoId)?.nombre ?? ""}`);
  };
  /** Suma una promoción como línea nueva (siempre una más, con su propia clave: nunca se junta con otra igual). Lo elegido, nunca un precio. */
  const sumarPromocion = (elegida: PromocionElegida, promocion: PromocionParaLaVenta) => {
    setCuenta((previa) => agregarPromocionALaCuenta(previa, elegida, crypto.randomUUID()));
    setAviso(`${textos.agregado} · ${promocion.nombre}`);
  };
  const agregar = (linea: LineaElegida) => {
    sumar(linea);
    cerrarHoja();
  };
  /** El toque sobre una tarjeta (DEC-VEN-111): un producto simple se suma, de a uno (dos toques suman dos, a propósito); el resto abre la hoja. */
  const tocarProducto = (producto: ProductoDeLaVenta) => {
    const forma = formaDeCantidad(producto);
    if (esProductoSimple(producto) && forma !== null) {
      sumar({ productoId: producto.id, varianteId: null, opcionIds: [], cantidad: forma.paso });
      return;
    }
    abrirHoja(producto);
  };

  const cotizacion = estado.tipo === "LISTA" ? estado.cotizacion : null;
  const promocionesPorId = useMemo(
    () => new Map((promociones?.lista ?? []).map((p) => [p.id, p])),
    [promociones],
  );
  const nombreDeLaLinea = (linea: LineaDeLaVenta) =>
    (linea.promocion === undefined ? porId : promocionesPorId).get(linea.productoId)?.nombre ?? "";
  const formaAbierta = abierto === null ? null : formaDeCantidad(abierto);

  const cobrarAhora = () => {
    if (cotizacion === null) return;
    const pide = confirmacionDeCero(cuenta, nombreDeLaLinea, cotizacion);
    if (pide.tipo === "NINGUNA" || (pide.tipo === "LINEA" && cero.confirmoCero)) abrirElCobro();
    else cero.abrir(pide);
  };
  const cajaAlDia = useCajaAlDia(cobro?.preparado, cobro?.releer, cobrarAhora);

  const preparado = cajaAlDia.preparado;
  // Sin caja abierta no entra plata, pero cargar a la habitación no la mueve: se puede igual, como desde la mesa (dueño, 01/01/2027, DEC-RES-203).
  const soloACargar =
    hayHabitaciones &&
    (preparado?.estado === "ABRIR_LA_CAJA" || preparado?.estado === "SIN_CAJA_CREADA");

  // El cobro es una vista de la pantalla (maqueta `vCobro`, DDD:294): mientras está abierto no se dibuja la venta; al volver, la cuenta sigue como estaba.
  if (cobro !== undefined && (cobrando || cero.venta !== null) && cotizacion !== null) {
    return (
      <div className={estilos["pantalla"]}>
        <PantallaDeCobroConCaja
          cuenta={cuenta}
          total={cotizacion.total}
          preparado={cajaAlDia.preparado ?? cobro.preparado}
          textos={cobro.textos}
          cobrar={cobro.cobrar}
          anular={cobro.anular}
          imprimir={cobro.imprimir}
          // Sin caja, a la vista de cobro se entra SOLO a cargar a la habitación: la cuenta corriente sigue como antes.
          aCuenta={soloACargar ? undefined : cobro.aCuenta}
          aviso={soloACargar ? <FranjaDeCaja preparado={preparado} cobro={cobro} /> : undefined}
          registro={cobro.registro}
          esperaAlAbrir={esperaAlAbrirElCobro}
          ventaCobrada={cero.venta ?? undefined}
          confirmoCero={cero.confirmoCero}
          alVolver={() => {
            setCobrando(false);
          }}
          alNuevaVenta={() => {
            // La venta terminó (cobrada o anulada): cuenta vacía, sin cotización vieja y la vista de cobro cerrada.
            setCobrando(false);
            olvidarLaHabitacion();
            setCuenta([]);
            descartarLaCotizacion();
            cero.reiniciar();
            setCuentaAbierta(false);
          }}
        />
      </div>
    );
  }

  // Sin caja abierta, o sin permiso, se avisa en la barra y «Cobrar» queda apagado; con el día en cierre la cuenta se arma (DEC-VEN-190) y con el día cerrado tampoco (maqueta `franjaCaja` y `bloqueaAgregar`).
  const sinJornada = preparado?.estado === "NO_PERMITIDO" && preparado.motivo === "DIA_CERRADO";
  /** La tarjeta de un producto; `etiqueta` es lo que se lee (el nombre en la familia dentro del desplegable). Lo que se agrega a la cuenta es siempre el producto, con su nombre completo. */
  const tarjeta = (p: ProductoDeLaVenta, etiqueta: string, enFamilia: boolean) => {
    const enLaCuenta = cantidadDelProductoEnLaCuenta(cuenta, p.id);
    return (
      <button
        type="button"
        className={estilos["tarjeta"]}
        data-en-la-cuenta={enLaCuenta > 0 ? "" : undefined}
        disabled={!sePuedeAgregar(p) || sinJornada}
        onClick={() => {
          tocarProducto(p);
        }}
      >
        <span className={estilos["nombre"]}>{etiqueta}</span>
        {tieneOpciones(p) ? (
          <span className={estilos["subtitulo"]}>{textos.conOpciones}</span>
        ) : null}
        <span className={estilos["precio"]}>
          {enFamilia ? precioDelMiembro(p, textos) : precioDeLaTarjeta(p, textos)}
        </span>
        {enLaCuenta > 0 ? (
          <span className={estilos["contador"]}>
            {cantidadParaLeer(enLaCuenta, formaDeCantidad(p))}
          </span>
        ) : null}
      </button>
    );
  };

  return (
    <div className={estilos["pantalla"]} data-con-cuenta-al-lado="">
      <div className={estilos["catalogo"]}>
        <Campo
          dato="texto-de-busqueda-de-producto"
          etiqueta={textos.buscar}
          tipo="search"
          autoComplete="off"
          valor={busqueda}
          alCambiar={setBusqueda}
        />
        <SeccionesDeLaVenta
          secciones={secciones}
          elegida={seccionId}
          textos={textos}
          alElegir={setSeccionId}
        />
        {visibles.length === 0 && busqueda.trim() !== "" ? (
          <div className={estilos["sinResultados"]}>
            <p className={estilos["vacia"]}>{textoSinResultados(busqueda.trim())}</p>
            <p className={estilos["ayuda"]}>{textos.sinResultadosAyuda}</p>
            <Boton
              variante="secundaria"
              alTocar={() => {
                setBusqueda("");
              }}
            >
              {textos.borrarBusqueda}
            </Boton>
          </div>
        ) : null}
        {visibles.map((grupo) => (
          <section key={grupo.seccion?.id ?? "sin-seccion"} className={estilos["grupoDeProductos"]}>
            {grupo.seccion === null ? null : (
              <h2 className={estilos["titulo"]}>{grupo.seccion.nombre}</h2>
            )}
            <RenglonesDeLaSeccion grupo={grupo} textos={textos} tarjeta={tarjeta} />
          </section>
        ))}

        {promociones === undefined || seccionId !== null ? null : (
          <PromocionesDelMostrador
            promociones={promociones.lista}
            textosDePromocion={promociones.textos}
            textos={textos}
            busqueda={busqueda}
            ocupado={sinJornada}
            alAgregar={sumarPromocion}
          />
        )}

        <p className={estilos["aviso"]} role="status">
          {aviso}
        </p>
      </div>

      {/* La cuenta: en una pantalla ancha va siempre al costado (la hoja de estilos la muestra aunque «Ver cuenta» esté cerrado); en una angosta, solo con «Ver cuenta». */}
      <aside className={estilos["lateral"]} data-abierta={cuentaAbierta ? "" : undefined}>
        {estado.tipo === "ERROR" ? <ErrorDeRespuesta error={estado.error} /> : null}
        <CuentaDeLaVenta
          cuenta={cuenta}
          productos={porId}
          promociones={promocionesPorId}
          cotizacion={cotizacion}
          textos={textos}
          alCambiarCantidad={(clave, cantidad) => {
            if (cantidad !== null) setCuenta((previa) => cambiarCantidad(previa, clave, cantidad));
          }}
          alMover={(clave, paso, sentido) => {
            setCuenta((previa) => moverCantidad(previa, clave, paso, sentido));
          }}
          alQuitar={(clave) => {
            setCuenta((previa) => quitarDeLaCuenta(previa, clave));
          }}
        />
      </aside>

      <div className={estilos["barra"]}>
        {cobro === undefined || preparado === undefined ? null : (
          <FranjaDeCaja preparado={preparado} cobro={cobro} />
        )}
        <button
          type="button"
          className={estilos["verCuenta"]}
          aria-expanded={cuentaAbierta}
          aria-controls="cuenta-de-la-venta"
          onClick={() => {
            setCuentaAbierta(!cuentaAbierta);
          }}
        >
          {textos.verCuenta}
          {cuenta.length === 0 ? null : <span className={estilos["cuantas"]}>{cuenta.length}</span>}
        </button>
        {cobro === undefined ? null : (
          <div ref={envolturaDeCobrar} className={estilos["envolturaDeCobrar"]}>
            <Boton
              deshabilitado={
                (preparado?.estado !== "LISTO" &&
                  preparado?.estado !== "ELEGIR_CAJA" &&
                  !cajaAlDia.enCierre &&
                  !soloACargar) ||
                cotizacion === null ||
                !FORMA_DEL_IMPORTE.test(cotizacion.total.monto)
              }
              enviando={cajaAlDia.releyendo}
              alTocar={cajaAlDia.enCierre ? cajaAlDia.cobrarReleyendo : cobrarAhora}
            >
              {cobro.textos.cobrar}
            </Boton>
          </div>
        )}
        <p className={estilos["total"]} aria-busy={estado.tipo === "PENDIENTE"}>
          <span>{textos.total}</span>
          <strong data-total>
            {estado.tipo === "SIN_CUENTA"
              ? formatearImporte(TOTAL_SIN_LINEAS)
              : cotizacion === null
                ? ""
                : formatearImporte(cotizacion.total.monto)}
          </strong>
        </p>
      </div>

      {cero.abierta === null || cobro === undefined || cotizacion === null ? null : (
        <DialogoDeVentaACero
          confirmacion={cero.abierta}
          cuenta={cuenta}
          total={cotizacion.total}
          preparado={cajaAlDia.preparado ?? cobro.preparado}
          textos={cobro.textos}
          cobrar={cobro.cobrar}
          alCancelar={cero.cerrar}
          alConfirmarLinea={() => {
            cero.confirmarLinea();
            abrirElCobro();
          }}
          alCobrada={cero.registrar}
          nuevoId={() => crypto.randomUUID()}
        />
      )}

      <Superposicion
        abierta={abierto !== null && formaAbierta !== null}
        titulo={abierto?.nombre ?? ""}
        proposito="elegir"
        alCerrar={cerrarHoja}
        cerrable
        etiquetaDeCerrar={textos.cerrar}
      >
        {abierto === null || formaAbierta === null ? null : (
          <HojaDeProducto
            key={abierto.id}
            producto={abierto}
            forma={formaAbierta}
            textos={textos}
            cotizar={cotizar}
            alAgregar={agregar}
            alCancelar={cerrarHoja}
          />
        )}
      </Superposicion>
    </div>
  );
}
