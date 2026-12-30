"use client";

import { useActionState, useState } from "react";
import { Boton } from "../../componentes/Boton.cliente";
import { Campo } from "../../componentes/Campo";
import { CampoImporte } from "../../componentes/CampoImporte";
import { EnlaceDeAccion } from "../../componentes/EnlaceDeAccion";
import { OpcionesExcluyentes } from "../../componentes/OpcionesExcluyentes";
import { Selector } from "../../componentes/Selector";
import { BotonDeEnvio } from "../../patrones/BotonDeEnvio.cliente";
import { ErrorDeRespuesta } from "../../patrones/ErrorDeRespuesta";
import { ProveedorDeEnvioDeFormulario } from "../../patrones/EnvioDeFormulario.cliente";
import { sinReiniciar } from "../../patrones/sin-reinicio";
import { Pila } from "../../primitivas/Pila";
import { Texto } from "../../primitivas/Texto";
import { ClienteYTickets } from "./ClienteYTickets.cliente";
import { CobrosDelFormulario } from "./CobrosDelFormulario.cliente";
import { SelectorDeCobros } from "./SelectorDeCobros.cliente";
import { repartir, type BuscarCobros, type CobroElegido } from "./modelo-de-cobros";
import type { TextosDeCobros } from "./textos-de-cobros";
import type {
  ClienteParaElegir,
  ResultadoDeClientes,
  ResultadoDeTickets,
} from "./modelo-de-cliente-y-tickets";
import { BuscadorDeFacturaDeLaNota } from "./BuscadorDeFacturaDeLaNota.cliente";
import {
  CLASES_DE_LA_CARGA,
  COBRO_CONSERVADO,
  COBRO_PENDIENTE,
  letraDelTipo,
  letrasDelPunto,
  numeroSugerido,
  renglonNuevo,
  sePuedeAgregarUnRenglon,
  sePuedeGuardarLaCarga,
  totalesDeLaCarga,
  type ClaseDeLaCarga,
  type DatosDeLaCarga,
  type FacturaParaLaNota,
  type LetraDeLaCarga,
  type RenglonDeLaCarga,
  type ResultadoDeLaBusqueda,
  type ResultadoDeLaCarga,
  type TextosDeLaCorreccion,
  type ValoresInicialesDeLaCarga,
} from "./modelo-de-carga-de-comprobante";
import type { TextosDeLaCargaDeComprobante } from "./textos-de-la-carga-de-comprobante";

export type PropsDeFormularioDeCargaDeComprobante = Readonly<{
  /** `cargarFacturaAccion` con el id del intento y la sucursal ya ligados (`.bind`): el id es la clave de idempotencia y no viaja en un campo. */
  accion: (previo: ResultadoDeLaCarga, datos: FormData) => Promise<ResultadoDeLaCarga>;
  /** `buscarFacturasAccion` con la sucursal ya ligada: para encontrar la factura que corrige una nota (al corregir una factura no hace falta). */
  buscar?: (escrito: string) => Promise<ResultadoDeLaBusqueda>;
  /** El campo «Cliente» y sus tickets (0242), con «Pendiente de cobro». */
  buscarClientes: (escrito: string) => Promise<ResultadoDeClientes>;
  buscarTickets: (clienteId: string, fecha: string) => Promise<ResultadoDeTickets>;
  datos: DatosDeLaCarga;
  textos: TextosDeLaCargaDeComprobante;
  /** Los cobros de caja de la sucursal (CVC-3) y los textos de esa sección; en una nota de crédito no se ofrecen. */
  buscarCobros: BuscarCobros;
  textosDeCobros: TextosDeCobros;
  /** Adónde lleva «Cargar otro»: la misma pantalla, que abre con otro id de intento. */
  rutaDeCargar: string;
  /** Con valores iniciales y textos de corrección el formulario CORRIGE una factura (CVC-3d-2b): precargado, con motivo, sin elegir la clase ni el cobro. */
  correccion?: Readonly<{
    inicial: ValoresInicialesDeLaCarga;
    textos: TextosDeLaCorreccion;
    /** La factura que se reemplaza (sus cobros figuran como propios en el selector). */
    comprobanteId: string;
    /** Los cobros que tiene hoy y el total con el que los cubre. */
    cobros: readonly CobroElegido[];
    total: string;
  }>;
}>;

