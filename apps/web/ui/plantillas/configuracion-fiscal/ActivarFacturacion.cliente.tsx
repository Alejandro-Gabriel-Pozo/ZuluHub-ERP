"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import type { Respuesta } from "../../../../../src/capacidades/experiencia/respuesta";
import { texto } from "../../../../../src/capacidades/vocabulario/vocabulario";
import { Boton } from "../../componentes/Boton.cliente";
import { Insignia } from "../../componentes/Insignia";
import { ErrorDelDetalle } from "../../patrones/ErrorDelDetalle";
import { RegionDeEstado } from "../../patrones/RegionDeEstado";
import { Pila } from "../../primitivas/Pila";
import { Texto } from "../../primitivas/Texto";
import estilos from "./ActivarFacturacion.module.css";
import type { DetalleArmado, PantallaDeActivarArmada } from "./modelo-de-activar-facturacion";
import type { OfertaDeAccion } from "./modelo-de-puntos-de-venta";
import { PasarAProduccion } from "./PasarAProduccion.cliente";
import { useEnvioFijado } from "./useEnvioFijado";

type Accion = (pedido: unknown) => Promise<Respuesta<unknown>>;

export type PropsDeActivarFacturacion = Readonly<{
  armado: PantallaDeActivarArmada;
  punto: Readonly<{ id: string; version: number }>;
  /** La edición del punto de venta (la misma de «Editar»): «Usar {número}» le manda solo el número. */
  editar: Accion;
  cambiarAmbiente: Accion;
  /** Adónde lleva «Cargar certificado», «Datos fiscales» y el detalle del punto de venta cuando ya pasó. */
  rutas: Readonly<{ certificado: string; datosFiscales: string; detalle: string }>;
  /** Qué deja hacer hoy el servidor: solo una ayuda, el guard decide. */
  ofertaDePasar: OfertaDeAccion;
  ofertaDeUsar: OfertaDeAccion;
}>;

/**
 * «Activar facturación» (DEC-FIS-049): lo que el servidor revisó al abrirse (certificado, servicio y punto de venta), solo lectura. La primera
 * falla se abre con su mensaje y, si corresponde, la ruta en ARCA; las demás quedan «Pendiente». «Revisar de nuevo» pide otra vez la pantalla al
 * servidor (que no pregunta a ARCA más de una vez cada tanto). «Copiar» arma lo que falta para mandárselo al contador. «Usar {número}» edita el punto
 * de venta con ese número. «Pasar a producción» se enciende con los tres pasos listos, pero el servidor lo vuelve a verificar al pasar (D-77).
 */
export function ActivarFacturacion({
  armado,
  punto,
  editar,
  cambiarAmbiente,
  rutas,
  ofertaDePasar,
  ofertaDeUsar,
}: PropsDeActivarFacturacion) {
  const router = useRouter();
  const [revisando, iniciarRevision] = useTransition();
  const usar = useEnvioFijado<{ numero: number }, unknown>((p) =>
    editar({ puntoDeVentaId: punto.id, versionEsperada: punto.version, numero: p.numero }),
  );
  const rechazoDeUsar = usar.envio.estado.tipo === "rechazado" ? usar.envio.estado.rechazo : null;
  const usarHecho = usar.envio.estado.tipo === "hecho";
  useEffect(() => {
    if (usarHecho) router.refresh();
  }, [usarHecho, router]);

  const revisar = () => {
    iniciarRevision(() => {
      router.refresh();
    });
  };

  return (
    <Pila separacion={4}>
      <RegionDeEstado urgencia="cortes" ocupada={revisando || usar.envio.enCurso}>
        {revisando ? texto({}, "fiscal.pantalla.activar_revisando") : null}
      </RegionDeEstado>
      {armado.avisoDeArca === null ? null : (
        <Pila separacion={3}>
          <Texto>{armado.avisoDeArca.mensaje}</Texto>
          <div>
            <Boton variante="primaria" deshabilitado={revisando} alTocar={revisar}>
              {texto({}, "fiscal.pantalla.activar_revisar")}
            </Boton>
          </div>
        </Pila>
      )}
      <ol className={estilos["pasos"]}>
        {armado.pasos.map((paso) => (
          <li key={paso.clave} className={estilos["paso"]}>
            <div className={estilos["cabecera"]}>
              <span className={estilos["nombre"]}>{paso.nombre}</span>
              <Insignia tono={paso.tono}>
                {revisando ? texto({}, "fiscal.pantalla.activar_revisando") : paso.textoDelEstado}
              </Insignia>
            </div>
            {paso.detalle === null ? null : (
              <DetalleDeLaFalla
                detalle={paso.detalle}
                revisando={revisando}
                alRevisar={revisar}
                rutas={rutas}
                alCargarCertificado={() => {
                  router.push(rutas.certificado);
                }}
              >
                {paso.clave === "PUNTO_DE_VENTA" && armado.paraUsar.length > 0 ? (
                  <Pila separacion={3}>
                    <Texto>{armado.textoDeDisponibles}</Texto>
                    {rechazoDeUsar === null ? null : <ErrorDelDetalle error={rechazoDeUsar} />}
                    <div className={estilos["acciones"]}>
                      {armado.paraUsar.map((p) => (
                        <Boton
                          key={p.numero}
                          variante="secundaria"
                          enviando={usar.envio.enCurso}
                          deshabilitado={
                            !ofertaDeUsar.permitida || (!usar.envio.enCurso && usar.envio.bloqueado)
                          }
                          motivo={
                            ofertaDeUsar.permitida
                              ? usar.envio.motivoQueNoPuede
                              : (ofertaDeUsar.motivo ?? undefined)
                          }
                          alTocar={() => {
                            usar.enviarCon({ numero: p.numero });
                          }}
                        >
                          {p.texto}
                        </Boton>
                      ))}
                    </div>
                  </Pila>
                ) : null}
              </DetalleDeLaFalla>
            )}
          </li>
        ))}
      </ol>
      <div className={estilos["pie"]}>
        <PasarAProduccion
          punto={punto}
          cambiarAmbiente={cambiarAmbiente}
          oferta={ofertaDePasar}
          apagado={!armado.puedePasar}
          alTerminarBien={() => {
            router.push(rutas.detalle);
          }}
        />
      </div>
    </Pila>
  );
}

