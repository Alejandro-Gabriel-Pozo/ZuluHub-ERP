"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, useId } from "react";
import type { ErrorPublico, Respuesta } from "../../../../../src/capacidades/experiencia/respuesta";
import { Aviso } from "../../componentes/Aviso";
import { Boton } from "../../componentes/Boton.cliente";
import { CampoImporte } from "../../componentes/CampoImporte";
import { EnlaceDeAccion } from "../../componentes/EnlaceDeAccion";
import { Selector } from "../../componentes/Selector";
import { ErrorDeRespuesta } from "../../patrones/ErrorDeRespuesta";
import { formatearImporte } from "../../patrones/formato-fiscal";
import { useEnvioDelPedido } from "../cobrar/useEnvioDelPedido.cliente";
import estilos from "./CuentaCorriente.module.css";
import {
  creditosParaElegir,
  deudasParaElegir,
  nombreDeLaDeuda,
  nombreDeLaSena,
  pedidoDeAplicar,
  pedidoDeDeshacer,
  sePuedeAplicar,
  topeSuperado,
  type HojaDeSaldoAFavor,
} from "./modelo-de-saldo-a-favor";
import { HojaDeDeshacerLaSena } from "./HojaDeDeshacerLaSena.cliente";
import { topeDeLaDeuda, topeDelSaldoAFavor } from "./textos-de-cobrar-deuda";
import type { TextosDeSaldoAFavor } from "./textos-de-saldo-a-favor";

type Hecho = Readonly<{ yaExistia: boolean }>;
type Accion = (pedido: unknown) => Promise<Respuesta<Hecho>>;
type TextosDeConexion = Readonly<{
  sinConexion: string;
  verificando: string;
  enviando: string;
}>;

export type PropsDePantallaDeSaldoAFavor = Readonly<{
  hoja: HojaDeSaldoAFavor;
  textos: TextosDeSaldoAFavor;
  conexion: TextosDeConexion;
  /** `cuenta_corriente.aplicar_saldo_a_favor`: sin él, «Aplicar» sale apagado. Ayuda: el servidor decide. */
  puedeAplicar: boolean;
  /** `cuenta_corriente.deshacer_saldo_a_favor` (gerente o administrador): sin él, «Deshacer» sale apagado. */
  puedeDeshacer: boolean;
  /** Por qué «Deshacer» está apagado (nombra el permiso que falta); `null` si se puede o no se sabe. */
  motivoSinDeshacer?: string | null | undefined;
  aplicar: Accion;
  deshacer: Accion;
  /** `cuenta_corriente.deshacer_sena_aplicada`: sin él, «Deshacer» de una seña sale apagado con su motivo. */
  ofertaDeDeshacerSena?: Readonly<{ puede: boolean; motivo: string | null }> | undefined;
  deshacerSena?: Accion | undefined;
  /** La ficha de la cuenta, para quien puede verla; `null` sin ese permiso (no se ofrece). */
  hrefDeLaFicha: string | null;
  esperaEntreVerificacionesMs?: number | undefined;
}>;

/** Al terminar bien, la página se vuelve a leer del servidor: el saldo a favor, las deudas y las aplicaciones son los de la base, no una cuenta de la pantalla. */
function useRefrescarAlTerminar(hecho: boolean) {
  const router = useRouter();
  useEffect(() => {
    if (hecho) router.refresh();
  }, [hecho, router]);
}

/** Lo que se había elegido y el rechazo del servidor: sobreviven a la relectura de la hoja. */
type Conservado = Readonly<{
  rechazo: ErrorPublico;
  creditoId: string;
  cargoId: string;
  importe: string;
}>;

/**
 * Cada hoja releída (otro saldo u otra aplicación) es un formulario nuevo, con su clave de idempotencia nueva. Si el servidor había rechazado (por ejemplo, porque otra persona usó el saldo), el
 * formulario nuevo conserva lo elegido y deja el rechazo a la vista: sin eso, quedaría vacío y parecería que se aplicó. Se olvida en el próximo envío.
 */
export function PantallaDeSaldoAFavor(props: PropsDePantallaDeSaldoAFavor) {
  const [conservado, setConservado] = useState<Conservado | null>(null);
  // El aviso de «otra persona ya cambió esta seña» vive acá arriba: sobrevive a la relectura, aunque el renglón ya no esté.
  const [senaCambiada, setSenaCambiada] = useState<ErrorPublico | null>(null);
  const { hoja } = props;
  return (
    <HojaDelSaldo
      key={`${hoja.saldoAFavor.monto}-${String(hoja.aplicaciones.length)}`}
      {...props}
      conservado={conservado}
      conservar={setConservado}
      senaCambiada={senaCambiada}
      alCambiarLaSena={setSenaCambiada}
    />
  );
}

