import { texto } from "../../../../../../../../src/capacidades/vocabulario/vocabulario";
import { fechaParaMostrar } from "../../../../../../../../src/primitivas/tiempo/fecha-para-mostrar";
import { conTitulo, pantallaDeOperacion } from "../../../../../../pantallas/operacion";
import { cargarElCobroDeLaEstadia } from "../../../../../../servidor/cobro-de-la-estadia";
import { ofertaConNombreDelPermiso } from "../../../../../../servidor/permisos-de-la-persona";
import { ErrorDelDetalle } from "../../../../../../ui/patrones/ErrorDelDetalle";
import { textosDeCobrar } from "../../../../../../ui/plantillas/cobrar/textos-de-cobrar";
import { opcionDeCaja } from "../../../../../../ui/plantillas/cuenta-corriente/textos-de-cobrar-a-cuenta";
import { civil } from "../../../../../../ui/plantillas/reservas/fechas-del-calendario";
import { HojaDelCobroDeLaEstadia } from "../../../../../../ui/plantillas/reservas/HojaDelCobroDeLaEstadia.cliente";
import { VolverALaReserva } from "../../../../../../ui/plantillas/reservas/VolverALaReserva.cliente";
import {
  rutaDeLaCuenta,
  rutaDeLaReserva,
} from "../../../../../../ui/plantillas/reservas/rutas-de-reservas";
import {
  preguntarPorElCobroDeLaEstadiaAccion,
  registrarCobroDeLaEstadiaAccion,
} from "../../../acciones-de-cobro-de-estadia";

const COINCIDE = {
  EMAIL: "reservas.cobro.mismo_email",
  TELEFONO: "reservas.cobro.mismo_telefono",
  NOMBRE: "reservas.cobro.mismo_nombre",
} as const;

const TERMINA = {
  TELEFONO: "reservas.cobro.telefono_termina",
  DOCUMENTO: "reservas.cobro.documento_termina",
} as const;

const unico = (v: string | string[] | undefined): string => (typeof v === "string" ? v : "");

// `/reservas/cobro?estadia=<id>&reserva=<id>`: cobrar la seña de una estadía. Cobrar pide `reservas.registrar_cobro` e `ingresos_de_dinero.registrar` y una caja abierta: todo lo vuelve a decidir el servidor.
export default async function PaginaDelCobro({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const consulta = await searchParams;
  const estadiaId = unico(consulta["estadia"]);
  const reservaId = unico(consulta["reserva"]);
  return pantallaDeOperacion({ titulo: "reservas.menu.area" }, async ({ contexto }) => {
    const respuesta = await cargarElCobroDeLaEstadia(contexto, estadiaId);
    if (!respuesta.ok) return <ErrorDelDetalle error={respuesta.error} />;
    const hoja = respuesta.dato;
    let oferta = await ofertaConNombreDelPermiso(contexto, "reservas.registrar_cobro");
    if (oferta.permitida) {
      oferta = await ofertaConNombreDelPermiso(contexto, "ingresos_de_dinero.registrar");
    }
    const cajas =
      hoja.jornadaActual.estado !== "ABIERTA"
        ? []
        : hoja.cajas.flatMap((c) =>
            c.estado === "ABIERTA" && !c.jornadaVencida && c.fechaDeNegocio !== null
              ? [
                  {
                    cajaId: c.cajaId,
                    etiqueta: opcionDeCaja(c.nombre, hoja.sucursal ?? ""),
                    fecha: fechaParaMostrar(civil(c.fechaDeNegocio)),
                  },
                ]
              : [],
          );
    const d = {};
    const textos = textosDeCobrar();
    return conTitulo(
      texto(d, "reservas.reserva.registrar_cobro"),
      <>
        <VolverALaReserva href={rutaDeLaReserva(reservaId)} />
        <HojaDelCobroDeLaEstadia
          quien={`${texto(d, "reservas.bloqueos.habitacion")} ${hoja.habitacion} · ${hoja.titular}`}
          saldo={hoja.saldo}
          conCliente={hoja.conCliente}
          parecidas={hoja.parecidas.map((f) => ({
            parteId: f.parteId,
            nombre: f.nombre,
            coincide: [
              ...f.coincide.map((c) => texto(d, COINCIDE[c])),
              ...f.pistas.map((p) =>
                p.tipo === "EMAIL" ? p.email : texto(d, TERMINA[p.tipo], { digitos: p.termina }),
              ),
            ].join(", "),
            indistinguible: f.indistinguible,
          }))}
          cajas={cajas}
          opciones={hoja.opciones}
          textos={{
            saldo: texto(d, "cuenta_corriente.lista.saldo"),
            caja: texto(d, "cuenta_corriente.cobro.caja"),
            sinElegirCaja: textos.sinElegir,
            sinCaja: texto(d, "cuenta_corriente.cobro.sin_caja"),
            verificando: texto(d, "ventas.envio.cobro_verificando"),
            vincular: texto(d, "reservas.reserva.vincular_cliente"),
            verCuenta: texto(d, "ventas.venta.ver_cuenta"),
            fichasParecidas: texto(d, "reservas.cobro.fichas_parecidas"),
            fichaNueva: texto(d, "reservas.cobro.ficha_nueva"),
            elegirUna: texto(d, "selector.elegir_una_opcion"),
          }}
          textosDeCobrar={textos}
          motivoSinPermiso={oferta.permitida ? null : oferta.motivo}
          reserva={rutaDeLaReserva(reservaId)}
          cuenta={rutaDeLaCuenta(estadiaId, reservaId)}
          cobrar={registrarCobroDeLaEstadiaAccion.bind(null, estadiaId)}
          preguntar={preguntarPorElCobroDeLaEstadiaAccion.bind(null, estadiaId)}
        />
      </>,
    );
  });
}
