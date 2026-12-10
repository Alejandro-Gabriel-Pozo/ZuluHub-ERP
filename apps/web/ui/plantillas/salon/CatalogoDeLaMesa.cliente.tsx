"use client";

import { useMemo, useRef, useState } from "react";
import type { Respuesta } from "../../../../../src/capacidades/experiencia/respuesta";
import { Boton } from "../../componentes/Boton.cliente";
import { Campo } from "../../componentes/Campo";
import { Superposicion } from "../../patrones/Superposicion";
import { FamiliaDesplegable } from "../venta/FamiliaDesplegable.cliente";
import { HojaDeProducto, type LineaElegida } from "../venta/HojaDeProducto.cliente";
import estilosDeLaVenta from "../venta/VentaRapida.module.css";
import {
  formaDeCantidad,
  precioDeLaTarjeta,
  productosVisibles,
  sePuedeAgregar,
  textoSinResultados,
  tieneOpciones,
  type ProductoDeLaVenta,
  type SeccionDeLaVenta,
  type TextosDeLaVenta,
} from "../venta/modelo-de-venta-rapida";
import type { CotizacionDeLaVenta } from "../venta/modelo-de-la-cuenta";

export type PropsDeCatalogoDeLaMesa = Readonly<{
  secciones: readonly SeccionDeLaVenta[];
  productos: readonly ProductoDeLaVenta[];
  textos: TextosDeLaVenta;
  /** La cotización del servidor (una lectura): da el importe de «Agregar · $ …» en la hoja. */
  cotizar: (pedido: unknown) => Promise<Respuesta<CotizacionDeLaVenta>>;
  /** Hay un pedido en vuelo: no se abre otra hoja ni se agrega nada hasta que vuelva. */
  ocupado: boolean;
  alAgregar: (linea: LineaElegida) => void;
  /** El rótulo del campo «Nota para la cocina» de la hoja de producto (la mesa manda a cocina). */
  rotuloDeNota?: string | undefined;
}>;

/**
 * Tras cerrar la hoja se ignora, durante este tiempo, un segundo toque sobre EL MISMO producto: evita abrirla dos veces con un doble toque. Un toque sobre OTRO producto sí pasa (con un servidor rápido
 * es el siguiente toque legítimo del mozo); si fuera la mitad de un doble toque, solo abre la hoja de ese producto y no agrega nada hasta que se aprieta «Agregar».
 */
const ESPERA_TRAS_CERRAR_LA_HOJA_MS = 500;

/**
 * Lo que se ofrece para agregar a la mesa (SAL-B, S3): los mismos productos, secciones, buscador y hoja de producto de la venta rápida (`../venta/`), sin la cuenta local ni el cobro: lo que se elige se agrega
 * a la cuenta de la mesa en el servidor (`alAgregar`). Nada se calcula acá: el precio sale del catálogo en el servidor. Sin textos propios: todos llegan resueltos.
 */
