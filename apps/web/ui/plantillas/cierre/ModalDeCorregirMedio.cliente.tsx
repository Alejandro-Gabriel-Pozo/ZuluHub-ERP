"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import type { ErrorPublico, Respuesta } from "../../../../../src/capacidades/experiencia/respuesta";
import { texto } from "../../../../../src/capacidades/vocabulario/vocabulario";
import { Boton } from "../../componentes/Boton.cliente";
import { Campo } from "../../componentes/Campo";
import { Selector } from "../../componentes/Selector";
import { ErrorDelDetalle } from "../../patrones/ErrorDelDetalle";
import { Superposicion } from "../../patrones/Superposicion";
import { useEsperaTrasElAviso } from "../../patrones/useEsperaTrasElAviso";
import { BotonDeAccionDelCierre, type AccionDelCierre } from "./BotonDeAccionDelCierre.cliente";
import type { CobroVisto, MedioVisto, ModeloDelCierre } from "./modelo-del-cierre";
import estilos from "./PantallaDelCierre.module.css";

type Props = Readonly<{
  /** El cobro como se veía al abrir la hoja. */
  cobro: CobroVisto;
  /** La última lectura del día: de acá salen el cobro releído y los medios. */
  modelo: Pick<ModeloDelCierre, "cobros" | "medios">;
  corregir: AccionDelCierre;
  /** Se corrigió (o ya estaba corregido con esta clave): la pantalla cierra el diálogo y vuelve a leer el día. */
  alCorregir: () => void;
  alCancelar: () => void;
}>;

/** Los medios que se ofrecen: todos los activos menos el vigente del cobro, salvo que tenga más de una cuenta (se puede pasar de una cuenta a otra del mismo medio). */
function mediosOfrecidos(cobro: CobroVisto, medios: readonly MedioVisto[]): readonly MedioVisto[] {
  return medios.filter((m) => m.medioDePagoId !== cobro.medioDePagoId || m.cuentas.length > 1);
}

/**
 * «Corregir medio» de UN cobro (maqueta aceptada, DDD:183): el resumen del cobro, el «Medio correcto», la «Cuenta de cobro» (si el medio admite cuentas, con la opción «Sin cuenta») y el «Motivo»,
 * obligatorio. «Guardar» queda apagado sin motivo. El medio y la cuenta son una elección cerrada que ofrece el servidor (los activos y compatibles); qué par es válido lo decide el caso de uso
 * al guardar, y el cobro original no cambia. Idempotente: la clave del intento la pone `BotonDeAccionDelCierre`. Si el servidor rechaza, el aviso se ve acá y el diálogo sigue abierto.
 * Si otra persona cambió el cobro, `modelo` lo trae releído: se muestra lo nuevo, lo escrito se conserva, el medio elegido se descarta solo si dejó de ofrecerse (no se reemplaza por otro) y
 * «Guardar» no cuenta un doble toque sobre lo que todavía no se leyó.
 */
export function ModalDeCorregirMedio(props: Props) {
  const { modelo, corregir, alCorregir, alCancelar } = props;
  const cobro = modelo.cobros?.find((c) => c.cobroId === props.cobro.cobroId) ?? props.cobro;
  const medios = modelo.medios;
  const router = useRouter();
  const opciones = mediosOfrecidos(cobro, medios);
  const [medioId, setMedioId] = useState(opciones[0]?.medioDePagoId ?? "");
  const [cuentaId, setCuentaId] = useState("");
  const [motivo, setMotivo] = useState("");
  const [error, setError] = useState<ErrorPublico | null>(null);
  const elegido = opciones.find((m) => m.medioDePagoId === medioId);
  const cuentas = elegido?.cuentas ?? [];
  // Un aviso nuevo, o el cobro releído con otro medio mientras el aviso está a la vista, abre la espera.
  const aviso = useMemo(
    () => (error === null ? null : { error, medio: cobro.medio }),
    [error, cobro.medio],
  );
  const enEspera = useEsperaTrasElAviso(aviso);

  const responder = (respuesta: Respuesta<unknown>) => {
    if (respuesta.ok) alCorregir();
    else {
      setError(respuesta.error);
      // La pantalla de atrás se vuelve a leer: puede haber cambiado por lo mismo que la rechazó.
      router.refresh();
    }
  };

  return (
    <Superposicion
      abierta
      proposito="editar"
      titulo={texto({}, "cierre.corregir_medio")}
      alCerrar={alCancelar}
      cerrable
      etiquetaDeCerrar={texto({}, "vidriera.producto.cerrar")}
    >
      <div className={estilos["formulario"]}>
        <p>
          {cobro.importe} · {cobro.medio}
        </p>
        <Selector
          dato="medio-de-cobro"
          etiqueta={texto({}, "cierre.medio_correcto")}
          valor={elegido === undefined ? "" : medioId}
          alCambiar={(valor) => {
            setMedioId(valor);
            setCuentaId("");
          }}
          textoDeElegir={elegido === undefined ? texto({}, "catalogo.dato.sin_elegir") : undefined}
          opciones={opciones.map((m) => ({ valor: m.medioDePagoId, etiqueta: m.titulo }))}
        />
        {cuentas.length === 0 ? null : (
          <Selector
            dato="cuenta-de-cobro"
            etiqueta={texto({}, "ventas.cobro.cuenta_de_cobro")}
            valor={cuentaId}
            alCambiar={setCuentaId}
            textoDeElegir={texto({}, "caja.sin_cuenta")}
            opciones={cuentas.map((c) => ({ valor: c.id, etiqueta: c.nombre }))}
          />
        )}
        <Campo
          dato="motivo-de-correccion-de-medio"
          etiqueta={texto({}, "ventas.ticket.motivo")}
          valor={motivo}
          alCambiar={setMotivo}
        />
        {error === null ? null : <ErrorDelDetalle error={error} />}
        <div className={estilos["botones"]}>
          <Boton variante="secundaria" ancho="completo" alTocar={alCancelar}>
            {texto({}, "catalogo.accion.cancelar")}
          </Boton>
          <BotonDeAccionDelCierre
            deshabilitado={motivo.trim() === "" || elegido === undefined || !cobro.puedeCorregir}
            puedeEnviar={() => !enEspera()}
            accion={corregir}
            conClave
            armarPedido={() => ({
              cobroId: cobro.cobroId,
              medioDestinoId: medioId,
              cuentaDestinoId: cuentaId === "" ? null : cuentaId,
              medioVistoId: cobro.medioDePagoId,
              cuentaVistaId: cobro.cuentaDeCobroId,
              motivo,
            })}
            alResponder={responder}
          >
            {texto({}, "caja.accion.guardar")}
          </BotonDeAccionDelCierre>
        </div>
      </div>
    </Superposicion>
  );
}
