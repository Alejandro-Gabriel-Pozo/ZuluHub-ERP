"use client";

import { Boton } from "../../componentes/Boton.cliente";
import { Casilla } from "../../componentes/Casilla";
import { Icono } from "../../iconos/Icono";
import { formatearImporte } from "../../patrones/formato-fiscal";
import {
  CANTIDAD_MAXIMA,
  CANTIDAD_MINIMA,
  estadoDeLaSeccion,
  faltaLaMedida,
  marcadosDe,
  platosDeLaSeccion,
  seccionDe,
  type CartaParaArmar,
  type EstadoDeLaPromocion,
  type ModoDeLaSeccion,
  type ProductoParaArmar,
} from "./modelo-de-promocion";
import type { DondeFalla } from "./armado-de-la-promocion";
import estilos from "./PantallaDePromocion.module.css";
import { llenarMarcadores } from "./plantilla-de-texto";
import type { TextosDePromocion } from "./textos-de-promocion";

/** Todo lo que una sección puede pedirle a la pantalla: cada cambio devuelve el estado nuevo. */
export type CambiosDeLaSeccion = Readonly<{
  alternarEntera: (seccionId: string) => void;
  alternarPlato: (seccionId: string, productoId: string) => void;
  fijarModo: (seccionId: string, modo: ModoDeLaSeccion) => void;
  cantidadDeLaSeccion: (seccionId: string, delta: number) => void;
  cantidadDelPlato: (seccionId: string, productoId: string, delta: number) => void;
  alternarMedida: (seccionId: string, productoId: string, medidaId: string) => void;
  fijarOpcion: (seccionId: string, productoId: string, grupoId: string, opcionId: string) => void;
}>;

export type PropsDeSeccionDeLaPromocion = Readonly<{
  seccion: Readonly<{ id: string; nombre: string }>;
  estado: EstadoDeLaPromocion;
  carta: CartaParaArmar;
  textos: TextosDePromocion;
  abierta: boolean;
  alAbrir: (seccionId: string) => void;
  cambios: CambiosDeLaSeccion;
  deshabilitado: boolean;
  /** Dónde falló el último guardado (DEC-CAT-064): la sección se abre sola y marca en rojo el plato, o ella entera si es el lugar. */
  falla?: DondeFalla | null;
}>;

export function PasoDeCantidad({
  nombre,
  valor,
  textos,
  alCambiar,
  deshabilitado,
}: Readonly<{
  nombre: string;
  valor: number;
  textos: TextosDePromocion;
  alCambiar: (delta: number) => void;
  deshabilitado: boolean;
}>) {
  return (
    <div className={estilos["paso"]} role="group" aria-label={`${textos.cantidad}: ${nombre}`}>
      <span>{textos.cantidad}</span>
      <button
        type="button"
        className={estilos["botonDePaso"]}
        aria-label={textos.restarUno}
        disabled={deshabilitado || valor <= CANTIDAD_MINIMA}
        onClick={() => {
          alCambiar(-1);
        }}
      >
        <span aria-hidden="true">−</span>
      </button>
      <output>{valor}</output>
      <button
        type="button"
        className={estilos["botonDePaso"]}
        aria-label={textos.sumarUno}
        disabled={deshabilitado || valor >= CANTIDAD_MAXIMA}
        onClick={() => {
          alCambiar(1);
        }}
      >
        <span aria-hidden="true">+</span>
      </button>
    </div>
  );
}

function ConfiguracionDelPlato({
  producto,
  seccionId,
  estado,
  carta,
  textos,
  cambios,
  deshabilitado,
}: Readonly<{
  producto: ProductoParaArmar;
  seccionId: string;
  estado: EstadoDeLaPromocion;
  carta: CartaParaArmar;
  textos: TextosDePromocion;
  cambios: CambiosDeLaSeccion;
  deshabilitado: boolean;
}>) {
  const s = seccionDe(estado, seccionId);
  const marcado = s.platos[producto.id];
  if (marcado === undefined) return null;
  const grupos = producto.grupos.filter((g) => g.clase === "INCLUIDA");
  const enTodos = s.modo === "todos" && marcadosDe(estado, carta, seccionId).length >= 2;
  const nombresDeMedidas = (producto.variante?.opciones ?? [])
    .filter((o) => marcado.medidas.includes(o.id))
    .map((o) => o.nombre)
    .join(" o ");
  if (producto.variante === null && grupos.length === 0 && !enTodos) return null;
  return (
    <div className={estilos["configuracion"]}>
      {producto.variante === null ? null : (
        <fieldset className={estilos["fichas"]}>
          <legend>{textos.medida}</legend>
          {producto.variante.opciones.map((m) => (
            <Boton
              key={m.id}
              variante="secundaria"
              presionado={marcado.medidas.includes(m.id)}
              deshabilitado={deshabilitado}
              alTocar={() => {
                cambios.alternarMedida(seccionId, producto.id, m.id);
              }}
            >
              {`${m.nombre} ${formatearImporte(m.precio)}`}
            </Boton>
          ))}
        </fieldset>
      )}
      {marcado.medidas.length > 1 ? (
        <span className={estilos["suave"]}>
          {llenarMarcadores(textos.eligeElCliente, { medidas: nombresDeMedidas })}
        </span>
      ) : null}
      {grupos.map((g) => (
        <fieldset key={g.id} className={estilos["fichas"]}>
          <legend>{g.nombre}</legend>
          {[{ id: "", nombre: textos.sinElegir }, ...g.opciones].map((o) => (
            <Boton
              key={o.id}
              variante="secundaria"
              presionado={(marcado.opciones[g.id] ?? "") === o.id}
              deshabilitado={deshabilitado}
              alTocar={() => {
                cambios.fijarOpcion(seccionId, producto.id, g.id, o.id);
              }}
            >
              {o.nombre}
            </Boton>
          ))}
        </fieldset>
      ))}
      {enTodos ? (
        <PasoDeCantidad
          nombre={producto.nombre}
          valor={marcado.cantidad}
          textos={textos}
          deshabilitado={deshabilitado}
          alCambiar={(delta) => {
            cambios.cantidadDelPlato(seccionId, producto.id, delta);
          }}
        />
      ) : null}
    </div>
  );
}

