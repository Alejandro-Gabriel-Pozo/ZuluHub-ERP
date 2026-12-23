import type { AccionDeFormulario } from "../../patrones/FormularioDeAccion.cliente";
import type { TarifaArmada } from "./modelo-de-tarifas";
import estilos from "./Reservas.module.css";
import { VentanaDeEdicion, VentanaDeEstado } from "./VentanasDeTarifas.cliente";

/** La ficha de una tarifa (maqueta aprobada, DEC-RES-077): su nombre, el redondeo, «Editar» y «Pausar» o «Reactivar». Los conceptos, temporadas y reglas llegan en los tramos siguientes. */
export function PantallaDeLaTarifa({
  tarifa,
  acciones,
}: Readonly<{
  tarifa: TarifaArmada;
  acciones: Readonly<{
    editar: AccionDeFormulario;
    cambiarEstado: (reactivar: boolean) => AccionDeFormulario;
  }>;
}>) {
  return (
    <div className={estilos["raiz"]}>
      <a href={tarifa.volver.href}>{tarifa.volver.texto}</a>
      <div className={estilos["cabecera"]}>
        <h2>{tarifa.nombre}</h2>
        {tarifa.pausada === null ? null : <span>{tarifa.pausada}</span>}
      </div>
      <p className={estilos["detalle"]}>{tarifa.detalle}</p>
      <div className={estilos["acciones"]}>
        {tarifa.editar === null ? null : (
          <VentanaDeEdicion
            key={`editar-${String(tarifa.version)}`}
            abrir={tarifa.editar.texto}
            titulo={tarifa.editar.titulo}
            accion={acciones.editar}
            textos={tarifa.textos}
            nombre={tarifa.nombre}
            redondeo={tarifa.redondeo}
          />
        )}
        {tarifa.estado === null ? null : (
          <VentanaDeEstado
            key={`estado-${String(tarifa.version)}`}
            texto={tarifa.estado.texto}
            nombre={tarifa.nombre}
            accion={acciones.cambiarEstado(tarifa.estado.reactivar)}
            textos={tarifa.textos}
          />
        )}
      </div>
    </div>
  );
}
