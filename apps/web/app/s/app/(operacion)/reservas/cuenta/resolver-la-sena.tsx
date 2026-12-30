import type { ReactNode } from "react";
import { texto } from "../../../../../../../../src/capacidades/vocabulario/vocabulario";
import type { ContextoOperativo } from "../../../../../../../../src/contexto/contexto";
import { ofertaConNombreDelPermiso } from "../../../../../../servidor/permisos-de-la-persona";
import { nuevaClaveDeReservas } from "../../../../../../servidor/reservas";
import type { CuentaArmada } from "../../../../../../ui/plantillas/reservas/modelo-de-la-cuenta";
import {
  HojaDeAnularLaResolucion,
  HojaDeResolverLaSena,
} from "../../../../../../ui/plantillas/reservas/ResolverLaSena.cliente";
import estilos from "../../../../../../ui/plantillas/reservas/Reserva.module.css";
import {
  anularResolucionDeSenaAccion,
  resolverSenaAccion,
} from "../../../acciones-de-resolver-sena";

/**
 * «Retener», «Dejar a favor del cliente» y anular lo resuelto, por cada seña de la cuenta. Solo sale algo en una cancelada o no presentada (lo dice el servidor). Sin permiso, el botón va apagado
 * diciendo a quién pedírselo; el servidor lo vuelve a decidir al enviar.
 */
export async function resolverDeLaCuenta(
  contexto: ContextoOperativo,
  cobros: CuentaArmada["cobros"],
  estadiaId: string,
  ruta: string,
): Promise<((cobroId: string) => ReactNode) | undefined> {
  if (cobros === null) return undefined;
  const confirmar = await ofertaConNombreDelPermiso(contexto, "estadias.cancelar");
  const cambiar = await ofertaConNombreDelPermiso(contexto, "estadias.cambiar_destino_de_sena");
  const d = {};
  const textos = {
    titulo: texto(d, "reservas.sena.titulo"),
    retener: texto(d, "reservas.sena.retener"),
    dejarAFavor: texto(d, "reservas.sena.dejar_a_favor"),
    propuesto: texto(d, "reservas.sena.propuesto"),
    anular: texto(d, "ventas.ticket.anular"),
    importe: texto(d, "ventas.cobro.importe"),
    motivo: texto(d, "ventas.ticket.motivo"),
    cancelar: texto(d, "caja.accion.cancelar"),
    cerrar: texto(d, "vidriera.producto.cerrar"),
    sinConexion: texto(d, "conexion.no_se_puede_enviar"),
  };
  const detalles = new Map(cobros.renglones.map((r) => [r.id, `${r.fecha} · ${r.importe}`]));
  const claves = new Map(
    cobros.renglones.map((r) => [
      r.id,
      { retener: nuevaClaveDeReservas(), aFavor: nuevaClaveDeReservas() },
    ]),
  );
  const anulaciones = new Map(
    [...cobros.senas.values()].flatMap((s) =>
      s.resoluciones.map((r) => [r.id, nuevaClaveDeReservas()]),
    ),
  );
  const hojas = (cobroId: string): ReactNode => {
    const sena = cobros.senas.get(cobroId);
    const clave = claves.get(cobroId);
    if (sena === undefined || clave === undefined) return null;
    const p = sena.porResolver;
    const comunes = {
      detalle: detalles.get(cobroId) ?? "",
      propuesto: {
        importe: p?.propuesto ?? "",
        conFormato: p?.propuestoConFormato ?? "",
        destino: p?.destino ?? "RETENCION",
      },
      textos,
    };
    // Confirmar el destino propuesto es de quien cancela; el otro, de quien puede cambiarlo.
    const sinPermisoPara = (tipo: "RETENCION" | "A_FAVOR") => {
      const oferta = (p?.destino ?? "RETENCION") === tipo ? confirmar : cambiar;
      return oferta.permitida ? null : oferta.motivo;
    };
    return (
      <div className={estilos["hoja"]}>
        {/* Las dos hojas quedan montadas aunque ya no se ofrezcan: si otra persona resolvió con la hoja abierta, el rechazo tiene que verse. */}
        <HojaDeResolverLaSena
          {...comunes}
          tipo="RETENCION"
          accion={resolverSenaAccion.bind(
            null,
            estadiaId,
            cobroId,
            "RETENCION",
            clave.retener,
            p?.libre ?? "0.00",
            ruta,
          )}
          ofrecida={p?.retener === true}
          sinPermiso={sinPermisoPara("RETENCION")}
        />
        <HojaDeResolverLaSena
          {...comunes}
          tipo="A_FAVOR"
          accion={resolverSenaAccion.bind(
            null,
            estadiaId,
            cobroId,
            "A_FAVOR",
            clave.aFavor,
            p?.libre ?? "0.00",
            ruta,
          )}
          ofrecida={p?.aFavor === true}
          sinPermiso={sinPermisoPara("A_FAVOR")}
        />
        {sena.resoluciones.map((r) => (
          <HojaDeAnularLaResolucion
            key={r.id}
            accion={anularResolucionDeSenaAccion.bind(
              null,
              estadiaId,
              r.id,
              anulaciones.get(r.id) ?? "",
              ruta,
            )}
            detalle={r.detalle}
            textos={textos}
            sinPermiso={cambiar.permitida ? null : cambiar.motivo}
          />
        ))}
      </div>
    );
  };
  return hojas;
}
