# -*- coding: utf-8 -*-
"""Genera el PDF de una página para la reunión con Pomalca (07/12/2026)."""
from pathlib import Path
from reportlab.lib import colors
from reportlab.lib.enums import TA_LEFT
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.units import mm
from reportlab.platypus import (
    SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle, KeepTogether,
)

VERDE = colors.HexColor('#155744')
VERDE_CLARO = colors.HexColor('#edf5f2')
AMBAR = colors.HexColor('#8a5a00')
GRIS = colors.HexColor('#4a4a4a')
GRIS_CLARO = colors.HexColor('#8a8a8a')
ROJO = colors.HexColor('#b3261e')

SALIDA = Path('docs/Agrilux_Hunter_vs_Zonar_reunion_2026-12-06.pdf')

estilo_titulo = ParagraphStyle(
    'titulo', fontName='Helvetica-Bold', fontSize=18, leading=21,
    textColor=VERDE, spaceAfter=2,
)
estilo_sub = ParagraphStyle(
    'sub', fontName='Helvetica', fontSize=9, leading=11.5,
    textColor=GRIS, spaceAfter=8,
)
estilo_h = ParagraphStyle(
    'h', fontName='Helvetica-Bold', fontSize=10.8, leading=12.5,
    textColor=VERDE, spaceBefore=7, spaceAfter=3,
)
estilo_cuerpo = ParagraphStyle(
    'cuerpo', fontName='Helvetica', fontSize=8.6, leading=11,
    textColor=colors.HexColor('#222222'), alignment=TA_LEFT, spaceAfter=2.2,
)
estilo_bullet = ParagraphStyle(
    'bullet', parent=estilo_cuerpo, leftIndent=10, bulletIndent=1, spaceAfter=1.8,
)
estilo_nota = ParagraphStyle(
    'nota', fontName='Helvetica-Oblique', fontSize=7.4, leading=9,
    textColor=GRIS_CLARO, spaceBefore=2,
)
estilo_celda = ParagraphStyle(
    'celda', fontName='Helvetica', fontSize=7.9, leading=9.6,
    textColor=colors.HexColor('#222222'),
)
estilo_celda_b = ParagraphStyle(
    'celdab', parent=estilo_celda, fontName='Helvetica-Bold',
)
estilo_pie = ParagraphStyle(
    'pie', fontName='Helvetica', fontSize=7.1, leading=8.8,
    textColor=GRIS_CLARO,
)


def P(texto, estilo=estilo_cuerpo):
    return Paragraph(texto, estilo)


def bullet(texto):
    return Paragraph(texto, estilo_bullet, bulletText='•')


def tabla(datos, anchos, alinear_derecha=()):
    filas = []
    for i, fila in enumerate(datos):
        filas.append([
            P(str(v), estilo_celda_b if i == 0 else estilo_celda)
            for v in fila
        ])
    t = Table(filas, colWidths=anchos, hAlign='LEFT')
    estilo = [
        ('BACKGROUND', (0, 0), (-1, 0), VERDE),
        ('TEXTCOLOR', (0, 0), (-1, 0), colors.white),
        ('VALIGN', (0, 0), (-1, -1), 'MIDDLE'),
        ('GRID', (0, 0), (-1, -1), 0.3, colors.HexColor('#c9d6d1')),
        ('LEFTPADDING', (0, 0), (-1, -1), 4),
        ('RIGHTPADDING', (0, 0), (-1, -1), 4),
        ('TOPPADDING', (0, 0), (-1, -1), 3),
        ('BOTTOMPADDING', (0, 0), (-1, -1), 3),
    ]
    for r in range(1, len(datos)):
        if r % 2 == 0:
            estilo.append(('BACKGROUND', (0, r), (-1, r), VERDE_CLARO))
    for c in alinear_derecha:
        estilo.append(('ALIGN', (c, 1), (c, -1), 'RIGHT'))
    t.setStyle(TableStyle(estilo))
    return t


historia = []

historia.append(P('Agrilux · Hunter 360 frente a Zonar', estilo_titulo))
historia.append(P(
    'Estado verificado para la reunión con Pomalca · 06/12/2026 · '
    'producción vitalfarmbright.store', estilo_sub,
))

historia.append(P('1. Qué está listo', estilo_h))
for texto in [
    'Hunter 360 ya ofrece los mismos reportes y nombres que Zonar: actividad, '
    'eventos Stop/Idle/Drive, kilómetros diarios, geocercas (entradas y salidas, '
    'tiempo por lote, visitas, catálogo y detalle por unidad), status, unidades '
    'sin reportar, velocidades y auditoría.',
    'Los reportes calculan solo al pulsar «Calcular reporte»; no se consulta el '
    'portal al abrir la pantalla.',
    'Actividad Hunter incorpora filtro por unidad o grupo, orden por columna, '
    'totales al pie, vista de 15 filas, hora de generación y aviso de cobertura.',
    'Export Excel verificado; los números usan punto decimal, como exige el TDR.',
]:
    historia.append(bullet(texto))

