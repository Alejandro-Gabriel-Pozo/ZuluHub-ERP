import { ofertaConNombreDelPermiso } from "../../../../../servidor/permisos-de-la-persona";
import { LARGO_MAXIMO_DE_LA_EXPLICACION } from "../../../../../../../src/modulos/cierre/publico";
import { pantallaDeOperacion } from "../../../../../pantallas/operacion";
import {
  cargarElConteoDeLaCaja,
  cargarLaCajaDeLaSucursal,
} from "../../../../../servidor/sesion-de-caja";
import {
  accionesDeLaPantallaDeCaja,
  puedeCrearCajas,
} from "../../../../../servidor/ofertas-de-caja";
import { ErrorDelDetalle } from "../../../../../ui/patrones/ErrorDelDetalle";
import { ESTADOS_DE_CAJA } from "../../../../../ui/plantillas/caja/modelo-de-la-caja";
import {
  PantallaDeCaja,
  type CajaParaDibujar,
} from "../../../../../ui/plantillas/caja/PantallaDeCaja";
import {
  abrirCajaAccion,
  anotarConteoDeCajaAccion,
  confirmarConteoDeCajaAccion,
  cancelarCierreDeCajaAccion,
  cerrarCajaAccion,
  iniciarCierreDeCajaAccion,
} from "../../acciones-de-sesion-de-caja";
import { rotuloDeMesa } from "../../../../../../../src/modulos/salon/publico";
import { cargarElMapaDeMesas } from "../../../../../servidor/salon";

/** Las mesas con cuenta abierta, para mostrarlas al contar la caja (DEC-CAJ-157). Es un dato de MÁS: sin salón o sin permiso de verlo no se muestra y la caja se cierra igual. */
async function mesasAbiertas(): Promise<readonly string[]> {
  const mapa = await cargarElMapaDeMesas();
  if (!mapa.ok) return [];
  return mapa.dato.mesas
    .filter((m) => m.estado === "OCUPADA" || m.estado === "EN_PEDIDO")
    .map((m) => rotuloDeMesa(m.numero));
}

// `/caja`: la pantalla «Caja» del mostrador de la sucursal elegida en el dispositivo (maqueta `caja.html`): abrir, jornada, contar y cerrar. Sin sucursal elegida no se asume «todas»: sale el
// genérico. Sin ninguna caja en la sucursal, dice qué falta y adónde ir. Con el módulo `caja` en desarrollo el servidor rechaza la lectura y sale su motivo. Con una sesión en cierre se lee además lo que hay que contar.
export default async function PaginaDeLaCaja() {
  return pantallaDeOperacion({ titulo: "caja.pantalla.titulo" }, async ({ contexto }) => {
    const lectura = await cargarLaCajaDeLaSucursal(contexto);
    if (!lectura.ok) return <ErrorDelDetalle error={lectura.error} />;
    // DEC-CAJ-173 y DEC-PAN-138: sobre lo de otra persona, el botón sale apagado diciendo a quién pedírselo. Solo una ayuda: el servidor lo vuelve a exigir.
    const cerrarDeOtros = await ofertaConNombreDelPermiso(
      contexto,
      "sesiones_caja.cerrar_de_otros",
    );
    const cancelarDeOtros = await ofertaConNombreDelPermiso(
      contexto,
      "sesiones_caja.cancelar_cierre_de_otros",
    );
    const bloqueosDe = (sesion: (typeof lectura.dato.cajas)[number]["sesion"]) => ({
      cerrar:
        sesion?.abiertaPorOtraPersona && !cerrarDeOtros.permitida
          ? { motivo: cerrarDeOtros.motivo }
          : null,
      cancelarCierre:
        sesion?.cierreDeOtraPersona && !cancelarDeOtros.permitida
          ? { motivo: cancelarDeOtros.motivo }
          : null,
    });
    const cajas: readonly CajaParaDibujar[] = await Promise.all(
      lectura.dato.cajas.map(async (caja): Promise<CajaParaDibujar> => {
        const bloqueos = bloqueosDe(caja.sesion);
        if (caja.estado !== ESTADOS_DE_CAJA.enCierre || caja.sesion === null) {
          return { caja, conteo: null, errorDelConteo: null, bloqueos };
        }
        const conteo = await cargarElConteoDeLaCaja(contexto, { sesionId: caja.sesion.sesionId });
        return conteo.ok
          ? { caja, conteo: conteo.dato, errorDelConteo: null, bloqueos }
          : { caja, conteo: null, errorDelConteo: conteo.error, bloqueos };
      }),
    );
    const abiertas = cajas.some((c) => c.conteo !== null) ? await mesasAbiertas() : [];
    return (
      <PantallaDeCaja
        mesasAbiertas={abiertas}
        cajas={cajas}
        permisos={await accionesDeLaPantallaDeCaja(contexto)}
        acciones={{
          abrir: abrirCajaAccion,
          iniciarCierre: iniciarCierreDeCajaAccion,
          cancelarCierre: cancelarCierreDeCajaAccion,
          cerrar: cerrarCajaAccion,
          confirmarConteo: confirmarConteoDeCajaAccion,
          anotarConteo: anotarConteoDeCajaAccion,
        }}
        largoMaximoDelTexto={LARGO_MAXIMO_DE_LA_EXPLICACION}
        puedeCrearCajas={await puedeCrearCajas(contexto)}
      />
    );
  });
}