type PropsDelDetalle = Readonly<{
  detalle: DetalleArmado;
  revisando: boolean;
  alRevisar: () => void;
  alCargarCertificado: () => void;
  rutas: PropsDeActivarFacturacion["rutas"];
  children?: React.ReactNode;
}>;

/** La falla de un paso: su mensaje, lo que ARCA tiene que mostrar y los botones que corresponden. */
function DetalleDeLaFalla({
  detalle,
  revisando,
  alRevisar,
  alCargarCertificado,
  rutas,
  children,
}: PropsDelDetalle) {
  const router = useRouter();
  const [copiado, setCopiado] = useState(false);
  return (
    <Pila separacion={3}>
      <Texto>{detalle.mensaje}</Texto>
      {children}
      {detalle.avisoEnLinea === null ? null : <Texto>{detalle.avisoEnLinea}</Texto>}
      {detalle.avisoEnLinea === null ? null : (
        <div className={estilos["condicion"]}>
          <span>
            {texto({}, "fiscal.pantalla.config_df_condicion_iva")}
            {detalle.condicion === null ? "" : `: ${detalle.condicion}`}
          </span>
          <Boton
            variante="secundaria"
            alTocar={() => {
              router.push(rutas.datosFiscales);
            }}
          >
            {texto({}, "fiscal.pantalla.config_fila_datos_fiscales")}
          </Boton>
        </div>
      )}
      {detalle.rutas.map((ruta) => (
        <Pila key={ruta.camino} separacion={2}>
          <span className={estilos["donde"]}>
            {texto({}, "fiscal.pantalla.activar_en_arca")}
            {ruta.rotulo === null ? "" : ` ${ruta.rotulo}`}
          </span>
          <p className={estilos["ruta"]}>{ruta.camino}</p>
        </Pila>
      ))}
      <div className={estilos["acciones"]}>
        {detalle.botones.includes("CARGAR_CERTIFICADO") ? (
          <Boton variante="primaria" alTocar={alCargarCertificado}>
            {texto({}, "fiscal.pantalla.config_cert_cargar")}
          </Boton>
        ) : null}
        {detalle.botones.includes("REVISAR") ? (
          <Boton variante="primaria" deshabilitado={revisando} alTocar={alRevisar}>
            {texto({}, "fiscal.pantalla.activar_revisar")}
          </Boton>
        ) : null}
        {detalle.botones.includes("COPIAR") ? (
          <Boton
            variante="secundaria"
            alTocar={() => {
              // Sin permiso el navegador rechaza y sin contexto seguro (http) ni existe `navigator.clipboard`: lo que falta sigue a la vista.
              navigator.clipboard?.writeText(detalle.paraCopiar).then(
                () => {
                  setCopiado(true);
                },
                () => undefined,
              );
            }}
          >
            {texto({}, "fiscal.pantalla.config_cert_copiar")}
            {copiado ? " ✓" : ""}
          </Boton>
        ) : null}
      </div>
    </Pila>
  );
}
