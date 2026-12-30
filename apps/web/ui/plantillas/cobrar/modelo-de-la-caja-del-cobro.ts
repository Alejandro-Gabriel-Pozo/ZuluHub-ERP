/** Lo que decidió el servidor sobre la caja del cobro: una, cuáles elegir, o por qué no se puede. */
export type CobroPreparadoDe<OpcionesParaCobrar> =
  | Readonly<{
      estado: "LISTO";
      cajaId: string;
      opciones: OpcionesParaCobrar;
      deOtraJornada?: Readonly<{ nombre: string; fecha: string }>;
    }>
  | Readonly<{
      estado: "ELEGIR_CAJA";
      cajas: readonly Readonly<{
        cajaId: string;
        nombre: string;
        fechaAnterior: string | null;
        opciones: OpcionesParaCobrar;
      }>[];
    }>
  | Readonly<{ estado: "ABRIR_LA_CAJA" | "SIN_CAJA_CREADA" }>
  | Readonly<{
      estado: "NO_PERMITIDO";
      motivo?: "DIA_EN_CIERRE" | "DIA_CERRADO" | "CAJA_EN_CIERRE";
    }>;
