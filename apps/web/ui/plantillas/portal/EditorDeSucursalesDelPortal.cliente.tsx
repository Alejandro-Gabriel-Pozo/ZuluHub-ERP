"use client";

import { Boton } from "../../componentes/Boton.cliente";
import { Campo } from "../../componentes/Campo";
import { Pila } from "../../primitivas/Pila";
import estilos from "./PantallaDePortal.module.css";
import type { PortalArmado } from "./modelo-de-portal";
import type { FilaDeSucursal } from "./modelo-de-sucursales-del-portal";

export type PropsDelEditorDeSucursales = Readonly<{
  textos: PortalArmado["formulario"]["sucursales"];
  filas: readonly FilaDeSucursal[];
  alCambiar: (filas: readonly FilaDeSucursal[]) => void;
  /** Con la A se edita la tarjeta de cada sucursal; con la B, su zona sobre la imagen. */
  variante: string;
  apagado: boolean;
}>;

/** Cambia UNA fila (la de esa sucursal) sin tocar las demás. */
const conCambio = (
  filas: readonly FilaDeSucursal[],
  sucursalId: string,
  cambio: Partial<FilaDeSucursal>,
): readonly FilaDeSucursal[] =>
  filas.map((f) => (f.sucursalId === sucursalId ? { ...f, ...cambio } : f));

/** La fila vecina con carta en línea hacia donde se mueve la `i` (`-1` sube, `1` baja), o `-1` si no hay: las que están fuera de línea no tienen tarjeta y no cuentan para el orden. */
const vecinaEnLinea = (filas: readonly FilaDeSucursal[], i: number, hacia: -1 | 1): number => {
  for (let j = i + hacia; j >= 0 && j < filas.length; j += hacia) if (filas[j]?.enLinea) return j;
  return -1;
};

/** Intercambia la fila `i` con su vecina con carta en línea; sin vecina no hace nada. */
const movida = (
  filas: readonly FilaDeSucursal[],
  i: number,
  hacia: -1 | 1,
): readonly FilaDeSucursal[] => {
  const j = vecinaEnLinea(filas, i, hacia);
  const a = filas[i];
  const b = filas[j];
  if (a === undefined || b === undefined) return filas;
  return filas.map((f, k) => (k === i ? b : k === j ? a : f));
};

/**
 * Las sucursales del portal (maqueta `portal-de-la-empresa.html`): con la A, la tarjeta de cada una (nombre, teléfono, foto, orden, mostrar u ocultar); con la B, su zona sobre la imagen
 * (izquierda, arriba, ancho y alto en %, con coma decimal). Una sucursal sin carta en línea solo dice «Fuera de línea»: no tiene tarjeta ni zona. Todo lo que se escribe viaja con el formulario;
 * qué es un porcentaje, un teléfono o una dirección válidos lo decide el servidor. Sin permiso todo sale apagado.
 */
