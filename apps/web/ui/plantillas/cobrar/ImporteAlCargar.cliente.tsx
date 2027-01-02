"use client";

import { useEffect, useState } from "react";
import {
  type ErrorPublico,
  type Respuesta,
} from "../../../../../src/capacidades/experiencia/respuesta";
import { FORMA_DEL_IMPORTE } from "../../../../../src/primitivas/dinero/forma-del-importe";
import { CampoImporte } from "../../componentes/CampoImporte";
import { formatearImporte } from "../../patrones/formato-fiscal";
import {
  detalleDeLaLinea,
  esImporteEnCero,
  pedidoDeCotizacion,
  type CotizacionDeLaVenta,
  type LineaDeLaVenta,
} from "../venta/modelo-de-la-cuenta";
import { formaDeCantidad, nombreDeLaUnidad } from "../venta/modelo-de-venta-rapida";
import type { CambioDeImporte } from "./modelo-de-cargar-a-la-habitacion";

type Importe = Readonly<{ moneda: string; monto: string }>;

/** «800», «800.0» y «800.00» son el mismo importe: se comparan como texto, nunca como `number`. */
const sinCerosDeMas = (importe: string): string =>
  importe.includes(".") ? importe.replace(/0+$/, "").replace(/\.$/, "") : importe;

/** El servidor manda el precio por unidad con 6 decimales («800.000000»); el campo de importe trabaja con 2. */
function aDosDecimales(importe: string): string {
  const [enteros, decimales = ""] = sinCerosDeMas(importe).split(".");
  return `${enteros ?? ""}.${decimales.padEnd(2, "0")}`;
}

/** La misma forma que exige el servidor (hasta 9 enteros y 2 decimales) y mayor que cero. */
const valeComoImporte = (importe: string): boolean =>
  FORMA_DEL_IMPORTE.test(importe) && !esImporteEnCero(importe);

/** Cada cuánto se vuelve a pedir una cotización que no llegó (además de al volver la conexión). Es una lectura: repetirla no cambia nada. */
const ESPERA_PARA_VOLVER_A_COTIZAR_MS = 2000;

type Cotizada = Readonly<{ para: string; respuesta: Respuesta<CotizacionDeLaVenta> }>;

function useCotizacion(
  pedido: Readonly<Record<string, unknown>> | null,
  cotizar: CambioDeImporte["cotizar"] | undefined,
): Readonly<{ respuesta: Respuesta<CotizacionDeLaVenta> | null; sinRespuesta: boolean }> {
  const para = pedido === null ? null : JSON.stringify(pedido);
  const [cotizada, setCotizada] = useState<Cotizada | null>(null);
  const [intento, setIntento] = useState(0);
  const [fallida, setFallida] = useState<string | null>(null);
  useEffect(() => {
    if (para === null || cotizar === undefined) return;
    let vigente = true;
    let espera: ReturnType<typeof setTimeout> | undefined;
    const otraVez = () => {
      setIntento((n) => n + 1);
    };
    cotizar(JSON.parse(para))
      .then((respuesta) => {
        if (!vigente) return;
        setFallida(null);
        setCotizada({ para, respuesta });
      })
      // Sin respuesta no es un rechazo: se vuelve a pedir, y mientras tanto no hay total y se dice que no hubo conexión.
      .catch(() => {
        if (!vigente) return;
        setFallida(para);
        espera = setTimeout(otraVez, ESPERA_PARA_VOLVER_A_COTIZAR_MS);
        window.addEventListener("online", otraVez, { once: true });
      });
    return () => {
      vigente = false;
      clearTimeout(espera);
      window.removeEventListener("online", otraVez);
    };
  }, [para, cotizar, intento]);
  // Gana la última: una respuesta de otro importe no se muestra.
  const respuesta = cotizada !== null && cotizada.para === para ? cotizada.respuesta : null;
  return { respuesta, sinRespuesta: respuesta === null && para !== null && fallida === para };
}

export type ImporteAlCargar = Readonly<{
  /** El total de lo escrito, dicho por el servidor; `null` mientras falte o haya un importe que no vale (no se puede cargar). */
  total: Importe | null;
  error: ErrorPublico | null;
  /** El servidor no contestó la cotización que falta (se está volviendo a pedir). */
  sinRespuesta: boolean;
  /** El mismo pedido con los importes cambiados y su total; sin cambios, tal cual. */
  aplicar: (pedido: Readonly<Record<string, unknown>>) => Readonly<Record<string, unknown>> | null;
  campos: readonly Readonly<{
    clave: string;
    etiqueta: string;
    ayuda: string;
    valor: string;
    valido: boolean;
    alCambiar: (valor: string) => void;
  }>[];
}>;

