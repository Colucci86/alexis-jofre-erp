/**
 * Numeración de presupuestos con piso.
 *
 * El próximo número nunca baja de 73 (MIN_NUMERO_PRESUPUESTO = 72 → el
 * siguiente es 73) para que la empresa no parezca recién creada. Si ya
 * existen números mayores, se continúa normalmente desde el máximo + 1.
 */

export const MIN_NUMERO_PRESUPUESTO = 72;

/** Devuelve el próximo número de presupuesto (string de 5 dígitos, p. ej. "00073"). */
export function proximoNumeroPresupuesto(presupuestos) {
  const max = Math.max(0, ...(presupuestos || []).map(p => parseInt(p.numero, 10) || 0));
  return String(Math.max(MIN_NUMERO_PRESUPUESTO, max) + 1).padStart(5, '0');
}