export function EditorDeSucursalesDelPortal({
  textos,
  filas,
  alCambiar,
  variante,
  apagado,
}: PropsDelEditorDeSucursales) {
  const conZonas = variante === "B";
  return (
    <Pila separacion={3}>
      {filas.map((fila, i) => {
        const visible = conZonas ? fila.zonaVisible : fila.tarjetaVisible;
        const alternar = () => {
          alCambiar(
            conCambio(
              filas,
              fila.sucursalId,
              conZonas
                ? { zonaVisible: !fila.zonaVisible }
                : { tarjetaVisible: !fila.tarjetaVisible },
            ),
          );
        };
        return (
          <fieldset key={fila.sucursalId} className={estilos["grupo"]}>
            <legend className={estilos["leyenda"]}>{fila.nombre}</legend>
            {!fila.enLinea ? (
              <p>{textos.fueraDeLinea}</p>
            ) : (
              <Pila separacion={2}>
                {conZonas ? (
                  <>
                    <Campo
                      dato="izquierda-de-la-zona-del-portal"
                      etiqueta={textos.izquierda}
                      valor={fila.zonaX}
                      alCambiar={(valor) => {
                        alCambiar(conCambio(filas, fila.sucursalId, { zonaX: valor }));
                      }}
                      inputMode="decimal"
                      autoComplete="off"
                      deshabilitado={apagado}
                    />
                    <Campo
                      dato="arriba-de-la-zona-del-portal"
                      etiqueta={textos.arriba}
                      valor={fila.zonaY}
                      alCambiar={(valor) => {
                        alCambiar(conCambio(filas, fila.sucursalId, { zonaY: valor }));
                      }}
                      inputMode="decimal"
                      autoComplete="off"
                      deshabilitado={apagado}
                    />
                    <Campo
                      dato="ancho-de-la-zona-del-portal"
                      etiqueta={textos.ancho}
                      valor={fila.zonaAncho}
                      alCambiar={(valor) => {
                        alCambiar(conCambio(filas, fila.sucursalId, { zonaAncho: valor }));
                      }}
                      inputMode="decimal"
                      autoComplete="off"
                      deshabilitado={apagado}
                    />
                    <Campo
                      dato="alto-de-la-zona-del-portal"
                      etiqueta={textos.alto}
                      valor={fila.zonaAlto}
                      alCambiar={(valor) => {
                        alCambiar(conCambio(filas, fila.sucursalId, { zonaAlto: valor }));
                      }}
                      inputMode="decimal"
                      autoComplete="off"
                      deshabilitado={apagado}
                    />
                  </>
                ) : (
                  <>
                    <Campo
                      dato="nombre-de-la-tarjeta-del-portal"
                      etiqueta={textos.nombre}
                      valor={fila.tarjetaNombre}
                      alCambiar={(valor) => {
                        alCambiar(conCambio(filas, fila.sucursalId, { tarjetaNombre: valor }));
                      }}
                      autoComplete="off"
                      deshabilitado={apagado}
                    />
                    <Campo
                      dato="telefono-de-la-tarjeta-del-portal"
                      etiqueta={textos.telefono}
                      valor={fila.tarjetaTelefono}
                      alCambiar={(valor) => {
                        alCambiar(conCambio(filas, fila.sucursalId, { tarjetaTelefono: valor }));
                      }}
                      tipo="tel"
                      inputMode="numeric"
                      autoComplete="off"
                      deshabilitado={apagado}
                    />
                    <Campo
                      dato="foto-de-la-tarjeta-del-portal"
                      etiqueta={textos.foto}
                      valor={fila.tarjetaFoto}
                      alCambiar={(valor) => {
                        alCambiar(conCambio(filas, fila.sucursalId, { tarjetaFoto: valor }));
                      }}
                      autoComplete="off"
                      autoCapitalize="off"
                      deshabilitado={apagado}
                    />
                  </>
                )}
                {visible ? null : <p>{textos.oculto}</p>}
                <Pila separacion={2}>
                  <Boton variante="secundaria" deshabilitado={apagado} alTocar={alternar}>
                    {visible ? textos.ocultar : textos.volverAMostrar}
                  </Boton>
                  {conZonas ? null : (
                    <>
                      <Boton
                        variante="secundaria"
                        deshabilitado={apagado || vecinaEnLinea(filas, i, -1) === -1}
                        alTocar={() => {
                          alCambiar(movida(filas, i, -1));
                        }}
                      >
                        {fila.subir}
                      </Boton>
                      <Boton
                        variante="secundaria"
                        deshabilitado={apagado || vecinaEnLinea(filas, i, 1) === -1}
                        alTocar={() => {
                          alCambiar(movida(filas, i, 1));
                        }}
                      >
                        {fila.bajar}
                      </Boton>
                    </>
                  )}
                </Pila>
              </Pila>
            )}
          </fieldset>
        );
      })}
    </Pila>
  );
}
