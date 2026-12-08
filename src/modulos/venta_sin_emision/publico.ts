/**
 * La entrada al módulo `venta_sin_emision` («Comprobantes de venta cargados»): el registro documental de las facturas y las notas que la empresa hizo AFUERA (en ARCA o en otro
 * sistema). Entre módulos se entra SOLO por acá. Nunca emite, nunca pide un CAE y nunca llama a ARCA ni a su adaptador (DEC-CVC-012, brief §1b). CVC-2a lo deja declarado: el módulo
 * en el catálogo (`en_desarrollo`, sin permisos para nadie hasta que se abra) y sus permisos; los casos de uso de puntos de venta y conceptos (CVC-2b) y del comprobante (CVC-2c)
 * los suman los PR siguientes.
 */
export {};