export function CatalogoDeLaMesa({
  secciones,
  productos,
  textos,
  cotizar,
  ocupado,
  alAgregar,
  rotuloDeNota,
}: PropsDeCatalogoDeLaMesa) {
  const [busqueda, setBusqueda] = useState("");
  const [seccionId, setSeccionId] = useState<string | null>(null);
  const [abierto, setAbierto] = useState<ProductoDeLaVenta | null>(null);
  /** El producto cuya hoja se cerró hace menos de `ESPERA_TRAS_CERRAR_LA_HOJA_MS`. */
  const productoBloqueado = useRef<string | null>(null);
  const temporizador = useRef<ReturnType<typeof setTimeout> | null>(null);
  const visibles = useMemo(
    () => productosVisibles(productos, secciones, busqueda, seccionId),
    [productos, secciones, busqueda, seccionId],
  );
  const formaAbierta = abierto === null ? null : formaDeCantidad(abierto);
  /** El desplegable de familia abierto (uno a la vez): `<sección>:<familia>`. Solo presentación. */
  const [familiaAbierta, setFamiliaAbierta] = useState<string | null>(null);
  const alternarFamilia = (clave: string) => {
    setFamiliaAbierta((actual) => (actual === clave ? null : clave));
  };
  /** La tarjeta de un producto; `etiqueta` es lo que se lee (el nombre en la familia dentro del desplegable). Lo que se agrega a la mesa es siempre el producto, con su nombre completo. */
  const tarjeta = (p: ProductoDeLaVenta, etiqueta: string) => (
    <button
      type="button"
      className={estilosDeLaVenta["tarjeta"]}
      disabled={!sePuedeAgregar(p) || ocupado}
      onClick={() => {
        if (productoBloqueado.current !== p.id) setAbierto(p);
      }}
    >
      <span className={estilosDeLaVenta["nombre"]}>{etiqueta}</span>
      {tieneOpciones(p) ? (
        <span className={estilosDeLaVenta["subtitulo"]}>{textos.conOpciones}</span>
      ) : null}
      <span className={estilosDeLaVenta["precio"]}>{precioDeLaTarjeta(p, textos)}</span>
    </button>
  );

  const cerrarHoja = () => {
    productoBloqueado.current = abierto?.id ?? null;
    if (temporizador.current !== null) clearTimeout(temporizador.current);
    temporizador.current = setTimeout(() => {
      productoBloqueado.current = null;
    }, ESPERA_TRAS_CERRAR_LA_HOJA_MS);
    setAbierto(null);
  };

  return (
    <div className={estilosDeLaVenta["pantalla"]}>
      <Campo
        dato="texto-de-busqueda-de-producto"
        etiqueta={textos.buscar}
        tipo="search"
        autoComplete="off"
        valor={busqueda}
        alCambiar={setBusqueda}
      />
      {secciones.length === 0 ? null : (
        <div className={estilosDeLaVenta["secciones"]} role="group" aria-label={textos.secciones}>
          <button
            type="button"
            className={estilosDeLaVenta["seccion"]}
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
              className={estilosDeLaVenta["seccion"]}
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
        <div className={estilosDeLaVenta["sinResultados"]}>
          <p className={estilosDeLaVenta["vacia"]}>{textoSinResultados(busqueda.trim())}</p>
          <p className={estilosDeLaVenta["ayuda"]}>{textos.sinResultadosAyuda}</p>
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
        <section
          key={grupo.seccion?.id ?? "sin-seccion"}
          className={estilosDeLaVenta["grupoDeProductos"]}
        >
          {grupo.seccion === null ? null : (
            <h2 className={estilosDeLaVenta["titulo"]}>{grupo.seccion.nombre}</h2>
          )}
          <ul className={estilosDeLaVenta["grilla"]}>
            {grupo.renglones.map((r) =>
              r.tipo === "PRODUCTO" ? (
                <li key={r.producto.id}>{tarjeta(r.producto, r.producto.nombre)}</li>
              ) : (
                <FamiliaDesplegable
                  key={r.familiaId}
                  nombre={r.nombre}
                  abierta={familiaAbierta === `${grupo.seccion?.id ?? ""}:${r.familiaId}`}
                  alAlternar={() => {
                    alternarFamilia(`${grupo.seccion?.id ?? ""}:${r.familiaId}`);
                  }}
                >
                  {r.miembros.map((p) => (
                    <li key={p.id}>{tarjeta(p, p.nombreEnLaFamilia ?? p.nombre)}</li>
                  ))}
                </FamiliaDesplegable>
              ),
            )}
          </ul>
        </section>
      ))}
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
            rotuloDeNota={rotuloDeNota}
            cotizar={cotizar}
            alAgregar={(linea) => {
              alAgregar(linea);
              cerrarHoja();
            }}
            alCancelar={cerrarHoja}
          />
        )}
      </Superposicion>
    </div>
  );
}
