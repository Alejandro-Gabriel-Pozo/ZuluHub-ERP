"use client";

import { useEffect, useState } from "react";
import {
  errorDeCodigo,
  type ErrorPublico,
  type Respuesta,
} from "../../../../../src/capacidades/experiencia/respuesta";
import { CampoImporte } from "../../componentes/CampoImporte";
import { formatearImporte } from "../../patrones/formato-fiscal";
import {
  detalleDeLaLinea,
  esImporteEnCero,
  pedidoDeCotizacion,
  type CotizacionDeLaVenta,
  type LineaDeLaVenta,
} from "../venta/modelo-de-la-cuenta";
import {
  formaDeCantidad,
  nombreDeLaUnidad,
  type ProductoDeLaVenta,
} from "../venta/modelo-de-venta-rapida";

/** Lo que hace falta para cambiar un importe al cargar (DEC-VEN-196). La página lo pasa SOLO a quien tiene el permiso; el servidor lo vuelve a exigir al escribir. */
export type CambioDeImporte = Readonly<{
  /** La cotización del servidor (una lectura): da el precio de lista de cada línea y el total con lo escrito. */
  cotizar: (pedido: unknown) => Promise<Respuesta<CotizacionDeLaVenta>>;
  productos: readonly ProductoDeLaVenta[];
}>;

type Importe = Readonly<{ moneda: string; monto: string }>;

/** «800», «800.0» y «800.00» son el mismo importe: se comparan como texto, nunca como `number`. */
const sinCerosDeMas = (importe: string): string =>
  importe.includes(".") ? importe.replace(/0+$/, "").replace(/\.$/, "") : importe;

/** El servidor manda el precio por unidad con 6 decimales («800.000000»); el campo de importe trabaja con 2. */
function aDosDecimales(importe: string): string {
  const [enteros, decimales = ""] = sinCerosDeMas(importe).split(".");
  return `${enteros ?? ""}.${decimales.padEnd(2, "0")}`;
}

const valeComoImporte = (importe: string): boolean => importe !== "" && !esImporteEnCero(importe);

type Cotizada = Readonly<{ para: string; respuesta: Respuesta<CotizacionDeLaVenta> }>;

function useCotizacion(
  pedido: Readonly<Record<string, unknown>> | null,
  cotizar: CambioDeImporte["cotizar"] | undefined,
): Respuesta<CotizacionDeLaVenta> | null {
  const para = pedido === null ? null : JSON.stringify(pedido);
  const [cotizada, setCotizada] = useState<Cotizada | null>(null);
  useEffect(() => {
    if (para === null || cotizar === undefined) return;
    let vigente = true;
    const guardar = (respuesta: Respuesta<CotizacionDeLaVenta>) => {
      if (vigente) setCotizada({ para, respuesta });
    };
    cotizar(JSON.parse(para))
      .then(guardar)
      .catch(() => {
        guardar({ ok: false, error: errorDeCodigo("VENTAS_ACCION_NO_PERMITIDA") });
      });
    return () => {
      vigente = false;
    };
  }, [para, cotizar]);
  // Gana la última: una respuesta de otro importe no se muestra.
  return cotizada !== null && cotizada.para === para ? cotizada.respuesta : null;
}

export type ImporteAlCargar = Readonly<{
  /** El total de lo escrito, dicho por el servidor; `null` mientras falte o haya un importe que no vale (no se puede cargar). */
  total: Importe | null;
  error: ErrorPublico | null;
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
  const deLista = useCotizacion(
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
  const conLoEscrito = useCotizacion(
    hayCambios && validos ? { lineas: conCambios(pedidoDeCotizacion(cuenta).lineas) } : null,
    cambio?.cotizar,
  );
  const vigente = !hayCambios
    ? total
    : validos && conLoEscrito?.ok === true
      ? conLoEscrito.dato.total
      : null;

  return {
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
            if (linea.promocion !== undefined || producto === undefined || lista === undefined) {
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
                valido: valeComoImporte(valor),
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
