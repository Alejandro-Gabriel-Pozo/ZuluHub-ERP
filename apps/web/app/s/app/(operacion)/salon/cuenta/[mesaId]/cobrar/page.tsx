import { claveDelNombreDeLaAccion } from "../../../../../../../../../../src/capacidades/vocabulario/nombre-de-la-accion";
import type { ClaveDeTexto } from "../../../../../../../../../../src/capacidades/vocabulario/catalogo";
import { texto } from "../../../../../../../../../../src/capacidades/vocabulario/vocabulario";
import { errorDeCodigo } from "../../../../../../../../../../src/capacidades/experiencia/respuesta";
import { conTitulo, pantallaDeOperacion } from "../../../../../../../../pantallas/operacion";
import { ofertaConNombreDelPermiso } from "../../../../../../../../servidor/permisos-de-la-persona";
import { ProveedorDelPermisoDeDevolver } from "../../../../../../../../ui/patrones/PermisoDeDevolver.cliente";
import { armarLosTextosDeImprimir } from "../../../../../../../../ui/patrones/papel/textos-de-imprimir";
import { cobroDeLaPagina } from "../../../../../../../../servidor/cobrar";
import { accionesDeLaPantallaDeCaja } from "../../../../../../../../servidor/ofertas-de-caja";
import { clientesParaVenderDeLaPagina } from "../../../../../../../../servidor/vender-a-cuenta";
import { cerrarLaMesaALaHabitacionAccion } from "../../../../../acciones-de-cargar-a-la-habitacion";
import { cargaDeLaPagina } from "../../../../../../../../servidor/cargar-a-la-habitacion";
import { ProveedorDeLaConsultaDeLaVenta } from "../../../../../../../../ui/plantillas/cobrar/useRevisarSiEntro.cliente";
import { ProveedorDeCargaALaHabitacion } from "../../../../../../../../ui/plantillas/cobrar/useVentaSinCobro.cliente";
import { puedeCobrarLaMesa } from "../../../../../../../../servidor/ofertas-de-salon";
import { cargarLaFichaDeLaMesa } from "../../../../../../../../servidor/salon";
import { ErrorDelDetalle } from "../../../../../../../../ui/patrones/ErrorDelDetalle";
import { RUTA_DE_LA_CAJA } from "../../../../../../../../ui/plantillas/caja/lista-de-caja";
import { textosDeCobrar } from "../../../../../../../../ui/plantillas/cobrar/textos-de-cobrar";
import { textosDeVenderACuenta } from "../../../../../../../../ui/plantillas/cobrar/textos-de-vender-a-cuenta";
import { textosDeDividirEnElCobro } from "../../../../../../../../ui/plantillas/cobrar/textos-de-dividir-en-el-cobro";
import { textosDeDividir } from "../../../../../../../../ui/plantillas/salon/textos-de-dividir";
import { CobroDeLaMesa } from "../../../../../../../../ui/plantillas/salon/CobroDeLaMesa.cliente";
import {
  MesaConPlatosSinEnviar,
  platosSinEnviar,
} from "../../../../../../../../ui/plantillas/salon/MesaConPlatosSinEnviar";
import { MesaSinCuentaParaCobrar } from "../../../../../../../../ui/plantillas/salon/MesaSinCuentaParaCobrar";
import { CobroRegistradoDeLaMesa } from "../../../../../../../../ui/plantillas/salon/CobroRegistradoDeLaMesa.cliente";
import {
  armarLaMesa,
  textosDeLaMesa,
} from "../../../../../../../../ui/plantillas/salon/modelo-de-la-mesa";
import {
  anularElTicketAccion,
  cobrarLaMesaAccion,
  papelDelTicketAccion,
  verLaVentaDeLaCuentaAccion,
} from "../../../../../acciones-de-cobrar";
import {
  cerrarLaMesaACuentaAccion,
  verElClienteParaVenderAccion,
} from "../../../../../acciones-de-vender-a-cuenta";
import {
  declararImpresionAccion,
  imprimirCuentaAccion,
  imprimirDocumentoAccion,
  papelDelDocumentoAccion,
  registrarCuentaMostradaAccion,
  reimprimirDocumentoAccion,
} from "../../../../../acciones-de-salon";

type PropsDePagina = Readonly<{
  params: Promise<{ mesaId: string }>;
  searchParams: Promise<{ cuenta?: string | string[] }>;
}>;

