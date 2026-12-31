"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import type { Respuesta } from "../../../../../src/capacidades/experiencia/respuesta";
import { Boton } from "../../componentes/Boton.cliente";
import { Campo } from "../../componentes/Campo";
import { CampoImporte } from "../../componentes/CampoImporte";
import { EnlaceDeAccion } from "../../componentes/EnlaceDeAccion";
import { Insignia } from "../../componentes/Insignia";
import { ErrorDeRespuesta } from "../../patrones/ErrorDeRespuesta";
import { formatearFecha, formatearImporte } from "../../patrones/formato-fiscal";
import { useEnvioDelPedido } from "../cobrar/useEnvioDelPedido.cliente";
import estilos from "./CuentaCorriente.module.css";
import { ROL } from "./roles-de-tabla";
import {
  estadoDeLaCompensacion,
  nombreDelRenglon,
  pedidoDeAnularCompensacion,
  pedidoDeCompensar,
  resultadoDeUnLado,
  type CargoDeLaHoja,
  type HojaDeCompensar,
  type ImportesEscritos,
} from "./modelo-de-compensar";
import { ResultadoDeCompensar } from "./ResultadoDeCompensar";
import {
  SalidaDeLaVentaSinFactura,
  useVentaSinFactura,
  type VentaSinFactura,
} from "./VentaSinFactura.cliente";
import { valorDelTicket } from "./textos-de-cobrar-a-cuenta";
import type { TextosDeCompensar } from "./textos-de-compensar";

type Hecho = Readonly<{ yaExistia: boolean }>;
type Compensar = (
  pedido: unknown,
) => Promise<Respuesta<Hecho | Readonly<{ sinFactura: VentaSinFactura }>>>;
type Accion = (pedido: unknown) => Promise<Respuesta<Hecho>>;
type TextosDeConexion = Readonly<{ sinConexion: string; verificando: string; enviando: string }>;

export type PropsDePantallaDeCompensar = Readonly<{
  hoja: HojaDeCompensar;
  textos: TextosDeCompensar;
  conexion: TextosDeConexion;
  /** `cuenta_corriente.compensar` (el mismo permiso compensa y anula): sin él, los botones salen apagados. Ayuda: el servidor decide. */
  puedeCompensar: boolean;
  compensar: Compensar;
  anular: Accion;
  hrefDeLaFicha: string;
  esperaEntreVerificacionesMs?: number | undefined;
}>;

/** Al terminar bien, la página se vuelve a leer del servidor: los saldos y las compensaciones son los de la base, no una cuenta de la pantalla. */
function useRefrescarAlTerminar(hecho: boolean) {
  const router = useRouter();
  useEffect(() => {
    if (hecho) router.refresh();
  }, [hecho, router]);
}

/**
 * «Compensar cuentas» (D): lo que la parte nos debe y lo que le debemos, con el importe que se compensa de cada renglón; «Compensar» queda apagado hasta que los dos lados sumen lo mismo. Debajo,
 * las compensaciones hechas con su «Anular» (se anulan enteras; el motivo es obligatorio). Cada envío lleva su clave de idempotencia (un doble clic o un reintento no compensa ni anula dos veces) y,
 * al terminar, la página se relee. Lo que se apaga es una ayuda: el servidor vuelve a validar todo.
 */
