"use client";

import { useState, type ReactNode } from "react";
import { Boton } from "../../componentes/Boton.cliente";
import { Selector } from "../../componentes/Selector";
import { formatearImporte } from "../../patrones/formato-fiscal";
import { Pila } from "../../primitivas/Pila";
import { Texto } from "../../primitivas/Texto";
import {
  COBRO_CONSERVADO,
  COBRO_PENDIENTE,
  type ClaseDeLaCarga,
  type DatosDeLaCarga,
  type ValoresInicialesDeLaCarga,
} from "./modelo-de-carga-de-comprobante";
import { ClienteYTickets } from "./ClienteYTickets.cliente";
import type {
  ClienteParaElegir,
  ResultadoDeClientes,
  ResultadoDeTickets,
} from "./modelo-de-cliente-y-tickets";
import { SelectorDeCobros } from "./SelectorDeCobros.cliente";
import type { TextosDeLaCargaDeComprobante } from "./textos-de-la-carga-de-comprobante";
import {
  losQueSiguenDisponibles,
  repartir,
  type BuscarCobros,
  medioDeLosCobros,
  medioDelCobro,
  tituloDelCobro,
  type CobroElegido,
  type Reparto,
} from "./modelo-de-cobros";
import type { TextosDeCobros } from "./textos-de-cobros";

type PropsDeCobrosDelFormulario = Readonly<{
  elegidos: readonly CobroElegido[];
  alElegir: (elegidos: readonly CobroElegido[]) => void;
  /** Abre la hoja: la dibuja quien usa esta sección, FUERA del formulario (un Enter en su buscador no puede mandar «Guardar»). */
  alPedirElegir: () => void;
  /** Cuánto cubre cada uno con el total de ahora; `null` mientras no se pueda calcular el total. */
  reparto: Reparto | null;
  total: string;
  /** Si sin cobros hay que elegir el medio a mano (al corregir sin cobros previos se conserva el que tenía). */
  seElijeElMedio: boolean;
  textos: TextosDeCobros;
}>;

/**
 * «Cobros de esta factura» en la carga y la corrección (CVC-3; maqueta v14): los cobros elegidos con lo que cubre cada uno, el medio que sale de ellos y la diferencia contra la caja (informa, no bloquea).
 * Sin cobros dice que se elija el medio. Solo arma el pedido: el comprobante y los vínculos entran juntos al guardar.
 */
function CobrosDelFormulario({
  elegidos,
  alElegir,
  alPedirElegir,
  reparto,
  total,
  seElijeElMedio,
  textos,
}: PropsDeCobrosDelFormulario) {
  return (
    <Pila separacion={2}>
      <Texto>{textos.titulo}</Texto>
      {elegidos.length === 0 && seElijeElMedio ? <Texto>{textos.sinCobros}</Texto> : null}
      {elegidos.map((c) => {
        const medio = medioDelCobro(c);
        const cubre = reparto?.porCobro.get(c.cobroId);
        return (
          <Pila key={c.cobroId} separacion={1}>
            <Texto>{`${tituloDelCobro(c, textos)} · ${formatearImporte(cubre ?? c.importe)}`}</Texto>
            {medio === null ? null : <Texto>{medio}</Texto>}
            <Boton
              variante="secundaria"
              alTocar={() => {
                alElegir(elegidos.filter((e) => e.cobroId !== c.cobroId));
              }}
            >
              {textos.quitar}
            </Boton>
          </Pila>
        );
      })}
      <Boton variante="secundaria" alTocar={alPedirElegir}>
        {textos.elegir}
      </Boton>
      {elegidos.length === 0 ? null : (
        <>
          <Texto>{`${textos.medioDePago}: ${medioDeLosCobros(elegidos)}`}</Texto>
          <Texto>{textos.medioDerivado}</Texto>
          {reparto === null ? null : (
            <Pila separacion={1}>
              <Texto>{textos.diferenciaContraLaCaja}</Texto>
              <Texto>{`${textos.totalDeLaFactura} ${formatearImporte(total)} · ${textos.vinculados} ${formatearImporte(reparto.suma)} · ${textos.diferencia} ${formatearImporte(reparto.diferencia)}`}</Texto>
            </Pila>
          )}
        </>
      )}
    </Pila>
  );
}

/** Al corregir: la factura que se reemplaza, los cobros que tiene hoy y el total con el que los cubre. */
export type CobrosDeLaCorreccion = Readonly<{
  comprobanteId: string;
  cobros: readonly CobroElegido[];
  total: string;
}>;

/**
 * El cobro de una carga o una corrección (CVC-3): los cobros de caja elegidos o, sin ellos, el medio o «Pendiente de cobro». Devuelve lo que se dibuja (`seccion`, dentro del formulario, y `hoja`, FUERA de él),
 * el cobro que viaja y cómo ponerlo en el pedido. Corregir sin tocar los cobros ni el total los deja exactamente como estaban. En una nota de crédito no se ofrecen cobros (DEC-CVC-066).
 */
