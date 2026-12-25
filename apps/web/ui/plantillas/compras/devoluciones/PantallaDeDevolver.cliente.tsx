"use client";

import { useEffect, useState } from "react";
import type { Respuesta } from "../../../../../../src/capacidades/experiencia/respuesta";
import { REGLA_DE_CANTIDAD } from "../../../../../../src/capacidades/experiencia/reglas-de-cantidad";
import { Aviso } from "../../../componentes/Aviso";
import {
  AvisoDeCambiosSinGuardar,
  hayCambios,
} from "../../../patrones/AvisoDeCambiosSinGuardar.cliente";
import { Boton } from "../../../componentes/Boton.cliente";
import { BuscadorEnLista } from "../../../componentes/BuscadorEnLista";
import { Campo } from "../../../componentes/Campo";
import { CampoNumero } from "../../../componentes/CampoNumero";
import { Selector } from "../../../componentes/Selector";
import { ErrorDelDetalle } from "../../../patrones/ErrorDelDetalle";
import { Texto } from "../../../primitivas/Texto";
import { irAPorDefecto } from "../nueva/apoyo-de-nueva-compra";
import type { ProveedorParaElegir } from "../nueva/modelo-de-nueva-compra";
import { anuncioDeResultados } from "../nueva/textos-de-nueva-compra";
import { useEnvioDeLaCompra, type RegistrarLaCompra } from "../nueva/useEnvioDeLaCompra.cliente";
import { useLecturaDemorada } from "../nueva/useLecturaDemorada";
import { rutaDeLaDevolucion } from "../rutas-de-compras";
import {
  armarElPedidoDeDevolucion,
  existenciaParaMostrar,
  opcionesDeCompraDelProducto,
  productosQueSeOfrecen,
  REMITO_VACIO,
  type CantidadesEscritas,
  type ComprasParaDevolverParaLaPantalla,
  type HojaDeDevolverParaLaPantalla,
  type OrigenesElegidos,
  type RemitoEscrito,
} from "./modelo-de-devoluciones";
import type { TextosDeDevoluciones } from "./textos-de-devoluciones";
import estilos from "../nueva/NuevaCompra.module.css";

export type PropsDePantallaDeDevolver = Readonly<{
  hoja: HojaDeDevolverParaLaPantalla;
  textos: TextosDeDevoluciones;
  /** `buscarProveedoresAccion`: la búsqueda de proveedores del directorio, la misma de «Nueva compra». */
  buscarProveedores: (texto: string) => Promise<Respuesta<readonly ProveedorParaElegir[]>>;
  /** `comprasParaDevolverAccion`: las compras del proveedor elegido con algo por devolver (solo informa; el tope lo impone el servidor al guardar). */
  comprasParaDevolver: (entrada: unknown) => Promise<Respuesta<ComprasParaDevolverParaLaPantalla>>;
  /** `registrarDevolucionAccion`: recibe el pedido con la clave del intento. */
  registrar: (
    entrada: unknown,
  ) => Promise<Respuesta<Readonly<{ devolucionId: string; numero: number; yaExistia: boolean }>>>;
  /** Adónde va al terminar. Por defecto, una navegación completa al detalle de la devolución. */
  irA?: (ruta: string) => void;
  esperaEntreVerificacionesMs?: number | undefined;
  esperaDeLaLecturaMs?: number | undefined;
}>;

/**
 * «Devolver al proveedor» (Compras N4; captura `compras-devolver-al-proveedor.png`): se elige el proveedor, el depósito de cuarentena o rechazo de donde sale la mercadería (si hay uno solo, se toma solo),
 * el motivo de la lista del sistema y, de cada producto que hay en ese depósito, la cantidad a devolver (en blanco = no se devuelve). Se guarda con «Devolver al proveedor», que registra la devolución y
 * la salida de stock de una vez. Cuánto hay en el depósito lo informa el servidor; el tope, la validez de la cantidad y todo lo demás los decide el servidor al guardar (la pantalla no replica ninguna regla).
 * El envío es idempotente por intento: el botón se bloquea al primer toque y un reintento (doble toque, red cortada) manda la misma clave con el mismo pedido (`useEnvioDeLaCompra`), así que no hay dos
 * devoluciones ni dos salidas de stock. Sin conexión no se envía y lo escrito se conserva. Al terminar abre el detalle de la devolución.
 */
