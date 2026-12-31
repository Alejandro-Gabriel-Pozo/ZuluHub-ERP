"use client";

import { useAvisoDeEfectivoNegativo } from "./efectivo-negativo";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import type { Respuesta } from "../../../../../src/capacidades/experiencia/respuesta";
import { texto } from "../../../../../src/capacidades/vocabulario/vocabulario";
import { Campo } from "../../componentes/Campo";
import { CampoImporte } from "../../componentes/CampoImporte";
import { EnlaceDeAccion } from "../../componentes/EnlaceDeAccion";
import { Selector } from "../../componentes/Selector";
import { hayCambios } from "../../patrones/AvisoDeCambiosSinGuardar.cliente";
import { Texto } from "../../primitivas/Texto";
import { RUTA_DE_RUBROS_DE_GASTO } from "../compras/rutas-de-compras";
import { CuerpoDeFormularioDeCaja } from "./CuerpoDeFormularioDeCaja";
import {
  SALIDA_VACIA,
  armarElPedidoDeSalida,
  opcionesDeCategoria,
  opcionesDeImputacion,
  puedeRegistrarLaSalida,
  type OpcionDeImputacion,
  type ValoresDeLaSalida,
} from "./modelo-de-salida-de-dinero";
import { useEnvioDeCaja } from "./useEnvioDeCaja";
import { nombreDelMedioDelIngreso, type MedioDelIngreso } from "./modelo-de-ingreso-de-dinero";

/** Lo que el servidor devolvió al registrar: con eso se arma el resultado y se ofrece anular. */
export type SalidaRegistrada = Readonly<{
  movimientoId: string;
  sinIdentificar: boolean;
  valores: ValoresDeLaSalida;
}>;

export type PropsDeFormularioDeSalidaDeDinero = Readonly<{
  cajaId: string;
  /** El medio efectivo de la sesión abierta (sale de las líneas de la sesión: lo valida el servidor). */
  medioDePagoId: string;
  /** Los medios activos con las cuentas de la sucursal que admiten; vacío: solo el efectivo de la caja. */
  medios?: readonly MedioDelIngreso[] | undefined;
  /** Los códigos de categoría que el dominio deja elegir (la página los lee; acá solo se les pone su texto). */
  categorias: readonly string[];
  /** Las categorías que llevan rubro y sucursal imputada (la página las lee del dominio): con ellas aparecen «Rubro» y «Sucursal»; con las otras, no. */
  categoriasConRubro: readonly string[];
  /** Los rubros activos para elegir; `null`: quien carga no tiene permiso de verlos y el campo no se ofrece (sin rubro, una salida de gasto no se puede cargar). Vacía: no hay rubros cargados. */
  rubros: readonly OpcionDeImputacion[] | null;
  /** Quien carga puede crear rubros: con la lista vacía se le ofrece «Agregar rubro» (enlace a Compras → Rubros de gasto; no crea nada desde acá). */
  puedeAdministrarRubros: boolean;
  /** Las sucursales de su alcance entre las que puede imputar el gasto (el servidor lo vuelve a validar). */
  sucursales: readonly OpcionDeImputacion[];
  /** La sucursal de la caja: con la categoría de gasto, el campo «Sucursal» arranca con ella. */
  sucursalDeLaCajaId: string;
  /** La acción del servidor `registrarSalidaDeDineroAccion`: recibe el pedido con la clave del intento. */
  registrar: (pedido: unknown) => Promise<Respuesta<unknown>>;
  alRegistrar: (salida: SalidaRegistrada) => void;
}>;

type Envio = Readonly<{ valores: ValoresDeLaSalida; confirma: boolean }>;

/** Lo mínimo que se lee de la respuesta del servidor: el id del movimiento y si quedó sin identificar. */
function leerLaRespuesta(dato: unknown): { movimientoId: string; sinIdentificar: boolean } | null {
  if (typeof dato !== "object" || dato === null) return null;
  const { movimientoId, sinIdentificar } = dato as Record<string, unknown>;
  return typeof movimientoId === "string"
    ? { movimientoId, sinIdentificar: sinIdentificar === true }
    : null;
}

/**
 * «Salida de dinero» (maqueta M2 `salida-de-dinero.html`): categoría, importe, motivo, quién recibió (un nombre, opcional) y referencia (opcional); con una categoría de gasto, además el rubro
 * (obligatorio) y la sucursal a la que se imputa (precargada con la de la caja; DEC-COM-053). Sin rubros cargados el selector queda vacío y el botón apagado, con el aviso «Todavía no hay rubros de gasto.» (solo si puede verlos) y, si puede administrarlos, el enlace «Agregar rubro» a Compras (DEC-CAJ-119): no se crean rubros desde acá. Sale por cualquier medio activo (DEC-CAJ-166); de entrada, el efectivo de la caja. Registra y advierte; no impide: si supera el efectivo se registra igual, sin tope dibujado. El envío es idempotente por intento (ver `useEnvioDeCaja`): el doble toque en «Registrar salida» es
 * una sola salida. El servidor decide el permiso, la caja abierta y la categoría; su rechazo se muestra como viene (el genérico).
 */
