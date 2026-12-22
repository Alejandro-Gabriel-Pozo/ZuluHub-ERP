import { pantallaDeOperacion } from "../../../../../../pantallas/operacion";
import { cargarLasCajasFuertesDeLaSucursal } from "../../../../../../servidor/caja-fuerte";
import { cargarLaCajaDeLaSucursal } from "../../../../../../servidor/sesion-de-caja";
import { ErrorDelDetalle } from "../../../../../../ui/patrones/ErrorDelDetalle";
import { ESTADOS_DE_CAJA } from "../../../../../../ui/plantillas/caja/modelo-de-la-caja";
import type { CajaAbiertaParaTraspasar } from "../../../../../../ui/plantillas/caja/modelo-de-caja-fuerte";
import { PantallaDeCajaFuerte } from "../../../../../../ui/plantillas/caja/PantallaDeCajaFuerte";
import {
  contarCajaFuerteAccion,
  crearCajaFuerteAccion,
  ponerSaldoInicialAccion,
  traspasarCajaFuerteAccion,
} from "../../../acciones-de-caja-fuerte";

// `/caja/caja-fuerte` (E1b-1): las cajas fuertes de la sucursal elegida. Las cajas con sesión abierta y su efectivo salen de la lectura de «Caja»; si quien mira no puede verlas, no hay con qué traspasar
// y los botones salen apagados. El permiso de cada acción lo decide el servidor al enviar; la fila del menú solo se ofrece a quien tiene `caja_fuerte.ver`.
export default async function PaginaDeCajaFuerte() {
  return pantallaDeOperacion({ titulo: "caja.fuerte.titulo" }, async ({ contexto }) => {
    const fuertes = await cargarLasCajasFuertesDeLaSucursal(contexto);
    if (!fuertes.ok) return <ErrorDelDetalle error={fuertes.error} />;
    const lectura = await cargarLaCajaDeLaSucursal(contexto);
    const cajas = (lectura.ok ? lectura.dato.cajas : []).flatMap(
      (caja): readonly CajaAbiertaParaTraspasar[] => {
        if (caja.estado !== ESTADOS_DE_CAJA.abierta || caja.sesion === null) return [];
        const efectivo = caja.sesion.lineas.find(
          (linea) => linea.medioTipo === "EFECTIVO" && linea.cuentaDeCobroId === null,
        );
        return efectivo === undefined
          ? []
          : [{ cajaId: caja.cajaId, nombre: caja.nombre, efectivo: efectivo.esperado }];
      },
    );
    return (
      <PantallaDeCajaFuerte
        fuertes={fuertes.dato}
        cajas={cajas}
        acciones={{
          crear: crearCajaFuerteAccion,
          saldoInicial: ponerSaldoInicialAccion,
          traspasar: traspasarCajaFuerteAccion,
          contar: contarCajaFuerteAccion,
        }}
      />
    );
  });
}
