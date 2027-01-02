import type { ReactNode } from "react";
import type { AccionDeFormulario } from "../../patrones/FormularioDeAccion.cliente";
import type { PestanasArmadas } from "./modelo-de-pestanas";
import type { ListaDeTarifasArmada } from "./modelo-de-tarifas";
import { PestanasDeReservas } from "./PestanasDeReservas";
import estilos from "./Reservas.module.css";
import { VentanaDeAlta } from "./VentanasDeTarifas.cliente";

/**
 * «Tarifas» (maqueta aprobada, DEC-RES-077): las tarifas de la sucursal de trabajo, cada una con su enlace a la ficha, y arriba «Agregar tarifa». Sin textos propios. Cada ventana se dibuja de
 * nuevo (con su `key`) cuando cambia la clave: después de guardar vuelve cerrada.
 */
export function PantallaDeTarifas({
  lista,
  crear,
  nuevaClave,
  pestanas = null,
  error,
  feriados = null,
  grupos = null,
}: Readonly<{
  /** `null` si no se pudo listar (entonces va `error`). */
  lista: ListaDeTarifasArmada | null;
  crear: (claveDeCreacion: string, claveDelConcepto: string) => AccionDeFormulario;
  nuevaClave: () => string;
  pestanas?: PestanasArmadas | null;
  error?: ReactNode;
  /** La sección de «Feriados» ya armada. */
  feriados?: ReactNode;
  /** El enlace a «Grupos de sucursales»; `null` si no se ofrece. */
  grupos?: Readonly<{ href: string; texto: string }> | null;
}>) {
  if (lista === null) {
    return (
      <div className={estilos["raiz"]}>
        <PestanasDeReservas pestanas={pestanas} />
        {error ?? null}
      </div>
    );
  }
  const clave = nuevaClave();
  const claveDelConcepto = nuevaClave();
  return (
    <div className={estilos["raiz"]}>
      <PestanasDeReservas pestanas={pestanas} />
      {error ?? null}
      {lista.agregar === null ? null : (
        <div>
          <VentanaDeAlta
            key={clave}
            abrir={lista.agregar.texto}
            accion={crear(clave, claveDelConcepto)}
            textos={lista.textos}
            productos={lista.agregar.productos}
          />
        </div>
      )}
      {grupos === null ? null : <a href={grupos.href}>{grupos.texto}</a>}
      {lista.vacio === null ? null : <p className={estilos["detalle"]}>{lista.vacio}</p>}
      <ul className={estilos["lista"]}>
        {lista.filas.map((fila) => (
          <li key={fila.id} className={estilos["fila"]}>
            <div className={estilos["cabecera"]}>
              <a href={fila.href}>{fila.nombre}</a>
              {fila.pausada === null ? null : <span>{fila.pausada}</span>}
              {fila.compartida === null ? null : <span>{fila.compartida}</span>}
            </div>
            <p className={estilos["detalle"]}>{fila.detalle}</p>
          </li>
        ))}
      </ul>
      {feriados}
    </div>
  );
}
