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
  /** Con la A se edita la tarjeta de cada sucursal; con la B, cada una es una fila corta (nombre y mostrar u ocultar) y su zona se acomoda en la vista previa. */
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
 * Las sucursales del portal (maqueta `portal-de-la-empresa.html`, propuesta aprobada el 12/12/2026): con la A, la tarjeta de cada una (nombre, teléfono, foto, orden, mostrar u ocultar); con la B, una fila corta por sucursal
 * (nombre y mostrar u ocultar): su zona se mueve y se redimensiona en la vista previa y no se escribe. Una sucursal sin carta en línea solo dice «Fuera de línea»: no tiene tarjeta ni zona. Todo lo que se escribe viaja
 * con el formulario; qué es un teléfono o una dirección válidos lo decide el servidor. Sin permiso todo sale apagado.
 */
export function EditorDeSucursalesDelPortal({
  textos,
  filas,
  alCambiar,
  variante,
  apagado,
}: PropsDelEditorDeSucursales) {
  const conZonas = variante === "B";
  const alternarDe = (fila: FilaDeSucursal) => () => {
    alCambiar(
      conCambio(
        filas,
        fila.sucursalId,
        conZonas ? { zonaVisible: !fila.zonaVisible } : { tarjetaVisible: !fila.tarjetaVisible },
      ),
    );
  };
  if (conZonas) {
    return (
      <ul className={estilos["filas"]}>
        {filas.map((fila) => (
          <li key={fila.sucursalId} className={estilos["fila"]}>
            <span className={estilos["nombreDeFila"]}>{fila.nombre}</span>
            {!fila.enLinea ? (
              <span>{textos.fueraDeLinea}</span>
            ) : (
              <>
                {fila.zonaVisible ? null : <span>{textos.oculto}</span>}
                <Boton variante="secundaria" deshabilitado={apagado} alTocar={alternarDe(fila)}>
                  {fila.zonaVisible ? textos.ocultar : textos.volverAMostrar}
                </Boton>
              </>
            )}
          </li>
        ))}
      </ul>
    );
  }
  return (
    <Pila separacion={3}>
      {filas.map((fila, i) => (
        <fieldset key={fila.sucursalId} className={estilos["grupo"]}>
          <legend className={estilos["leyenda"]}>{fila.nombre}</legend>
          {!fila.enLinea ? (
            <p>{textos.fueraDeLinea}</p>
          ) : (
            <Pila separacion={2}>
              <div className={estilos["dosColumnas"]}>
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
              </div>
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
              {fila.tarjetaVisible ? null : <p>{textos.oculto}</p>}
              <div className={estilos["botones"]}>
                <Boton variante="secundaria" deshabilitado={apagado} alTocar={alternarDe(fila)}>
                  {fila.tarjetaVisible ? textos.ocultar : textos.volverAMostrar}
                </Boton>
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
              </div>
            </Pila>
          )}
        </fieldset>
      ))}
    </Pila>
  );
}
