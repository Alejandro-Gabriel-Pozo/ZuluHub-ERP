"use client";

import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Aviso } from "../../componentes/Aviso";
import { Boton } from "../../componentes/Boton.cliente";
import { VolverConPalabra } from "../../componentes/VolverConPalabra";
import { AvisoDeEnvio } from "../../patrones/AvisoDeEnvio";
import { ErrorDeRespuesta } from "../../patrones/ErrorDeRespuesta";
import { formatearImporte } from "../../patrones/formato-fiscal";
import { FranjaSinConexion } from "../../patrones/FranjaSinConexion.cliente";
import {
  pendienteDeLaLlave,
  useAlResolver,
  usePendienteSuelto,
  type Pendiente,
  type Resolucion,
} from "../../patrones/pendientes-de-confirmar";
import { useEnLinea } from "../../patrones/useEnLinea";
import { RevisarSiEntro } from "../../patrones/revisar-si-entro";
import { rotuloDeSinConfirmar } from "../../patrones/rotulo-de-sin-confirmar";
import estilos from "./Cobrar.module.css";
import type { TextosDeCobrar } from "./textos-de-cobrar";
import type { PreguntarPorLaVenta } from "./useCobroRegistrado.cliente";
import { useEnvioDelPedido } from "./useEnvioDelPedido.cliente";
import { ProveedorDeLaConsultaDeLaVenta, useRevisarSiEntro } from "./useRevisarSiEntro.cliente";

/**
 * El mostrador o la mesa con algo mandado y sin confirmar al que ya no mira ninguna hoja (dueño, 28/12/2026; DEC-VEN-171): en lugar de la venta se ve el total y «Sin confirmar», que vuelve a la hoja.
 * La venta queda montada debajo, oculta e intocable: no puede salir otro cobro con otra clave. Confirmado el envío (también si la respuesta llega sola), se avisa con `alEntrar`.
 */
export function ConLoPendiente({
  llave,
  cuentaId,
  textos,
  preguntar,
  alEntrar,
  volverALaMesa,
  children,
}: Readonly<{
  llave: string;
  /** En una mesa dividida, solo la cuenta que se está cobrando: las demás se cobran normalmente. */
  cuentaId?: string | undefined;
  textos: TextosDeCobrar;
  preguntar: PreguntarPorLaVenta | undefined;
  alEntrar: () => void;
  /**
   * En el cobro de una mesa: la hoja se abre DIRECTO (ya se tocó «Sin confirmar» en la mesa) y su «Volver» regresa a la mesa. Sin conexión no se habilita: ir a otra página daría error y se perdería.
   */
  volverALaMesa?: (() => void) | undefined;
  children: ReactNode;
}>) {
  const suelto = usePendienteSuelto(llave, cuentaId);
  const [hoja, setHoja] = useState<Pendiente | null>(() =>
    volverALaMesa === undefined ? null : (pendienteDeLaLlave(llave, cuentaId) ?? null),
  );
  const oyente = useCallback(
    (pendiente: Pendiente, resolucion: Resolucion, aLaVista: boolean) => {
      // Con la hoja original a la vista, ella muestra su resultado.
      if (pendiente.llave !== llave || resolucion !== "HECHO") return;
      if (aLaVista && hoja?.id !== pendiente.id) return;
      setHoja(null);
      alEntrar();
    },
    [llave, hoja, alEntrar],
  );
  useAlResolver(oyente);

  const enLugarDeLaVenta = hoja !== null || suelto !== undefined;
  const laHoja =
    hoja === null ? null : (
      <HojaSinConfirmar
        pendiente={hoja}
        textos={textos}
        necesitaConexion={volverALaMesa !== undefined}
        alVolver={
          volverALaMesa ??
          (() => {
            setHoja(null);
          })
        }
      />
    );
  return (
    <>
      {laHoja === null ? null : preguntar === undefined ? (
        laHoja
      ) : (
        <ProveedorDeLaConsultaDeLaVenta preguntar={preguntar}>
          {laHoja}
        </ProveedorDeLaConsultaDeLaVenta>
      )}
      {hoja !== null || suelto === undefined ? null : (
        <section className={estilos["vista"]}>
          <div className={estilos["cuerpo"]}>
            <p className={estilos["total"]}>
              <span>{textos.total}</span>
              <strong>{formatearImporte(suelto.total)}</strong>
            </p>
            <Boton
              ancho="completo"
              alTocar={() => {
                setHoja(suelto);
              }}
            >
              {rotuloDeSinConfirmar()}
            </Boton>
          </div>
        </section>
      )}
      <div hidden={enLugarDeLaVenta}>{children}</div>
    </>
  );
}

/** La hoja de lo que quedó sin confirmar: el total, lo que se sabe, «Ver si entró» y el mismo botón, que reenvía el MISMO pedido con la MISMA clave. */
function HojaSinConfirmar({
  pendiente,
  textos,
  necesitaConexion,
  alVolver,
}: Readonly<{
  pendiente: Pendiente;
  textos: TextosDeCobrar;
  necesitaConexion: boolean;
  alVolver: () => void;
}>) {
  const enLinea = useEnLinea();
  const idDelTitulo = useId();
  const tituloRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    tituloRef.current?.focus();
  }, []);
  const { envio, enviar, resolver, inesperado } = useEnvioDelPedido<unknown>({
    mandar: pendiente.mandar,
    textos: { sinConexion: textos.noSePuedeEnviar, verificando: textos.verificando },
    recordar: {
      id: pendiente.id,
      llave: pendiente.llave,
      operacion: pendiente.operacion,
      rotulo: pendiente.rotulo,
      total: pendiente.total,
    },
  });
  const { revisar } = useRevisarSiEntro(() => null, resolver, pendiente.id);
  const puedeSalir =
    (envio.puedeDejarlo || envio.estado.tipo === "rechazado") && (!necesitaConexion || enLinea);

  return (
    <section
      className={`${estilos["vista"] ?? ""} ${estilos["vistaDeCobro"] ?? ""}`}
      aria-labelledby={idDelTitulo}
    >
      <FranjaSinConexion texto={textos.sinConexion} />
      <header className={estilos["encabezado"]}>
        <VolverConPalabra etiqueta={textos.volver} deshabilitado={!puedeSalir} alTocar={alVolver} />
        <h2 id={idDelTitulo} ref={tituloRef} tabIndex={-1} className={estilos["titulo"]}>
          {textos.titulo}
        </h2>
      </header>
      <div className={estilos["cuerpo"]}>
        <p className={estilos["total"]}>
          <span>{textos.total}</span>
          <strong>{formatearImporte(pendiente.total)}</strong>
        </p>
        {envio.estado.tipo === "rechazado" ? (
          <>
            <Aviso tono="peligro">{textos.noSePudo}</Aviso>
            <ErrorDeRespuesta error={envio.estado.rechazo} />
          </>
        ) : null}
        {inesperado === null ? null : <ErrorDeRespuesta error={inesperado} />}
      </div>
      <div className={estilos["pie"]}>
        <RevisarSiEntro value={revisar}>
          <AvisoDeEnvio operacion={pendiente.operacion} envio={envio} />
        </RevisarSiEntro>
        {envio.estado.tipo === "rechazado" ? null : (
          <Boton
            ancho="completo"
            deshabilitado={envio.apagado}
            motivo={envio.motivoDelBoton}
            enviando={envio.enCurso}
            textoEnviando={textos.enviando}
            alTocar={() => {
              enviar(pendiente.pedido);
            }}
          >
            {pendiente.rotulo}
          </Boton>
        )}
      </div>
    </section>
  );
}
