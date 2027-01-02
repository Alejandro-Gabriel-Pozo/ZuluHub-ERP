import { EnlaceDeAccion } from "../../componentes/EnlaceDeAccion";
import { Insignia } from "../../componentes/Insignia";
import type { AccionDeFormulario } from "../../patrones/FormularioDeAccion.cliente";
import estilos from "./Agencias.module.css";
import {
  FormularioDeNuevaAgencia,
  FormulariosDeUnaAgencia,
  type ClienteElegible,
} from "./FormularioDeAgencia.cliente";
import { porcentajeVisible } from "./modelo-de-agencias";
import {
  RUTA_DE_LIQUIDACIONES_DE_AGENCIAS,
  RUTA_DE_NUEVO_CLIENTE_PARA_AGENCIA,
} from "./rutas-de-agencias";
import type { TextosDeAgencias } from "./textos-de-agencias";

export type AgenciaDeLaPantalla = Readonly<{
  id: string;
  nombre: string | null;
  porcentaje: string;
  activa: boolean;
  version: number;
  sinLiquidar: number;
}>;

/**
 * «Agencias» (DEC-RES-221): el alta arriba (solo quien puede cargarlas) y debajo cada agencia con su comisión, si está dada de baja y cuántas habitaciones le quedan sin liquidar. Sin permiso de cargar,
 * solo se mira.
 */
export function PantallaDeAgencias({
  agencias,
  alta,
  acciones,
  textos,
}: Readonly<{
  agencias: readonly AgenciaDeLaPantalla[];
  /** `null`: la persona no puede cargar agencias. */
  alta: Readonly<{ accion: AccionDeFormulario; clientes: readonly ClienteElegible[] }> | null;
  acciones: Readonly<
    Record<string, Readonly<{ guardar: AccionDeFormulario; estado: AccionDeFormulario }>>
  >;
  textos: TextosDeAgencias;
}>) {
  return (
    <div className={estilos["raiz"]}>
      <EnlaceDeAccion variante="secundaria" href={RUTA_DE_LIQUIDACIONES_DE_AGENCIAS}>
        {textos.liquidacionesTitulo}
      </EnlaceDeAccion>
      {alta === null ? null : (
        <>
          <h2>{textos.nueva}</h2>
          <FormularioDeNuevaAgencia accion={alta.accion} clientes={alta.clientes} textos={textos} />
          <EnlaceDeAccion variante="secundaria" href={RUTA_DE_NUEVO_CLIENTE_PARA_AGENCIA}>
            {textos.nuevoCliente}
          </EnlaceDeAccion>
        </>
      )}
      {agencias.length === 0 ? <p>{textos.vacio}</p> : null}
      <ul className={estilos["lista"]} aria-label={textos.titulo}>
        {agencias.map((a) => {
          const propias = acciones[a.id];
          return (
            <li key={a.id} className={estilos["fila"]}>
              <div className={estilos["datos"]}>
                <span className={estilos["nombre"]}>{a.nombre ?? textos.sinNombre}</span>
                <span>
                  {textos.porcentaje}: {porcentajeVisible(a.porcentaje)}
                </span>
                {a.sinLiquidar > 0 ? (
                  <span>
                    {textos.sinLiquidar}: {a.sinLiquidar}
                  </span>
                ) : null}
                {a.activa ? null : <Insignia tono="neutro">{textos.deBaja}</Insignia>}
              </div>
              {propias === undefined ? null : (
                <FormulariosDeUnaAgencia
                  key={a.version}
                  porcentaje={a.porcentaje}
                  activa={a.activa}
                  accionDeGuardar={propias.guardar}
                  accionDeEstado={propias.estado}
                  textos={textos}
                />
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
