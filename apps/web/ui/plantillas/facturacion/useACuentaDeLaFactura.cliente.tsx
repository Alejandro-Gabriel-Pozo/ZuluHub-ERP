"use client";

import { useState, type ReactNode } from "react";
import {
  texto,
  type DiccionarioResuelto,
} from "../../../../../src/capacidades/vocabulario/vocabulario";
import { Aviso } from "../../componentes/Aviso";
import { CampoImporte } from "../../componentes/CampoImporte";
import { aCuentaDeLaFactura } from "./a-cuenta";
import {
  ElegirClienteDelDirectorio,
  nombreConDocumento,
  type BuscarClientesDelDirectorio,
  type ClienteDelDirectorio,
} from "./ClienteDelDirectorio.cliente";
import {
  SalidaSinCuentaCorriente,
  type SalidaParaHabilitar,
} from "./SalidaSinCuentaCorriente.cliente";
import estilos from "./PantallaDeEmitirFactura.module.css";

/** El directorio para elegir a quién va la deuda, y el estado de las cuentas que ya existen (`null`: no se pudo leer, no se afirma nada). */
export type DirectorioParaLaCuenta = Readonly<{
  buscar: BuscarClientesDelDirectorio;
  cuentas: readonly Readonly<{ parteId: string; estado: "HABILITADA" | "SUSPENDIDA" }>[] | null;
  /** Qué se ofrece cuando el cliente no tiene cuenta; ausente: solo se avisa. */
  habilitar?: SalidaParaHabilitar | undefined;
}>;

/**
 * La factura a cuenta corriente de un cliente del directorio (0276): el cliente, en el paso 1 (solo con «Cuenta corriente» tildada), y el importe a cuenta, en «Revisar» (completado con el total).
 * Guarda lo elegido y devuelve qué viaja en el pedido; lo que valida de verdad lo decide el servidor.
 */
export function useACuentaDeLaFactura({
  directorio,
  condicionDeVenta,
  total,
  diccionario,
  error,
  deshabilitado,
  alCambiar,
  ofrecerImporte = true,
}: Readonly<{
  /** `null`: la empresa no carga las facturas a cuenta; no se ofrece nada y, a cuenta corriente, se avisa que no suma deuda. */
  directorio: DirectorioParaLaCuenta | null;
  condicionDeVenta: readonly string[];
  total: string;
  diccionario: DiccionarioResuelto;
  /** El aviso genérico de un campo mal escrito. */
  error: string;
  deshabilitado: boolean;
  /** Cualquier cambio descarta el resultado anterior: el próximo toque es otro intento. */
  alCambiar: () => void;
  /** `false`: lo cobrado lo descuenta el servidor (una estadía con cobros): no hay importe que declarar. */
  ofrecerImporte?: boolean;
}>): Readonly<{
  cliente: ReactNode;
  importe: ReactNode;
  valido: boolean;
  pedido: Readonly<{ receptorParteId?: string; importeACuenta?: string }>;
}> {
  const [elegido, setElegido] = useState<ClienteDelDirectorio | null>(null);
  // `null`: sigue al total; recién queda fijo cuando la persona lo cambia.
  const [escrito, setEscrito] = useState<string | null>(null);
  const aCuenta = aCuentaDeLaFactura({
    condicionDeVenta,
    clienteId: elegido?.id ?? null,
    escrito: ofrecerImporte ? escrito : null,
    total,
  });
  const rotuloDeLaCuenta = texto(
    diccionario,
    "fiscal.pantalla.condicion_de_venta_cuenta_corriente",
  );
  const cuenta = directorio?.cuentas?.find((c) => c.parteId === elegido?.id);
  const aviso =
    elegido === null || directorio === null || directorio.cuentas === null ? null : cuenta ===
      undefined ? (
      <Aviso
        tono="aviso"
        accion={
          directorio.habilitar === undefined ? undefined : (
            <SalidaSinCuentaCorriente salida={directorio.habilitar} clienteId={elegido.id} />
          )
        }
      >
        {texto(diccionario, "fiscal.pantalla.emitir_sin_cuenta_corriente")}
      </Aviso>
    ) : cuenta.estado === "SUSPENDIDA" ? (
      <Aviso tono="aviso">
        {`${texto(diccionario, "fiscal.pantalla.condicion_de_venta_cuenta_corriente")}: ${texto(diccionario, "cuenta_corriente.estado.suspendida")}`}
      </Aviso>
    ) : null;
  // DEC-CCL-047: la empresa todavía no carga las facturas a cuenta (sin fecha de corte). Avisa y deja seguir, al elegir la condición y otra vez al emitir.
  const noSumaDeuda =
    directorio === null && condicionDeVenta.includes("CUENTA_CORRIENTE") ? (
      <Aviso tono="aviso">{texto(diccionario, "fiscal.pantalla.aviso_no_suma_deuda")}</Aviso>
    ) : null;
  return {
    valido: aCuenta.valido,
    pedido: aCuenta.pedido,
    cliente:
      noSumaDeuda ??
      (directorio !== null && condicionDeVenta.includes("CUENTA_CORRIENTE") ? (
        <>
          <ElegirClienteDelDirectorio
            buscar={directorio.buscar}
            elegido={elegido}
            textos={{
              cliente: texto(diccionario, "fiscal.pantalla.rotulo_cliente"),
              cuenta: rotuloDeLaCuenta,
              sinElegir: texto(diccionario, "catalogo.dato.sin_elegir"),
            }}
            alElegir={(nuevo) => {
              setElegido(nuevo);
              setEscrito(null);
              alCambiar();
            }}
          />
          {aviso}
        </>
      ) : null),
    importe:
      noSumaDeuda ??
      (aCuenta.importe === null || elegido === null ? null : (
        <section className={estilos["tarjeta"]} aria-label={rotuloDeLaCuenta}>
          <p className={estilos["rotulo"]}>{rotuloDeLaCuenta}</p>
          <p className={estilos["dato"]}>{nombreConDocumento(elegido)}</p>
          {aviso}
          {ofrecerImporte ? (
            <CampoImporte
              dato="importe-a-cuenta-de-la-factura"
              etiqueta={texto(diccionario, "fiscal.pantalla.emitir_importe_a_cuenta")}
              valor={aCuenta.importe}
              error={aCuenta.valido ? undefined : error}
              deshabilitado={deshabilitado}
              alCambiar={(valor) => {
                setEscrito(valor);
                alCambiar();
              }}
            />
          ) : null}
        </section>
      )),
  };
}
