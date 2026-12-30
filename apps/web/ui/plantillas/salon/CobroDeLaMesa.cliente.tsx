"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Aviso } from "../../componentes/Aviso";
import { ImprimirCuenta, type ImpresionDeCuentas } from "./ImprimirCuenta.cliente";
import { useCuentaMostrada } from "./useCuentaMostrada.cliente";
import type { Respuesta } from "../../../../../src/capacidades/experiencia/respuesta";
import { PantallaDeCobroConCaja } from "../cobrar/PantallaDeCobroConCaja.cliente";
import { ConLoPendiente } from "../cobrar/LoPendiente.cliente";
import { useCobroRegistrado, type PreguntarPorLaVenta } from "../cobrar/useCobroRegistrado.cliente";
import { FranjaDeCaja } from "../venta/FranjaDeCaja.cliente";
import type { CobroPreparado, TicketAnulado, VentaCobrada } from "../cobrar/modelo-de-cobro";
import type { VentaACuentaDelCobro } from "../cobrar/modelo-de-vender-a-cuenta";
import type { PapelDeTicket } from "../cobrar/PapelDelTicket.cliente";
import type { TextosDeCobrar } from "../cobrar/textos-de-cobrar";
import type { TextosDeDividirEnElCobro } from "../cobrar/textos-de-dividir-en-el-cobro";
import { RUTA_DEL_SALON, rutaDeLaCuentaDeMesa } from "./rutas-del-salon";

type Accion<R> = (pedido: unknown) => Promise<Respuesta<R>>;

export type PropsDeCobroDeLaMesa = Readonly<{
  /** La persona: lo que la pestaña recuerda del cobro es suyo (DEC-VEN-165). */
  quien: string;
  mesaId: string;
  /** La cuenta de la mesa que se cobra (la que armó la ficha). */
  cuentaId: string;
  /** El total que vio quien cobra: es el `totalEsperado` (si cambió, el servidor no cobra). */
  total: Readonly<{ moneda: string; monto: string }>;
  /** Lo que la página resolvió en el servidor: la caja y las opciones, o por qué no se puede cobrar. */
  preparado: CobroPreparado;
  textos: TextosDeCobrar;
  /** Adónde lleva «Abrir caja» cuando no hay caja abierta; `null` si la persona no puede abrirla (DEC-0502). */
  rutaParaAbrirLaCaja: string | null;
  /** Los textos de «Dividir la cuenta» por porcentaje (SAL-E3): un ticket cobrado con varios cobros. */
  textosDeDividir: TextosDeDividirEnElCobro;
  /** Solo al cobrar una cuenta de una mesa dividida: sus textos y si es la última (la mesa queda libre y «Volver» lleva al salón). */
  deLaDivision?:
    | Readonly<{
        ultima: boolean;
        volverALasCuentas: string;
        mesaCobrada: string;
        /** La cuenta lleva la parte de un plato compartido: al anular no se sugiere venderlo de nuevo. */
        conPlatoCompartido?: boolean;
      }>
    | undefined;
  /** «Vender a cuenta corriente» (CC-5 B1b): ausente si la persona no puede cargar a cuenta o no hay clientes con cuenta: entonces no se ofrece. */
  aCuenta?: VentaACuentaDelCobro | undefined;
  /** El texto de «La cuenta cambió desde que se imprimió…». */
  avisoDeCambio: string;
  /** «Imprimir cuenta», dentro de ese aviso. */
  impresion: ImpresionDeCuentas;
  textoImprimirCuenta: string;
  /** Sin permiso para imprimir: a quién pedírselo (DEC-PAN-138); `null` si puede o no se sabe. */
  motivoSinImprimir: string | null;
  /** Cómo preguntar si lo mandado entró («Ver si entró»). */
  preguntar?: PreguntarPorLaVenta | undefined;
  acciones: Readonly<{
    cobrar: Accion<VentaCobrada>;
    anular: Accion<TicketAnulado>;
    imprimir: Accion<PapelDeTicket>;
    /** La pantalla de cobro de esta cuenta se abrió: queda como mostrada. */
    registrarMostrada: Accion<Readonly<{ cambioDesdeQueSeImprimio: boolean }>>;
  }>;
}>;

