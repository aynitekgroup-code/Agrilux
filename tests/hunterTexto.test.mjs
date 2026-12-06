import { test } from 'node:test';
import assert from 'node:assert/strict';
import { descodificarHtml } from '../agentes/hunter/texto.mjs';
import { prepararRecorrido } from '../agentes/hunter/parse-core.mjs';
import { normalizarEstadoHunter } from '../agentes/hunter/estado-vivo.mjs';

test('Hunter: descodifica las entidades de las direcciones del proveedor', () => {
  assert.equal(descodificarHtml('Pucal&aacute;n, Chiclayo'), 'Pucalán, Chiclayo');
  assert.equal(descodificarHtml('Tum&aacute;n &amp; Hacienda'), 'Tumán & Hacienda');
  assert.equal(descodificarHtml('La Uni&oacute;n'), 'La Unión');
  assert.equal(descodificarHtml('Jos&eacute; &ntilde;and&uacute;'), 'José ñandú');
});

test('Hunter: las entidades distinguen mayúsculas como en HTML', () => {
  assert.equal(descodificarHtml('&Aacute;rea'), 'Área');
  assert.equal(descodificarHtml('&aacute;rea'), 'área');
  assert.equal(descodificarHtml('&Ntilde;uble'), 'Ñuble');
});

test('Hunter: descodifica en UN solo pase, igual que un navegador', () => {
  // «&amp;aacute;» es un «&aacute;» literal, no un «á»: no se descodifica dos veces.
  assert.equal(descodificarHtml('&amp;aacute;'), '&aacute;');
  assert.equal(descodificarHtml('&amp;#225;'), '&#225;');
});

test('Hunter: acepta entidades numéricas y conserva las que no existen', () => {
  assert.equal(descodificarHtml('Pucal&#225;n'), 'Pucalán');
  assert.equal(descodificarHtml('Pucal&#xE9;n'), 'Pucalén');
  assert.equal(descodificarHtml('a&#65;b'), 'aAb');
  assert.equal(descodificarHtml('&inexistente; y &#xZZ;'), '&inexistente; y &#xZZ;');
  // Fuera del rango Unicode: se deja como está en lugar de romper.
  assert.equal(descodificarHtml('&#0; &#1114113;'), '&#0; &#1114113;');
});

test('Hunter: conserva null, undefined y el texto sin entidades', () => {
  assert.equal(descodificarHtml(null), null);
  assert.equal(descodificarHtml(undefined), undefined);
  assert.equal(descodificarHtml(''), '');
  assert.equal(descodificarHtml('LA-116, Chongoyape'), 'LA-116, Chongoyape');
  assert.equal(descodificarHtml('=CMD()'), '=CMD()');
});

test('Hunter: el recorrido guarda las direcciones ya descodificadas', () => {
  const punto = { id: '1', fecha: '2026-11-20', hora: '18:41:39', velocidad: '9', ignicion: '1',
    latitud: '-6.773954', longitud: '-79.774499', nombre_vehiculo: 'CASE 2',
    domicilio: 'Pucal&aacute;n, Provincia de Chiclayo' };
  const captura = { fuente: 'hunter360', equipo: '4764426102',
    desde: '2026-11-20T00:00:00-05:00', hasta: '2026-11-20T23:59:59-05:00',
    recorrido: { data: [punto] }, agrupado: { data: [] } };
  const r = prepararRecorrido(captura);
  assert.equal(r.puntos[0].direccion, 'Pucalán, Provincia de Chiclayo');
});

test('Hunter: el estado en vivo guarda la dirección ya descodificada', () => {
  const [v] = normalizarEstadoHunter({ 4764418384: {
    IdVehiculo: 0, Nombre: 'SDLG 6', FechaHora: '2026-12-04 17:25:29',
    Latitud: '-6.77', Longitud: '-79.77', Velocidad: '0', Ignicion: 'Encendido',
    Address: 'LA-116, Pucal&aacute;, Province of Chiclayo',
  } });
  assert.equal(v.direccion, 'LA-116, Pucalá, Province of Chiclayo');
});
