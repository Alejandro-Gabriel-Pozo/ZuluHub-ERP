"use client";

import { useState } from "react";
import { Boton } from "../../componentes/Boton.cliente";
import { Campo } from "../../componentes/Campo";
import { CampoImporte } from "../../componentes/CampoImporte";
import { Texto } from "../../primitivas/Texto";
import {
  HojaDeAccionConMotivo,
  type ResultadoDeHoja,
} from "../../patrones/HojaDeAccionConMotivo.cliente";
import estilos from "./Reserva.module.css";

export type TextosDeResolverLaSena = Readonly<{
  titulo: string;
  retener: string;
  dejarAFavor: string;
  propuesto: string;
  anular: string;
  importe: string;
  motivo: string;
  cancelar: string;
  cerrar: string;
  sinConexion: string;
}>;

type Accion = (previo: ResultadoDeHoja, datos: FormData) => Promise<ResultadoDeHoja>;

/**
 * «Retener» o «Dejar a favor del cliente» la seña de una cancelada (DEC-RES-134 y 135). La hoja del destino que propone la política abre con ese importe: confirmarlo tal cual no pide motivo; otro
 * importe, o el otro destino, sí. La clave del intento la fija la página (un doble toque es UNA sola resolución); permisos, tope y propuesta los vuelve a decidir el servidor.
 */
export function HojaDeResolverLaSena({
  accion,
  tipo,
  detalle,
  propuesto,
  textos,
  ofrecida,
  sinPermiso,
}: Readonly<{
  accion: Accion;
  tipo: "RETENCION" | "A_FAVOR";
  /** La fecha y el importe de la seña, como se ven en la lista. */
  detalle: string;
  /** Lo que propone la política (texto decimal y con formato) y con qué destino. */
  propuesto: Readonly<{ importe: string; conFormato: string; destino: "RETENCION" | "A_FAVOR" }>;
  textos: TextosDeResolverLaSena;
  /** En `false` no hay botón, y una hoja ya abierta sigue mostrando por qué se rechazó. */
  ofrecida: boolean;
  /** A quién pedirlo, si quien mira no puede: el botón sale apagado diciéndolo (DEC-PAN-138). */
  sinPermiso: string | null;
}>) {
  // Lo propuesto es de un solo destino: el otro abre vacío y confirmar con él es apartarse.
  const sugerido =
    tipo === propuesto.destino && /[1-9]/.test(propuesto.importe) ? propuesto.importe : "";
  const [importe, setImporte] = useState(sugerido);
  const comoSePropone = sugerido !== "" && importe === sugerido;
  const boton = tipo === "RETENCION" ? textos.retener : textos.dejarAFavor;
  if (sinPermiso !== null) {
    return ofrecida ? (
      <div className={estilos["hoja"]}>
        <Boton variante="secundaria" deshabilitado motivo={sinPermiso}>
          {boton}
        </Boton>
      </div>
    ) : null;
  }
  return (
    <HojaDeAccionConMotivo
      accion={accion}
      inicial={{ estado: "INICIAL" }}
      botonDeAbrir={boton}
      botonDeConfirmar={boton}
      tono="neutro"
      sinAbrir={!ofrecida}
      motivoOpcional={comoSePropone}
      incompleto={!/[1-9]/.test(importe)}
      titulo={textos.titulo}
      textos={{ cancelar: textos.cancelar, cerrar: textos.cerrar }}
      sinConexion={textos.sinConexion}
      campo={({ valor, alCambiar }) => (
        <>
          <Texto>{detalle}</Texto>
          <Texto variante="suave">{`${textos.propuesto}: ${
            propuesto.destino === "RETENCION" ? textos.retener : textos.dejarAFavor
          } ${propuesto.conFormato}`}</Texto>
          <CampoImporte
            dato="importe-de-resolucion-de-sena"
            etiqueta={textos.importe}
            nombre="importe"
            valor={importe}
            alCambiar={setImporte}
          />
          <Campo
            dato="motivo-de-resolucion-de-sena"
            etiqueta={textos.motivo}
            nombre="motivo"
            valor={valor}
            alCambiar={alCambiar}
          />
        </>
      )}
    />
  );
}

/** Anular una retención o un «a favor»: es un registro nuevo, con motivo; la seña vuelve a quedar pendiente. */
export function HojaDeAnularLaResolucion({
  accion,
  detalle,
  textos,
  sinPermiso,
}: Readonly<{
  accion: Accion;
  /** Qué se anula: «Retener $ x» o «Dejar a favor del cliente $ x». */
  detalle: string;
  textos: TextosDeResolverLaSena;
  sinPermiso: string | null;
}>) {
  if (sinPermiso !== null) {
    return (
      <div className={estilos["hoja"]}>
        <Texto>{detalle}</Texto>
        <Boton variante="secundaria" deshabilitado motivo={sinPermiso}>
          {textos.anular}
        </Boton>
      </div>
    );
  }
  // Cada «Anular» va junto a lo que anula: con retención y saldo a favor en la misma seña salían dos iguales.
  return (
    <div className={estilos["hoja"]}>
      <Texto>{detalle}</Texto>
      <HojaDeAccionConMotivo
        accion={accion}
        inicial={{ estado: "INICIAL" }}
        botonDeAbrir={textos.anular}
        botonDeConfirmar={textos.anular}
        varianteDeAbrir="secundaria"
        titulo={textos.titulo}
        textos={{ cancelar: textos.cancelar, cerrar: textos.cerrar }}
        sinConexion={textos.sinConexion}
        campo={({ valor, alCambiar }) => (
          <>
            <Texto>{detalle}</Texto>
            <Campo
              dato="motivo-de-resolucion-de-sena"
              etiqueta={textos.motivo}
              nombre="motivo"
              valor={valor}
              alCambiar={alCambiar}
            />
          </>
        )}
      />
    </div>
  );
}
