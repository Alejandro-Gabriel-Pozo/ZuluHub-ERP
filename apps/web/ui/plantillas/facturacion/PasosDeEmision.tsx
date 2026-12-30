import type { ReactNode } from "react";
import { Boton } from "../../componentes/Boton.cliente";
import { Campo } from "../../componentes/Campo";
import { CampoDeDocumento } from "../../componentes/CampoDeDocumento";
import { CampoImporte } from "../../componentes/CampoImporte";
import { Selector } from "../../componentes/Selector";
import { Aviso } from "../../componentes/Aviso";
import estilos from "./PantallaDeEmitirFactura.module.css";
import {
  conDocumento,
  documentoElegidoDe,
  limpiarCantidad,
  type ClienteEscrito,
  type RenglonEscrito,
} from "./eleccion-de-emision";
import type { VistaDeLaRevision, VistaDeLosRenglones, VistaDelCliente } from "./modelo-de-emision";

/**
 * Lo que se ve en cada uno de los tres pasos de «Emitir una factura»: sin estado propio (lo guarda la pantalla), solo campos y la
 * revisión. Los textos llegan ya resueltos en la vista (`modelo-de-emision.ts`).
 */

/** Qué campos del cliente marcar como rechazados por el servidor. */
export type CamposConError = Readonly<{
  numero?: boolean;
  nombre?: boolean;
  domicilio?: boolean;
  condicion?: boolean;
}>;

/** Paso 1: el cliente. El consumidor final no pide nada más; con un documento, se pide su número, su nombre y su condición ante el IVA (D-24). */
export function PasoDelCliente({
  vista,
  cliente,
  alCambiar,
  conError = {},
  aviso = null,
}: Readonly<{
  vista: VistaDelCliente;
  cliente: ClienteEscrito;
  alCambiar: (nuevo: ClienteEscrito) => void;
  /** Los campos que el servidor rechazó: se marcan con el aviso genérico de la vista (`campoInvalido`). */
  conError?: CamposConError;
  /** Lo que se ve DEBAJO de los campos del cliente: el aviso de que hay que identificar a quien compra (el total llega al tope). */
  aviso?: ReactNode;
}>) {
  const { identificacion, campoInvalido } = vista;
  const avisoDe = (marcado: boolean | undefined): string | undefined =>
    marcado === true ? campoInvalido : undefined;
  return (
    <>
      <Selector
        dato="documento-de-identidad"
        etiqueta={vista.documento.etiqueta}
        valor={cliente.documento}
        opciones={vista.documento.opciones}
        alCambiar={(valor) => {
          const documento = documentoElegidoDe(valor);
          if (documento !== null) alCambiar(conDocumento(cliente, documento));
        }}
      />
      {identificacion === null ? null : (
        <>
          {cliente.documento === "SIN_IDENTIFICAR" ? null : (
            <CampoDeDocumento
              dato="documento-de-identidad"
              etiqueta={identificacion.numero}
              tipo={cliente.documento}
              valor={cliente.numero}
              error={avisoDe(conError.numero)}
              alCambiar={(numero) => {
                alCambiar({ ...cliente, numero });
              }}
            />
          )}
          <Campo
            dato="nombre-o-razon-social"
            etiqueta={identificacion.nombre}
            valor={cliente.nombre}
            autoComplete="off"
            error={avisoDe(conError.nombre)}
            alCambiar={(nombre) => {
              alCambiar({ ...cliente, nombre });
            }}
          />
          <Campo
            dato="domicilio-libre"
            etiqueta={identificacion.domicilio}
            valor={cliente.domicilio}
            autoComplete="off"
            error={avisoDe(conError.domicilio)}
            alCambiar={(domicilio) => {
              alCambiar({ ...cliente, domicilio });
            }}
          />
          <Selector
            dato="condicion-iva"
            etiqueta={identificacion.condicion.etiqueta}
            textoDeElegir={identificacion.condicion.etiqueta}
            valor={cliente.condicionIva}
            opciones={identificacion.condicion.opciones}
            error={avisoDe(conError.condicion)}
            alCambiar={(condicionIva) => {
              alCambiar({ ...cliente, condicionIva });
            }}
          />
        </>
      )}
      {aviso}
    </>
  );
}

