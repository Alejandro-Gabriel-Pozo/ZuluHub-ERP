import type { ReactNode } from "react";
import { texto } from "../../../../../../../../src/capacidades/vocabulario/vocabulario";
import { conTitulo, pantallaDeOperacion } from "../../../../../../pantallas/operacion";
import {
  cargarElFolioDeLaEstadia,
  cargarLaCuentaDeLaEstadia,
  cargarLaDevolucionDeSena,
} from "../../../../../../servidor/cuenta-de-estadia";
import { quedaAlgoPorFacturar } from "../../../../../../servidor/factura-de-estadia";
import {
  ofertaConNombreDelPermiso,
  puedeLaAccion,
} from "../../../../../../servidor/permisos-de-la-persona";
import { nuevaClaveDeReservas } from "../../../../../../servidor/reservas";
import { ErrorDelDetalle } from "../../../../../../ui/patrones/ErrorDelDetalle";
import { textosDeCobrar } from "../../../../../../ui/plantillas/cobrar/textos-de-cobrar";
import {
  DevolverLaSena,
  DevolverSinPermiso,
} from "../../../../../../ui/plantillas/reservas/DevolverLaSena.cliente";
import { armarLaCuenta } from "../../../../../../ui/plantillas/reservas/modelo-de-la-cuenta";
import { PantallaDeLaCuenta } from "../../../../../../ui/plantillas/reservas/PantallaDeLaCuenta";
import {
  lineasEnLugarDelSaldo,
  saldoDelFolio,
} from "../../../../../../ui/plantillas/reservas/modelo-del-folio";
import { HojaDeAnularLaSena } from "../../../../../../ui/plantillas/reservas/HojaDeAnularLaSena.cliente";
import { rutaDeLaCuenta } from "../../../../../../ui/plantillas/reservas/rutas-de-reservas";
import { anularSenaAccion } from "../../../acciones-de-anular-sena";
import { devolverSenaAccion } from "../../../acciones-de-devolver-sena";
import { pasarNochesAccion } from "../../../acciones-de-cuenta-de-estadia";
import { resolverDeLaCuenta } from "./resolver-la-sena";

const unico = (v: string | string[] | undefined): string => (typeof v === "string" ? v : "");

