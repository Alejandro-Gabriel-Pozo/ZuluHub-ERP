import type { ReactNode } from "react";
import { Aviso } from "../../componentes/Aviso";
import estilos from "../anulaciones/Anulaciones.module.css";
import { TablaDeInforme } from "../anulaciones/TablaDeInforme";
import { RUTA_DE_CORTESIAS_DE_VENTAS } from "../venta/rutas-de-venta";
import { FormularioDeCortesiasDeVentas } from "./FormularioDeCortesiasDeVentas.cliente";
import { armarLasCortesiasDeVentas, type CortesiasDeVentas } from "./modelo-de-cortesias-de-ventas";
import type { TextosDeCortesias } from "./textos-de-cortesias";

export type PropsDePantallaDeCortesiasDeVentas = Readonly<{
  sucursales: readonly Readonly<{ id: string; nombre: string }>[];
  sucursalId: string;
  desde: string;
  hasta: string;
  /** `null`: no hay reporte que mostrar (sin sucursal elegida, o el servidor lo rechazó). */
  cortesias: CortesiasDeVentas | null;
  /** El rechazo del servidor, ya dibujado. */
  error?: ReactNode;
  textos: TextosDeCortesias;
}>;

/** «Cortesías» de ventas (DEC-VEN-182): los filtros y dos bloques, «Por persona» (una fila por día y persona) y «Detalle». SOLO LECTURA. El `h1` lo pone el armazón. */
export function PantallaDeCortesiasDeVentas({
  sucursales,
  sucursalId,
  desde,
  hasta,
  cortesias,
  error,
  textos,
}: PropsDePantallaDeCortesiasDeVentas) {
  const armado = cortesias === null ? null : armarLasCortesiasDeVentas(cortesias, textos);
  return (
    <div className={estilos["cuerpo"]}>
      <FormularioDeCortesiasDeVentas
        key={`${sucursalId}|${desde}|${hasta}`}
        accion={RUTA_DE_CORTESIAS_DE_VENTAS}
        sucursales={sucursales}
        sucursalId={sucursalId}
        desde={desde}
        hasta={hasta}
        textos={{
          sucursal: textos.sucursal,
          elegirSucursal: textos.elegirSucursal,
          desde: textos.desde,
          hasta: textos.hasta,
          aplicar: textos.aplicar,
        }}
      />
      {sucursales.length === 0 ? (
        <Aviso tono="info">
          <p>{textos.sinSucursal}</p>
        </Aviso>
      ) : null}
      {error}
      {cortesias === null ? null : armado === null ? (
        <p>{textos.vacio}</p>
      ) : (
        <>
          <section>
            <h2>{textos.porPersona}</h2>
            <TablaDeInforme
              nombre={textos.porPersona}
              datos={armado.porPersona}
              columnaDePersona={textos.persona}
            />
          </section>
          <section>
            <h2>{textos.detalle}</h2>
            <TablaDeInforme
              nombre={textos.detalle}
              datos={armado.detalle}
              columnaDePersona={textos.persona}
            />
          </section>
        </>
      )}
    </div>
  );
}
