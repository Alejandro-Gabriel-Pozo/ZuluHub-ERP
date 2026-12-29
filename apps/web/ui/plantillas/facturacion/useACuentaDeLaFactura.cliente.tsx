"use client";

import { useState, type ReactNode } from "react";
import {
  texto,
  type DiccionarioResuelto,
} from "../../../../../src/capacidades/vocabulario/vocabulario";
import { CampoImporte } from "../../componentes/CampoImporte";
import { aCuentaDeLaFactura } from "./a-cuenta";
import {
  ElegirClienteDelDirectorio,
  type BuscarClientesDelDirectorio,
  type ClienteDelDirectorio,
} from "./ClienteDelDirectorio.cliente";

/**
 * La factura a cuenta corriente de un cliente del directorio (0276): el cliente, en el paso 1 (solo con «Cuenta corriente» tildada), y el importe a cuenta, en «Revisar» (completado con el total).
 * Guarda lo elegido y devuelve qué viaja en el pedido; lo que valida de verdad lo decide el servidor.
 */
export function useACuentaDeLaFactura({
  buscar,
  condicionDeVenta,
  total,
  diccionario,
  error,
  deshabilitado,
  alCambiar,
}: Readonly<{
  buscar: BuscarClientesDelDirectorio;
  condicionDeVenta: readonly string[];
  total: string;
  diccionario: DiccionarioResuelto;
  /** El aviso genérico de un campo mal escrito. */
  error: string;
  deshabilitado: boolean;
  /** Cualquier cambio descarta el resultado anterior: el próximo toque es otro intento. */
  alCambiar: () => void;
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
    escrito,
    total,
  });
  return {
    valido: aCuenta.valido,
    pedido: aCuenta.pedido,
    cliente: condicionDeVenta.includes("CUENTA_CORRIENTE") ? (
      <ElegirClienteDelDirectorio
        buscar={buscar}
        elegido={elegido}
        textos={{
          cliente: texto(diccionario, "fiscal.pantalla.rotulo_cliente"),
          quitar: texto(diccionario, "catalogo.accion.quitar"),
        }}
        alElegir={(nuevo) => {
          setElegido(nuevo);
          setEscrito(null);
          alCambiar();
        }}
      />
    ) : null,
    importe:
      aCuenta.importe === null ? null : (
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
      ),
  };
}