// `/reservas/cuenta?estadia=<id>&reserva=<id>`: la cuenta de una estadía. Verla pide `folios.ver`; pasar las noches, `estadias.liquidar` y, sin cuenta, `folios.abrir`: todo lo vuelve a decidir el servidor.
export default async function PaginaDeLaCuenta({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const consulta = await searchParams;
  const estadiaId = unico(consulta["estadia"]);
  return pantallaDeOperacion({ titulo: "reservas.menu.area" }, async ({ contexto }) => {
    const respuesta = await cargarLaCuentaDeLaEstadia(contexto, estadiaId);
    if (!respuesta.ok) return <ErrorDelDetalle error={respuesta.error} />;
    const leida = respuesta.dato;
    // Sin el folio no se sabe cuánto es del huésped: antes que mostrar un saldo que puede incluir lo de otro, se dice el error.
    const folio = await cargarElFolioDeLaEstadia(contexto, estadiaId);
    if (!folio.ok) return <ErrorDelDetalle error={folio.error} />;
    let facturar = await ofertaConNombreDelPermiso(contexto, "comprobantes.emitir");
    if (facturar.permitida && !(await quedaAlgoPorFacturar(contexto, estadiaId))) {
      facturar = { ...facturar, permitida: false };
    }
    const conSaldoDelFolio = { ...leida, saldo: saldoDelFolio(folio.dato) };
    const cuenta = armarLaCuenta(conSaldoDelFolio, unico(consulta["reserva"]), {
      vincular: await ofertaConNombreDelPermiso(contexto, "estadias.editar"),
      entrada: await ofertaConNombreDelPermiso(contexto, "estadias.registrar_entrada"),
      ajustarPrecio: await ofertaConNombreDelPermiso(contexto, "estadias.ajustar_precio"),
      facturar,
      crearTarifa: await puedeLaAccion(contexto, "tarifas.crear"),
    });
    let pasar;
    if (leida.paraPasar.length > 0) {
      let oferta = await ofertaConNombreDelPermiso(contexto, "estadias.liquidar");
      if (oferta.permitida && !leida.abierta) {
        oferta = await ofertaConNombreDelPermiso(contexto, "folios.abrir");
      }
      pasar = {
        accion: oferta.permitida
          ? pasarNochesAccion.bind(null, estadiaId, nuevaClaveDeReservas(), leida.paraPasar)
          : undefined,
        motivo: oferta.permitida ? null : oferta.motivo,
      };
    }
    // «Anular» una seña: se ofrece a quien puede devolver y anular en la caja (anular una seña pide el permiso de devolver, DEC-RES-126); el servidor lo vuelve a decidir.
    // Cada cobro lleva su hoja aunque hoy no se ofrezca: si deja de poder anularse con la hoja abierta, el rechazo tiene que quedar a la vista.
    let anular: ((cobroId: string) => ReactNode) | undefined;
    if (cuenta.cobros !== null) {
      const puede =
        (await ofertaConNombreDelPermiso(contexto, "devoluciones.registrar")).permitida &&
        (await ofertaConNombreDelPermiso(contexto, "movimientos_caja.anular")).permitida;
      const anulables = new Set(puede ? cuenta.cobros.anulables : []);
      const ruta = rutaDeLaCuenta(estadiaId, unico(consulta["reserva"]));
      const d = {};
      const textos = {
        anular: texto(d, "ventas.ticket.anular"),
        soloSi: texto(d, "caja.ingreso.anular_solo_si"),
        motivo: texto(d, "ventas.ticket.motivo"),
        cancelar: texto(d, "caja.accion.cancelar"),
        cerrar: texto(d, "vidriera.producto.cerrar"),
        sinConexion: texto(d, "conexion.no_se_puede_enviar"),
      };
      const detalles = new Map(
        cuenta.cobros.renglones.map((r) => [r.id, `${r.fecha} · ${r.importe}`]),
      );
      const claves = new Map([...detalles.keys()].map((id) => [id, nuevaClaveDeReservas()]));
      const hojaDe = (cobroId: string): ReactNode => {
        const clave = claves.get(cobroId);
        return clave === undefined ? null : (
          <HojaDeAnularLaSena
            accion={anularSenaAccion.bind(null, estadiaId, cobroId, clave, ruta)}
            textos={textos}
            detalle={detalles.get(cobroId) ?? ""}
            ofrecida={anulables.has(cobroId)}
          />
        );
      };
      anular = hojaDe;
    }
    // «Devolver» una seña: se ofrece a quien puede devolver; el tope, la caja y el estado del cobro los decide el servidor al enviar.
    let devolver: ((cobroId: string, junto: ReactNode) => ReactNode) | undefined;
    const paraDevolver =
      cuenta.cobros === null
        ? null
        : await ofertaConNombreDelPermiso(contexto, "devoluciones.registrar");
    if (cuenta.cobros !== null && paraDevolver !== null && !paraDevolver.permitida) {
      const devolvibles = new Set(cuenta.cobros.devolvibles);
      const motivo = paraDevolver.motivo;
      const sinPermiso = (cobroId: string, junto: ReactNode): ReactNode => (
        <>
          {motivo !== null && devolvibles.has(cobroId) ? (
            <DevolverSinPermiso motivo={motivo} />
          ) : null}
          {junto}
        </>
      );
      devolver = sinPermiso;
    } else if (cuenta.cobros !== null) {
      // Sin permiso para ver cajas o medios no se ofrece; la cuenta se muestra igual.
      const hoja = await cargarLaDevolucionDeSena(contexto);
      if (hoja.ok) {
        const { jornadaActual, cajas: deLaSucursal, medios } = hoja.dato;
        const cajas =
          jornadaActual.estado !== "ABIERTA"
            ? []
            : deLaSucursal
                .filter((c) => c.estado === "ABIERTA" && !c.jornadaVencida)
                .map((c) => ({ cajaId: c.cajaId, etiqueta: c.nombre }));
        const d = {};
        const comunes = textosDeCobrar();
        const textos = {
          caja: texto(d, "cuenta_corriente.cobro.caja"),
          sinElegirCaja: comunes.sinElegir,
          sinCaja: texto(d, "ventas.error.caja_cerrada"),
          abrirCaja: comunes.abrirCaja,
          cancelar: texto(d, "caja.accion.cancelar"),
        };
        const devolvibles = new Set(cuenta.cobros.devolvibles);
        const detalles = new Map(
          cuenta.cobros.renglones.map((r) => [r.id, `${r.fecha} · ${r.importe}`]),
        );
        const accion = devolverSenaAccion.bind(null, estadiaId);
        const hojaDe = (cobroId: string, junto: ReactNode): ReactNode => (
          <DevolverLaSena
            cobroId={cobroId}
            detalle={detalles.get(cobroId) ?? ""}
            cajas={cajas}
            medios={medios}
            textos={textos}
            devolver={accion}
            ofrecida={devolvibles.has(cobroId)}
            junto={junto}
          />
        );
        devolver = hojaDe;
      }
    }
    const resolver = await resolverDeLaCuenta(
      contexto,
      cuenta.cobros,
      estadiaId,
      rutaDeLaCuenta(estadiaId, unico(consulta["reserva"])),
    );
    return conTitulo(
      cuenta.titulo,
      <PantallaDeLaCuenta
        cuenta={cuenta}
        pasar={pasar}
        anular={anular}
        devolver={devolver}
        resolver={resolver}
        folio={lineasEnLugarDelSaldo(folio.dato)}
      />,
    );
  });
}
