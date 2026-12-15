"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import type { Respuesta } from "../../../../../src/capacidades/experiencia/respuesta";
import { texto } from "../../../../../src/capacidades/vocabulario/vocabulario";
import { Boton } from "../../componentes/Boton.cliente";
import { Selector } from "../../componentes/Selector";
import { ErrorDelDetalle } from "../../patrones/ErrorDelDetalle";
import { RegionDeEstado } from "../../patrones/RegionDeEstado";
import { Pila } from "../../primitivas/Pila";
import { Texto } from "../../primitivas/Texto";
import estilos from "./TraerDesdeArca.module.css";
import type { PantallaDeTraerArmada } from "./modelo-de-traer-desde-arca";
import type { OfertaDeAccion } from "./modelo-de-puntos-de-venta";
import { useEnvioFijado } from "./useEnvioFijado";

type Accion = (pedido: unknown) => Promise<Respuesta<unknown>>;

export type PropsDeTraerDesdeArca = Readonly<{
  armado: PantallaDeTraerArmada;
  emisorId: string;
  /** Las sucursales ABIERTAS de la empresa (una cerrada no se ofrece para un punto de venta nuevo, D-79). */
  sucursales: readonly Readonly<{ valor: string; etiqueta: string }>[];
  /** El alta de un punto de venta que ya existe (la misma de «Nuevo punto de venta»): «Agregar» manda lo mismo, con el número que dice ARCA. */
  crear: Accion;
  rutaDelCertificado: string;
  /** Qué deja hacer hoy el servidor: solo una ayuda, el guard decide. */
  oferta: OfertaDeAccion;
}>;

/**
 * «Traer desde ARCA» (DEC-FIS-050): los puntos de venta que ARCA tiene para facturar por web services y Pedernal todavía no, cada uno con su selector de
 * sucursal y «Agregar». Agregar es el alta de siempre, con el número que dice ARCA: nace en pruebas y sin domicilio. El pedido lleva un id que genera esta
 * pantalla al abrirse y se fija en el primer toque (`useEnvioFijado`): dos toques seguidos o un reintento tras un corte son UN punto de venta.
 */
export function TraerDesdeArca({
  armado,
  emisorId,
  sucursales,
  crear,
  rutaDelCertificado,
  oferta,
}: PropsDeTraerDesdeArca) {
  const router = useRouter();
  return (
    <Pila separacion={4}>
      {armado.sinConsultar === null ? null : (
        <Pila separacion={3}>
          <Texto>{armado.sinConsultar.mensaje}</Texto>
          <div className={estilos["acciones"]}>
            {armado.sinConsultar.ofreceCargarCertificado ? (
              <Boton
                variante="primaria"
                alTocar={() => {
                  router.push(rutaDelCertificado);
                }}
              >
                {texto({}, "fiscal.pantalla.config_cert_cargar")}
              </Boton>
            ) : null}
            <Boton
              variante="secundaria"
              alTocar={() => {
                router.refresh();
              }}
            >
              {texto({}, "fiscal.pantalla.activar_revisar")}
            </Boton>
          </div>
        </Pila>
      )}
      {armado.filas.length === 0 ? null : (
        <Pila separacion={3}>
          <Texto>{armado.textoDeDisponibles}</Texto>
          <ul className={estilos["filas"]}>
            {armado.filas.map((fila) => (
              <li key={fila.numero}>
                <FilaParaTraer
                  numero={fila.numero}
                  texto={fila.texto}
                  emisorId={emisorId}
                  sucursales={sucursales}
                  crear={crear}
                  oferta={oferta}
                />
              </li>
            ))}
          </ul>
        </Pila>
      )}
      {armado.vacio === null ? null : (
        <Pila separacion={3}>
          <Texto>{armado.vacio.mensaje}</Texto>
          <Texto variante="suave">{armado.vacio.avisoEnLinea}</Texto>
        </Pila>
      )}
      {armado.yaEstan === null ? null : <Texto variante="suave">{armado.yaEstan}</Texto>}
      {armado.quedaEnPruebas === null ? null : (
        <Texto variante="suave">{armado.quedaEnPruebas}</Texto>
      )}
    </Pila>
  );
}

type PropsDeLaFila = Readonly<{
  numero: number;
  texto: string;
  emisorId: string;
  sucursales: PropsDeTraerDesdeArca["sucursales"];
  crear: Accion;
  oferta: OfertaDeAccion;
}>;

function FilaParaTraer({
  numero,
  texto: numeroConFormato,
  emisorId,
  sucursales,
  crear,
  oferta,
}: PropsDeLaFila) {
  const router = useRouter();
  // El id del punto de venta nace con la fila y NO cambia mientras la pantalla esté abierta: repetir «Agregar» (doble toque, reintento) es el mismo alta.
  const [id] = useState(() => crypto.randomUUID());
  const [sucursalId, setSucursalId] = useState(
    sucursales.length === 1 ? (sucursales[0]?.valor ?? "") : "",
  );
  const envio = useEnvioFijado<object, unknown>(crear);
  const rechazo = envio.envio.estado.tipo === "rechazado" ? envio.envio.estado.rechazo : null;
  const hecho = envio.envio.estado.tipo === "hecho";
  const incierto = envio.envio.estado.tipo === "incierto";
  useEffect(() => {
    if (hecho) router.refresh();
  }, [hecho, router]);

  return (
    <div className={estilos["fila"]}>
      <RegionDeEstado urgencia="cortes" ocupada={envio.envio.enCurso}>
        {incierto ? texto({}, "conexion.verificando") : null}
      </RegionDeEstado>
      <span className={estilos["numero"]}>{numeroConFormato}</span>
      <Selector
        etiqueta={texto({}, "fiscal.pantalla.listado_rotulo_sucursal")}
        nombre={`sucursal-${numero}`}
        valor={sucursalId}
        alCambiar={setSucursalId}
        opciones={sucursales}
        {...(sucursalId === ""
          ? { textoDeElegir: texto({}, "error.fiscal_sucursal_no_elegida") }
          : {})}
        deshabilitado={envio.envio.enCurso || incierto}
        dato="sucursal-de-punto-de-venta-traido-de-arca"
      />
      <Boton
        variante="primaria"
        enviando={envio.envio.enCurso}
        textoEnviando={texto({}, "fiscal.pantalla.config_pv_guardando")}
        deshabilitado={
          !oferta.permitida || sucursalId === "" || (!envio.envio.enCurso && envio.envio.bloqueado)
        }
        motivo={oferta.permitida ? envio.envio.motivoQueNoPuede : (oferta.motivo ?? undefined)}
        alTocar={() => {
          envio.enviarCon({ id, emisorId, sucursalId, numero });
        }}
      >
        {texto({}, "fiscal.pantalla.config_pv_traer_agregar")}
      </Boton>
      {rechazo === null ? null : <ErrorDelDetalle error={rechazo} />}
    </div>
  );
}