/** Paso 2: los renglones (al menos uno). Cada uno lleva descripción, cantidad, precio con IVA y, si la empresa discrimina IVA, la alícuota. */
export function PasoDeLosRenglones({
  vista,
  renglones,
  alCambiar,
  alAgregar,
  alQuitar,
}: Readonly<{
  vista: VistaDeLosRenglones;
  renglones: readonly RenglonEscrito[];
  alCambiar: (id: number, cambios: Partial<Omit<RenglonEscrito, "id">>) => void;
  alAgregar: () => void;
  alQuitar: (id: number) => void;
}>) {
  const { etiquetas } = vista;
  return (
    <>
      {renglones.map((r, i) => (
        <fieldset key={r.id} className={estilos["renglon"]}>
          <legend className={estilos["nombre"]}>{vista.grupo(i + 1)}</legend>
          <Campo
            dato="descripcion-de-renglon-de-factura"
            etiqueta={etiquetas.descripcion}
            valor={r.descripcion}
            autoComplete="off"
            alCambiar={(descripcion) => {
              alCambiar(r.id, { descripcion });
            }}
          />
          {etiquetas.fecha === undefined ? null : (
            <Campo
              dato="fecha-del-renglon-del-presupuesto"
              etiqueta={etiquetas.fecha}
              tipo="date"
              valor={r.fecha ?? ""}
              alCambiar={(fecha) => {
                alCambiar(r.id, { fecha });
              }}
            />
          )}
          <Campo
            dato="cantidad"
            etiqueta={etiquetas.cantidad}
            valor={r.cantidad}
            inputMode="decimal"
            autoComplete="off"
            alCambiar={(escrito) => {
              alCambiar(r.id, { cantidad: limpiarCantidad(escrito) });
            }}
          />
          <CampoImporte
            dato="importe"
            etiqueta={etiquetas.precio}
            valor={r.precio}
            alCambiar={(precio) => {
              alCambiar(r.id, { precio });
            }}
          />
          {etiquetas.descuento === undefined ? null : (
            <Campo
              dato="descuento-del-renglon-del-presupuesto"
              etiqueta={etiquetas.descuento}
              valor={r.descuento ?? ""}
              inputMode="decimal"
              autoComplete="off"
              alCambiar={(escrito) => {
                alCambiar(r.id, { descuento: limpiarCantidad(escrito) });
              }}
            />
          )}
          {etiquetas.iva === null ? null : (
            <Selector
              dato="alicuota-de-renglon-de-factura"
              etiqueta={etiquetas.iva}
              textoDeElegir={etiquetas.iva}
              valor={r.alicuota}
              opciones={vista.alicuotas}
              alCambiar={(alicuota) => {
                alCambiar(r.id, { alicuota });
              }}
            />
          )}
          {renglones.length > 1 ? (
            <Boton
              ancho="completo"
              variante="secundaria"
              alTocar={() => {
                alQuitar(r.id);
              }}
            >
              {vista.quitar(i + 1)}
            </Boton>
          ) : null}
        </fieldset>
      ))}
      <Boton ancho="completo" variante="secundaria" alTocar={alAgregar}>
        {etiquetas.agregar}
      </Boton>
    </>
  );
}

/** Paso 3: el cliente, los renglones con el total y el punto de venta. Es la confirmación: no hay otra (contrato, pantalla 3). */
export function PasoDeRevisar({
  vista,
  puntoElegido,
  alElegirPunto,
  deshabilitado,
  condicionDeVenta,
}: Readonly<{
  vista: VistaDeLaRevision;
  puntoElegido: string;
  alElegirPunto: (id: string) => void;
  deshabilitado: boolean;
  /** La condición de venta tildada en el paso 1 (DEC-FIS-045), ya como texto: se revisa junto al cliente. */
  condicionDeVenta: Readonly<{ rotulo: string; valor: string }>;
}>) {
  const { cliente, renglones, puntoDeVenta } = vista;
  return (
    <>
      <h2 className={estilos["titulo"]}>{vista.titulo}</h2>
      <section className={estilos["tarjeta"]} aria-label={cliente.rotulo}>
        <p className={estilos["rotulo"]}>{cliente.rotulo}</p>
        <p className={estilos["dato"]}>{cliente.principal}</p>
        {cliente.secundario === null ? null : (
          <p className={estilos["suave"]}>{cliente.secundario}</p>
        )}
      </section>
      <section className={estilos["tarjeta"]} aria-label={condicionDeVenta.rotulo}>
        <p className={estilos["rotulo"]}>{condicionDeVenta.rotulo}</p>
        <p className={estilos["dato"]}>{condicionDeVenta.valor}</p>
      </section>
      <section className={estilos["tarjeta"]} aria-label={renglones.rotulo}>
        <p className={estilos["rotulo"]}>{renglones.rotulo}</p>
        <dl className={estilos["filas"]}>
          {renglones.filas.map((fila) => (
            <div key={fila.id} className={estilos["fila"]}>
              <dt>
                <span className={estilos["descripcion"]}>{fila.descripcion}</span>
                <br />
                <span className={estilos["suave"]}>
                  {fila.iva === null ? fila.cuenta : `${fila.cuenta} · ${fila.iva}`}
                </span>
              </dt>
              <dd className={estilos["importe"]}>{fila.importe}</dd>
            </div>
          ))}
          <div className={estilos["fila"]} data-fuerte="true">
            <dt>{renglones.rotuloDelTotal}</dt>
            <dd className={estilos["importe"]}>{renglones.total}</dd>
          </div>
        </dl>
        {(vista.avisoDeSena ?? null) === null ? null : (
          <Aviso tono="aviso">{vista.avisoDeSena}</Aviso>
        )}
        {(vista.avisoDeAlicuota ?? null) === null ? null : (
          <Aviso tono="aviso">{vista.avisoDeAlicuota}</Aviso>
        )}
      </section>
      <section className={estilos["tarjeta"]} aria-label={puntoDeVenta.rotulo}>
        {puntoDeVenta.modo === "varios" ? (
          <Selector
            dato="punto-de-venta-al-emitir"
            etiqueta={puntoDeVenta.rotulo}
            textoDeElegir={puntoDeVenta.rotulo}
            valor={puntoElegido}
            opciones={puntoDeVenta.opciones}
            deshabilitado={deshabilitado}
            alCambiar={alElegirPunto}
          />
        ) : (
          <>
            <p className={estilos["rotulo"]}>{puntoDeVenta.rotulo}</p>
            <p className={estilos["dato"]}>{puntoDeVenta.texto}</p>
          </>
        )}
        {puntoDeVenta.avisoDePruebas === null ? null : (
          <Aviso tono="aviso">{puntoDeVenta.avisoDePruebas}</Aviso>
        )}
      </section>
    </>
  );
}
