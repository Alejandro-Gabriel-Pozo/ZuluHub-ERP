import type { Generated } from "kysely";

/** Las tablas de la factura T de una estadía (0302), parte de `ReservasDb`. */
export type EsquemaDeFacturaT = {
  /** 0302: la factura T (cargada en «Comprobantes de venta») vinculada a una estadía, sus noches y «Quitar». */
  factura_t_de_estadia: {
    id: Generated<string>;
    empresa_id: string;
    sucursal_id: string;
    folio_id: string;
    estadia_id: string;
    comprobante_cargado_id: string;
    /** Las dos vueltas las fija la base. */
    vuelta_de_estadia: Generated<number>;
    vuelta_de_comprobante: Generated<number>;
    huella: string;
    hecha_por: string;
    hecha_en: Date;
    creado_en: Generated<Date>;
  };
  noche_en_factura_t: {
    empresa_id: string;
    sucursal_id: string;
    vinculo_id: string;
    folio_id: string;
    estadia_id: string;
    cargo_id: string;
    vuelta: Generated<number>;
    creado_en: Generated<Date>;
  };
  quita_de_factura_t: {
    empresa_id: string;
    vinculo_id: string;
    folio_id: string;
    estadia_id: string;
    motivo: string;
    quitada_por: string;
    quitada_en: Date;
    creado_en: Generated<Date>;
  };
};
