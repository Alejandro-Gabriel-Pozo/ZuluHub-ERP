import type { Generated } from "kysely";

/**
 * Las tablas de presupuestos (0216) y lo que se lee de clientes (`parte_rol`). Las fechas (`date`) se leen como texto (`::text`: una fecha civil nunca pasa por `Date`) y los `numeric` como texto
 * decimal (ADR-006). La versión y la revisión las sube la aplicación y los disparadores comprueban que sea de a uno.
 */
export type PresupuestosDb = {
  contador_de_presupuesto: {
    empresa_id: string;
    ultimo: number;
  };
  presupuesto: {
    id: string;
    empresa_id: string;
    sucursal_id: string;
    numero: number;
    parte_id: string;
    modo_de_precio: string;
    total: string;
    validez_hasta: string;
    titulo: string;
    subtitulo: string | null;
    destinatario: string | null;
    servicio_desde: string | null;
    servicio_hasta: string | null;
    estado: Generated<string>;
    revision: Generated<number>;
    version: Generated<number>;
    huella: string;
    reemplaza_a: string | null;
    creado_por: string;
    dado_de_alta_en: Date;
    enviado_por: string | null;
    enviado_en: Date | null;
    respondido_por: string | null;
    respondido_en: Date | null;
    aceptado_vencido: Generated<boolean>;
    motivo_de_rechazo: string | null;
    anulado_por: string | null;
    anulado_en: Date | null;
    motivo_de_anulacion: string | null;
  };
  presupuesto_seccion: {
    empresa_id: string;
    presupuesto_id: string;
    revision: number;
    posicion: number;
    titulo: string;
    descripcion: string | null;
  };
  presupuesto_renglon: {
    empresa_id: string;
    sucursal_id: string;
    presupuesto_id: string;
    revision: number;
    posicion: number;
    seccion_posicion: number;
    fecha: string | null;
    origen: string;
    descripcion: string;
    cantidad: string;
    precio_unitario: string;
    descuento: string | null;
    alicuota: string | null;
    unidad: string | null;
    codigo: string | null;
    importe: string;
  };
  archivo_de_presupuesto: {
    id: string;
    empresa_id: string;
    tipo_de_contenido: string;
    tamano_en_bytes: number;
    huella_sha256: string;
    clave_del_objeto: string;
    cargado_por: string;
  };
  plantilla_de_presupuesto: {
    id: string;
    empresa_id: string;
    version: number;
    banco: string | null;
    tipo_de_cuenta: string | null;
    cbu: string | null;
    alias: string | null;
    firmante: string;
    cargo: string;
    titular: string | null;
    firma_id: string;
    huella: string;
    creada_por: string;
  };
  referencia_de_presupuesto: {
    id: string;
    empresa_id: string;
    sucursal_id: string;
    presupuesto_id: string;
    clase: string;
    numero: number;
    situacion: string;
    revision: number;
    tipo_de_contenido: string | null;
    tamano_en_bytes: number | null;
    huella_sha256: string | null;
    clave_del_objeto: string | null;
    registrada_por: string;
    registrada_en: Date;
  };
  emision_de_presupuesto: {
    id: string;
    empresa_id: string;
    sucursal_id: string;
    presupuesto_id: string;
    revision: number;
    plantilla_id: string;
    razon_social: string;
    cuit: string;
    domicilio: string;
    telefono: string | null;
    correo: string | null;
    web: string | null;
    logo_url: string | null;
    tamano_en_bytes: number;
    huella_sha256: string;
    clave_del_objeto: string;
    firmada_por: string;
    firmada_en: Date;
  };
  parte: {
    id: string;
    empresa_id: string;
    nombre: string;
  };
  parte_rol: {
    empresa_id: string;
    parte_id: string;
    rol: string;
    activo: boolean;
  };
};
