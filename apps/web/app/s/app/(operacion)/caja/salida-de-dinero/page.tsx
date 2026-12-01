import { CATEGORIAS_ELEGIBLES_DE_SALIDA } from "../../../../../../../../src/modulos/caja/publico";
import { pantallaDeOperacion } from "../../../../../../pantallas/operacion";
import { cargarLaCajaDeLaSucursal } from "../../../../../../servidor/sesion-de-caja";
import { ErrorDelDetalle } from "../../../../../../ui/patrones/ErrorDelDetalle";
import { ESTADOS_DE_CAJA } from "../../../../../../ui/plantillas/caja/modelo-de-la-caja";
import {
  PantallaDeSalidaDeDinero,
  type CajaAbiertaParaSalir,
} from "../../../../../../ui/plantillas/caja/PantallaDeSalidaDeDinero";
import {
  anularMovimientoDeCajaAccion,
  registrarSalidaDeDineroAccion,
} from "../../../acciones-de-sesion-de-caja";

// `/caja/salida-de-dinero`: sacar efectivo de la caja sin compra (maqueta M2 `salida-de-dinero.html`). Un bloque por cada caja con sesión abierta de la sucursal elegida; sin ninguna, el aviso «Abrí la caja
// para cobrar». El medio (el efectivo de la sesión) sale de las líneas de la sesión: el servidor lo vuelve a validar. Sin sucursal elegida no se asume «todas»: sale el genérico. El permiso lo decide el
// servidor al enviar; la fila del menú solo se ofrece a quien tiene la acción.
export default async function PaginaDeSalidaDeDinero() {
  return pantallaDeOperacion({ titulo: "caja.salida.titulo" }, async ({ contexto }) => {
    const lectura = await cargarLaCajaDeLaSucursal(contexto);
    if (!lectura.ok) return <ErrorDelDetalle error={lectura.error} />;
    const cajas = lectura.dato.cajas.flatMap((caja): readonly CajaAbiertaParaSalir[] => {
      if (caja.estado !== ESTADOS_DE_CAJA.abierta || caja.sesion === null) return [];
      const efectivo = caja.sesion.lineas.find(
        (linea) => linea.medioTipo === "EFECTIVO" && linea.cuentaDeCobroId === null,
      );
      return efectivo === undefined
        ? []
        : [{ cajaId: caja.cajaId, nombre: caja.nombre, medioDePagoId: efectivo.medioDePagoId }];
    });
    return (
      <PantallaDeSalidaDeDinero
        cajas={cajas}
        categorias={CATEGORIAS_ELEGIBLES_DE_SALIDA}
        acciones={{
          registrar: registrarSalidaDeDineroAccion,
          anular: anularMovimientoDeCajaAccion,
        }}
      />
    );
  });
}
