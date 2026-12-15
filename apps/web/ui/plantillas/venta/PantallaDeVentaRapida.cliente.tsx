"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { type Respuesta } from "../../../../../src/capacidades/experiencia/respuesta";
import { FORMA_DEL_IMPORTE } from "../../../../../src/primitivas/dinero/forma-del-importe";
import { Boton } from "../../componentes/Boton.cliente";
import { Campo } from "../../componentes/Campo";
import { ErrorDeRespuesta } from "../../patrones/ErrorDeRespuesta";
import { Superposicion } from "../../patrones/Superposicion";
import { formatearImporte } from "../../patrones/formato-fiscal";
import { PantallaDeCobro } from "../cobrar/PantallaDeCobro.cliente";
import {
  type CobroPreparado,
  type TicketAnulado,
  type VentaCobrada,
} from "../cobrar/modelo-de-cobro";
import type { VentaACuentaDelCobro } from "../cobrar/modelo-de-vender-a-cuenta";
import type { PapelDeTicket } from "../cobrar/PapelDelTicket.cliente";
import { type TextosDeCobrar } from "../cobrar/textos-de-cobrar";
import { CuentaDeLaVenta } from "./CuentaDeLaVenta.cliente";
import { useAperturaDelCobro } from "./useAperturaDelCobro.cliente";
import { DialogoDeVentaACero } from "./DialogoDeVentaACero.cliente";
import { FranjaDeCaja } from "./FranjaDeCaja.cliente";
import { RenglonesDeLaSeccion } from "./RenglonesDeLaSeccion.cliente";
import { HojaDeProducto, type LineaElegida } from "./HojaDeProducto.cliente";
import estilos from "./VentaRapida.module.css";
import { useCotizacionDeLaCuenta } from "./useCotizacionDeLaCuenta.cliente";
import { useVentaACero } from "./useVentaACero.cliente";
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
  /** La cotización del servidor: la acción de servidor que llama a `cotizarElCarritoDeLaSucursal`. Es una lectura (repetirla no cambia nada). */
  cotizar: (pedido: unknown) => Promise<Respuesta<CotizacionDeLaVenta>>;
  /**
   * Cobrar la cuenta (pantalla «Cobrar», `../cobrar/`). Sin esto la pantalla solo arma la cuenta: lo que no se declara no se ofrece. La página lo resuelve en el servidor (qué caja, qué opciones o por qué
   * no se puede cobrar); las acciones son las de servidor de cobrar y anular.
   */
  cobro?:
    | Readonly<{
        preparado: CobroPreparado;
        textos: TextosDeCobrar;
        cobrar: (pedido: unknown) => Promise<Respuesta<VentaCobrada>>;
        anular: (pedido: unknown) => Promise<Respuesta<TicketAnulado>>;
        imprimir: (pedido: unknown) => Promise<Respuesta<PapelDeTicket>>;
        /** Adónde lleva «Abrir caja» cuando no hay caja abierta (`RUTA_DE_LA_CAJA`); `null` si la persona no puede abrirla: entonces el aviso va sin botón (DEC-0502). */
        rutaParaAbrirLaCaja: string | null;
        /** «Vender a cuenta corriente» (CC-5 B1b): ausente si la persona no puede cargar a cuenta o no hay clientes con cuenta. */
        aCuenta?: VentaACuentaDelCobro | undefined;
      }>
    | undefined;
}>;