/**
 * «Cobrar la mesa» (SAL-D; S8): la hoja de cobro de la venta rápida en modo «cuenta existente» (DEC-1039: se reutiliza, no se duplica). El id de la cuenta es el de la mesa, el pedido no lleva líneas (las lee el servidor de la
 * cuenta) y la clave y el id del ejemplar los fija la hoja una vez por intento. «‹» vuelve a la ficha de la mesa (solo antes de cobrar); tras cobrar, «Volver» lleva al salón y la mesa ya está libre. No hay propina ni anular
 * acá (anular el ticket de una mesa es de SAL-C2). Sin textos propios: todos llegan resueltos.
 */
export function CobroDeLaMesa({
  quien,
  mesaId,
  cuentaId,
  total,
  preparado,
  textos,
  rutaParaAbrirLaCaja,
  textosDeDividir,
  deLaDivision,
  aCuenta,
  avisoDeCambio,
  impresion,
  textoImprimirCuenta,
  motivoSinImprimir,
  acciones,
  preguntar,
}: PropsDeCobroDeLaMesa) {
  const router = useRouter();
  // Solo anota: si se recarga con el cobro hecho, lo muestra `CobroRegistradoDeLaMesa`.
  const { registro } = useCobroRegistrado(`${quien}:mesa:${mesaId}`, undefined);
  const cambio = useCuentaMostrada(cuentaId, acciones.registrarMostrada);
  // Impresa de nuevo, el aviso se apaga; el botón y su papel quedan a la vista.
  const [impresa, setImpresa] = useState(false);
  return (
    <ConLoPendiente
      llave={registro.llave}
      cuentaId={cuentaId}
      textos={textos}
      preguntar={preguntar}
      volverALaMesa={() => {
        router.push(rutaDeLaCuentaDeMesa(mesaId));
      }}
      alEntrar={() => {
        // La página releída ya no tiene la cuenta por cobrar: muestra lo que quedó registrado (DEC-VEN-165).
        router.refresh();
      }}
    >
      <PantallaDeCobroConCaja
        cuenta={[]}
        total={total}
        preparado={preparado}
        textos={textos}
        // Sin caja lista, «Cobrar» sale apagado: acá se dice por qué, como en la venta rápida (DEC-PAN-138).
        aviso={
          <>
            {cambio && !impresa ? (
              <Aviso tono="aviso">
                {avisoDeCambio}
                {motivoSinImprimir === null ? null : ` ${motivoSinImprimir}`}
              </Aviso>
            ) : null}
            {cambio ? (
              <ImprimirCuenta
                cuentaId={cuentaId}
                rotulo={textoImprimirCuenta}
                impresion={impresion}
                alImprimir={() => {
                  setImpresa(true);
                }}
              />
            ) : null}
            <FranjaDeCaja preparado={preparado} cobro={{ textos, rutaParaAbrirLaCaja }} />
          </>
        }
        dividirPorPorcentaje={textosDeDividir}
        cobrar={acciones.cobrar}
        anular={acciones.anular}
        imprimir={acciones.imprimir}
        cuentaExistente={{ cuentaId }}
        aCuenta={aCuenta}
        registro={registro}
        deLaDivision={
          deLaDivision === undefined
            ? undefined
            : {
                rotuloDeVolver: deLaDivision.ultima
                  ? textos.volver
                  : deLaDivision.volverALasCuentas,
                mesaCobrada: deLaDivision.ultima ? deLaDivision.mesaCobrada : null,
                conPlatoCompartido: deLaDivision.conPlatoCompartido === true,
              }
        }
        alVolver={() => {
          router.push(rutaDeLaCuentaDeMesa(mesaId));
        }}
        alNuevaVenta={() => {
          // La última cuenta deja la mesa libre: se vuelve al salón; si quedan cuentas, a la lista de cuentas de la mesa.
          router.push(
            deLaDivision !== undefined && !deLaDivision.ultima
              ? rutaDeLaCuentaDeMesa(mesaId)
              : RUTA_DEL_SALON,
          );
        }}
      />
    </ConLoPendiente>
  );
}
