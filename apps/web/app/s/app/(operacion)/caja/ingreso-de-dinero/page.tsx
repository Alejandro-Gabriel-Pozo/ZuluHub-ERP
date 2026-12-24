import { ofertaConNombreDelPermiso } from "../../../../../../servidor/permisos-de-la-persona";
import { ProveedorDelPermisoDeDevolver } from "../../../../../../ui/patrones/PermisoDeDevolver.cliente";
import { pantallaDeOperacion } from "../../../../../../pantallas/operacion";
import {
  cargarLaCajaDeLaSucursal,
  cargarLosIngresosDeLaCaja,
  cargarLosMediosParaElIngreso,
} from "../../../../../../servidor/sesion-de-caja";
import { ErrorDelDetalle } from "../../../../../../ui/patrones/ErrorDelDetalle";
import { ESTADOS_DE_CAJA } from "../../../../../../ui/plantillas/caja/modelo-de-la-caja";
import { PantallaDeIngresoDeDinero } from "../../../../../../ui/plantillas/caja/PantallaDeIngresoDeDinero";
import {
  anularIngresoDeDineroAccion,
  devolverIngresoDeDineroAccion,
  registrarIngresoDeDineroAccion,
} from "../../../acciones-de-sesion-de-caja";

// `/caja/ingreso-de-dinero`: plata que entra a la caja sin ticket ni factura. Un bloque por cada caja con sesión abierta de la sucursal elegida; sin ninguna, el aviso «Abrí la caja para cobrar».
// Los medios y cuentas los ofrece el servidor y los vuelve a validar al escribir. El permiso lo decide el servidor al enviar; la fila del menú solo se ofrece a quien tiene la acción.
export default async function PaginaDeIngresoDeDinero() {
  return pantallaDeOperacion({ titulo: "caja.ingreso.titulo" }, async ({ contexto }) => {
    const lectura = await cargarLaCajaDeLaSucursal(contexto);
    if (!lectura.ok) return <ErrorDelDetalle error={lectura.error} />;
    const medios = await cargarLosMediosParaElIngreso(contexto);
    if (!medios.ok) return <ErrorDelDetalle error={medios.error} />;
    const abiertas = lectura.dato.cajas.flatMap((caja) =>
      caja.estado === ESTADOS_DE_CAJA.abierta && caja.sesion !== null
        ? [{ cajaId: caja.cajaId, nombre: caja.nombre, sesionId: caja.sesion.sesionId }]
        : [],
    );
    const ingresos = await cargarLosIngresosDeLaCaja(
      contexto,
      abiertas.map((caja) => caja.sesionId),
    );
    if (!ingresos.ok) return <ErrorDelDetalle error={ingresos.error} />;
    const cajas = abiertas.map((caja) => ({
      cajaId: caja.cajaId,
      nombre: caja.nombre,
      ingresos: ingresos.dato[caja.sesionId] ?? [],
    }));
    const permisoDeDevolver = await ofertaConNombreDelPermiso(contexto, "devoluciones.registrar");
    return (
      <ProveedorDelPermisoDeDevolver permiso={permisoDeDevolver}>
        <PantallaDeIngresoDeDinero
          cajas={cajas}
          medios={medios.dato}
          acciones={{
            registrar: registrarIngresoDeDineroAccion,
            anular: anularIngresoDeDineroAccion,
            devolver: devolverIngresoDeDineroAccion,
          }}
        />
      </ProveedorDelPermisoDeDevolver>
    );
  });
}
