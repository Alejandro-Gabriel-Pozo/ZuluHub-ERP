import type { AccionDeFormulario } from "../../patrones/FormularioDeAccion.cliente";
import type { VinculosArmados } from "./modelo-de-vinculos";
import estilos from "./Reservas.module.css";
import { VentanaDeDesvincular, VentanaDeVincular } from "./VentanasDeVinculos.cliente";

export type AccionesDeVinculos = Readonly<{
  vincular: (claveDeCreacion: string) => AccionDeFormulario;
  desvincular: (tarifaId: string, versionEsperada: number) => AccionDeFormulario;
}>;

/** «Sucursales vinculadas» en la ficha de una tarifa (maqueta aprobada, DEC-RES-077): con cuáles se comparte, «Desvincular» en cada una y «Vincular sucursales». */
export function SeccionDeVinculos({
  vinculos,
  acciones,
  claveDeCreacion,
  version,
}: Readonly<{
  vinculos: VinculosArmados;
  acciones: AccionesDeVinculos;
  claveDeCreacion: string;
  /** La versión de la tarifa que se vio: con cada una nace una ventana limpia. */
  version: number;
}>) {
  if (vinculos === null) return null;
  return (
    <>
      <h3>{vinculos.titulo}</h3>
      {vinculos.vincular === null ? null : (
        <div>
          <VentanaDeVincular
            key={`vincular-${String(version)}-${claveDeCreacion}`}
            vincular={vinculos.vincular}
            accion={acciones.vincular(claveDeCreacion)}
            cancelar={vinculos.cancelar}
            cerrar={vinculos.cerrar}
          />
        </div>
      )}
      {vinculos.filas.length === 0 ? null : (
        <ul className={estilos["lista"]}>
          {vinculos.filas.map((f) => (
            <li key={f.tarifaId} className={estilos["fila"]}>
              <div className={estilos["cabecera"]}>
                <span>{f.sucursal}</span>
              </div>
              {f.desvincular === null ? null : (
                <div>
                  <VentanaDeDesvincular
                    key={`desvincular-${String(f.version)}`}
                    abrir={f.desvincular}
                    sucursal={f.sucursal}
                    aviso={vinculos.quedaComoEsta}
                    accion={acciones.desvincular(f.tarifaId, f.version)}
                    cancelar={vinculos.cancelar}
                    cerrar={vinculos.cerrar}
                  />
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
