"use client";

import { nombreDelMedioDelIngreso, type MedioDelIngreso } from "./modelo-de-ingreso-de-dinero";
import { useState } from "react";
import type { Respuesta } from "../../../../../src/capacidades/experiencia/respuesta";
import { texto } from "../../../../../src/capacidades/vocabulario/vocabulario";
import { Boton } from "../../componentes/Boton.cliente";
import { Insignia } from "../../componentes/Insignia";
import { formatearImporte } from "../../patrones/formato-fiscal";
import {
  FormularioDeSalidaDeDinero,
  type SalidaRegistrada,
} from "./FormularioDeSalidaDeDinero.cliente";
import { HojaDeAnularLaSalida } from "./HojaDeAnularLaSalida.cliente";
import { opcionesDeCategoria, type OpcionDeImputacion } from "./modelo-de-salida-de-dinero";
import estilos from "./PantallaDeCaja.module.css";
import { useFocoAlCerrarLaHoja } from "./useFocoAlCerrarLaHoja";

/** Las acciones de servidor de la pantalla (`acciones-de-sesion-de-caja.ts`): reciben el pedido tal cual se armó y devuelven la respuesta ya traducida. */
export type AccionesDeSalidaDeDinero = Readonly<{
  registrar: (pedido: unknown) => Promise<Respuesta<unknown>>;
  anular: (pedido: unknown) => Promise<Respuesta<unknown>>;
}>;

export type PropsDeBloqueDeSalidaDeDinero = Readonly<{
  cajaId: string;
  nombreDeLaCaja: string;
  medioDePagoId: string;
  medios?: readonly MedioDelIngreso[] | undefined;
  categorias: readonly string[];
  categoriasConRubro: readonly string[];
  rubros: readonly OpcionDeImputacion[] | null;
  puedeAdministrarRubros: boolean;
  sucursales: readonly OpcionDeImputacion[];
  sucursalDeLaCajaId: string;
  acciones: AccionesDeSalidaDeDinero;
}>;

type Vista =
  | Readonly<{ tipo: "formulario" }>
  | Readonly<{ tipo: "registrada"; salida: SalidaRegistrada; anulando: boolean }>
  | Readonly<{ tipo: "anulada"; salida: SalidaRegistrada }>;

/**
 * Una caja abierta en la pantalla «Salida de dinero» (maqueta M2): el formulario; con la salida hecha, el resultado «Salida registrada» con su importe, categoría y motivo (y «Sin identificar» si el
 * servidor la dejó así) y «Anular» el mismo día; anulada, queda visible marcada «Anulado» (nada se borra). Qué vista se ve lo decide lo que respondió el servidor; la pantalla no replica ninguna regla.
 * «Registrar salida» en el resultado vuelve al formulario vacío para cargar otra (con clave nueva: es otra salida).
 */
export function BloqueDeSalidaDeDinero({
  cajaId,
  nombreDeLaCaja,
  medioDePagoId,
  medios,
  categorias,
  categoriasConRubro,
  rubros,
  puedeAdministrarRubros,
  sucursales,
  sucursalDeLaCajaId,
  acciones,
}: PropsDeBloqueDeSalidaDeDinero) {
  const [vista, setVista] = useState<Vista>({ tipo: "formulario" });
  return (
    <section className={estilos["bloque"]} aria-label={nombreDeLaCaja}>
      <div className={estilos["cabecera"]}>
        <strong>{nombreDeLaCaja}</strong>
      </div>
      {vista.tipo === "formulario" ? (
        <FormularioDeSalidaDeDinero
          cajaId={cajaId}
          medioDePagoId={medioDePagoId}
          medios={medios}
          categorias={categorias}
          categoriasConRubro={categoriasConRubro}
          rubros={rubros}
          puedeAdministrarRubros={puedeAdministrarRubros}
          sucursales={sucursales}
          sucursalDeLaCajaId={sucursalDeLaCajaId}
          registrar={acciones.registrar}
          alRegistrar={(salida) => {
            setVista({ tipo: "registrada", salida, anulando: false });
          }}
        />
      ) : (
        <ResultadoDeLaSalida
          salida={vista.salida}
          categorias={categorias}
          medio={nombreDeDondeSalio(vista.salida, medioDePagoId, medios)}
          anulada={vista.tipo === "anulada"}
          anulando={vista.tipo === "registrada" && vista.anulando}
          anular={acciones.anular}
          alPedirAnular={() => {
            setVista({ tipo: "registrada", salida: vista.salida, anulando: true });
          }}
          alCancelarAnular={() => {
            setVista({ tipo: "registrada", salida: vista.salida, anulando: false });
          }}
          alAnular={() => {
            setVista({ tipo: "anulada", salida: vista.salida });
          }}
          alOtraSalida={() => {
            setVista({ tipo: "formulario" });
          }}
        />
      )}
    </section>
  );
}

