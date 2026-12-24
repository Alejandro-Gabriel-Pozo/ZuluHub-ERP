"use client";

import type { Respuesta } from "../../../../../src/capacidades/experiencia/respuesta";
import { Boton } from "../../componentes/Boton.cliente";
import type { AccionesDelServidorDeLaMesa } from "./acciones-de-la-mesa";
import type { TextosDeLaMesa } from "./modelo-de-la-mesa";
import { tituloDelEnvio, type GrupoArmado, type PlatoArmado } from "./modelo-de-platos";
import estilos from "./PantallaDeLaMesa.module.css";
import { PlatoDeLaMesa } from "./PlatoDeLaMesa.cliente";
import type { useCocinaDeLaMesa } from "./useCocinaDeLaMesa.cliente";

export type PropsDeGruposDeLaCuenta = Readonly<{
  /** La cuenta sobre la que escribe cada acción: la de la mesa o la elegida de una mesa dividida. */
  cuentaId: string;
  grupos: readonly GrupoArmado[];
  textos: TextosDeLaMesa;
  ocupado: boolean;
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
  puedeEnviar,
  alAnular,
  acciones,
  cocina,
  ejecutar,
  recargar,
}: PropsDeGruposDeLaCuenta) {
  return grupos.map((g) => (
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
              void ejecutar(acciones.quitar, { cuentaId, lineaId: p.id }, recargar);
            }}
            alPedirQueSalga={() => {
              cocina.pedirQueSalga([p.id], tituloDelEnvio);
            }}
            alAnular={
              alAnular === undefined || p.compartida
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
}
