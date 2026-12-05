# Consultas de control de Compras

Consultas de **solo lectura** que el dueño corre para mirar lo que el servidor deja registrado para control. No son una pantalla ni un caso de uso: son SQL versionado junto al código, para que no se pierda ni cambie sin que se vea.

## Cómo correrlas

- Con un **rol de solo lectura** sobre la base, desde la consola de Neon o un cliente SQL. Una sesión de desarrollo **nunca** las corre contra la rama `production` (CLAUDE.md, «Ninguna sesión escribe en la base `production`» y su regla de solo lectura).
- Siempre se filtra por **empresa** (`empresa_id`): una consulta sin ese filtro mezclaría clientes.
- Las fechas de `registrado_en` están en UTC; para el día de Argentina (UTC-3) se usa `registrado_en AT TIME ZONE 'America/Argentina/Buenos_Aires'`.

## 1. Comprobantes con cambio de condición de IVA (COM-03b, DEC-COM-135 y DEC-COM-136)

Los comprobantes A (facturas, gastos y notas) cuyo crédito fiscal se calculó con la condición de IVA de la empresa a la fecha del comprobante y esa condición era **distinta** de la del período donde se imputa, o la del período no se pudo determinar: el servidor pidió un motivo y quedó registrado quién lo cargó y cuándo. Criterio fiscal por confirmar con el contador (NV contador).

```sql
SELECT c.id,
       c.clase,
       c.tipo,
       c.punto_de_venta,
       c.numero,
       c.fecha_del_comprobante,
       coalesce(c.periodo, date_trunc('month', c.fecha_del_comprobante)::date) AS periodo_de_imputacion,
       c.condicion_de_iva_a_la_fecha,
       c.credito_fiscal_computable,
       c.motivo_de_condicion_distinta,
       c.registrado_por,
       c.registrado_en AT TIME ZONE 'America/Argentina/Buenos_Aires' AS registrado_en_argentina,
       c.estado
  FROM comprobante_de_proveedor c
 WHERE c.empresa_id = :empresa_id
   AND c.motivo_de_condicion_distinta IS NOT NULL
 ORDER BY c.registrado_en;
```

Un comprobante anulado después sigue figurando (la anulación no borra el registro); el estado se ve en la última columna.