export function useCobroDeLaCarga({
  datos,
  clase,
  total,
  correccion,
  textos,
  textosDeCobros,
  buscarCobros,
  fecha,
  inicial,
  buscarClientes,
  buscarTickets,
}: Readonly<{
  datos: DatosDeLaCarga;
  clase: ClaseDeLaCarga;
  /** El total de ahora; `null` mientras no se pueda calcular. */
  total: string | null;
  correccion: CobrosDeLaCorreccion | undefined;
  textos: TextosDeLaCargaDeComprobante;
  textosDeCobros: TextosDeCobros;
  buscarCobros: BuscarCobros;
  fecha: string;
  /** El cliente que ya tenía y si quedó «a cuenta», al corregir. */
  inicial: ValoresInicialesDeLaCarga | undefined;
  buscarClientes: (escrito: string) => Promise<ResultadoDeClientes>;
  buscarTickets: (clienteId: string, fecha: string) => Promise<ResultadoDeTickets>;
}>): Readonly<{
  cobroQueViaja: string;
  /** Con cobros, al menos uno tiene que aportar algo. */
  alcanza: boolean;
  ponerEnElFormulario: (formData: FormData) => void;
  /** Tras un rechazo del guardado: saca de los elegidos el que ya no se puede vincular. */
  revisarLosElegidos: () => Promise<void>;
  seccion: ReactNode;
  hoja: ReactNode;
}> {
  const [eligiendo, setEligiendo] = useState(false);
  const [cliente, setCliente] = useState<ClienteParaElegir | null>(inicial?.cliente ?? null);
  const teniaCobros = (correccion?.cobros.length ?? 0) > 0;
  // Al corregir una factura con cobros, sacarlos todos obliga a elegir el medio; sin cobros previos se conserva el que tenía.
  const [cobro, setCobro] = useState(
    correccion === undefined || teniaCobros ? "" : COBRO_CONSERVADO,
  );
  const [elegidos, setElegidos] = useState<readonly CobroElegido[]>(correccion?.cobros ?? []);
  const admiteCobros = clase !== "NOTA_CREDITO";
  const conCobros = admiteCobros && elegidos.length > 0;
  const reparto = total === null || !conCobros ? null : repartir(total, elegidos);
  const sinTocarLosCobros =
    correccion !== undefined &&
    total === correccion.total &&
    elegidos.length === correccion.cobros.length &&
    elegidos.every((e) => correccion.cobros.some((c) => c.cobroId === e.cobroId));
  const cobroQueViaja = conCobros ? (sinTocarLosCobros ? COBRO_CONSERVADO : "COBROS") : cobro;

  const ponerEnElFormulario = (formData: FormData) => {
    // Conservar el cobro es no mandar nada: el servidor lo toma así.
    if (cobroQueViaja === COBRO_CONSERVADO) formData.delete("cobro");
    else formData.set("cobro", cobroQueViaja);
    formData.delete("cobroElegido");
    if (cobroQueViaja !== "COBROS") return;
    for (const c of reparto?.cubiertos ?? []) {
      formData.append("cobroElegido", `${c.cobroId}|${c.importeCubierto}`);
    }
  };
  const revisarLosElegidos = async () => {
    if (!conCobros) return;
    const r = await buscarCobros(
      { tipo: "", desde: "", hasta: "", buscar: "", cobroIds: elegidos.map((e) => e.cobroId) },
      null,
    );
    // Sin poder leer no se saca nada: quedan como estaban y el servidor vuelve a decidir al guardar.
    if (r.error !== null) return;
    setElegidos((actuales) =>
      losQueSiguenDisponibles(actuales, r.cobros, correccion?.comprobanteId ?? null),
    );
  };
  const seElijeElMedio = correccion === undefined || teniaCobros;
  const seccion = (
    <>
      {admiteCobros ? (
        <CobrosDelFormulario
          elegidos={elegidos}
          alElegir={setElegidos}
          alPedirElegir={() => {
            setEligiendo(true);
          }}
          reparto={reparto}
          total={total ?? ""}
          seElijeElMedio={seElijeElMedio}
          textos={textosDeCobros}
        />
      ) : null}
      {conCobros || !seElijeElMedio ? null : (
        <Selector
          dato="cobro-de-la-carga-de-comprobante"
          etiqueta={textos.medioDePago}
          nombre="cobro"
          valor={cobro}
          alCambiar={setCobro}
          textoDeElegir={textos.elegir}
          opciones={[
            ...datos.medios.map((m) => ({ valor: m.id, etiqueta: m.nombre ?? m.tipo })),
            { valor: COBRO_PENDIENTE, etiqueta: textos.pendienteDeCobro },
          ]}
        />
      )}
      {cobro === COBRO_PENDIENTE && !conCobros ? (
        <Texto>{textosDeCobros.quedaSinCobro}</Texto>
      ) : null}
      {!conCobros && (cobro === COBRO_PENDIENTE || inicial?.aCuenta === true) ? (
        <ClienteYTickets
          buscarClientes={buscarClientes}
          buscarTickets={buscarTickets}
          elegido={cliente}
          alElegir={setCliente}
          fecha={fecha}
          total={total ?? ""}
          conTickets={clase === "FACTURA"}
          textos={textos.clienteYTickets}
        />
      ) : null}
    </>
  );
  const hoja =
    eligiendo && admiteCobros ? (
      <SelectorDeCobros
        buscar={buscarCobros}
        elegidos={elegidos}
        propioDe={correccion?.comprobanteId ?? null}
        textos={textosDeCobros}
        alCerrar={() => {
          setEligiendo(false);
        }}
        alVincular={(nuevos) => {
          setElegidos(nuevos);
          setEligiendo(false);
        }}
      />
    ) : null;
  return {
    cobroQueViaja,
    alcanza: cobroQueViaja !== "COBROS" || (reparto?.cubiertos.length ?? 0) > 0,
    ponerEnElFormulario,
    revisarLosElegidos,
    seccion,
    hoja,
  };
}