/**
 * Una sección de la carta dentro de «Nueva promoción»: la casilla que la marca entera, cuántos platos lleva (n de m), la flecha que abre sus platos y, abierta, el modo («Elige uno»
 * o «Van todos»), la cantidad y cada plato con su medida, sus opciones y su cantidad. Los platos con medidas quedan apagados con la sección entera (el servidor no los admite sin saber
 * cuál medida). Nada se valida acá: el servidor decide al guardar.
 */
export function SeccionDeLaPromocion({
  seccion,
  estado,
  carta,
  textos,
  abierta,
  alAbrir,
  cambios,
  deshabilitado,
  falla = null,
}: PropsDeSeccionDeLaPromocion) {
  const fallaAca = falla !== null && falla.seccionId === seccion.id;
  const platos = platosDeLaSeccion(carta, seccion.id);
  const s = seccionDe(estado, seccion.id);
  const marcados = marcadosDe(estado, carta, seccion.id);
  const situacion = estadoDeLaSeccion(estado, carta, seccion.id);
  const varios = !s.entera && marcados.length >= 2;
  const cantidadDeLaSeccion = situacion !== "nada" && !(varios && s.modo === "todos");
  return (
    <li
      className={estilos["seccion"]}
      data-activa={situacion !== "nada"}
      data-falla={fallaAca && falla.productoId === null}
    >
      <div className={estilos["cabecera"]}>
        <Casilla
          dato="seccion-de-la-promocion"
          etiqueta={seccion.nombre}
          marcada={situacion === "total"}
          apagada={deshabilitado}
          alCambiar={() => {
            cambios.alternarEntera(seccion.id);
          }}
        />
        {situacion === "nada" ? null : (
          <span className={estilos["insignia"]} data-total={situacion === "total"}>
            {situacion === "total"
              ? textos.todaLaSeccion
              : llenarMarcadores(textos.nDeM, { n: marcados.length, m: platos.length })}
          </span>
        )}
        <button
          type="button"
          className={estilos["desplegar"]}
          aria-expanded={abierta}
          aria-label={seccion.nombre}
          onClick={() => {
            alAbrir(seccion.id);
          }}
        >
          <Icono clave="desplegar" tamano="medio" decorativo />
        </button>
      </div>
      {/* Con solo servicios no se avisa acá: al guardar sale «tiene solo servicios». */}
      {s.entera &&
      platos.length > 0 &&
      carta.seccionesConServicios?.includes(seccion.id) === true ? (
        <p className={`${estilos["suave"] ?? ""} ${estilos["avisoDeSeccion"] ?? ""}`}>
          {textos.sinLosServicios}
        </p>
      ) : null}
      {abierta || fallaAca ? (
        <div className={estilos["cuerpo"]}>
          {varios ? (
            <div role="group" aria-label={seccion.nombre} className={estilos["fichas"]}>
              <Boton
                variante="secundaria"
                presionado={s.modo === "uno"}
                deshabilitado={deshabilitado}
                alTocar={() => {
                  cambios.fijarModo(seccion.id, "uno");
                }}
              >
                {textos.eligeUno}
              </Boton>
              <Boton
                variante="secundaria"
                presionado={s.modo === "todos"}
                deshabilitado={deshabilitado}
                alTocar={() => {
                  cambios.fijarModo(seccion.id, "todos");
                }}
              >
                {textos.vanTodos}
              </Boton>
            </div>
          ) : null}
          {cantidadDeLaSeccion ? (
            <PasoDeCantidad
              nombre={seccion.nombre}
              valor={s.cantidad}
              textos={textos}
              deshabilitado={deshabilitado}
              alCambiar={(delta) => {
                cambios.cantidadDeLaSeccion(seccion.id, delta);
              }}
            />
          ) : null}
          <ul className={estilos["lista"]}>
            {platos.map((p) => {
              const apagado = s.entera && p.variante !== null;
              const marcado = s.entera ? p.variante === null : s.platos[p.id] !== undefined;
              return (
                <li
                  key={p.id}
                  className={estilos["plato"]}
                  data-falta={
                    faltaLaMedida(estado, seccion.id, p) || (fallaAca && falla.productoId === p.id)
                  }
                  data-apagado={apagado}
                >
                  <div className={estilos["filaDelPlato"]}>
                    <Casilla
                      dato="plato-de-la-promocion"
                      etiqueta={p.nombre}
                      marcada={marcado}
                      apagada={apagado || deshabilitado}
                      alCambiar={() => {
                        cambios.alternarPlato(seccion.id, p.id);
                      }}
                    />
                    <span className={estilos["suave"]}>
                      {p.variante !== null
                        ? textos.segunMedida
                        : p.precio.tipo === "BASE"
                          ? formatearImporte(p.precio.importe)
                          : ""}
                    </span>
                  </div>
                  {s.entera ? null : (
                    <ConfiguracionDelPlato
                      producto={p}
                      seccionId={seccion.id}
                      estado={estado}
                      carta={carta}
                      textos={textos}
                      cambios={cambios}
                      deshabilitado={deshabilitado}
                    />
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}
    </li>
  );
}
