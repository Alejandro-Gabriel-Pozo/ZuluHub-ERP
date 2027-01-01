"use client";

import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from "react";
import { Boton } from "../../componentes/Boton.cliente";
import { esImporteEnCero } from "../venta/modelo-de-la-cuenta";
import estilos from "./Cobrar.module.css";
import { HojaDeCargarALaHabitacion } from "./HojaDeCargarALaHabitacion.cliente";
import { confirmacionesDeLaVenta } from "./confirmaciones-de-la-venta";
import {
  pedidoDeCargarALaHabitacion,
  type CargaALaHabitacionDelCobro,
} from "./modelo-de-cargar-a-la-habitacion";
import { comoVentaCobrada, type VentaACuenta } from "./modelo-de-vender-a-cuenta";
import { rotuloDeCargado } from "./textos-de-cargar-a-la-habitacion";
import { olvidandoElRechazo } from "./useCobroRegistrado.cliente";
import { useVenderACuenta, type EntradaDeVentaSinCobro } from "./useVenderACuenta.cliente";

const CargaALaHabitacion = createContext<CargaALaHabitacionDelCobro | undefined>(undefined);

const OlvidarLaElegida = createContext<() => void>(() => {});

/** Saca la habitación de la dirección sin recargar: al actualizar la página tampoco vuelve a elegirse. El «Volver» a la reserva queda. */
function sacarLaElegidaDeLaDireccion(): void {
  const direccion = new URL(window.location.href);
  if (!direccion.searchParams.has("estadia")) return;
  direccion.searchParams.delete("estadia");
  window.history.replaceState(window.history.state, "", direccion);
}

/** La habitación con la que se vino vale SOLO para la primera venta: terminada (cargada, cobrada o anulada), en la siguiente hay que elegirla, o se le cargaría a ese huésped el consumo de otro. */
export function useOlvidarLaHabitacionElegida(): () => void {
  return useContext(OlvidarLaElegida);
}

/** La página declara acá las habitaciones (como el permiso de devolver): el cobro las toma sin que cada pantalla del medio las pase. */
export function ProveedorDeCargaALaHabitacion({
  carga,
  children,
}: Readonly<{ carga: CargaALaHabitacionDelCobro | undefined; children: ReactNode }>) {
  const [olvidada, setOlvidada] = useState(false);
  const olvidar = useCallback(() => {
    setOlvidada(true);
    sacarLaElegidaDeLaDireccion();
  }, []);
  return (
    <OlvidarLaElegida value={olvidar}>
      <CargaALaHabitacion
        value={carga && olvidada ? { ...carga, elegidaDeEntrada: undefined } : carga}
      >
        {children}
      </CargaALaHabitacion>
    </OlvidarLaElegida>
  );
}

/** ¿Hay habitaciones a las que cargar en esta pantalla? (la página lo declaró). */
export function useHayCargaALaHabitacion(): boolean {
  return useContext(CargaALaHabitacion) !== undefined;
}

/**
 * Las dos formas de cerrar la venta sin que entre plata a la caja: a la cuenta corriente de un cliente y a la habitación de un huésped. Vive aparte de `PantallaDeCobro` para no engordarla.
 */
export function useVentaSinCobro(entrada: EntradaDeVentaSinCobro) {
  const cuentaCorriente = useVenderACuenta(entrada);
  const declarada = useContext(CargaALaHabitacion);
  const { registro } = entrada;
  const carga =
    declarada === undefined
      ? undefined
      : { ...declarada, confirmar: olvidandoElRechazo(declarada.confirmar, registro) };
  const [abierta, setAbierta] = useState(false);
  const [cargada, setCargada] = useState<Readonly<{
    venta: VentaACuenta;
    habitacion: string;
  }> | null>(null);
  const olvidar = useOlvidarLaHabitacionElegida();
  const alCargada = useCallback(
    (venta: VentaACuenta, habitacion: string) => {
      setCargada({ venta, habitacion });
      olvidar();
    },
    [olvidar],
  );
  const { total, cuenta, cuentaExistente, confirmoCero, idsDeLaVenta } = entrada;

  // Al volver de la hoja, el foco regresa al botón que la abrió (el botón se desmonta mientras está abierta).
  const volvio = useRef(false);
  const devolverElFoco = useCallback((nodo: HTMLSpanElement | null) => {
    if (nodo === null || !volvio.current) return;
    volvio.current = false;
    nodo.querySelector("button")?.focus();
  }, []);
  // Una venta en cero no carga deuda a nadie: no se ofrece (el servidor la rechaza igual).
  const ofrece = carga !== undefined && !esImporteEnCero(total.monto);

  const hoja =
    abierta && carga !== undefined && cargada === null ? (
      <HojaDeCargarALaHabitacion
        total={total}
        carga={carga}
        cuenta={cuentaExistente === undefined ? cuenta : []}
        textosDelCobro={entrada.textosDelCobro}
        esperaEntreVerificacionesMs={entrada.esperaEntreVerificacionesMs}
        pedidoDeLaVenta={(estadiaId, confirmaElNegativo) =>
          pedidoDeCargarALaHabitacion({
            ids: idsDeLaVenta(),
            estadiaId,
            cuenta,
            total,
            confirmaciones: confirmacionesDeLaVenta(confirmoCero, confirmaElNegativo),
            sinLineas: cuentaExistente !== undefined,
          })
        }
        alCargada={alCargada}
        alVolver={() => {
          volvio.current = true;
          setAbierta(false);
        }}
      />
    ) : null;

  return {
    venta: cargada === null ? cuentaCorriente.venta : comoVentaCobrada(cargada.venta),
    hoja: hoja ?? cuentaCorriente.hoja,
    /** «Cargado a la habitación 12.»; `undefined` si no se cargó a ninguna. */
    cargadoA: cargada === null ? undefined : rotuloDeCargado(cargada.habitacion),
    boton: (deshabilitado: boolean) => (
      <>
        {cuentaCorriente.boton(deshabilitado)}
        {!ofrece ? null : (
          <span ref={devolverElFoco} className={estilos["devolverElFoco"]}>
            <Boton
              variante="secundaria"
              deshabilitado={deshabilitado}
              alTocar={() => {
                setAbierta(true);
              }}
            >
              {carga.textos.cargar}
            </Boton>
          </span>
        )}
      </>
    ),
  };
}