export function PantallaDeCompensar({
  hoja,
  textos,
  conexion,
  puedeCompensar,
  compensar,
  anular,
  hrefDeLaFicha,
  esperaEntreVerificacionesMs,
}: PropsDePantallaDeCompensar) {
  const [aCobrar, setACobrar] = useState<ImportesEscritos>({});
  const [aPagar, setAPagar] = useState<ImportesEscritos>({});
  const [referencia, setReferencia] = useState("");
  const { mandar, sinFactura } = useVentaSinFactura<Hecho>(compensar);
  const { envio, enviar, inesperado } = useEnvioDelPedido<Hecho>({
    mandar,
    textos: conexion,
    esperaEntreVerificacionesMs,
  });
  const hecho = envio.estado.tipo === "hecho";
  useRefrescarAlTerminar(hecho);
  const congelado = envio.enCurso || envio.estado.tipo === "incierto" || hecho;
  const estado = estadoDeLaCompensacion(hoja, aCobrar, aPagar, puedeCompensar);
  const vigentes = hoja.compensaciones.filter((c) => !c.anulada);

  return (
    <div className={estilos["cuerpo"]}>
      <p>
        {textos.cliente}: {hoja.parte.nombre ?? "—"}
      </p>
      <LadoDeLaCompensacion
        titulo={textos.nosDebe}
        cargos={hoja.aCobrar}
        escritos={aCobrar}
        alCambiar={(id, monto) => setACobrar((previo) => ({ ...previo, [id]: monto }))}
        suma={estado.aCobrar}
        textos={textos}
        deshabilitado={congelado}
      />
      <LadoDeLaCompensacion
        titulo={textos.leDebemos}
        cargos={hoja.aPagar}
        escritos={aPagar}
        alCambiar={(id, monto) => setAPagar((previo) => ({ ...previo, [id]: monto }))}
        suma={estado.aPagar}
        textos={textos}
        deshabilitado={congelado}
      />
      <Campo
        dato="referencia-de-la-compensacion"
        etiqueta={textos.referencia}
        nombre="referencia"
        valor={referencia}
        alCambiar={setReferencia}
        autoComplete="off"
        deshabilitado={congelado}
      />
      <ResultadoDeCompensar hoja={hoja} aCobrar={aCobrar} aPagar={aPagar} textos={textos} />
      {estado.desiguales ? <p role="status">{textos.ladosDesiguales}</p> : null}
      {envio.estado.tipo === "rechazado" ? <ErrorDeRespuesta error={envio.estado.rechazo} /> : null}
      {inesperado === null ? null : <ErrorDeRespuesta error={inesperado} />}
      <div className={estilos["accionesDeCompensar"]}>
        <EnlaceDeAccion href={hrefDeLaFicha} variante="secundaria">
          {textos.verCuenta}
        </EnlaceDeAccion>
        <Boton
          // Hecho, queda apagado hasta que la página se relea (otro toque sería otro intento, con otra clave: compensaría dos veces).
          deshabilitado={!estado.sePuede || hecho || envio.bloqueado}
          motivo={envio.motivoQueNoPuede}
          enviando={envio.enCurso}
          textoEnviando={conexion.enviando}
          alTocar={() => {
            if (estado.sePuede) enviar(pedidoDeCompensar(hoja, aCobrar, aPagar, referencia));
          }}
        >
          {textos.compensar}
        </Boton>
      </div>
      {envio.estado.tipo === "rechazado" ? (
        <SalidaDeLaVentaSinFactura
          error={envio.estado.rechazo}
          venta={sinFactura}
          textos={textos}
        />
      ) : null}
      {vigentes.length === 0 ? null : (
        <section>
          <h2>{textos.hechas}</h2>
          {/* En el celular cada compensación es un bloque, como los movimientos de arriba: fecha y referencia, importe, y el motivo con «Anular» debajo. */}
          <div className={estilos["contenedorDeBloques"]}>
            <table {...ROL.tabla} className={`${estilos["tabla"]} ${estilos["bloques"]}`}>
              <thead {...ROL.grupo}>
                <tr {...ROL.fila}>
                  <th {...ROL.columna} scope="col">
                    {textos.movimiento}
                  </th>
                  <th {...ROL.columna} scope="col" className={estilos["numerica"]}>
                    {textos.importe}
                  </th>
                  <th {...ROL.columna} scope="col" className={estilos["columnaDelMotivo"]}>
                    <span className={estilos["suave"]}>{textos.anular}</span>
                  </th>
                </tr>
              </thead>
              <tbody {...ROL.grupo}>
                {vigentes.map((c) => (
                  <FilaDeCompensacion
                    key={c.compensacionId}
                    hoja={hoja}
                    compensacion={c}
                    textos={textos}
                    conexion={conexion}
                    puede={puedeCompensar}
                    anular={anular}
                    esperaEntreVerificacionesMs={esperaEntreVerificacionesMs}
                  />
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}

function LadoDeLaCompensacion({
  titulo,
  cargos,
  escritos,
  alCambiar,
  suma,
  textos,
  deshabilitado,
}: Readonly<{
  titulo: string;
  cargos: readonly CargoDeLaHoja[];
  escritos: ImportesEscritos;
  alCambiar: (cargoId: string, monto: string) => void;
  suma: string;
  textos: TextosDeCompensar;
  deshabilitado: boolean;
}>) {
  // En el celular cada movimiento es un bloque (CSS). Los roles van escritos porque al cambiar el `display` el navegador deja de anunciar la tabla.
  // Los rótulos visibles del celular salen del catálogo y se ocultan al lector, que ya tiene el encabezado de la columna y el nombre completo del campo.
  const rotulo = (texto: string) => (
    <span className={estilos["soloEnCelular"]} aria-hidden="true">
      {texto}
    </span>
  );
  return (
    <section>
      <h2>{titulo}</h2>
      <div className={estilos["contenedorDeBloques"]}>
        <table
          {...ROL.tabla}
          className={`${estilos["tabla"]} ${estilos["bloques"]} ${estilos["filasBajas"]}`}
        >
          <thead {...ROL.grupo}>
            <tr {...ROL.fila}>
              <th {...ROL.columna} scope="col">
                {textos.movimiento}
              </th>
              <th {...ROL.columna} scope="col" className={estilos["numerica"]}>
                {textos.pendiente}
              </th>
              <th {...ROL.columna} scope="col">
                {textos.importe}
              </th>
            </tr>
          </thead>
          <tbody {...ROL.grupo}>
            {cargos.map((c) => {
              const nombre = nombreDelRenglon(c, { ...textos, valorDelTicket });
              return (
                <tr {...ROL.fila} key={c.cargoId}>
                  <td {...ROL.celda}>{nombre}</td>
                  <td {...ROL.celda} className={estilos["numerica"]}>
                    {rotulo(textos.pendiente)}
                    {formatearImporte(c.pendiente.monto)}
                  </td>
                  <td {...ROL.celda}>
                    {rotulo(textos.importe)}
                    <CampoImporte
                      dato="importe-a-compensar-de-factura"
                      etiqueta={`${textos.importe} · ${nombre}`}
                      rotuloSoloParaLector="sin-renglon"
                      valor={escritos[c.cargoId] ?? ""}
                      alCambiar={(monto) => alCambiar(c.cargoId, monto)}
                      deshabilitado={deshabilitado}
                    />
                  </td>
                </tr>
              );
            })}
          </tbody>
          <tfoot {...ROL.grupo}>
            <tr {...ROL.fila}>
              <th {...ROL.encabezadoDeFila} scope="row">
                {textos.total}
              </th>
              <td {...ROL.celda} className={estilos["numerica"]}>
                {rotulo(textos.pendiente)}
                {formatearImporte(resultadoDeUnLado(cargos, escritos).actual)}
              </td>
              <td {...ROL.celda} className={estilos["numerica"]}>
                {rotulo(textos.importe)}
                {formatearImporte(suma)}
              </td>
            </tr>
          </tfoot>
        </table>
      </div>
    </section>
  );
}

function FilaDeCompensacion({
  hoja,
  compensacion,
  textos,
  conexion,
  puede,
  anular,
  esperaEntreVerificacionesMs,
}: Readonly<{
  hoja: HojaDeCompensar;
  compensacion: HojaDeCompensar["compensaciones"][number];
  textos: TextosDeCompensar;
  conexion: TextosDeConexion;
  puede: boolean;
  anular: Accion;
  esperaEntreVerificacionesMs: number | undefined;
}>) {
  const [motivo, setMotivo] = useState("");
  const { envio, enviar, inesperado } = useEnvioDelPedido<Hecho>({
    mandar: anular,
    textos: conexion,
    esperaEntreVerificacionesMs,
  });
  const hecho = envio.estado.tipo === "hecho";
  useRefrescarAlTerminar(hecho);
  const puedeAnular = puede && motivo.trim() !== "" && !hecho && !envio.bloqueado;
  return (
    <tr {...ROL.fila}>
      <td {...ROL.celda}>
        {formatearFecha(compensacion.fecha)}
        {compensacion.referencia === null ? null : ` · ${compensacion.referencia}`}
      </td>
      <td {...ROL.celda} className={estilos["numerica"]}>
        {formatearImporte(compensacion.importe.monto)}
      </td>
      <td {...ROL.celda} className={estilos["celdaDeAnular"]}>
        {hecho ? (
          <Insignia tono="exito">{textos.anulado}</Insignia>
        ) : (
          <>
            <Campo
              dato="motivo-de-anulacion-de-compensacion"
              etiqueta={textos.motivo}
              nombre={`motivo-${compensacion.compensacionId}`}
              valor={motivo}
              alCambiar={setMotivo}
              autoComplete="off"
              deshabilitado={envio.enCurso || envio.estado.tipo === "incierto"}
            />
            <Boton
              variante="secundaria"
              deshabilitado={!puedeAnular}
              motivo={envio.motivoQueNoPuede}
              enviando={envio.enCurso}
              textoEnviando={conexion.enviando}
              alTocar={() => {
                if (puedeAnular) {
                  enviar(pedidoDeAnularCompensacion(hoja, compensacion.compensacionId, motivo));
                }
              }}
            >
              {textos.anular}
            </Boton>
          </>
        )}
        {envio.estado.tipo === "rechazado" ? (
          <ErrorDeRespuesta error={envio.estado.rechazo} />
        ) : null}
        {inesperado === null ? null : <ErrorDeRespuesta error={inesperado} />}
      </td>
    </tr>
  );
}
