/**
 * Genera public/ejemplos/plano-ejemplo.pdf — un plano de ejemplo con datos
 * totalmente ficticios (reemplaza al plano real que estaba en public/ejemplos/).
 *
 * Uso: node scripts/generar-plano-ejemplo.cjs
 */
const fs = require('fs');
const path = require('path');
const { jsPDF } = require('jspdf');

const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
const W = 297;
const center = W / 2;

// ── Encabezado ──
doc.setFont('helvetica', 'bold');
doc.setFontSize(18);
doc.text('PLANO ELECTRICO - EJEMPLO', center, 14, { align: 'center' });
doc.setFont('helvetica', 'normal');
doc.setFontSize(11);
doc.text('Propietario: Propietario Ejemplo', 14, 28);
doc.text('Domicilio: Calle Ejemplo 123', 14, 35);
doc.text('Expte. 0000', 14, 42);
doc.setTextColor(120);
doc.setFontSize(9);
doc.text('Documento de ejemplo con datos ficticios. No corresponde a ninguna obra real.', center, 52, { align: 'center' });
doc.setTextColor(0);

// ── Ambientes (rectángulos) ──
doc.setDrawColor(40);
doc.setLineWidth(0.6);
doc.rect(20, 65, 110, 85);   // Ambiente A
doc.rect(130, 65, 75, 55);   // Ambiente B
doc.rect(205, 65, 70, 85);   // Ambiente C
doc.rect(130, 120, 75, 30);  // Circulación

doc.setFontSize(10);
doc.text('Ambiente A (ejemplo)', 25, 73);
doc.text('Ambiente B (ejemplo)', 135, 73);
doc.text('Ambiente C (ejemplo)', 210, 73);
doc.text('Circulacion', 135, 128);

// ── Circuitos simulados (líneas discontinuas) ──
doc.setLineDashPattern([2, 2], 0);
doc.setLineWidth(0.4);
doc.setDrawColor(0, 90, 160);
doc.line(30, 80, 120, 80);
doc.line(30, 80, 30, 140);
doc.line(140, 85, 195, 85);
doc.line(215, 80, 265, 80);
doc.line(215, 80, 215, 140);
doc.line(60, 110, 170, 140);
doc.setLineDashPattern([], 0);

// ── Puntos de luz / tomas (círculos) ──
doc.setDrawColor(0);
doc.setLineWidth(0.4);
const puntos = [[55, 95], [95, 95], [55, 130], [160, 95], [235, 95], [235, 130], [165, 135]];
puntos.forEach(([x, y]) => doc.circle(x, y, 2.5));

// ── Leyenda ──
doc.setLineWidth(0.6);
doc.setDrawColor(40);
doc.rect(20, 160, 255, 30);
doc.setFont('helvetica', 'bold');
doc.setFontSize(10);
doc.text('LEYENDA (ejemplo)', 25, 170);
doc.setFont('helvetica', 'normal');
doc.setFontSize(9);
doc.text('Circulo = punto de luz o toma corriente', 25, 178);
doc.text('Linea discontinua = recorrido de circuito', 25, 185);
doc.text('Plano generado automaticamente como archivo de ejemplo de la aplicacion.', 150, 178);
doc.text('Reemplaza al plano real que no debe publicarse.', 150, 185);

// ── Pie ──
doc.setFontSize(8);
doc.setTextColor(120);
doc.text('AJ - Mantenimiento Integral | plano-ejemplo.pdf', center, 200, { align: 'center' });

const out = path.join(__dirname, '..', 'public', 'ejemplos', 'plano-ejemplo.pdf');
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, Buffer.from(doc.output('arraybuffer')));
console.log(`OK: ${out} (${fs.statSync(out).size} bytes)`);
