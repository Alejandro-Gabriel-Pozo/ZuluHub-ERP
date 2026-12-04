"use client";

import { Aviso } from "../../../componentes/Aviso";
import { AreaDeTexto } from "../../../componentes/AreaDeTexto";
import {
  HojaDeAccionConMotivo,
  type ResultadoDeHoja,
} from "../../../patrones/HojaDeAccionConMotivo.cliente";
import estilos from "../Compras.module.css";

type AccionDeHoja = (previo: ResultadoDeHoja, datos: FormData) => Promise<ResultadoDeHoja>;

export type SalidaParaOfrecer = Readonly<{
  salidaId: string;
  /** Ya formateada: la fecha de negocio de la salida y su motivo. */
  descripcion: string;
  /** `marcarSalidaAccion` con el gasto, la salida y la clave del envío ya ligados (`.bind`); `null` si la persona no puede marcar. */
  accion: AccionDeHoja | null;
}>;

export type MarcaParaMostrar = Readonly<{
  marcaId: string;
  /** Ya formateada: la fecha y el motivo de la salida marcada (o nada si no se puede mostrar), el motivo de la marca y quién y cuándo. */
  descripcion: string;
  /** `anularMarcaAccion` con el gasto, la marca y la clave del envío ya ligados (`.bind`); `null` si la persona no puede anular. */
  accion: AccionDeHoja | null;
}>;

export type PropsDeSalidasDelGasto = Readonly<{
  candidatas: readonly SalidaParaOfrecer[];
  marcadas: readonly MarcaParaMostrar[];
  textos: Readonly<{
    avisoSalidaDeCaja: string;
    marcarConFactura: string;
    anular: string;
    motivo: string;
    cancelar: string;
    cerrar: string;
  }>;
}>;

const INICIAL: ResultadoDeHoja = { estado: "INICIAL" };

/**
 * «Esa salida ya tiene factura» en la ficha de un gasto (Compras GS-MARCA): el aviso con las salidas de Caja del mismo importe en la misma sucursal (lo decide el servidor) y, en cada una, el botón que pide el motivo
 * y la marca; y la lista de las salidas ya marcadas contra el gasto, con «Anular» (motivo obligatorio). No bloquea nada: el gasto ya está guardado. Cada envío lleva su clave de idempotencia ligada por la página (un
 * doble toque es UN solo envío; el rechazo vuelve a leer la ficha y trae otra). Mostrar no es autorizar: el servidor decide permiso, alcance y qué salida corresponde.
 */
export function SalidasDelGasto({ candidatas, marcadas, textos }: PropsDeSalidasDelGasto) {
  const ofrecidas = candidatas.filter((c) => c.accion !== null);
  return (
    <>
      {ofrecidas.length === 0 ? null : (
        <Aviso tono="aviso">
          <p>{textos.avisoSalidaDeCaja}</p>
          <ul className={estilos["lista"]}>
            {ofrecidas.map((c) =>
              c.accion === null ? null : (
                <li key={c.salidaId} className={estilos["linea"]}>
                  <span>{c.descripcion}</span>
                  <HojaDeAccionConMotivo
                    accion={c.accion}
                    inicial={INICIAL}
                    botonDeAbrir={textos.marcarConFactura}
                    botonDeConfirmar={textos.marcarConFactura}
                    titulo={textos.marcarConFactura}
                    tono="neutro"
                    textos={{ cancelar: textos.cancelar, cerrar: textos.cerrar }}
                    campo={({ valor, alCambiar }) => (
                      <AreaDeTexto
                        dato="motivo-de-la-marca-de-una-salida"
                        etiqueta={textos.motivo}
                        nombre="motivo"
                        valor={valor}
                        alCambiar={alCambiar}
                      />
                    )}
                  />
                </li>
              ),
            )}
          </ul>
        </Aviso>
      )}
      {marcadas.length === 0 ? null : (
        <section aria-label={textos.marcarConFactura}>
          <p className={estilos["titulo"]}>{textos.marcarConFactura}</p>
          <ul className={estilos["lista"]}>
            {marcadas.map((m) => (
              <li key={m.marcaId} className={estilos["tarjeta"]}>
                <span className={estilos["suave"]}>{m.descripcion}</span>
                {m.accion === null ? null : (
                  <HojaDeAccionConMotivo
                    accion={m.accion}
                    inicial={INICIAL}
                    botonDeAbrir={textos.anular}
                    botonDeConfirmar={textos.anular}
                    titulo={textos.anular}
                    textos={{ cancelar: textos.cancelar, cerrar: textos.cerrar }}
                    campo={({ valor, alCambiar }) => (
                      <AreaDeTexto
                        dato="motivo-de-anulacion-de-la-marca-de-una-salida"
                        etiqueta={textos.motivo}
                        nombre="motivo"
                        valor={valor}
                        alCambiar={alCambiar}
                      />
                    )}
                  />
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