export function FormularioDeSalidaDeDinero({
  cajaId,
  medioDePagoId,
  medios = [],
  categorias,
  categoriasConRubro,
  rubros,
  puedeAdministrarRubros,
  sucursales,
  sucursalDeLaCajaId,
  registrar,
  alRegistrar,
}: PropsDeFormularioDeSalidaDeDinero) {
  const router = useRouter();
  const vacia: ValoresDeLaSalida = { ...SALIDA_VACIA, sucursalImputadaId: sucursalDeLaCajaId };
  const [valores, setValores] = useState<ValoresDeLaSalida>(vacia);
  const ultima = useRef<SalidaRegistrada | null>(null);
  const { envio, enviarCon, rechazo, referenciaIncierta, ocupado } = useEnvioDeCaja<Envio>(
    async ({ valores: enviados, confirma }, clave) => {
      const respuesta = await registrar(
        armarElPedidoDeSalida(clave, cajaId, medioDePagoId, enviados, categoriasConRubro, confirma),
      );
      const leida = respuesta.ok ? leerLaRespuesta(respuesta.dato) : null;
      if (leida !== null) ultima.current = { ...leida, valores: enviados };
      // Un rechazo puede ser porque el medio o la cuenta se desactivaron con la pantalla abierta: se vuelven a leer las opciones (lo escrito se conserva).
      if (!respuesta.ok) router.refresh();
      return respuesta;
    },
    () => {
      if (ultima.current !== null) alRegistrar(ultima.current);
    },
  );
  const medioElegido = valores.medioDePagoId === "" ? medioDePagoId : valores.medioDePagoId;
  const medio = medios.find((m) => m.medioDePagoId === medioElegido);
  // Lo elegido ya no se ofrece: no se cambia en silencio; hay que volver a elegir lo que falte. Si fue la cuenta, el medio queda elegido.
  const cuentaDesactivada =
    valores.cuentaDeCobroId !== "" &&
    medio !== undefined &&
    !medio.cuentas.some((c) => c.cuentaDeCobroId === valores.cuentaDeCobroId);
  const seDesactivo = (valores.medioDePagoId !== "" && medio === undefined) || cuentaDesactivada;
  const quedanCuentas = (medio?.cuentas.length ?? 0) > 0;
  const hayQueElegirElMedio = seDesactivo && !(cuentaDesactivada && quedanCuentas);
  const aviso = useAvisoDeEfectivoNegativo(rechazo, valores);
  // El rechazo que llegó porque lo elegido se desactivó se dice así (DEC-CAJ-180) hasta el próximo envío; volver a elegir lo quita.
  const [porDesactivado, setPorDesactivado] = useState<Readonly<{
    de: typeof rechazo;
    fueLaCuenta: boolean;
  }> | null>(null);
  if (seDesactivo && rechazo !== null && porDesactivado?.de !== rechazo) {
    setPorDesactivado({ de: rechazo, fueLaCuenta: cuentaDesactivada });
  }
  // Si lo desactivado fue la cuenta, el medio que tenga cuentas exige elegir una: no sale «sin cuenta» por inercia.
  const [exigeCuenta, setExigeCuenta] = useState(false);
  if (seDesactivo && valores.cuentaDeCobroId !== "" && !exigeCuenta) setExigeCuenta(true);
  const faltaLaCuenta =
    exigeCuenta && (medio?.cuentas.length ?? 0) > 0 && valores.cuentaDeCobroId === "";
  const rechazoQueSeMuestra =
    rechazo === null || porDesactivado?.de !== rechazo
      ? aviso.rechazo
      : seDesactivo
        ? {
            ...rechazo,
            clave: !porDesactivado.fueLaCuenta
              ? ("caja.salida.medio_no_activo" as const)
              : quedanCuentas
                ? ("caja.salida.cuenta_no_activa" as const)
                : ("caja.salida.cuenta_no_activa_sin_otra" as const),
          }
        : null;
  const cambiar = (cambio: Partial<ValoresDeLaSalida>) => {
    setValores((anteriores) => ({ ...anteriores, ...cambio }));
  };
  return (
    <CuerpoDeFormularioDeCaja
      alEnviar={() => {
        if (!aviso.alEnviar()) return;
        enviarCon({ valores, confirma: aviso.activo });
      }}
      textoDeEnviar={
        aviso.activo ? aviso.textoDeRegistrarIgual : texto({}, "caja.salida.registrar")
      }
      puedeEnviar={
        puedeRegistrarLaSalida(valores, categoriasConRubro) &&
        !envio.bloqueado &&
        !seDesactivo &&
        !faltaLaCuenta
      }
      textoDeCancelar={aviso.activo ? aviso.textoDeCorregir : texto({}, "caja.accion.cancelar")}
      alCancelar={() => {
        if (aviso.activo) aviso.corregir();
        else setValores(vacia);
      }}
      ocupado={ocupado}
      enCurso={envio.enCurso}
      incierto={envio.estado.tipo === "incierto"}
      referenciaIncierta={referenciaIncierta}
      rechazo={rechazoQueSeMuestra}
      despuesDelRechazo={aviso.indicacion}
      motivoQueNoPuede={envio.motivoQueNoPuede}
      conCambiosSinGuardar={hayCambios(valores, vacia)}
    >
      {medios.length > 1 || hayQueElegirElMedio ? (
        <Selector
          dato="medio-de-cobro"
          etiqueta={texto({}, "ventas.cobro.medio")}
          valor={hayQueElegirElMedio ? "" : medioElegido}
          alCambiar={(nuevo) => {
            cambiar({ medioDePagoId: nuevo, cuentaDeCobroId: "" });
          }}
          opciones={medios.map((m) => ({
            valor: m.medioDePagoId,
            etiqueta: nombreDelMedioDelIngreso(m),
          }))}
          textoDeElegir={texto({}, "selector.elegir_una_opcion")}
          deshabilitado={ocupado}
        />
      ) : null}
      {hayQueElegirElMedio || medio === undefined || medio.cuentas.length === 0 ? null : (
        <Selector
          dato="cuenta-de-cobro"
          etiqueta={texto({}, "ventas.cobro.cuenta_de_cobro")}
          valor={cuentaDesactivada ? "" : valores.cuentaDeCobroId}
          alCambiar={(cuentaDeCobroId) => {
            cambiar({ cuentaDeCobroId });
          }}
          opciones={medio.cuentas.map((c) => ({ valor: c.cuentaDeCobroId, etiqueta: c.nombre }))}
          textoDeElegir={texto({}, "selector.elegir_una_opcion")}
          deshabilitado={ocupado}
        />
      )}
      <Selector
        dato="categoria-de-salida-de-dinero"
        etiqueta={texto({}, "caja.salida.campo.categoria")}
        valor={valores.categoria}
        alCambiar={(categoria) => {
          cambiar({ categoria });
        }}
        opciones={opcionesDeCategoria(categorias)}
        textoDeElegir={texto({}, "selector.elegir_una_opcion")}
        deshabilitado={ocupado}
      />
      {categoriasConRubro.includes(valores.categoria) && rubros !== null ? (
        <Selector
          dato="rubro-de-salida-de-dinero"
          etiqueta={texto({}, "compras.gasto.rubro")}
          valor={valores.rubroId}
          alCambiar={(rubroId) => {
            cambiar({ rubroId });
          }}
          opciones={opcionesDeImputacion(rubros)}
          textoDeElegir={texto({}, "selector.elegir_una_opcion")}
          deshabilitado={ocupado}
        />
      ) : null}
      {categoriasConRubro.includes(valores.categoria) && rubros !== null && rubros.length === 0 ? (
        <>
          <Texto variante="suave">{texto({}, "caja.salida.sin_rubros")}</Texto>
          {puedeAdministrarRubros ? (
            <EnlaceDeAccion href={RUTA_DE_RUBROS_DE_GASTO} variante="secundaria">
              {texto({}, "compras.gasto.agregar_rubro")}
            </EnlaceDeAccion>
          ) : null}
        </>
      ) : null}
      {categoriasConRubro.includes(valores.categoria) && rubros === null ? (
        <Texto variante="suave">{texto({}, "caja.error.accion_no_permitida")}</Texto>
      ) : null}
      {categoriasConRubro.includes(valores.categoria) ? (
        <Selector
          dato="sucursal-de-salida-de-dinero"
          etiqueta={texto({}, "sucursal.etiqueta")}
          valor={valores.sucursalImputadaId}
          alCambiar={(sucursalImputadaId) => {
            cambiar({ sucursalImputadaId });
          }}
          opciones={opcionesDeImputacion(sucursales)}
          deshabilitado={ocupado}
        />
      ) : null}
      <CampoImporte
        dato="importe-de-salida-de-dinero"
        etiqueta={texto({}, "ventas.cobro.importe")}
        valor={valores.importe}
        alCambiar={(importe) => {
          cambiar({ importe });
        }}
        deshabilitado={ocupado}
      />
      <Campo
        dato="motivo-de-salida-de-dinero"
        etiqueta={texto({}, "ventas.ticket.motivo")}
        valor={valores.motivo}
        alCambiar={(motivo) => {
          cambiar({ motivo });
        }}
        deshabilitado={ocupado}
      />
      <Campo
        dato="quien-recibio-la-salida-de-dinero"
        etiqueta={texto({}, "caja.salida.campo.quien_recibio")}
        valor={valores.quienRecibio}
        alCambiar={(quienRecibio) => {
          cambiar({ quienRecibio });
        }}
        deshabilitado={ocupado}
      />
      <Campo
        dato="referencia-de-salida-de-dinero"
        etiqueta={texto({}, "caja.salida.campo.referencia")}
        valor={valores.referencia}
        alCambiar={(referencia) => {
          cambiar({ referencia });
        }}
        deshabilitado={ocupado}
      />
    </CuerpoDeFormularioDeCaja>
  );
}