historia.append(P('2. Cobertura de resúmenes Hunter', estilo_h))
historia.append(tabla([
    ['Día', 'Unidades', 'Con resumen', 'Resumen válido', 'Con cálculo*', 'Cobertura prom.**'],
    ['04/12/2026', '80', '25', '21', '68', '51.2 %'],
    ['05/12/2026', '80', '0', '0', '68', '23.4 %'],
], [58, 52, 62, 68, 64, 78], alinear_derecha=(1, 2, 3, 4, 5)))
historia.append(P(
    '* Unidades con al menos dos puntos guardados. ** Tiempo cubierto por tramos '
    'entre puntos, promedio sobre esas unidades. El 04/12 quedaron 55 unidades sin '
    'resumen; el 05/12, las 80.', estilo_nota,
))

historia.append(P('3. Auditoría oficial Hunter vs cálculo GPS (04/12)', estilo_h))
for texto in [
    '<b>21 unidades comparables</b> (resumen válido y cálculo por posiciones).',
    '<b>0 de 21</b> con diferencia agregada del día igual o menor al 5 %.',
    '<b>21 de 21</b> con al menos un estado por encima del 50 %.',
    'Stop dentro del 5 %: <b>0</b> · Idle: <b>6</b> · Drive: <b>0</b>.',
]:
    historia.append(bullet(texto))
historia.append(Spacer(1, 2))
historia.append(tabla([
    ['Unidad BYQ-745', 'Hunter (oficial)', 'Agrilux (calculado)', 'Diferencia', 'Dif. %'],
    ['Stop', '13:37:19', '00:05:54', '−13:31:25', '99.3 %'],
    ['Idle', '06:57:43', '08:15:18', '+01:17:35', '18.6 %'],
    ['Drive', '03:24:57', '02:46:30', '−00:38:27', '18.8 %'],
], [86, 92, 100, 92, 58], alinear_derecha=(1, 2, 3, 4)))
historia.append(P(
    'Cobertura de la unidad: 46.4 % · error agregado del día: 32.2 %. '
    'Stop = detenido − ralentí; Idle = ralentí; Drive = movimiento.', estilo_nota,
))

historia.append(P('4. Lectura correcta de estos números', estilo_h))
for texto in [
    'La diferencia se explica por los <b>huecos de posiciones</b> (más de 10 '
    'minutos), no por la fórmula: un hueco no se reparte ni se convierte en Stop.',
    'No existe mapeo entre el <b>equipo_id</b> de Hunter y la placa de Zonar '
    '(80 frente a 41 unidades; intersección 0). La comparación válida es, dentro '
    'de cada proveedor, oficial frente a calculado.',
    'Con esta cobertura <b>no se puede afirmar paridad</b> ni prometer un margen '
    'del 5 %.',
    'Los estados calculados son inferencias, no observaciones; las horas GPS no '
    'son pagables. Para pagos se requieren partes de campo validados.',
    'Hunter no informa ralentí lento, distancia parado, último evento ni alertas '
    'en estos resúmenes: se muestran «—», no se inventan.',
]:
    historia.append(bullet(texto))

historia.append(P('5. Operación y siguientes pasos', estilo_h))
for texto in [
    'Recuperación programada: 20 lotes de 5 unidades, de 11:30 a 11:49 UTC del '
    '07/12; recupera el 06/12. No se lanzaron recuperaciones masivas manuales.',
    'El 05/12 sigue sin recuperar por decisión previa: sus geocercas funcionan '
    'con posiciones, pero no tiene cierre oficial de Hunter.',
    'Pendiente: «Resumen IA» en actividad Hunter (no es un reporte de Zonar) y '
    'auditoría de decimales pantalla por pantalla.',
]:
    historia.append(bullet(texto))
historia.append(P(
    'Detalle técnico: docs/hunter-geocercas-paridad-2026-12-06.md', estilo_nota,
))

historia.append(Spacer(1, 6))
historia.append(P(
    'Fuente: producción Agrilux (Supabase rtznwwggggjcjfjzqsax) y resúmenes '
    'originales de Hunter 360. Este documento no es una certificación de '
    'conformidad ni una orden de pago. Elaborado el 06/12/2026 (hora Perú).',
    estilo_pie,
))


def pie(canvas, doc):
    canvas.saveState()
    canvas.setStrokeColor(VERDE)
    canvas.setLineWidth(0.8)
    canvas.line(20 * mm, 14 * mm, 190 * mm, 14 * mm)
    canvas.setFont('Helvetica', 7)
    canvas.setFillColor(GRIS_CLARO)
    canvas.drawString(20 * mm, 10 * mm, 'Agrilux · Hunter 360 frente a Zonar')
    canvas.drawRightString(190 * mm, 10 * mm, 'Página 1 de 1')
    canvas.restoreState()


doc = SimpleDocTemplate(
    str(SALIDA), pagesize=A4,
    leftMargin=20 * mm, rightMargin=20 * mm,
    topMargin=16 * mm, bottomMargin=18 * mm,
    title='Agrilux · Hunter 360 frente a Zonar',
    author='Agrilux',
    subject='Estado para la reunión con Pomalca · 07/12/2026',
)
doc.build(historia, onFirstPage=pie, onLaterPages=pie)
print('ok', SALIDA, SALIDA.stat().st_size)