/** Tras cerrar la hoja se ignora un segundo toque sobre un producto: evita abrirla dos veces con un doble toque (decisión 171 y maqueta v4). */
const ESPERA_TRAS_CERRAR_LA_HOJA_MS = 500;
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
  cotizar,
  cobro,
}: PropsDePantallaDeVentaRapida) {
  const [busqueda, setBusqueda] = useState("");
  const [seccionId, setSeccionId] = useState<string | null>(null);
  const [abierto, setAbierto] = useState<ProductoDeLaVenta | null>(null);
  const [cuentaAbierta, setCuentaAbierta] = useState(false);
  const [cobrando, setCobrando] = useState(false);
  const [cuenta, setCuenta] = useState<readonly LineaDeLaVenta[]>([]);
  const [aviso, setAviso] = useState("");
  const hojaBloqueada = useRef(false);
  const { esperaAlAbrirElCobro, envolturaDeCobrar, abrirElCobro } = useAperturaDelCobro(
    cobrando,
    () => {
      setCobrando(true);
    },
  );
  const temporizadorDeLaHoja = useRef<ReturnType<typeof setTimeout> | null>(null);

  const porId = useMemo(() => new Map(productos.map((p) => [p.id, p])), [productos]);
  const visibles = productosVisibles(productos, secciones, busqueda, seccionId);

  const { estado, descartar: descartarLaCotizacion } = useCotizacionDeLaCuenta(cuenta, cotizar);
  const cero = useVentaACero(cuenta);

  useEffect(
    () => () => {
      if (temporizadorDeLaHoja.current !== null) clearTimeout(temporizadorDeLaHoja.current);
    },
    [],
  );

  useEffect(() => {
    if (aviso === "") return;
    const pasado = setTimeout(() => {
      setAviso("");
    }, DURACION_DEL_AVISO_MS);
    return () => {
      clearTimeout(pasado);
    };
  }, [aviso]);

  const abrirHoja = (producto: ProductoDeLaVenta) => {
    if (hojaBloqueada.current) return;
    setAbierto(producto);
  };
  const cerrarHoja = () => {
    hojaBloqueada.current = true;
    if (temporizadorDeLaHoja.current !== null) clearTimeout(temporizadorDeLaHoja.current);
    temporizadorDeLaHoja.current = setTimeout(() => {
      hojaBloqueada.current = false;
    }, ESPERA_TRAS_CERRAR_LA_HOJA_MS);
    setAbierto(null);
  };
  /** Suma la línea a la cuenta local (misma configuración = misma clave = la misma línea, que suma cantidad). Nada viaja al servidor hasta cobrar: no hay reintento que pueda duplicarla. */
  const sumar = (linea: LineaElegida) => {
    setCuenta((previa) => agregarALaCuenta(previa, linea));
    setAviso(`${textos.agregado} · ${porId.get(linea.productoId)?.nombre ?? ""}`);
  };
  const agregar = (linea: LineaElegida) => {
    sumar(linea);
    cerrarHoja();
  };
  /**
   * El toque sobre una tarjeta (DEC-VEN-111): un producto simple se suma con un toque, de a uno (dos toques seguidos suman dos, a propósito: cada toque es un producto); el resto abre la hoja para elegir
   * medida, opciones o cantidad.
   */
  const tocarProducto = (producto: ProductoDeLaVenta) => {
    const forma = formaDeCantidad(producto);
    if (esProductoSimple(producto) && forma !== null) {
      sumar({ productoId: producto.id, varianteId: null, opcionIds: [], cantidad: forma.paso });
      return;
    }
    abrirHoja(producto);
  };

  const cotizacion = estado.tipo === "LISTA" ? estado.cotizacion : null;
  const nombreDeLaLinea = (linea: LineaDeLaVenta) => porId.get(linea.productoId)?.nombre ?? "";
  const formaAbierta = abierto === null ? null : formaDeCantidad(abierto);

  // El cobro es una vista de la pantalla (maqueta `vCobro`, DDD:294): mientras está abierto no se dibuja la venta; al volver, la cuenta sigue como estaba.
  if (cobro !== undefined && (cobrando || cero.venta !== null) && cotizacion !== null) {
    return (
      <div className={estilos["pantalla"]}>
        <PantallaDeCobro
          cuenta={cuenta}
          total={cotizacion.total}
          preparado={cobro.preparado}
          textos={cobro.textos}
          cobrar={cobro.cobrar}
          anular={cobro.anular}
          imprimir={cobro.imprimir}
          aCuenta={cobro.aCuenta}
          esperaAlAbrir={esperaAlAbrirElCobro}
          ventaCobrada={cero.venta ?? undefined}
          confirmoCero={cero.confirmoCero}
          alVolver={() => {
            setCobrando(false);
          }}
          alNuevaVenta={() => {
            // La venta terminó (cobrada o anulada): cuenta vacía, sin cotización vieja y la vista de cobro cerrada.
            setCobrando(false);
            setCuenta([]);
            descartarLaCotizacion();
            cero.reiniciar();
            setCuentaAbierta(false);
          }}
        />
      </div>
    );
  }

  // Sin caja abierta, o sin permiso, se avisa en la barra y «Cobrar» queda apagado; con el día en cierre o cerrado tampoco se arma la cuenta (maqueta `franjaCaja` y `bloqueaAgregar`).
  const preparado = cobro?.preparado;
  const sinJornada = preparado?.estado === "NO_PERMITIDO" && !preparado.jornadaAbierta;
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
        {secciones.length === 0 ? null : (
          <div className={estilos["secciones"]} role="group" aria-label={textos.secciones}>
            <button
              type="button"
              className={estilos["seccion"]}
              aria-pressed={seccionId === null}
              onClick={() => {
                setSeccionId(null);
              }}
            >
              {textos.todo}
            </button>
            {secciones.map((s) => (
              <button
                key={s.id}
                type="button"
                className={estilos["seccion"]}
                aria-pressed={seccionId === s.id}
                onClick={() => {
                  setSeccionId(s.id);
                }}
              >
                {s.nombre}
              </button>
            ))}
          </div>
        )}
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
                preparado?.estado !== "LISTO" ||
                cotizacion === null ||
                !FORMA_DEL_IMPORTE.test(cotizacion.total.monto)
              }
              alTocar={() => {
                if (cotizacion === null) return;
                const pide = confirmacionDeCero(cuenta, nombreDeLaLinea, cotizacion);
                if (pide.tipo === "NINGUNA" || (pide.tipo === "LINEA" && cero.confirmoCero)) {
                  abrirElCobro();
                } else {
                  cero.abrir(pide);
                }
              }}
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
          preparado={cobro.preparado}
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
