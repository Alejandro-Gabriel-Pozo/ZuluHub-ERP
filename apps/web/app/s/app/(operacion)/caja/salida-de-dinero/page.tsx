import {
  CATEGORIAS_ELEGIBLES_DE_SALIDA,
  reglaDeLaCategoria,
} from "../../../../../../../../src/modulos/caja/publico";
import { pantallaDeOperacion } from "../../../../../../pantallas/operacion";
import { puedeAdministrarLosRubros } from "../../../../../../servidor/ofertas-de-compras";
import { ofertaConNombreDelPermiso } from "../../../../../../servidor/permisos-de-la-persona";
import {
  cargarLaCajaDeLaSucursal,
  cargarLosMediosParaElIngreso,
  cargarLaImputacionDeLaSalida,
} from "../../../../../../servidor/sesion-de-caja";
import { Aviso } from "../../../../../../ui/componentes/Aviso";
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

// `/caja/salida-de-dinero`: sacar plata de la caja sin compra, por cualquier medio activo (DEC-CAJ-166) (maqueta M2 `salida-de-dinero.html`). Un bloque por cada caja con sesión abierta de la sucursal elegida; sin ninguna, el aviso «Abrí la caja
// para cobrar». El medio (el efectivo de la sesión) sale de las líneas de la sesión: el servidor lo vuelve a validar. Sin sucursal elegida no se asume «todas»: sale el genérico. El permiso lo decide el
// servidor al enviar; a quien no lo tiene y entra por la dirección se le dice cuál pedir.
export default async function PaginaDeSalidaDeDinero() {
  return pantallaDeOperacion({ titulo: "caja.salida.titulo" }, async ({ contexto }) => {
    // Sin permiso se dice cuál pedir antes de cargar el formulario (DEC-PAN-138). El servidor lo vuelve a exigir al registrar.
    const oferta = await ofertaConNombreDelPermiso(contexto, "salidas_de_dinero.registrar");
    if (!oferta.permitida && oferta.motivo !== null) {
      return <Aviso tono="aviso">{oferta.motivo}</Aviso>;
    }
    const lectura = await cargarLaCajaDeLaSucursal(contexto);
    if (!lectura.ok) return <ErrorDelDetalle error={lectura.error} />;
    const imputacion = await cargarLaImputacionDeLaSalida(contexto);
    if (!imputacion.ok) return <ErrorDelDetalle error={imputacion.error} />;
    const cajas = lectura.dato.cajas.flatMap((caja): readonly CajaAbiertaParaSalir[] => {
      if (caja.estado !== ESTADOS_DE_CAJA.abierta || caja.sesion === null) return [];
      const efectivo = caja.sesion.lineas.find(
        (linea) => linea.medioTipo === "EFECTIVO" && linea.cuentaDeCobroId === null,
      );
      return efectivo === undefined
        ? []
        : [{ cajaId: caja.cajaId, nombre: caja.nombre, medioDePagoId: efectivo.medioDePagoId }];
    });
    const medios = await cargarLosMediosParaElIngreso(contexto);
    if (!medios.ok) return <ErrorDelDetalle error={medios.error} />;
    return (
      <PantallaDeSalidaDeDinero
        cajas={cajas}
        medios={medios.dato}
        categorias={CATEGORIAS_ELEGIBLES_DE_SALIDA}
        categoriasConRubro={CATEGORIAS_ELEGIBLES_DE_SALIDA.filter(
          (categoria) => reglaDeLaCategoria(categoria).llevaRubro,
        )}
        rubros={imputacion.dato.rubros}
        puedeAdministrarRubros={await puedeAdministrarLosRubros(contexto)}
        sucursales={imputacion.dato.sucursales}
        sucursalDeLaCajaId={imputacion.dato.sucursalDeLaCajaId}
        acciones={{
          registrar: registrarSalidaDeDineroAccion,
          anular: anularMovimientoDeCajaAccion,
        }}
      />
    );
  });
}
