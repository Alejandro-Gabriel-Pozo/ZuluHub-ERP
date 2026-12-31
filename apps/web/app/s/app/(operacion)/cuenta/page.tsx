import { pantallaDeOperacion } from "../../../../../pantallas/operacion";
import { pantallasDeCuenta } from "../../../../../servidor/modulos";
import { PantallaDeCuenta } from "../../../../../ui/plantillas/sesion/PantallaDeCuenta";
import { cerrarSesionAccion } from "../../acciones";

// Cuenta: la empresa y el rol, el acceso a Configuración fiscal, a Configuración, al Contacto de la sucursal, a Usuarios, a Roles, a Sucursales y a la configuración de caja (Cajas, Medios de pago y Cuentas de cobro; cada uno solo con su permiso) y
// cerrar sesión.
export default function PaginaDeCuenta() {
  return pantallaDeOperacion(
    { titulo: "cuenta.titulo", actual: "cuenta" },
    async ({ empresa, contexto }) => {
      // Las pantallas de Cuenta salen de la misma tabla del menú (`ui/navegacion/menu.ts`), con su módulo y su acción: el servidor decide y vuelve
      // a validar al abrir y al guardar.
      const pantallas = await pantallasDeCuenta(contexto);
      const configuracionFiscal = pantallas.get("configuracion-fiscal");
      const configuracion = pantallas.get("configuracion");
      const contactoDeLaSucursal = pantallas.get("contacto");
      const usuarios = pantallas.get("usuarios");
      const roles = pantallas.get("roles");
      const sucursalesDeLaEmpresa = pantallas.get("sucursales");
      // La configuración de caja, en el orden de las pestañas: cada entrada sale de la misma tabla y solo si la persona tiene su permiso.
      const configuracionDeCaja = (
        ["cajas", "medios-de-pago", "cuentas-de-cobro"] as const
      ).flatMap((clave) => pantallas.get(clave) ?? []);
      return (
        <PantallaDeCuenta
          empresa={empresa}
          {...(configuracionFiscal === undefined ? {} : { configuracionFiscal })}
          {...(configuracion === undefined ? {} : { configuracion })}
          {...(contactoDeLaSucursal === undefined ? {} : { contactoDeLaSucursal })}
          {...(usuarios === undefined ? {} : { usuarios })}
          {...(roles === undefined ? {} : { roles })}
          {...(sucursalesDeLaEmpresa === undefined ? {} : { sucursalesDeLaEmpresa })}
          configuracionDeCaja={configuracionDeCaja}
          accionDeCerrarSesion={cerrarSesionAccion}
        />
      );
    },
  );
}