export function PantallaDeDevolver({
  hoja,
  textos,
  buscarProveedores,
  comprasParaDevolver,
  registrar,
  irA = irAPorDefecto,
  esperaEntreVerificacionesMs,
  esperaDeLaLecturaMs,
}: PropsDePantallaDeDevolver) {
  const [proveedor, setProveedor] = useState<ProveedorParaElegir | null>(null);
  const [consultaDeProveedor, setConsultaDeProveedor] = useState("");
  const [depositoElegido, setDepositoElegido] = useState("");
  const [motivoId, setMotivoId] = useState("");
  const [cantidades, setCantidades] = useState<CantidadesEscritas>({});
  const [remito, setRemito] = useState<RemitoEscrito>(REMITO_VACIO);
  const [origenes, setOrigenes] = useState<OrigenesElegidos>({});
  // `registrar` devuelve `devolucionId`; el envío compartido de compras lee `recepcionId` (su contrato genérico): se adapta acá.
  const registrarComoCompra: RegistrarLaCompra = async (pedido) => {
    const respuesta = await registrar(pedido);
    return respuesta.ok
      ? {
          ok: true,
          dato: { recepcionId: respuesta.dato.devolucionId, yaExistia: respuesta.dato.yaExistia },
        }
      : respuesta;
  };
  const { envio, comprar, inesperado } = useEnvioDeLaCompra({
    accion: registrarComoCompra,
    diccionario: {},
    esperaEntreVerificacionesMs,
  });

  const proveedores = useLecturaDemorada(
    proveedor === null && consultaDeProveedor.trim() !== "" ? consultaDeProveedor : null,
    buscarProveedores,
    esperaDeLaLecturaMs,
  );

  // Las compras del proveedor elegido con algo por devolver: de cuál viene cada producto es opcional («Sin elegir» = sin origen).
  const compras = useLecturaDemorada(
    proveedor === null ? null : { proveedorId: proveedor.id },
    comprasParaDevolver,
    esperaDeLaLecturaMs,
  );

  // Con un solo depósito de cuarentena o rechazo no se pregunta: sale de ahí.
  const depositoId = hoja.depositos.length === 1 ? (hoja.depositos[0]?.id ?? "") : depositoElegido;
  const deposito = hoja.depositos.find((d) => d.id === depositoId) ?? null;
  const productos =
    deposito === null ? [] : productosQueSeOfrecen(deposito.productos, compras.dato);
  const pedido = armarElPedidoDeDevolucion(
    hoja,
    { proveedorId: proveedor?.id ?? "", depositoId, motivoId },
    cantidades,
    remito,
    compras.dato,
    origenes,
  );

  const { estado } = envio;
  const hecho = estado.tipo === "hecho";
  const incierto = estado.tipo === "incierto";
  // Mientras se envía, hay un resultado incierto o ya se hizo, nada se edita: lo que se ve es lo que salió.
  const editable = !envio.enCurso && !incierto && !hecho;

  const devolucionId = estado.tipo === "hecho" ? estado.valor.recepcionId : null;
  useEffect(() => {
    if (devolucionId !== null) irA(rutaDeLaDevolucion(devolucionId));
  }, [devolucionId, irA]);

  /** Cualquier cambio de lo escrito descarta el resultado anterior (un rechazo): el próximo toque es otro intento. */
  const editado = () => {
    envio.reiniciar();
  };

  const opcionesDeProveedor = (proveedores.dato ?? []).map((p) => ({
    valor: p.id,
    etiqueta: p.nombre,
  }));

  const tocarDevolver = () => {
    if (!editable || pedido === null) return;
    comprar(pedido);
  };

  // Todo arranca vacío. La compra de origen de un producto sin cantidad no sale ni se ve: no cuenta. Registrada, se apaga antes de salir al detalle.
  const sinGuardar =
    !hecho &&
    hayCambios<Record<string, unknown>>(
      {
        proveedor: proveedor?.id ?? "",
        depositoElegido,
        motivoId,
        cantidades,
        remito,
        origenes: Object.fromEntries(
          Object.entries(origenes).filter(([producto]) => (cantidades[producto] ?? "") !== ""),
        ),
      },
      {},
    );

  return (
    <div className={estilos["pantalla"]}>
      <AvisoDeCambiosSinGuardar hayCambios={sinGuardar} />
      <BuscadorEnLista
        dato="proveedor-de-la-devolucion"
        etiqueta={textos.proveedor}
        consulta={consultaDeProveedor}
        alCambiarLaConsulta={(consulta) => {
          setConsultaDeProveedor(consulta);
          editado();
        }}
        valor={proveedor?.id ?? ""}
        alElegir={(id) => {
          const elegido = (proveedores.dato ?? []).find((p) => p.id === id) ?? null;
          setProveedor(elegido);
          setOrigenes({});
          if (elegido !== null) setConsultaDeProveedor(elegido.nombre);
          editado();
        }}
        opciones={opcionesDeProveedor}
        anuncio={anuncioDeResultados(opcionesDeProveedor.length, textos.sinResultados)}
        deshabilitado={!editable}
      />

      {hoja.depositos.length > 1 ? (
        <Selector
          dato="deposito-de-la-devolucion"
          etiqueta={textos.deposito}
          valor={depositoElegido}
          alCambiar={(valor) => {
            setDepositoElegido(valor);
            setCantidades({});
            editado();
          }}
          opciones={hoja.depositos.map((d) => ({ valor: d.id, etiqueta: d.nombre }))}
          textoDeElegir={textos.sinElegir}
          deshabilitado={!editable}
        />
      ) : null}

      <Selector
        dato="razon-de-devolucion-al-proveedor"
        etiqueta={textos.motivoDeLaDevolucion}
        valor={motivoId}
        alCambiar={(valor) => {
          setMotivoId(valor);
          editado();
        }}
        opciones={hoja.motivos.map((m) => ({ valor: m.id, etiqueta: m.nombre }))}
        textoDeElegir={textos.sinElegir}
        deshabilitado={!editable}
      />

      {productos.length === 0 ? (
        <Texto>{textos.sinResultados}</Texto>
      ) : (
        productos.map((p) => (
          <section key={p.productoId} className={estilos["tarjeta"]}>
            <h2 className={estilos["producto"]}>{p.nombre}</h2>
            <span className={estilos["suave"]}>
              {existenciaParaMostrar(p.existencia, p.unidadId)}
            </span>
            <CampoNumero
              dato="cantidad-a-devolver-al-proveedor"
              etiqueta={textos.cantidadADevolver}
              valor={cantidades[p.productoId] ?? ""}
              alCambiar={(cantidad) => {
                setCantidades({ ...cantidades, [p.productoId]: cantidad });
                editado();
              }}
              regla={REGLA_DE_CANTIDAD}
              deshabilitado={!editable}
            />
            {(cantidades[p.productoId] ?? "").trim() !== "" &&
            opcionesDeCompraDelProducto(compras.dato, p, textos).length > 0 ? (
              <Selector
                dato="compra-de-origen-de-la-devolucion"
                etiqueta={textos.compra}
                valor={origenes[p.productoId] ?? ""}
                alCambiar={(valor) => {
                  setOrigenes({ ...origenes, [p.productoId]: valor });
                  editado();
                }}
                opciones={opcionesDeCompraDelProducto(compras.dato, p, textos)}
                textoDeElegir={textos.sinElegir}
                deshabilitado={!editable}
              />
            ) : null}
          </section>
        ))
      )}

      <fieldset className={estilos["remito"]} disabled={!editable}>
        <legend>{textos.remitoDelProveedor}</legend>
        <Campo
          dato="numero-del-remito-de-devolucion"
          etiqueta={textos.numero}
          autoComplete="off"
          valor={remito.numero}
          alCambiar={(numero) => {
            setRemito({ ...remito, numero });
            editado();
          }}
        />
        <Campo
          dato="fecha-del-remito-de-devolucion"
          etiqueta={textos.fechaDelRemito}
          tipo="date"
          valor={remito.fecha}
          alCambiar={(fecha) => {
            setRemito({ ...remito, fecha });
            editado();
          }}
        />
      </fieldset>

      {estado.tipo === "rechazado" ? <ErrorDelDetalle error={estado.rechazo} /> : null}
      {incierto ? (
        <Aviso
          tono="aviso"
          accion={
            envio.enCurso ? undefined : (
              <Boton ancho="completo" variante="secundaria" alTocar={envio.enviar}>
                {textos.reintentar}
              </Boton>
            )
          }
        >
          <Texto>{envio.motivoQueNoPuede ?? ""}</Texto>
          {inesperado?.referencia === undefined ? null : <Texto>{inesperado.referencia}</Texto>}
        </Aviso>
      ) : null}

      <Boton
        ancho="completo"
        alTocar={tocarDevolver}
        enviando={envio.enCurso || hecho}
        textoEnviando={textos.enviando}
        deshabilitado={!envio.enCurso && !hecho && (pedido === null || envio.bloqueado)}
        motivo={incierto ? undefined : envio.motivoQueNoPuede}
      >
        {textos.devolverAlProveedor}
      </Boton>
    </div>
  );
}
