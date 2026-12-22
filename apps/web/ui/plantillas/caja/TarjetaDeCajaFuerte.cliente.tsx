"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { texto } from "../../../../../src/capacidades/vocabulario/vocabulario";
import { Boton } from "../../componentes/Boton.cliente";
import { EnlaceDeAccion } from "../../componentes/EnlaceDeAccion";
import { Insignia } from "../../componentes/Insignia";
import { formatearImporte } from "../../patrones/formato-fiscal";
import { Texto } from "../../primitivas/Texto";
import { FormularioDeConteo } from "./FormularioDeConteo.cliente";
import { FormularioDeSaldoInicial } from "./FormularioDeSaldoInicial.cliente";
import { FormularioDeTraspaso } from "./FormularioDeTraspaso.cliente";
import {
  rutaDelHistorial,
  type AccionesDeCajaFuerte,
  type CajaAbiertaParaTraspasar,
} from "./modelo-de-caja-fuerte";
import estilos from "./PantallaDeCaja.module.css";

export type CajaFuerteEnPantalla = Readonly<{
  id: string;
  nombre: string;
  saldo: Readonly<{ monto: string; moneda: string }>;
  arrancada: boolean;
}>;

type Vista = "tarjeta" | "saldo-inicial" | "conteo" | "A_LA_FUERTE" | "A_LA_CAJA";

/**
 * Una caja fuerte: su saldo (o «Sin arrancar»), y según esté, «Saldo inicial» o «Guardar» y «Sacar». Sin ninguna caja abierta los dos salen apagados. Con la acción hecha la pantalla se recarga: el saldo
 * que se ve es siempre el que leyó el servidor.
 */
export function TarjetaDeCajaFuerte({
  fuerte,
  cajas,
  acciones,
}: Readonly<{
  fuerte: CajaFuerteEnPantalla;
  cajas: readonly CajaAbiertaParaTraspasar[];
  acciones: AccionesDeCajaFuerte;
}>) {
  const router = useRouter();
  const [vista, setVista] = useState<Vista>("tarjeta");
  const volver = () => {
    setVista("tarjeta");
  };
  const terminar = () => {
    volver();
    router.refresh();
  };
  return (
    <section className={estilos["bloque"]} aria-label={fuerte.nombre}>
      <div className={estilos["cabecera"]}>
        <strong>{fuerte.nombre}</strong>
        {fuerte.arrancada ? null : (
          <Insignia tono="aviso">{texto({}, "caja.fuerte.sin_arrancar")}</Insignia>
        )}
      </div>
      {fuerte.arrancada ? (
        <>
          <Texto variante="suave">{texto({}, "cuenta_corriente.lista.saldo")}</Texto>
          <p className={estilos["destacado"]}>{formatearImporte(fuerte.saldo.monto)}</p>
        </>
      ) : null}
      {vista === "tarjeta" && !fuerte.arrancada ? (
        <div className={estilos["acciones"]}>
          <Boton
            alTocar={() => {
              setVista("saldo-inicial");
            }}
          >
            {texto({}, "caja.fuerte.saldo_inicial")}
          </Boton>
        </div>
      ) : null}
      {vista === "tarjeta" && fuerte.arrancada ? (
        <div className={estilos["acciones"]}>
          <Boton
            deshabilitado={cajas.length === 0}
            alTocar={() => {
              setVista("A_LA_FUERTE");
            }}
          >
            {texto({}, "caja.fuerte.guardar")}
          </Boton>
          <Boton
            variante="secundaria"
            deshabilitado={cajas.length === 0}
            alTocar={() => {
              setVista("A_LA_CAJA");
            }}
          >
            {texto({}, "caja.fuerte.sacar")}
          </Boton>
          <Boton
            variante="secundaria"
            alTocar={() => {
              setVista("conteo");
            }}
          >
            {texto({}, "caja.fuerte.contar")}
          </Boton>
          <EnlaceDeAccion href={rutaDelHistorial(fuerte.id)} variante="secundaria">
            {texto({}, "roles.historial.titulo")}
          </EnlaceDeAccion>
        </div>
      ) : null}
      {vista === "saldo-inicial" ? (
        <FormularioDeSaldoInicial
          cajaFuerteId={fuerte.id}
          registrar={acciones.saldoInicial}
          alTerminar={terminar}
          alCancelar={volver}
        />
      ) : null}
      {vista === "conteo" ? (
        <FormularioDeConteo
          cajaFuerteId={fuerte.id}
          saldo={fuerte.saldo.monto}
          registrar={acciones.contar}
          alTerminar={terminar}
          alCancelar={() => {
            volver();
            router.refresh();
          }}
        />
      ) : null}
      {vista === "A_LA_FUERTE" || vista === "A_LA_CAJA" ? (
        <FormularioDeTraspaso
          key={vista}
          cajaFuerteId={fuerte.id}
          sentido={vista}
          cajas={cajas}
          registrar={acciones.traspasar}
          alTerminar={terminar}
          alCancelar={volver}
        />
      ) : null}
    </section>
  );
}
