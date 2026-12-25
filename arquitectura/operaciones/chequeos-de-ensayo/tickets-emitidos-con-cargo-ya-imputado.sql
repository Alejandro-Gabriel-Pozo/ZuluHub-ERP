-- Aprobado por el dueño (25/12): SOLO la cantidad y SOLO sobre la copia restaurada. Tickets «trabados»: siguen EMITIDOS y su cargo en la cuenta corriente ya tiene algo aplicado.
-- Hay un solo cargo original por ticket (índice único por origen y orden), así que contar filas es contar tickets.
SELECT count(*)
  FROM ticket t
  JOIN asiento_de_saldo a
    ON a.empresa_id = t.empresa_id AND a.origen_tipo = 'ventas.ticket' AND a.origen_id = t.id AND a.origen_orden = 1
   AND a.clase = 'CARGO_DE_VENTA_A_CUENTA' AND a.anula_a IS NULL
  JOIN saldo_de_asiento s ON s.empresa_id = a.empresa_id AND s.asiento_id = a.id
 WHERE t.estado = 'EMITIDO' AND NOT s.anulado AND s.importe_imputado > 0;
