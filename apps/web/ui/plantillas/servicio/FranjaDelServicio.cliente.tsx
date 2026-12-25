"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import type { Respuesta } from "../../../../../src/capacidades/experiencia/respuesta";
import { horaParaMostrar } from "../../../../../src/primitivas/tiempo/instante-para-mostrar";
import { Boton } from "../../componentes/Boton.cliente";
import { Insignia } from "../../componentes/Insignia";
import { Texto } from "../../primitivas/Texto";
import { AvisosDelEnvio } from "../configuracion-fiscal/AvisosDelEnvio";
import { useEnvioDeCaja } from "../caja/useEnvioDeCaja";
import {
  armarElPedidoDeAbrir,
  armarElPedidoDeCerrar,
  rutaDelServicio,
  type ServicioAbierto,
} from "./modelo-del-servicio";
import estilos from "./Servicio.module.css";
import { rotuloDelServicio, type TextosDelServicio } from "./textos-del-servicio";

/** Las acciones de servidor de la franja (`acciones-de-servicio.ts`): reciben el pedido tal como se armó y devuelven la respuesta ya traducida. */
type AccionesDelServicio = Readonly<{
  abrir: (pedido: unknown) => Promise<Respuesta<unknown>>;
  cerrar: (pedido: unknown) => Promise<Respuesta<unknown>>;
}>;

export type PropsDeFranjaDelServicio = Readonly<{
  /** El servicio abierto de la sucursal, o `null` si no hay. */
  servicio: ServicioAbierto | null;
  acciones: AccionesDelServicio;
  textos: Pick<
    TextosDelServicio,
    "abrir" | "cerrar" | "abierto" | "mesasAbiertas" | "mesasAbiertasSinLista" | "abrio"
  >;
  /** La pantalla ya tiene su acción principal («Cobrar»): «Abrir servicio» no compite con ella. */
  conOtraAccionPrincipal?: boolean | undefined;
}>;

/** Lo único que se lee de la respuesta de cerrar: si quedaron mesas abiertas y cuáles. */
function mesasDeLaRespuesta(dato: unknown): readonly string[] | null {
  if (typeof dato !== "object" || dato === null) return null;
  const { cerrado, mesas } = dato as Record<string, unknown>;
  if (cerrado !== false || !Array.isArray(mesas)) return null;
  return mesas.filter((m): m is string => typeof m === "string");
}

/**
 * La franja «abrir/cerrar el servicio» (SAL-SRV, D7), la misma en la venta rápida y en el salón: con servicio abierto dice «Servicio N», «Abierto» y desde qué hora, y ofrece UN botón, «Cerrar servicio»;
 * sin servicio, ofrece «Abrir servicio». El servidor decide el permiso, la jornada y las mesas; la pantalla no replica ninguna regla: el rechazo se muestra como viene (el genérico) y, si cerrar se
 * rechazó porque quedan mesas con cuenta abierta, la lista de esas mesas, o a quién avisar si no hay ninguna para nombrar (quien cierra no ve el salón; DEC-CAJ-148). Cada envío es idempotente por intento (ver `useEnvioDeCaja`): el doble toque es un solo servicio. Con una respuesta hecha, la
 * pantalla se recarga.
 */
export function FranjaDelServicio({
  servicio,
  acciones,
  textos,
  conOtraAccionPrincipal = false,
}: PropsDeFranjaDelServicio) {
  const router = useRouter();
  const [mesas, setMesas] = useState<readonly string[] | null>(null);
  const ultimaDeCerrar = useRef<readonly string[] | null>(null);
  const alTerminar = () => {
    if (ultimaDeCerrar.current !== null) {
      setMesas(ultimaDeCerrar.current);
      ultimaDeCerrar.current = null;
      return;
    }
    router.refresh();
  };
  const abrir = useEnvioDeCaja<true>(
    (_pedido, clave) => acciones.abrir(armarElPedidoDeAbrir(clave)),
    alTerminar,
  );
  const cerrar = useEnvioDeCaja<string>(async (servicioId) => {
    const respuesta = await acciones.cerrar(armarElPedidoDeCerrar(servicioId));
    ultimaDeCerrar.current = respuesta.ok ? mesasDeLaRespuesta(respuesta.dato) : null;
    return respuesta;
  }, alTerminar);
  const ocupado = abrir.ocupado || cerrar.ocupado;
  const envio = servicio === null ? abrir : cerrar;
  return (
    <section className={estilos["franja"]} aria-label={textos.abierto}>
      <div className={estilos["renglon"]}>
        {servicio === null ? null : (
          <>
            <a className={estilos["enlace"]} href={rutaDelServicio(servicio.servicioId)}>
              {rotuloDelServicio(servicio.numero)}
            </a>
            <Insignia tono="exito">{textos.abierto}</Insignia>
            <span className={estilos["suave"]}>
              {textos.abrio} {horaParaMostrar(servicio.abiertoEn)}
            </span>
          </>
        )}
        <Boton
          variante={servicio === null && !conOtraAccionPrincipal ? "primaria" : "secundaria"}
          enviando={ocupado}
          alTocar={() => {
            setMesas(null);
            if (servicio === null) abrir.enviarCon(true);
            else cerrar.enviarCon(servicio.servicioId);
          }}
        >
          {servicio === null ? textos.abrir : textos.cerrar}
        </Boton>
      </div>
      <AvisosDelEnvio
        enCurso={envio.envio.enCurso}
        incierto={envio.envio.estado.tipo === "incierto"}
        referenciaIncierta={envio.referenciaIncierta}
        rechazo={envio.rechazo}
      />
      {mesas === null ? null : (
        <div role="alert">
          {mesas.length === 0 ? (
            <Texto>{textos.mesasAbiertasSinLista}</Texto>
          ) : (
            <>
              <p className={estilos["suave"]}>{textos.mesasAbiertas}</p>
              <ul className={estilos["mesas"]}>
                {mesas.map((mesa, posicion) => (
                  <li key={`${mesa}-${String(posicion)}`}>{mesa}</li>
                ))}
              </ul>
            </>
          )}
        </div>
      )}
    </section>
  );
}