/**
 * «Aplicar saldo a favor» (T1b-2b; maqueta T1b-2, B): el saldo a favor del cliente, la deuda a la que se aplica, el importe y «Aplicar»; debajo, cada aplicación vigente con «Deshacer». El saldo a favor
 * que se usa lo elige quien cobra (siempre a mano) y lo que se deshace lo decide el servidor. Cada envío lleva su clave de idempotencia (un doble clic o un reintento no aplica ni deshace dos veces) y, al terminar, la página se relee.
 */
function HojaDelSaldo({
  hoja,
  textos,
  conexion,
  puedeAplicar,
  puedeDeshacer,
  motivoSinDeshacer,
  aplicar,
  deshacer,
  hrefDeLaFicha,
  esperaEntreVerificacionesMs,
  conservado,
  conservar,
  ofertaDeDeshacerSena,
  deshacerSena,
  senaCambiada,
  alCambiarLaSena,
}: PropsDePantallaDeSaldoAFavor &
  Readonly<{
    conservado: Conservado | null;
    conservar: (c: Conservado | null) => void;
    senaCambiada: ErrorPublico | null;
    alCambiarLaSena: (error: ErrorPublico) => void;
  }>) {
  const senas = deshacerSena === undefined ? [] : (hoja.senas ?? []);
  const idDelTitulo = useId();
  const creditos = creditosParaElegir(hoja);
  const deudas = deudasParaElegir(hoja, textos);
  // Siempre a mano: aunque haya un solo saldo a favor, queda sin elegir hasta que la persona lo elige (DEC-CCL-017).
  const sigue = (opciones: readonly Readonly<{ valor: string }>[], valor: string | undefined) =>
    opciones.some((o) => o.valor === valor) ? valor : undefined;
  const [creditoId, setCreditoId] = useState(() => sigue(creditos, conservado?.creditoId) ?? "");
  const [cargoId, setCargoId] = useState(
    () =>
      sigue(deudas, conservado?.cargoId) ?? (deudas.length === 1 ? (deudas[0]?.valor ?? "") : ""),
  );
  const [importe, setImporte] = useState(conservado?.importe ?? "");
  const { envio, enviar, inesperado } = useEnvioDelPedido<Hecho>({
    mandar: aplicar,
    textos: conexion,
    esperaEntreVerificacionesMs,
  });
  const hecho = envio.estado.tipo === "hecho";
  // También tras un rechazo: otra persona pudo haber usado el saldo, y lo que se muestra tiene que ser lo de la base.
  const rechazo = envio.estado.tipo === "rechazado" ? envio.estado.rechazo : null;
  useEffect(() => {
    if (rechazo !== null) conservar({ rechazo, creditoId, cargoId, importe });
  }, [rechazo, creditoId, cargoId, importe, conservar]);
  useRefrescarAlTerminar(hecho || rechazo !== null);
  const aLaVista = rechazo ?? (envio.enCurso || hecho ? null : (conservado?.rechazo ?? null));
  const excedido = topeSuperado(hoja, creditoId, cargoId, importe);
  const congelado = envio.enCurso || envio.estado.tipo === "incierto" || hecho;
  const puede = sePuedeAplicar({ hoja, puede: puedeAplicar, creditoId, cargoId, importe });

  return (
    <div className={estilos["cuerpo"]}>
      <dl className={estilos["condiciones"]}>
        <div>
          <dt>{textos.saldoAFavor}</dt>
          <dd>{formatearImporte(hoja.saldoAFavor.monto)}</dd>
        </div>
      </dl>
      <Selector
        dato="saldo-a-favor-a-aplicar"
        etiqueta={textos.saldoAFavor}
        textoDeElegir={textos.sinElegir}
        valor={creditoId}
        alCambiar={setCreditoId}
        opciones={creditos}
        deshabilitado={congelado}
      />
      <Selector
        dato="cargo-a-aplicar-de-saldo-a-favor"
        etiqueta={textos.deuda}
        textoDeElegir={textos.sinElegir}
        valor={cargoId}
        alCambiar={setCargoId}
        opciones={deudas}
        deshabilitado={congelado}
      />
      <CampoImporte
        dato="importe-a-aplicar-de-saldo-a-favor"
        etiqueta={textos.importe}
        valor={importe}
        alCambiar={setImporte}
        deshabilitado={congelado}
      />
      {excedido === null ? null : (
        <Aviso tono="aviso">
          {(excedido.de === "SALDO" ? topeDelSaldoAFavor : topeDeLaDeuda)(
            formatearImporte(excedido.monto),
          )}
        </Aviso>
      )}
      {aLaVista === null ? null : <ErrorDeRespuesta error={aLaVista} />}
      {inesperado === null ? null : <ErrorDeRespuesta error={inesperado} />}
      <div className={estilos["acciones"]}>
        {hrefDeLaFicha === null ? null : (
          <EnlaceDeAccion href={hrefDeLaFicha} variante="secundaria">
            {textos.verCuenta}
          </EnlaceDeAccion>
        )}
        <Boton
          // Hecho, queda apagado hasta que la página se relea (otro toque sería otro intento, con otra clave: aplicaría dos veces).
          deshabilitado={!puede || hecho || envio.bloqueado}
          motivo={envio.motivoQueNoPuede}
          enviando={envio.enCurso}
          textoEnviando={conexion.enviando}
          alTocar={() => {
            if (!puede) return;
            conservar(null);
            enviar(pedidoDeAplicar(hoja, creditoId, cargoId, importe));
          }}
        >
          {textos.aplicar}
        </Boton>
      </div>
      {senaCambiada === null ? null : <ErrorDeRespuesta error={senaCambiada} />}
      {hoja.aplicaciones.length === 0 && senas.length === 0 ? null : (
        <section>
          <h2 id={idDelTitulo}>{textos.aplicado}</h2>
          {/* La tabla se desliza sola (no la página): la zona recibe el foco para moverla con el teclado y se nombra con su título. */}
          <div
            className={estilos["contenedorDeTabla"]}
            role="region"
            aria-labelledby={idDelTitulo}
            tabIndex={0}
          >
            <table className={estilos["tabla"]}>
              <thead>
                <tr>
                  <th scope="col">{textos.movimiento}</th>
                  <th scope="col" className={estilos["numerica"]}>
                    {textos.importe}
                  </th>
                  <th scope="col">
                    <span className={estilos["suave"]}>{textos.deshacer}</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {hoja.aplicaciones.map((a) => (
                  <FilaDeAplicacion
                    key={`${a.creditoId}-${a.cargoId}`}
                    hoja={hoja}
                    aplicacion={a}
                    textos={textos}
                    conexion={conexion}
                    puede={puedeDeshacer}
                    motivo={motivoSinDeshacer}
                    deshacer={deshacer}
                    alMandar={() => {
                      conservar(null);
                    }}
                    esperaEntreVerificacionesMs={esperaEntreVerificacionesMs}
                  />
                ))}
                {deshacerSena === undefined
                  ? null
                  : senas.map((sena) => (
                      // Con otro importe es otro renglón (y otra clave de idempotencia).
                      <tr key={`${sena.senaId}-${sena.cargoId}-${sena.importe.monto}`}>
                        <td>{nombreDeLaSena(sena, textos)}</td>
                        <td className={estilos["numerica"]}>
                          {formatearImporte(sena.importe.monto)}
                        </td>
                        <td>
                          <HojaDeDeshacerLaSena
                            sena={sena}
                            textos={textos}
                            puede={ofertaDeDeshacerSena?.puede === true}
                            motivoSinPermiso={ofertaDeDeshacerSena?.motivo ?? null}
                            sinConexion={conexion.sinConexion}
                            deshacer={deshacerSena}
                            alCambiarPorOtro={alCambiarLaSena}
                          />
                        </td>
                      </tr>
                    ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}

function FilaDeAplicacion({
  hoja,
  aplicacion,
  textos,
  conexion,
  puede,
  motivo,
  deshacer,
  alMandar,
  esperaEntreVerificacionesMs,
}: Readonly<{
  hoja: HojaDeSaldoAFavor;
  aplicacion: HojaDeSaldoAFavor["aplicaciones"][number];
  textos: TextosDeSaldoAFavor;
  conexion: TextosDeConexion;
  puede: boolean;
  motivo: string | null | undefined;
  deshacer: Accion;
  alMandar: () => void;
  esperaEntreVerificacionesMs: number | undefined;
}>) {
  const { envio, enviar, inesperado } = useEnvioDelPedido<Hecho>({
    mandar: deshacer,
    textos: conexion,
    esperaEntreVerificacionesMs,
  });
  const hecho = envio.estado.tipo === "hecho";
  useRefrescarAlTerminar(hecho);
  return (
    <tr>
      <td>{nombreDeLaDeuda(aplicacion.deuda, textos)}</td>
      <td className={estilos["numerica"]}>{formatearImporte(aplicacion.importe.monto)}</td>
      <td>
        <Boton
          variante="secundaria"
          deshabilitado={!puede || hecho || envio.bloqueado}
          motivo={puede ? envio.motivoQueNoPuede : (motivo ?? undefined)}
          enviando={envio.enCurso}
          textoEnviando={conexion.enviando}
          alTocar={() => {
            if (!puede) return;
            alMandar();
            enviar(pedidoDeDeshacer(hoja, aplicacion));
          }}
        >
          {textos.deshacer}
        </Boton>
        {envio.estado.tipo === "rechazado" ? (
          <ErrorDeRespuesta error={envio.estado.rechazo} />
        ) : null}
        {inesperado === null ? null : <ErrorDeRespuesta error={inesperado} />}
      </td>
    </tr>
  );
}