/** «Transferencia · Banco»: lo elegido al registrar; sin elegir, el efectivo de la sesión. */
function nombreDeDondeSalio(
  { valores }: SalidaRegistrada,
  efectivoId: string,
  medios: readonly MedioDelIngreso[] = [],
): string {
  const id = valores.medioDePagoId === "" ? efectivoId : valores.medioDePagoId;
  const medio = medios.find((m) => m.medioDePagoId === id);
  if (medio === undefined) return "";
  const cuenta = medio.cuentas.find((c) => c.cuentaDeCobroId === valores.cuentaDeCobroId);
  return [nombreDelMedioDelIngreso(medio), ...(cuenta === undefined ? [] : [cuenta.nombre])].join(
    " · ",
  );
}

function ResultadoDeLaSalida({
  salida,
  categorias,
  medio,
  anulada,
  anulando,
  anular,
  alPedirAnular,
  alCancelarAnular,
  alAnular,
  alOtraSalida,
}: Readonly<{
  salida: SalidaRegistrada;
  categorias: readonly string[];
  /** Por qué medio (y cuenta) salió la plata; vacío si la pantalla no lo sabe. */
  medio: string;
  anulada: boolean;
  anulando: boolean;
  anular: AccionesDeSalidaDeDinero["anular"];
  alPedirAnular: () => void;
  alCancelarAnular: () => void;
  alAnular: () => void;
  alOtraSalida: () => void;
}>) {
  const foco = useFocoAlCerrarLaHoja();
  const categoria = opcionesDeCategoria(categorias).find(
    (c) => c.valor === salida.valores.categoria,
  );
  return (
    <div ref={foco.tarjeta("resultado")} tabIndex={-1} className={estilos["tarjeta"]}>
      <div className={estilos["renglon"]}>
        <strong>{texto({}, "caja.salida.registrada")}</strong>
        {anulada ? <Insignia tono="aviso">{texto({}, "caja.estado.anulado")}</Insignia> : null}
        {salida.sinIdentificar ? (
          <Insignia tono="aviso">{texto({}, "caja.salida.sin_identificar")}</Insignia>
        ) : null}
      </div>
      <div className={estilos["renglon"]}>
        <span className={estilos["suave"]}>{categoria?.etiqueta}</span>
        <span className={estilos["importe"]}>{formatearImporte(salida.valores.importe)}</span>
      </div>
      {medio === "" ? null : <div className={estilos["suave"]}>{medio}</div>}
      <div className={estilos["suave"]}>{salida.valores.motivo}</div>
      {anulando ? (
        <HojaDeAnularLaSalida
          movimientoId={salida.movimientoId}
          anular={anular}
          alAnular={() => {
            foco.alConfirmar("resultado");
            alAnular();
          }}
          alCancelar={() => {
            foco.alCancelar("resultado", "anular");
            alCancelarAnular();
          }}
        />
      ) : (
        <div className={estilos["botones"]}>
          {anulada ? null : (
            <Boton variante="secundaria" alTocar={alPedirAnular}>
              {texto({}, "ventas.ticket.anular")}
            </Boton>
          )}
          <Boton alTocar={alOtraSalida}>{texto({}, "caja.salida.registrar")}</Boton>
        </div>
      )}
    </div>
  );
}
