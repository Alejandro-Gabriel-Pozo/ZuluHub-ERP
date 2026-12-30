"use client";

import { useState } from "react";
import type { ErrorPublico, Respuesta } from "../../../../../src/capacidades/experiencia/respuesta";
import { Boton } from "../../componentes/Boton.cliente";
import type { AccionesDelServidorDeLaMesa } from "./acciones-de-la-mesa";
import type { TextosDeLaMesa } from "./modelo-de-la-mesa";
import { tituloDelEnvio, type GrupoArmado, type PlatoArmado } from "./modelo-de-platos";
import estilos from "./PantallaDeLaMesa.module.css";
import { HojaDeQuitarConMotivo } from "./HojaDeQuitarConMotivo.cliente";
import { PlatoDeLaMesa } from "./PlatoDeLaMesa.cliente";
import type { useCocinaDeLaMesa } from "./useCocinaDeLaMesa.cliente";

export type PropsDeGruposDeLaCuenta = Readonly<{
  /** La cuenta sobre la que escribe cada acción: la de la mesa o la elegida de una mesa dividida. */
  cuentaId: string;
  grupos: readonly GrupoArmado[];
  textos: TextosDeLaMesa;
  ocupado: boolean;
  /** El último rechazo de la ficha: la hoja de «Quitar» lo muestra. */
  error: ErrorPublico | null;
  largoMaximoDelMotivo: number;
  /** Quien puede enviar a cocina ve «Enviar a cocina» y «Pedir que salga» (el servidor decide). */
  puedeEnviar: boolean;
  /** «Anular» un plato enviado; sin este aviso no se ofrece. */
  alAnular?: ((plato: PlatoArmado) => void) | undefined;
  acciones: Pick<AccionesDelServidorDeLaMesa, "cambiarSalida" | "cambiarNota" | "quitar">;
  cocina: Pick<ReturnType<typeof useCocinaDeLaMesa>, "enviar" | "pedirQueSalga">;
  ejecutar: <R>(
    accion: (pedido: unknown) => Promise<Respuesta<R>>,
    pedido: unknown,
    alTerminar: (dato: R) => void,
  ) => Promise<void>;
  recargar: () => void;
}>;

/** Los platos de una cuenta agrupados por su estado de comanda, con lo que se puede hacer con cada uno. Sin textos propios: todos llegan resueltos. */
export function GruposDeLaCuenta({
  cuentaId,
  grupos,
  textos,
  ocupado,
  error,
  largoMaximoDelMotivo,
  puedeEnviar,
  alAnular,
  acciones,
  cocina,
  ejecutar,
  recargar,
}: PropsDeGruposDeLaCuenta) {
  // El plato que no se pudo quitar sin decir por qué (la cuenta ya se mostró).
  const [pideMotivo, setPideMotivo] = useState<PlatoArmado | null>(null);
  const quitar = (plato: PlatoArmado, motivo?: string) => {
    const pedido = { cuentaId, lineaId: plato.id, ...(motivo === undefined ? {} : { motivo }) };
    void ejecutar(acciones.quitar, pedido, (dato) => {
      const falta = typeof dato === "object" && dato !== null && "faltaElMotivo" in dato;
      setPideMotivo(falta ? plato : null);
      if (!falta) recargar();
    });
  };
  const secciones = grupos.map((g) => (
    <section key={g.comanda} className={estilos["grupo"]}>
      <h3 className={estilos["subtitulo"]}>{g.titulo}</h3>
      <ul className={estilos["platos"]}>
        {g.platos.map((p) => (
          <PlatoDeLaMesa
            key={p.id}
            plato={p}
            textos={textos}
            ocupado={ocupado}
            conCocina={puedeEnviar}
            alCambiarSalida={(salida) => {
              void ejecutar(acciones.cambiarSalida, { cuentaId, lineaId: p.id, salida }, recargar);
            }}
            alCambiarNota={(nota) => {
              void ejecutar(acciones.cambiarNota, { cuentaId, lineaId: p.id, nota }, recargar);
            }}
            alQuitar={() => {
              quitar(p);
            }}
            alPedirQueSalga={() => {
              cocina.pedirQueSalga([p.id], tituloDelEnvio);
            }}
            alAnular={
              alAnular === undefined
                ? undefined
                : () => {
                    alAnular(p);
                  }
            }
          />
        ))}
      </ul>
      {puedeEnviar && g.comanda === "PARA_ENVIAR" ? (
        <Boton
          deshabilitado={ocupado}
          enviando={ocupado}
          alTocar={() => {
            cocina.enviar(tituloDelEnvio);
          }}
        >
          {textos.enviarACocina}
        </Boton>
      ) : null}
      {puedeEnviar && g.comanda === "ESPERA" ? (
        <Boton
          variante="secundaria"
          deshabilitado={ocupado}
          alTocar={() => {
            cocina.pedirQueSalga("TODAS", tituloDelEnvio);
          }}
        >
          {textos.pedirQueSalgaTodo}
        </Boton>
      ) : null}
    </section>
  ));
  return (
    <>
      {secciones}
      {pideMotivo === null ? null : (
        <HojaDeQuitarConMotivo
          nombreDelPlato={pideMotivo.nombre}
          textos={textos}
          largoMaximoDelMotivo={largoMaximoDelMotivo}
          ocupado={ocupado}
          error={error}
          alQuitar={(motivo) => {
            quitar(pideMotivo, motivo);
          }}
          alCancelar={() => {
            setPideMotivo(null);
          }}
        />
      )}
    </>
  );
}
