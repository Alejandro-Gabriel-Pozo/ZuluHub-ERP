"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { Respuesta } from "../../../../../src/capacidades/experiencia/respuesta";
import { texto } from "../../../../../src/capacidades/vocabulario/vocabulario";
import { Boton } from "../../componentes/Boton.cliente";
import { Insignia } from "../../componentes/Insignia";
import { formatearImporte } from "../../patrones/formato-fiscal";
import {
  FormularioDeIngresoDeDinero,
  type IngresoRegistrado,
} from "./FormularioDeIngresoDeDinero.cliente";
import { HojaDeAnularElIngreso } from "./HojaDeAnularElIngreso.cliente";
import { ListaDeIngresos } from "./ListaDeIngresos.cliente";
import {
  nombreDelMedioDelIngreso,
  type IngresoListado,
  type MedioDelIngreso,
} from "./modelo-de-ingreso-de-dinero";
import estilos from "./PantallaDeCaja.module.css";
import { useFocoAlCerrarLaHoja } from "./useFocoAlCerrarLaHoja";

/** Las acciones de servidor de la pantalla: reciben el pedido tal cual se armó y devuelven la respuesta ya traducida. */
export type AccionesDeIngresoDeDinero = Readonly<{
  registrar: (pedido: unknown) => Promise<Respuesta<unknown>>;
  anular: (pedido: unknown) => Promise<Respuesta<unknown>>;
  devolver: (pedido: unknown) => Promise<Respuesta<unknown>>;
}>;

type Vista =
  | Readonly<{ tipo: "formulario"; vez: number }>
  | Readonly<{
      tipo: "registrado" | "anulando" | "anulado";
      ingreso: IngresoRegistrado;
      vez: number;
    }>;

/**
 * Una caja abierta en «Ingreso de dinero»: el formulario; con el ingreso hecho, «Ingreso registrado» con su importe, medio y concepto (y «Sin identificar» si el servidor lo dejó así) y «Anular»;
 * anulado, queda visible marcado «Anulado» (nada se borra). «Registrar ingreso» vuelve a un formulario vacío (con clave nueva: es otro ingreso).
 */
export function BloqueDeIngresoDeDinero({
  cajaId,
  nombreDeLaCaja,
  medios,
  ingresos,
  acciones,
}: Readonly<{
  cajaId: string;
  nombreDeLaCaja: string;
  medios: readonly MedioDelIngreso[];
  /** Los de la sesión abierta, del más reciente al más antiguo. */
  ingresos: readonly IngresoListado[];
  acciones: AccionesDeIngresoDeDinero;
}>) {
  const [vista, setVista] = useState<Vista>({ tipo: "formulario", vez: 0 });
  const router = useRouter();
  const vacio = () => {
    setVista({ tipo: "formulario", vez: vista.vez + 1 });
  };
  return (
    <section className={estilos["bloque"]} aria-label={nombreDeLaCaja}>
      <div className={estilos["cabecera"]}>
        <strong>{nombreDeLaCaja}</strong>
      </div>
      {vista.tipo === "formulario" ? (
        <FormularioDeIngresoDeDinero
          key={vista.vez}
          cajaId={cajaId}
          medios={medios}
          registrar={acciones.registrar}
          alRegistrar={(ingreso) => {
            setVista({ tipo: "registrado", ingreso, vez: vista.vez });
            router.refresh();
          }}
          alCancelar={vacio}
        />
      ) : (
        <ResultadoDelIngreso
          ingreso={vista.ingreso}
          medios={medios}
          estado={vista.tipo}
          anular={acciones.anular}
          alCambiar={(tipo) => {
            setVista({ tipo, ingreso: vista.ingreso, vez: vista.vez });
            if (tipo === "anulado") router.refresh();
          }}
          alOtroIngreso={vacio}
        />
      )}
      <ListaDeIngresos
        cajaId={cajaId}
        medios={medios}
        // El que está en el resultado de arriba no se repite en la lista.
        ingresos={ingresos.filter(
          (i) => vista.tipo === "formulario" || i.id !== vista.ingreso.movimientoDeDineroId,
        )}
        anular={acciones.anular}
        devolver={acciones.devolver}
        alCambiar={() => {
          router.refresh();
        }}
      />
    </section>
  );
}

function ResultadoDelIngreso({
  ingreso,
  medios,
  estado,
  anular,
  alCambiar,
  alOtroIngreso,
}: Readonly<{
  ingreso: IngresoRegistrado;
  medios: readonly MedioDelIngreso[];
  estado: "registrado" | "anulando" | "anulado";
  anular: AccionesDeIngresoDeDinero["anular"];
  alCambiar: (estado: "registrado" | "anulando" | "anulado") => void;
  alOtroIngreso: () => void;
}>) {
  const foco = useFocoAlCerrarLaHoja();
  const { valores } = ingreso;
  const medio = medios.find((m) => m.medioDePagoId === valores.medioDePagoId);
  const cuenta = medio?.cuentas.find((c) => c.cuentaDeCobroId === valores.cuentaDeCobroId);
  return (
    <div ref={foco.tarjeta("resultado")} tabIndex={-1} className={estilos["tarjeta"]}>
      <div className={estilos["renglon"]}>
        <strong>{texto({}, "caja.ingreso.hecho")}</strong>
        {estado === "anulado" ? (
          <Insignia tono="aviso">{texto({}, "caja.estado.anulado")}</Insignia>
        ) : null}
        {ingreso.sinIdentificar ? (
          <Insignia tono="aviso">{texto({}, "caja.salida.sin_identificar")}</Insignia>
        ) : null}
      </div>
      <div className={estilos["renglon"]}>
        <span className={estilos["suave"]}>
          {[medio === undefined ? "" : nombreDelMedioDelIngreso(medio), cuenta?.nombre]
            .filter(Boolean)
            .join(" · ")}
        </span>
        <span className={estilos["importe"]}>{formatearImporte(valores.importe)}</span>
      </div>
      <div className={estilos["suave"]}>
        {[valores.concepto, valores.quienPago].filter(Boolean).join(" · ")}
      </div>
      {estado === "anulando" ? (
        <HojaDeAnularElIngreso
          movimientoDeDineroId={ingreso.movimientoDeDineroId}
          anular={anular}
          alAnular={() => {
            foco.alConfirmar("resultado");
            alCambiar("anulado");
          }}
          alCancelar={() => {
            foco.alCancelar("resultado", "anular");
            alCambiar("registrado");
          }}
        />
      ) : (
        <div className={estilos["botones"]}>
          {estado === "anulado" ? null : (
            <Boton
              variante="secundaria"
              alTocar={() => {
                alCambiar("anulando");
              }}
            >
              {texto({}, "ventas.ticket.anular")}
            </Boton>
          )}
          <Boton alTocar={alOtroIngreso}>{texto({}, "caja.ingreso.guardar")}</Boton>
        </div>
      )}
    </div>
  );
}