/** Lo escrito vive en la hoja: al volver al cobro se desmonta y se descarta. */
export function useImporteAlCargar(
  total: Importe,
  cuenta: readonly LineaDeLaVenta[],
  cambio: CambioDeImporte | undefined,
): ImporteAlCargar {
  const [escritos, setEscritos] = useState<ReadonlyMap<string, string>>(new Map());
  const { respuesta: deLista, sinRespuesta: sinLista } = useCotizacion(
    cambio === undefined || cuenta.length === 0 ? null : pedidoDeCotizacion(cuenta),
    cambio?.cotizar,
  );
  const precios = deLista?.ok
    ? deLista.dato.lineas.map((l) => aDosDecimales(l.precioUnitario.monto))
    : null;

  // Solo lo que difiere de la lista viaja como cambio; una promoción no se toca.
  const cambiados = cuenta.map((linea, i) => {
    const escrito = escritos.get(linea.clave);
    const lista = precios?.[i];
    return linea.promocion !== undefined ||
      escrito === undefined ||
      lista === undefined ||
      sinCerosDeMas(escrito) === sinCerosDeMas(lista)
      ? undefined
      : escrito;
  });
  const hayCambios = cambiados.some((c) => c !== undefined);
  const validos = cambiados.every((c) => c === undefined || valeComoImporte(c));

  const conCambios = (lineas: readonly Readonly<Record<string, unknown>>[]) =>
    lineas.map((l, n) =>
      cambiados[n] === undefined ? l : { ...l, importeCambiado: cambiados[n] },
    );
  const { respuesta: conLoEscrito, sinRespuesta: sinLoEscrito } = useCotizacion(
    hayCambios && validos ? { lineas: conCambios(pedidoDeCotizacion(cuenta).lineas) } : null,
    cambio?.cotizar,
  );
  const vigente = !hayCambios
    ? total
    : validos && conLoEscrito?.ok === true
      ? conLoEscrito.dato.total
      : null;

  return {
    sinRespuesta: sinLista || (hayCambios && sinLoEscrito),
    total: vigente,
    error:
      deLista?.ok === false
        ? deLista.error
        : conLoEscrito?.ok === false
          ? conLoEscrito.error
          : null,
    aplicar: (pedido) =>
      vigente === null
        ? null
        : !hayCambios
          ? pedido
          : {
              ...pedido,
              lineas: conCambios(pedido["lineas"] as readonly Record<string, unknown>[]),
              totalEsperado: { moneda: vigente.moneda, monto: vigente.monto },
            },
    campos:
      cambio === undefined || precios === null
        ? []
        : cuenta.flatMap((linea, i) => {
            const producto = cambio.productos.find((p) => p.id === linea.productoId);
            const lista = precios[i];
            // Solo lo que tiene precio: a $ 0 (cortesía) no hay campo.
            if (
              linea.promocion !== undefined ||
              producto === undefined ||
              lista === undefined ||
              esImporteEnCero(lista)
            ) {
              return [];
            }
            const forma = formaDeCantidad(producto);
            const unidad =
              forma?.tipo === "MEDIDA" ? nombreDeLaUnidad(forma.unidadDeVentaId) : null;
            const valor = escritos.get(linea.clave) ?? lista;
            return [
              {
                clave: linea.clave,
                etiqueta: [producto.nombre, ...detalleDeLaLinea(producto, linea)].join(" · "),
                ayuda: `${formatearImporte(lista)}${unidad === null ? "" : ` / ${unidad}`}`,
                valor,
                valido: sinCerosDeMas(valor) === sinCerosDeMas(lista) || valeComoImporte(valor),
                alCambiar: (nuevo: string) => {
                  setEscritos((previos) => new Map(previos).set(linea.clave, nuevo));
                },
              },
            ];
          }),
  };
}

export function CamposDeImporte({
  campos,
  deshabilitados,
  noValido,
}: Readonly<{ campos: ImporteAlCargar["campos"]; deshabilitados: boolean; noValido: string }>) {
  return campos.map((c) => (
    <CampoImporte
      key={c.clave}
      dato="importe-al-cargar-a-la-habitacion"
      etiqueta={c.etiqueta}
      ayuda={c.ayuda}
      valor={c.valor}
      alCambiar={c.alCambiar}
      error={c.valido ? undefined : noValido}
      deshabilitado={deshabilitados}
    />
  ));
}