// `/salon/cuenta/[mesaId]/cobrar` (SAL-D, S8; maqueta del recorrido del salón aprobada por el dueño el 25/11/2026): cobrar la cuenta de la mesa con la hoja de la venta rápida en modo «cuenta existente». La empresa, la persona
// y la sucursal las pone el servidor (de la dirección solo se lee el id de la mesa, que el servidor valida contra el mapa de la sucursal). El permiso (`cuentas.cerrar`, `tickets.cobrar` y `cuentas.anular`) lo decide el caso de
// uso; acá solo se cierra la pantalla si no se ofrece. Una mesa sin cuenta cobrable (libre, unida), con platos sin enviar o sin total en pesos es el genérico: el servidor igual lo rechazaría. En una mesa DIVIDIDA (SAL-E2) la cuenta a
// cobrar viene en la dirección (`?cuenta=`): solo vale si es una de las cuentas de ESA mesa, sin cobrar y con todos sus platos enviados; si no, el genérico. Cada cuenta se cobra sola; al cobrar la última la mesa queda libre.
export default async function PaginaDeCobrarLaMesa({ params, searchParams }: PropsDePagina) {
  const { mesaId } = await params;
  const { cuenta } = await searchParams;
  return pantallaDeOperacion({ titulo: "salon.texto.grupo_salon" }, async ({ contexto }) => {
    const ficha = await cargarLaFichaDeLaMesa({ mesaId });
    if (!ficha.ok) return <ErrorDelDetalle error={ficha.error} />;
    const mesa = armarLaMesa({}, ficha.dato);
    const generico = <ErrorDelDetalle error={errorDeCodigo("CATALOGO_ACCION_NO_PERMITIDA")} />;
    const permitido = await puedeCobrarLaMesa(contexto);
    // Una cuenta hija: la de la dirección, de ESTA mesa, sin cobrar y con todos sus platos enviados.
    const hija =
      typeof cuenta === "string" && mesa.modo === "SOLO_LECTURA"
        ? mesa.cuentasHijas.find((h) => h.cuentaId === cuenta && h.cobrable)
        : undefined;
    const delaMesa =
      mesa.modo === "CON_CUENTA" &&
      mesa.cuentaId !== null &&
      mesa.totalACobrar !== null &&
      !mesa.hayParaEnviar &&
      !mesa.hayEnEspera &&
      !mesa.sinPlatos &&
      cuenta === undefined
        ? { cuentaId: mesa.cuentaId, total: mesa.totalACobrar }
        : undefined;
    const aCobrar =
      hija?.totalACobrar == null ? delaMesa : { cuentaId: hija.cuentaId, total: hija.totalACobrar };
    if (!permitido) return generico;
    const preparado = await cobroDeLaPagina(contexto);
    if (!preparado.ok) {
      return aCobrar === undefined ? generico : <ErrorDelDetalle error={preparado.error} />;
    }
    // Nada que cobrar: puede ser una recarga con el cobro ya hecho, y ahí se muestra lo que quedó (DEC-VEN-165).
    if (aCobrar === undefined) {
      // Sin cuenta para cobrar (libre, unida o ya cobrada) se dice dónde buscar el ticket. Con platos sin enviar la mesa SÍ tiene cuenta: se dice cuáles son (D86, DEC-VEN-172).
      const sinCuenta =
        mesa.modo === "LIBRE" ||
        (mesa.modo === "SOLO_LECTURA" &&
          !mesa.cuentasHijas.some(
            (h) => !h.cobrada && (cuenta === undefined || h.cuentaId === cuenta),
          ));
      const veVentas = await ofertaConNombreDelPermiso(contexto, "ventas.ver");
      const sinEnviar = platosSinEnviar(mesa, cuenta);
      return conTitulo(
        mesa.titulo,
        <ProveedorDelPermisoDeDevolver
          permiso={await ofertaConNombreDelPermiso(contexto, "devoluciones.registrar")}
        >
          <CobroRegistradoDeLaMesa
            quien={contexto.personaId ?? ""}
            mesaId={mesaId}
            cuentaPedida={typeof cuenta === "string" ? cuenta : undefined}
            quedanCuentas={mesa.cuentasHijas.some((h) => !h.cobrada)}
            volverALasCuentas={textosDeDividir().volverALasCuentas}
            preparado={preparado.dato}
            textos={textosDeCobrar()}
            preguntar={verLaVentaDeLaCuentaAccion}
            cobrar={cobrarLaMesaAccion}
            anular={anularElTicketAccion}
            imprimir={papelDelTicketAccion}
            sinCobro={
              sinCuenta ? (
                <MesaSinCuentaParaCobrar
                  permisoQueFalta={
                    veVentas.permitida
                      ? null
                      : texto({}, claveDelNombreDeLaAccion("ventas.ver") as ClaveDeTexto)
                  }
                />
              ) : sinEnviar.length > 0 ? (
                <MesaConPlatosSinEnviar mesaId={mesaId} platos={sinEnviar} />
              ) : (
                generico
              )
            }
          />
        </ProveedorDelPermisoDeDevolver>,
      );
    }
    // «Vender a cuenta corriente»: solo si la persona puede cargar a cuenta (lo decide el servidor) y hay clientes que elegir.
    const clientes = await clientesParaVenderDeLaPagina(contexto);
    const carga = await cargaDeLaPagina(contexto, cerrarLaMesaALaHabitacionAccion);
    const t = textosDeDividir();
    const paraImprimir = await ofertaConNombreDelPermiso(contexto, "impresiones.imprimir");
    const permisoDeDevolver = await ofertaConNombreDelPermiso(contexto, "devoluciones.registrar");
    return conTitulo(
      mesa.titulo,
      <ProveedorDelPermisoDeDevolver permiso={permisoDeDevolver}>
        <ProveedorDeCargaALaHabitacion carga={carga}>
          <ProveedorDeLaConsultaDeLaVenta preguntar={verLaVentaDeLaCuentaAccion}>
            <CobroDeLaMesa
              quien={contexto.personaId ?? ""}
              preguntar={verLaVentaDeLaCuentaAccion}
              mesaId={mesaId}
              cuentaId={aCobrar.cuentaId}
              total={aCobrar.total}
              preparado={preparado.dato}
              textos={textosDeCobrar()}
              // «Abrir caja» solo a quien puede abrirla (DEC-0502); la pantalla de Caja vuelve a autorizar.
              rutaParaAbrirLaCaja={
                (await accionesDeLaPantallaDeCaja(contexto)).abrir ? RUTA_DE_LA_CAJA : null
              }
              textosDeDividir={textosDeDividirEnElCobro()}
              deLaDivision={
                hija === undefined
                  ? undefined
                  : {
                      // Es la última si ninguna otra cuenta de la mesa sigue sin cobrar.
                      ultima: mesa.cuentasHijas.every(
                        (h) => h.cobrada || h.cuentaId === hija.cuentaId,
                      ),
                      volverALasCuentas: t.volverALasCuentas,
                      mesaCobrada: t.mesaCobrada,
                      conPlatoCompartido: hija.grupos.some((g) =>
                        g.platos.some((x) => x.compartida),
                      ),
                    }
              }
              aCuenta={
                clientes.ok && clientes.dato.clientes.length > 0
                  ? {
                      clientes: clientes.dato.clientes,
                      verCliente: verElClienteParaVenderAccion,
                      confirmar: cerrarLaMesaACuentaAccion,
                      textos: textosDeVenderACuenta(),
                    }
                  : undefined
              }
              acciones={{
                cobrar: cobrarLaMesaAccion,
                anular: anularElTicketAccion,
                imprimir: papelDelTicketAccion,
                registrarMostrada: registrarCuentaMostradaAccion,
              }}
              avisoDeCambio={textosDeLaMesa().cuentaCambio}
              textoImprimirCuenta={textosDeLaMesa().imprimirCuenta}
              motivoSinImprimir={paraImprimir.permitida ? null : paraImprimir.motivo}
              impresion={{
                imprimirCuenta: imprimirCuentaAccion,
                textos: {
                  ...armarLosTextosDeImprimir(),
                  sinImpresora: textosDeLaMesa().sinImpresoraDeCuenta,
                },
                acciones: {
                  imprimir: imprimirDocumentoAccion,
                  reimprimir: reimprimirDocumentoAccion,
                  declarar: declararImpresionAccion,
                  papel: papelDelDocumentoAccion,
                },
                puede: paraImprimir.permitida,
                configurarImpresoras: null,
              }}
            />
          </ProveedorDeLaConsultaDeLaVenta>
        </ProveedorDeCargaALaHabitacion>
      </ProveedorDelPermisoDeDevolver>,
    );
  });
}