const SIN_RESULTADO: ResultadoDeLaCarga = { error: null, guardado: null };
const textoDeLaSugerencia = (plantilla: string, numero: number): string =>
  plantilla.replace("{numero}", String(numero));

/**
 * El formulario de carga de una FACTURA o una NOTA (CVC-3c-2 y 3c-3): qué se carga (factura, nota de crédito o de débito); en una nota, la factura que corrige (punto y letra pasan a ser los suyos y la de crédito muestra lo que todavía se puede acreditar); sucursal (solo lectura), punto, letra (solo las permitidas), fecha, número (el sugerido, editable), conceptos con su alícuota e importe, los totales (vista: el
 * servidor recalcula y manda), el cobro (un medio o «Pendiente de cobro»), documento, nombre y CAE. «Guardar» se apaga mientras envía y la clave del intento viaja ligada a la acción: el clic doble no duplica. Lo
 * escrito se conserva si el servidor rechaza. Mostrar no es autorizar: el servidor valida todo.
 */
export function FormularioDeCargaDeComprobante({
  accion,
  buscar,
  buscarClientes,
  buscarTickets,
  datos,
  textos,
  rutaDeCargar,
  correccion,
  buscarCobros,
  textosDeCobros,
}: PropsDeFormularioDeCargaDeComprobante) {
  const inicial = correccion?.inicial;
  const puntoInicial =
    inicial?.puntoId ?? (datos.puntos.length === 1 ? (datos.puntos[0]?.id ?? "") : "");
  const letraInicial = inicial?.letra ?? letrasDelPunto(datos, puntoInicial)[0] ?? "";
  const sugeridoInicial =
    letraInicial === ""
      ? null
      : numeroSugerido(datos, puntoInicial, letraInicial as LetraDeLaCarga);
  const [puntoId, setPuntoId] = useState(puntoInicial);
  const [letra, setLetra] = useState<string>(letraInicial);
  const [fecha, setFecha] = useState(inicial?.fecha ?? datos.fecha);
  const [numero, setNumero] = useState(
    inicial?.numero ?? (sugeridoInicial === null ? "" : String(sugeridoInicial)),
  );
  const [renglones, setRenglones] = useState<readonly RenglonDeLaCarga[]>(
    inicial?.renglones ?? [renglonNuevo(datos, 0)],
  );
  const [eligiendoCobros, setEligiendoCobros] = useState(false);
  const teniaCobros = (correccion?.cobros.length ?? 0) > 0;
  // Al corregir una factura con cobros, sacarlos todos obliga a elegir el medio; sin cobros previos se conserva el que tenía.
  const [cobro, setCobro] = useState(
    correccion === undefined || teniaCobros ? "" : COBRO_CONSERVADO,
  );
  const [elegidos, setElegidos] = useState<readonly CobroElegido[]>(correccion?.cobros ?? []);
  const [motivo, setMotivo] = useState("");
  const [cliente, setCliente] = useState<ClienteParaElegir | null>(inicial?.cliente ?? null);
  const [documento, setDocumento] = useState(inicial?.documento ?? "");
  const [nombre, setNombre] = useState(inicial?.nombre ?? "");
  const [cae, setCae] = useState(inicial?.cae ?? "");
  const [clase, setClase] = useState<ClaseDeLaCarga>("FACTURA");
  const [factura, setFactura] = useState<FacturaParaLaNota | null>(null);
  // Con la factura elegida, el punto y la letra son los suyos (una nota corrige una factura del mismo punto y letra).
  const letras = factura === null ? letrasDelPunto(datos, puntoId) : [letraDelTipo(factura.tipo)];
  const sugerido =
    letra === "" ? null : numeroSugerido(datos, puntoId, letra as LetraDeLaCarga, clase);
  const totales = letra === "" ? null : totalesDeLaCarga(letra as LetraDeLaCarga, renglones, clase);
  const admiteCobros = clase !== "NOTA_CREDITO";
  const conCobros = admiteCobros && elegidos.length > 0;
  const reparto = totales === null || !conCobros ? null : repartir(totales.total, elegidos);
  // Corregir sin tocar los cobros ni el total los deja exactamente como estaban.
  const sinTocarLosCobros =
    correccion !== undefined &&
    totales?.total === correccion.total &&
    elegidos.length === correccion.cobros.length &&
    elegidos.every((e) => correccion.cobros.some((c) => c.cobroId === e.cobroId));
  const cobroQueViaja = conCobros ? (sinTocarLosCobros ? COBRO_CONSERVADO : "COBROS") : cobro;
  // El total que se ve es el que viaja (el servidor lo recalcula y rechaza si no cierra); se agrega acá, dentro de la acción, para que el estado del envío siga a la acción de React.
  const [resultado, enviar, enviando] = useActionState(
    (previo: ResultadoDeLaCarga, formData: FormData) => {
      formData.set("total", totales?.total ?? "");
      // Conservar el cobro es no mandar nada: el servidor lo toma así.
      if (cobroQueViaja === COBRO_CONSERVADO) formData.delete("cobro");
      else formData.set("cobro", cobroQueViaja);
      formData.delete("cobroElegido");
      if (cobroQueViaja === "COBROS") {
        for (const c of reparto?.cubiertos ?? []) {
          formData.append("cobroElegido", `${c.cobroId}|${c.importeCubierto}`);
        }
      }
      return accion(previo, formData);
    },
    SIN_RESULTADO,
  );

  const elegirPunto = (nuevo: string) => {
    setPuntoId(nuevo);
    const permitidas = letrasDelPunto(datos, nuevo);
    const nuevaLetra = permitidas.includes(letra as LetraDeLaCarga) ? letra : (permitidas[0] ?? "");
    setLetra(nuevaLetra);
    const siguiente =
      nuevaLetra === "" ? null : numeroSugerido(datos, nuevo, nuevaLetra as LetraDeLaCarga, clase);
    setNumero(siguiente === null ? "" : String(siguiente));
  };
  const elegirLetra = (nueva: string) => {
    setLetra(nueva);
    const siguiente = numeroSugerido(datos, puntoId, nueva as LetraDeLaCarga, clase);
    setNumero(siguiente === null ? "" : String(siguiente));
  };
  const elegirClase = (nueva: string) => {
    const nuevaClase = nueva as ClaseDeLaCarga;
    setClase(nuevaClase);
    // Cambiar de clase suelta la factura elegida (una factura no corrige nada) y vuelve a sugerir el número del tipo nuevo.
    setFactura(null);
    const siguiente =
      letra === "" ? null : numeroSugerido(datos, puntoId, letra as LetraDeLaCarga, nuevaClase);
    setNumero(siguiente === null ? "" : String(siguiente));
  };
  const elegirFactura = (elegida: FacturaParaLaNota) => {
    setFactura(elegida);
    setPuntoId(elegida.puntoId);
    const letraDeLaFactura = letraDelTipo(elegida.tipo);
    setLetra(letraDeLaFactura);
    const siguiente =
      letraDeLaFactura === ""
        ? null
        : numeroSugerido(datos, elegida.puntoId, letraDeLaFactura, clase);
    setNumero(siguiente === null ? "" : String(siguiente));
  };
  const cambiarRenglon = (clave: number, cambios: Partial<RenglonDeLaCarga>) => {
    setRenglones((actuales) => actuales.map((r) => (r.clave === clave ? { ...r, ...cambios } : r)));
  };
  const elegirConcepto = (clave: number, conceptoId: string) => {
    const concepto = datos.conceptos.find((c) => c.id === conceptoId);
    cambiarRenglon(clave, { conceptoId, alicuota: concepto?.alicuotaPorDefecto ?? "21" });
  };
  const agregarRenglon = () => {
    setRenglones((actuales) => [
      ...actuales,
      renglonNuevo(datos, Math.max(...actuales.map((r) => r.clave)) + 1),
    ]);
  };
  const quitarRenglon = (clave: number) => {
    setRenglones((actuales) => actuales.filter((r) => r.clave !== clave));
  };

  if (resultado.guardado !== null) {
    return (
      <Pila separacion={3}>
        <Texto>{textos.guardado}</Texto>
        <EnlaceDeAccion href={rutaDeCargar}>{textos.cargarOtro}</EnlaceDeAccion>
      </Pila>
    );
  }
  return (
    <>
      <form action={enviar} onReset={sinReiniciar}>
        <ProveedorDeEnvioDeFormulario value={enviando}>
          <Pila separacion={3}>
            <Texto>{`${textos.sucursal}: ${datos.sucursal.nombre}`}</Texto>
            {correccion === undefined ? null : (
              <Campo
                dato="motivo-de-la-correccion-de-un-comprobante-cargado"
                etiqueta={correccion.textos.motivo}
                nombre="motivo"
                autoComplete="off"
                valor={motivo}
                alCambiar={setMotivo}
                ayuda={correccion.textos.ayuda}
              />
            )}
            {correccion !== undefined ? null : (
              <OpcionesExcluyentes
                dato="clase-de-la-carga-de-comprobante"
                nombre="clase"
                valor={clase}
                alCambiar={elegirClase}
                opciones={CLASES_DE_LA_CARGA.map((valor) => ({
                  valor,
                  etiqueta:
                    valor === "FACTURA"
                      ? textos.tipoFactura
                      : valor === "NOTA_CREDITO"
                        ? textos.tipoNotaDeCredito
                        : textos.tipoNotaDeDebito,
                }))}
              />
            )}
            {clase === "FACTURA" || buscar === undefined ? null : (
              <BuscadorDeFacturaDeLaNota
                buscar={buscar}
                elegida={factura}
                alElegir={elegirFactura}
                mostrarElSaldo={clase === "NOTA_CREDITO"}
                textos={textos}
              />
            )}
            <Selector
              dato="punto-de-venta-externo-de-la-carga-de-comprobante"
              etiqueta={textos.puntoDeVenta}
              nombre="punto"
              valor={puntoId}
              alCambiar={elegirPunto}
              textoDeElegir={textos.elegir}
              opciones={datos.puntos
                .filter((p) => factura === null || p.id === factura.puntoId)
                .map((p) => ({ valor: p.id, etiqueta: String(p.numero).padStart(5, "0") }))}
            />
            <Selector
              dato="letra-de-la-carga-de-comprobante"
              etiqueta={textos.letra}
              nombre="letra"
              valor={letra}
              alCambiar={elegirLetra}
              opciones={letras.map((l) => ({ valor: l, etiqueta: l }))}
            />
            <Campo
              dato="fecha-de-la-carga-de-comprobante"
              etiqueta={textos.fecha}
              nombre="fecha"
              tipo="date"
              maximo={datos.fecha}
              valor={fecha}
              alCambiar={setFecha}
            />
            <Campo
              dato="numero-de-la-carga-de-comprobante"
              etiqueta={textos.numero}
              nombre="numero"
              inputMode="numeric"
              autoComplete="off"
              valor={numero}
              alCambiar={setNumero}
              ayuda={
                sugerido === null || correccion !== undefined
                  ? undefined
                  : textoDeLaSugerencia(textos.numeroSugerido, sugerido)
              }
            />
            <Texto>{textos.conceptos}</Texto>
            {renglones.map((renglon, i) => (
              <Pila key={renglon.clave} separacion={2}>
                <Selector
                  dato="concepto-de-la-carga-de-comprobante"
                  etiqueta={textos.concepto}
                  nombre={`concepto-${i}`}
                  valor={renglon.conceptoId}
                  alCambiar={(valor) => {
                    elegirConcepto(renglon.clave, valor);
                  }}
                  opciones={datos.conceptos.map((c) => ({ valor: c.id, etiqueta: c.nombre }))}
                />
                <Selector
                  dato="alicuota-de-la-carga-de-comprobante"
                  etiqueta={textos.alicuota}
                  nombre={`alicuota-${i}`}
                  valor={renglon.alicuota}
                  alCambiar={(valor) => {
                    cambiarRenglon(renglon.clave, { alicuota: valor });
                  }}
                  opciones={Object.entries(textos.alicuotas).map(([valor, etiqueta]) => ({
                    valor,
                    etiqueta,
                  }))}
                />
                <CampoImporte
                  dato="importe-de-la-carga-de-comprobante"
                  etiqueta={letra === "B" ? textos.importeConIva : textos.importe}
                  nombre={`importe-${i}`}
                  valor={renglon.importe}
                  alCambiar={(valor) => {
                    cambiarRenglon(renglon.clave, { importe: valor });
                  }}
                  ayuda={letra === "B" ? textos.importeConIvaAyuda : textos.importeSinIva}
                />
                {renglones.length > 1 ? (
                  <Boton
                    variante="secundaria"
                    alTocar={() => {
                      quitarRenglon(renglon.clave);
                    }}
                  >
                    {textos.quitar}
                  </Boton>
                ) : null}
              </Pila>
            ))}
            {sePuedeAgregarUnRenglon(renglones) ? (
              <Boton variante="secundaria" alTocar={agregarRenglon}>
                {textos.agregarConcepto}
              </Boton>
            ) : null}
            {totales === null ? null : (
              <Pila separacion={1}>
                <Texto>{`${textos.netoGravado}: ${totales.neto}`}</Texto>
                <Texto>{`${textos.iva}: ${totales.iva}`}</Texto>
                <Texto>{`${textos.total}: ${totales.total}`}</Texto>
              </Pila>
            )}
            {admiteCobros ? (
              <CobrosDelFormulario
                elegidos={elegidos}
                alElegir={setElegidos}
                alPedirElegir={() => {
                  setEligiendoCobros(true);
                }}
                reparto={reparto}
                total={totales?.total ?? ""}
                seElijeElMedio={correccion === undefined || teniaCobros}
                textos={textosDeCobros}
              />
            ) : null}
            {conCobros || (correccion !== undefined && !teniaCobros) ? null : (
              <Selector
                dato="cobro-de-la-carga-de-comprobante"
                etiqueta={textos.medioDePago}
                nombre="cobro"
                valor={cobro}
                alCambiar={setCobro}
                textoDeElegir={textos.elegir}
                opciones={[
                  ...datos.medios.map((m) => ({ valor: m.id, etiqueta: m.nombre ?? m.tipo })),
                  { valor: COBRO_PENDIENTE, etiqueta: textos.pendienteDeCobro },
                ]}
              />
            )}
            {cobro === COBRO_PENDIENTE && !conCobros ? (
              <Texto>{textosDeCobros.quedaSinCobro}</Texto>
            ) : null}
            {!conCobros && (cobro === COBRO_PENDIENTE || inicial?.aCuenta === true) ? (
              <ClienteYTickets
                buscarClientes={buscarClientes}
                buscarTickets={buscarTickets}
                elegido={cliente}
                alElegir={setCliente}
                fecha={fecha}
                total={totales?.total ?? ""}
                conTickets={clase === "FACTURA"}
                textos={textos.clienteYTickets}
              />
            ) : null}
            <Campo
              dato="documento-del-receptor-de-la-carga-de-comprobante"
              etiqueta={textos.numeroDeDocumento}
              nombre="documento"
              autoComplete="off"
              valor={documento}
              alCambiar={setDocumento}
            />
            <Campo
              dato="nombre-del-receptor-de-la-carga-de-comprobante"
              etiqueta={textos.nombre}
              nombre="nombre"
              autoComplete="off"
              valor={nombre}
              alCambiar={setNombre}
            />
            <Campo
              dato="cae-de-la-carga-de-comprobante"
              etiqueta={textos.cae}
              nombre="cae"
              inputMode="numeric"
              autoComplete="off"
              valor={cae}
              alCambiar={setCae}
              ayuda={textos.caeAyuda}
            />
            {resultado.error === null ? null : <ErrorDeRespuesta error={resultado.error} />}
            {sePuedeGuardarLaCarga({
              puntoId,
              letra,
              fecha,
              numero,
              cobro: cobroQueViaja,
              documento,
              clase,
              factura: factura?.id ?? "",
              totales,
            }) &&
            // Con cobros, al menos uno tiene que aportar algo.
            (cobroQueViaja !== "COBROS" || (reparto?.cubiertos.length ?? 0) > 0) &&
            (correccion === undefined || motivo.trim() !== "") ? (
              <BotonDeEnvio>{textos.guardar}</BotonDeEnvio>
            ) : (
              <Boton deshabilitado>{textos.guardar}</Boton>
            )}
          </Pila>
        </ProveedorDeEnvioDeFormulario>
      </form>
      {eligiendoCobros && admiteCobros ? (
        <SelectorDeCobros
          buscar={buscarCobros}
          elegidos={elegidos}
          propioDe={correccion?.comprobanteId ?? null}
          textos={textosDeCobros}
          alCerrar={() => {
            setEligiendoCobros(false);
          }}
          alVincular={(nuevos) => {
            setElegidos(nuevos);
            setEligiendoCobros(false);
          }}
        />
      ) : null}
    </>
  );
}
