import { cuitParaMostrar } from "../../../../../../src/primitivas/identificacion-fiscal/cuit";
import { fechaCivilDesdeTexto } from "../../../../../../src/primitivas/tiempo/fecha-civil";
import { fechaParaMostrar } from "../../../../../../src/primitivas/tiempo/fecha-para-mostrar";
import type { AccionDeFormulario } from "../../../patrones/FormularioDeAccion.cliente";
import estilos from "../Compras.module.css";
import {
  HojaDeCargarCbu,
  HojaDeConfirmarCbu,
  HojaDeProblemaDeCbu,
  type OpcionDeContactoDeLaFicha,
} from "./FormulariosDeCuentaBancaria.cliente";
import type { TextosDeCuentas } from "./textos-de-cuentas";

type EstadoDelCbu = "SIN_CUENTA" | "SIN_CONFIRMAR" | "CONFIRMADA" | "CON_PROBLEMA";

export type CuentaDeLaSeccion =
  | Readonly<{ tipo: "SOLO_ESTADO"; estado: EstadoDelCbu }>
  | Readonly<{
      tipo: "COMPLETA";
      datos: Readonly<{
        estado: EstadoDelCbu;
        titular: string | null;
        cuitDelTitular: string | null;
        banco: string | null;
        cbu: string | null;
        alias: string | null;
        cuitNoCoincide: boolean;
        confirmadaCon: string | null;
        avisadoPor: string | null;
        detalleDelProblema: string | null;
        contactos: readonly OpcionDeContactoDeLaFicha[];
        primeraConfirmacion: boolean;
        problemaAnterior: string | null;
        hoy: string;
        ultimoPago: string | null;
      }>;
      acciones: Readonly<{
        cargar: AccionDeFormulario;
        /** Con la cuenta vigente ya ligada; `null` si no hay ninguna o no corresponde. */
        confirmar: AccionDeFormulario | null;
        marcar: AccionDeFormulario | null;
      }>;
    }>;

/** «15/11/2026», o `null` si lo guardado no es una fecha (no se muestra nada a medias). */
const fecha = (aaaaMmDd: string | null): string | null => {
  const leida = aaaaMmDd === null ? null : fechaCivilDesdeTexto(aaaaMmDd);
  return leida?.ok === true ? fechaParaMostrar(leida.valor) : null;
};

const textoDelEstado = (estado: EstadoDelCbu, t: TextosDeCuentas): string =>
  ({
    SIN_CUENTA: t.sinNumero,
    SIN_CONFIRMAR: t.sinConfirmar,
    CONFIRMADA: t.cargadoYConfirmado,
    CON_PROBLEMA: t.conProblema,
  })[estado];

/** La sección «CBU» de la ficha del proveedor. Sin el permiso, solo el estado: nunca un número. Página de servidor; los botones son hojas de cliente. */
export function SeccionDeCuentaBancaria({
  cuenta,
  textos,
}: Readonly<{ cuenta: CuentaDeLaSeccion; textos: TextosDeCuentas }>) {
  const renglon = (rotulo: string, valor: string | null) =>
    valor === null ? null : (
      <p className={estilos["renglon"]}>
        <span className={estilos["suave"]}>{rotulo}</span>
        <span>{valor}</span>
      </p>
    );
  const estado = cuenta.tipo === "COMPLETA" ? cuenta.datos.estado : cuenta.estado;
  const problemaAnterior = cuenta.tipo === "COMPLETA" ? fecha(cuenta.datos.problemaAnterior) : null;
  const ultimoPago = cuenta.tipo === "COMPLETA" ? fecha(cuenta.datos.ultimoPago) : null;
  return (
    <section className={estilos["tarjeta"]}>
      <h3 className={estilos["seccion"]}>{textos.titulo}</h3>
      <p className={estilos["renglon"]}>{textoDelEstado(estado, textos)}</p>
      {cuenta.tipo === "SOLO_ESTADO" ? null : (
        <>
          {renglon(textos.titular, cuenta.datos.titular)}
          {renglon(
            textos.cuitDelTitular,
            cuenta.datos.cuitDelTitular === null
              ? null
              : cuitParaMostrar(cuenta.datos.cuitDelTitular),
          )}
          {renglon(textos.banco, cuenta.datos.banco)}
          {renglon(textos.cbu, cuenta.datos.cbu)}
          {renglon(textos.alias, cuenta.datos.alias)}
          {problemaAnterior === null ? null : (
            <p className={estilos["renglon"]} role="status">
              {textos.problemaAnterior.replace("{fecha}", problemaAnterior)}
            </p>
          )}
          {cuenta.datos.cuitNoCoincide ? (
            <p className={estilos["renglon"]} role="status">
              {textos.cuitDistinto}
            </p>
          ) : null}
          {cuenta.datos.confirmadaCon === null ? null : (
            <p className={estilos["suave"]}>
              {textos.confirmadoCon.replace("{contacto}", cuenta.datos.confirmadaCon)}
            </p>
          )}
          {cuenta.datos.estado === "CON_PROBLEMA" ? (
            <>
              <p className={estilos["renglon"]}>{textos.conProblemaBloquea}</p>
              {renglon(textos.quienAviso, cuenta.datos.avisadoPor)}
              {renglon(textos.queDijo, cuenta.datos.detalleDelProblema)}
            </>
          ) : null}
          {ultimoPago === null ? null : (
            <p className={estilos["suave"]}>{textos.ultimoPago.replace("{fecha}", ultimoPago)}</p>
          )}
          <HojaDeCargarCbu accion={cuenta.acciones.cargar} textos={textos} />
          {cuenta.acciones.confirmar === null ? null : (
            <HojaDeConfirmarCbu
              accion={cuenta.acciones.confirmar}
              textos={textos}
              contactos={cuenta.datos.contactos}
              pideOrigen={cuenta.datos.primeraConfirmacion}
              hoy={cuenta.datos.hoy}
            />
          )}
          {cuenta.acciones.marcar === null ? null : (
            <HojaDeProblemaDeCbu accion={cuenta.acciones.marcar} textos={textos} />
          )}
        </>
      )}
    </section>
  );
}
