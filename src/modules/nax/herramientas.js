/**
 * Catálogo de herramientas de analítica agrícola satelital (estilo NAX).
 *
 * Transcripción fiel de las fichas del documento de referencia, orientada al
 * cultivo de caña de azúcar (piloto Pomalca). Cada ficha es DESCRIPTIVA: no
 * contiene valores de cultivo reales ni resultados calculados. Es un catálogo
 * navegable del alcance funcional previsto; la analítica se conecta en una
 * fase posterior al motor Sentinel-2 ya existente.
 *
 * Nota de honestidad: los modelos de rendimiento (TCH, Producción), nitrógeno,
 * biomasa en Ton/Ha, etc., se describen aquí como capacidades del catálogo de
 * referencia. Todavía NO están implementados ni validados en Agrilux.
 */

// Variantes de visualización comunes. El texto cambia solo en el "sujeto"
// (p. ej. "del NDVI", "de la clorofila"), tal como figura en las fichas.
function sensorOptico() {
  return {
    nombre: 'Sensor óptico',
    texto:
      'Utiliza únicamente imágenes ópticas para calcular los indicadores. No proporciona datos en zonas cubiertas por nubes, que se representan en blanco.',
  };
}

function opticoSar() {
  return {
    nombre: 'Óptico + SAR',
    texto:
      'Fusión inteligente de datos ópticos con imágenes de radar (SAR) para garantizar un monitoreo continuo y con valores normalizados. En áreas cubiertas por nubes, la resolución espacial se ajusta al nivel del polígono completo, manteniendo la cobertura temporal sin interrupciones. Requiere fecha de inicio.',
  };
}

function semaforoActual(sujeto) {
  return {
    nombre: 'Semáforo actual',
    texto:
      `Evalúa el valor actual ${sujeto} frente a su valor óptimo para la misma edad del cultivo y bajo condiciones productivas similares. El color verde representa un cultivo en condiciones óptimas, mientras que desviaciones se muestran en amarillo, naranja o rojo, indicando distintos niveles de alerta. Requiere fecha de inicio y variedad.`,
  };
}

function semaforoPromedio() {
  return {
    nombre: 'Semáforo promedio',
    texto:
      'Refleja el promedio de todos los semáforos generados desde el inicio del ciclo del cultivo, permitiendo una visión integrada de su desempeño a lo largo del tiempo. Requiere fecha de inicio y variedad.',
  };
}

// Set completo de 4 variantes (índices ópticos con semáforo).
function variantesCompletas(sujeto) {
  return [sensorOptico(), opticoSar(), semaforoActual(sujeto), semaforoPromedio()];
}

export const GRUPOS = [
  { id: 'agua', nombre: 'Agua y riego' },
  { id: 'vegetacion', nombre: 'Vegetación y desarrollo' },
  { id: 'nutricion', nombre: 'Nutrición' },
  { id: 'produccion', nombre: 'Producción y cosecha' },
  { id: 'visual', nombre: 'Visual y alertas' },
];

export const HERRAMIENTAS = [
  // ───────────────────────────── AGUA Y RIEGO ─────────────────────────────
  {
    id: 'acceso-agua',
    titulo: 'Acceso de agua',
    grupo: 'agua',
    etiquetas: ['Alta frecuencia', 'Hídrico'],
    descripcion: [
      'Diferencia zonas de mayor y menor contenido hídrico en el cultivo mediante imágenes de alta frecuencia, permitiendo detectar signos tempranos de estrés hídrico.',
    ],
    casos: [
      'Detección precoz de estrés hídrico.',
      'Soporte en ajustes del riego.',
      'Identificación de zonas críticas en el cultivo.',
    ],
    specs: { revisita: '1 día', resolucion: '3 m', sar: 'No', variedad: 'No', fechaInicio: 'Sí' },
  },
  {
    id: 'agua-suelo-pct',
    titulo: 'Agua en suelo (%)',
    grupo: 'agua',
    etiquetas: ['Hídrico'],
    descripcion: [
      'Calcula el porcentaje de agua presente en el suelo en relación con su capacidad total, ofreciendo un indicador porcentual de disponibilidad hídrica.',
    ],
    casos: [
      'Monitoreo del estado de hidratación del suelo.',
      'Gestión y planificación del riego.',
      'Obtención de alertas hídricas.',
    ],
    specs: { revisita: '5 días', resolucion: 'Polígono completo', sar: 'Sí', variedad: 'No', fechaInicio: 'Sí' },
  },
  {
    id: 'agua-suelo-mm',
    titulo: 'Agua en suelo (mm)',
    grupo: 'agua',
    etiquetas: ['Hídrico'],
    descripcion: [
      'Cuantifica la cantidad de agua en el suelo comparándola con la capacidad total del terreno para evaluar la disponibilidad hídrica.',
    ],
    casos: [
      'Gestión y planificación del riego.',
      'Evaluación de condiciones del suelo.',
      'Planificación de riego en base a necesidades reales del cultivo.',
    ],
    specs: { revisita: '5 días', resolucion: 'Polígono completo', sar: 'Sí', variedad: 'No', fechaInicio: 'Sí' },
  },
  {
    id: 'agua-foliar',
    titulo: 'Agua foliar',
    grupo: 'agua',
    etiquetas: ['Radar', 'Óptimo', 'Hídrico'],
    descripcion: [
      'Mide la concentración de agua en el tejido foliar, proporcionando una visión del estado hídrico del cultivo.',
    ],
    casos: [
      'Monitorización detallada de la hidratación.',
      'Detección de estrés hídrico en la hoja.',
      'Optimización de estrategias de riego.',
    ],
    specs: { revisita: '5 días', resolucion: '10 m', sar: 'Sí', variedad: 'No', fechaInicio: 'No' },
    variantes: variantesCompletas('del agua foliar'),
  },
  {
    id: 'dias-proximo-riego',
    titulo: 'Días hasta próximo riego',
    grupo: 'agua',
    etiquetas: ['Hídrico'],
    descripcion: [
      'Este modelo tiene en cuenta la tasa de evapotranspiración del cultivo medida por satélite, y el agua disponible en el suelo para calcular el número de días restantes antes de que se requiera la aplicación del siguiente riego.',
    ],
    casos: [
      'Programación de riegos en base a la necesidad real del cultivo.',
      'Optimización del uso del agua.',
      'Alertas tempranas de estrés hídrico.',
    ],
    specs: {
      revisita: '5 días',
      resolucion: 'Polígono completo',
      sar: 'Sí',
      variedad: 'No',
      fechaInicio: 'Sí',
      extra: [
        ['Requiere capacidad de campo y déficit hídrico permitido', 'Sí'],
        ['Requiere información de riegos', 'Sí'],
        ['Requiere datos de climatología', 'Sí'],
      ],
    },
  },
  {
    id: 'anomalias-hidricas-af',
    titulo: 'Anomalías hídricas (Alta frecuencia)',
    grupo: 'agua',
    etiquetas: ['Alta frecuencia', 'Hídrico'],
    descripcion: [
      'Detecta variaciones espaciales en la humedad del cultivo a partir de imágenes de alta frecuencia, identificando zonas con exceso o déficit de agua. El modelo exagera las diferencias relativas de humedad, permitiendo visualizar con gran detalle la distribución hídrica dentro del polígono y detectar posibles problemas de riego o acceso al agua.',
    ],
    casos: [
      'Identificación de zonas con déficit o exceso de humedad.',
      'Detección temprana de problemas de riego o acceso al agua.',
      'Evaluación de la uniformidad en la hidratación del cultivo.',
      'Soporte en la optimización de sistemas de riego.',
    ],
    specs: { revisita: '1 día', resolucion: '3 m', sar: 'No', variedad: 'No', fechaInicio: 'No' },
  },
  {
    id: 'eficiencia-riego',
    titulo: 'Eficiencia de riego',
    grupo: 'agua',
    etiquetas: ['Hídrico'],
    descripcion: [
      'Evalúa cómo responde el cultivo a las operaciones de riego, permitiendo medir la eficiencia en la utilización del agua para optimizar la producción. Genera una evaluación de la respuesta del cultivo a un riego registrado en la plataforma 10 días tras la aplicación del mismo.',
    ],
    casos: [
      'Validación de estrategias de riego.',
      'Identificación de áreas con respuesta deficiente.',
      'Optimización en la aplicación de agua.',
    ],
    specs: { revisita: '5 días', resolucion: '10 m', sar: 'No', variedad: 'No', fechaInicio: 'Sí' },
  },
  {
    id: 'estres-hidrico-ndwi',
    titulo: 'Estrés hídrico (NDWI)',
    grupo: 'agua',
    etiquetas: ['Hídrico'],
    descripcion: [
      'Es un índice que utiliza diferencias en las bandas del infrarrojo para evaluar la disponibilidad de agua en el cultivo, facilitando la detección de déficit hídrico.',
    ],
    casos: [
      'Detección temprana de estrés por falta de agua.',
      'Soporte en la planificación del riego.',
      'Seguimiento de fenómenos de senescencia.',
    ],
    specs: { revisita: '5 días', resolucion: '10 m', sar: 'No', variedad: 'No', fechaInicio: 'No' },
  },
  {
    id: 'evapotranspiracion',
    titulo: 'Evapotranspiración',
    grupo: 'agua',
    etiquetas: ['Hídrico'],
    descripcion: [
      'Calcula la cantidad de agua perdida por el cultivo cada día, combinando datos de ET0 (evapotranspiración de referencia, estaciones climatológicas locales), y un coeficiente del cultivo (Kc) ajustado en base a las observaciones satelitales.',
    ],
    casos: [
      'Programación de riegos en base a la necesidad real del cultivo.',
      'Optimización del uso del agua.',
      'Alertas tempranas de estrés hídrico.',
    ],
    specs: {
      revisita: '5 días',
      resolucion: 'Polígono completo',
      sar: 'Sí',
      variedad: 'No',
      fechaInicio: 'Sí',
      extra: [
        ['Requiere capacidad de campo y déficit hídrico permitido', 'Sí'],
        ['Requiere información de riegos', 'Sí'],
        ['Requiere datos de climatología', 'Sí'],
      ],
    },
  },
  {
    id: 'evolucion-hidrica',
    titulo: 'Evolución hídrica',
    grupo: 'agua',
    etiquetas: ['Hídrico'],
    descripcion: [
      'Analiza la evolución en el contenido de agua presente en la parte foliar del cultivo a lo largo del tiempo, permitiendo detectar tendencias en la hidratación.',
    ],
    casos: [
      'Detección de cultivos en etapa de crecimiento que sufren estrés hídrico.',
      'Detección de cultivos en etapa de maduración que retienen agua.',
      'Seguimiento de tendencias hídricas.',
    ],
    specs: { revisita: '5 días', resolucion: 'Polígono completo', sar: 'Sí', variedad: 'No', fechaInicio: 'Sí' },
  },
  {
    id: 'plan-riego-mm',
    titulo: 'Plan de riego (mm)',
    grupo: 'agua',
    etiquetas: ['Hídrico'],
    descripcion: [
      'Se recomienda la lámina de riego (mm) necesaria para reponer el déficit hídrico acumulado en el suelo, calculado a partir de la evapotranspiración medida por satélite, el balance hídrico diario y las propiedades del suelo (capacidad de campo, déficit hídrico permitido). La recomendación busca llevar el contenido de agua del suelo a la capacidad de campo, sin excederla.',
    ],
    casos: [
      'Programación de riegos en base a la necesidad real del cultivo.',
      'Optimización del uso del agua.',
      'Alertas tempranas de estrés hídrico.',
    ],
    specs: {
      revisita: '5 días',
      resolucion: 'Polígono completo',
      sar: 'Sí',
      variedad: 'No',
      fechaInicio: 'Sí',
      extra: [
        ['Requiere capacidad de campo y déficit hídrico permitido', 'Sí'],
        ['Requiere información de riegos', 'Sí'],
        ['Requiere datos de climatología', 'Sí'],
      ],
    },
  },

  // ─────────────────────── VEGETACIÓN Y DESARROLLO ────────────────────────
  {
    id: 'biomasa',
    titulo: 'Biomasa',
    grupo: 'vegetacion',
    etiquetas: ['Radar', 'Óptimo', 'Desarrollo'],
    descripcion: [
      'Medición de la materia vegetal, corresponde al índice de área foliar (LAI). Es un indicador robusto que representa la cantidad de materia vegetal y su distribución, permitiendo inferir el vigor, cobertura, y potencial productivo del cultivo.',
      'No presenta fenómenos de saturación en cultivos densos, lo que lo hace ideal para el seguimiento del desarrollo durante todo el ciclo. Además, muestra una alta correlación con la productividad real, siendo una herramienta clave para la detección de alertas productivas.',
    ],
    casos: [
      'Evaluación del crecimiento y desarrollo del cultivo.',
      'Detección de zonas con bajo vigor o retraso.',
      'Apoyo en la toma de decisiones nutricionales.',
      'Comparación entre ciclos o campañas.',
      'Validación de prácticas agronómicas implementadas.',
    ],
    specs: { revisita: '5 días', resolucion: '10 m', sar: 'Sí', variedad: 'No', fechaInicio: 'No' },
    variantes: variantesCompletas('de la biomasa'),
  },
  {
    id: 'biomasa-seca',
    titulo: 'Biomasa seca',
    grupo: 'vegetacion',
    etiquetas: ['Producción'],
    descripcion: [
      'Basado en la eficiencia luminosa y en la integración temporal de indicadores satelitales, este modelo cuantifica la productividad bruta acumulada del cultivo en términos de materia seca, expresada en Ton/Ha. Es especialmente útil para analizar la trayectoria de crecimiento y comparar el desempeño final entre parcelas o campañas.',
    ],
    casos: [
      'Evaluación del crecimiento y desarrollo del cultivo.',
      'Detección de zonas con retraso.',
      'Apoyo en la toma de decisiones nutricionales.',
    ],
    specs: { revisita: '5 días', resolucion: '10 m', sar: 'No', variedad: 'No', fechaInicio: 'Sí' },
  },
  {
    id: 'clorofila',
    titulo: 'Clorofila',
    grupo: 'vegetacion',
    etiquetas: ['Radar', 'Desarrollo', 'Óptimo'],
    descripcion: [
      'Se mide el contenido de clorofila foliar en mg/m². Este indicador refleja la capacidad fotosintética del cultivo y su estado nutricional en nitrógeno, permitiendo un seguimiento detallado de la vitalidad, estrés y eficiencia fisiológica.',
      'El modelo es altamente sensible a variaciones en la concentración de clorofila en el follaje, particularmente en estadios de crecimiento activo o bajo condiciones de estrés (déficit nutricional, enfermedades, etc.).',
      'Su monitoreo permite detectar cambios en el estado de salud del cultivo y tomar decisiones agronómicas oportunas, como ajustes en la fertilización o diagnósticos de estrés temprano.',
    ],
    casos: [
      'Monitoreo de la salud nutricional.',
      'Detección temprana de estrés.',
      'Optimización de aplicaciones de fertilizante.',
    ],
    specs: { revisita: '5 días', resolucion: '10 m', sar: 'Sí', variedad: 'No', fechaInicio: 'No' },
    variantes: variantesCompletas('de la clorofila'),
  },
  {
    id: 'ndvi',
    titulo: 'NDVI',
    grupo: 'vegetacion',
    etiquetas: ['Radar', 'Desarrollo', 'Óptimo'],
    descripcion: [
      'Índice de vegetación que mide el desarrollo del cultivo en valores de 0 a 1, donde valores más altos indican mayor cobertura verde y actividad fotosintética.',
      'Es especialmente útil en las etapas tempranas del cultivo, con sensibilidad en las cantidades bajas de vegetación.',
      'Cuando el cultivo alcanza niveles altos de desarrollo, el NDVI tiende a saturarse y pierde sensibilidad para detectar diferencias en vigor o productividad.',
      'Para un monitoreo integral del ciclo de desarrollo del cultivo se recomienda el uso de productos avanzados como “Biomasa”, “Agua foliar” o “Clorofila”, que no sufren fenómenos de saturación.',
    ],
    casos: [
      'Detección de zonas con estrés, bajo crecimiento o falta de cobertura.',
      'Seguimiento del establecimiento del cultivo tras la siembra.',
    ],
    specs: { revisita: '5 días', resolucion: '10 m', sar: 'Sí', variedad: 'No', fechaInicio: 'No' },
    variantes: variantesCompletas('del NDVI'),
  },
  {
    id: 'ndvi-af',
    titulo: 'NDVI (Alta frecuencia)',
    grupo: 'vegetacion',
    etiquetas: ['Alta frecuencia', 'Desarrollo'],
    descripcion: [
      'Índice de vegetación que mide el desarrollo del cultivo en valores de 0 a 1, donde valores más altos indican mayor cobertura verde y actividad fotosintética.',
      'Es especialmente útil en las etapas tempranas del cultivo, con sensibilidad en las cantidades bajas de vegetación. Cuando el cultivo alcanza niveles altos de desarrollo, el NDVI tiende a saturarse y pierde sensibilidad para detectar diferencias en vigor o productividad.',
      'Para un monitoreo integral del ciclo de desarrollo del cultivo se recomienda el uso de productos avanzados como “Biomasa”, “Agua foliar” o “Clorofila”, que no sufren fenómenos de saturación.',
    ],
    casos: [
      'Detección de zonas con estrés, bajo crecimiento o falta de cobertura.',
      'Seguimiento del establecimiento del cultivo tras la siembra.',
    ],
    specs: { revisita: '1 día', resolucion: '3 m', sar: 'No', variedad: 'No', fechaInicio: 'No' },
  },

  // ──────────────────────────────── NUTRICIÓN ─────────────────────────────
  {
    id: 'consumo-nitrogeno',
    titulo: 'Consumo de nitrógeno',
    grupo: 'nutricion',
    etiquetas: [],
    descripcion: [
      'Estima la tasa de asimilación de nitrógeno por parte del cultivo, también se conoce como NNI (Nitrogen Nutrition Index). Permite identificar si el cultivo está consumiendo nitrógeno de manera óptima, insuficiente o excesiva, y ajustar la estrategia de fertilización en función de esa dinámica.',
      'Se construye a partir de información sobre contenido de nitrógeno foliar (medido indirectamente vía indicadores como la clorofila) y la biomasa acumulada, permitiendo detectar si el cultivo tiene el nitrógeno necesario para sostener su crecimiento.',
      'Un valor de NNI = 1 indica una tasa óptima de consumo, el nitrógeno no limita el crecimiento. Valores menores a 1 reflejan deficiencia, el cultivo no está absorbiendo suficiente nitrógeno, limitando su desarrollo. Valores mayores a 1 señalan que el cultivo tiene más nitrógeno disponible del que puede utilizar, lo que implica un uso ineficiente y riesgo de pérdidas por lixiviación o volatilización.',
      'Este modelo permite detectar momentos clave donde el cultivo deja de consumir nitrógeno, anticipar necesidades futuras, y evitar tanto déficits como excesos que afectan el rendimiento y el ambiente.',
    ],
    casos: [
      'Ajuste fino de la dosis nitrogenada en tiempo real',
      'Identificación de momentos de alta o baja demanda de N',
      'Prevención de deficiencias nutricionales',
      'Reducción de pérdidas por exceso de aplicación',
      'Diagnóstico de respuesta del cultivo al N aplicado',
      'Detección y validación de aplicaciones',
    ],
    specs: { revisita: '5 días', resolucion: '10 m', sar: 'No', variedad: 'No', fechaInicio: 'Sí' },
  },
  {
    id: 'eficiencia-fertilizacion-foliar',
    titulo: 'Eficiencia de fertilización foliar',
    grupo: 'nutricion',
    etiquetas: [],
    descripcion: [
      'Calcula el porcentaje de eficiencia de las aplicaciones foliares evaluando la respuesta del cultivo.',
    ],
    casos: [
      'Ajuste de estrategias foliares.',
      'Validación de la efectividad de aplicaciones.',
    ],
    specs: { revisita: '5 días', resolucion: '10 m', sar: 'No', variedad: 'No', fechaInicio: 'Sí' },
  },
  {
    id: 'eficiencia-fertilizado',
    titulo: 'Eficiencia de fertilizado',
    grupo: 'nutricion',
    etiquetas: [],
    descripcion: [
      'Evalúa la eficiencia de las fertilizaciones aplicadas mediante la comparación de datos históricos con los datos actuales. El modelo se expresa como un porcentaje, siendo 50% la respuesta promedio del cultivo a una fertilización similar en campañas anteriores.',
      'El modelo requiere de los datos de las operaciones de fertilización, y evalúa las imágenes disponibles 15 días antes y 15 días después de una fertilización para dar un valor de eficiencia.',
    ],
    casos: [
      'Evaluación de estrategias de fertilización.',
      'Identificación de áreas con baja respuesta.',
      'Optimización de programas nutricionales.',
    ],
    specs: {
      revisita: '5 días',
      resolucion: '10 m',
      sar: 'No',
      variedad: 'No',
      fechaInicio: 'Sí',
      extra: [['Requiere datos de fertilización', 'Sí']],
    },
  },
  {
    id: 'necesidad-nutricional',
    titulo: 'Necesidad nutricional',
    grupo: 'nutricion',
    etiquetas: [],
    descripcion: [
      'Se identifican zonas del cultivo con déficit nutricional, combinando información de biomasa y clorofila para detectar áreas donde el desarrollo del cultivo no está ocurriendo como se espera.',
      'El déficit nutricional puede deberse tanto a una falta de nutrientes como a una limitación en la disponibilidad de esos nutrientes, por ejemplo, por estrés hídrico que impide su absorción.',
      'El mapa resultante permite tomar acciones correctivas dirigidas en la estrategia de fertilización, ajustando dosis o zonas de aplicación para mejorar la eficiencia del uso de insumos, reducir costos y maximizar el rendimiento.',
    ],
    casos: [
      'Detección de estrés nutricional.',
      'Diseño de mapas de prescripción.',
      'Optimización en el uso de insumos.',
    ],
    specs: { revisita: '5 días', resolucion: '10 m', sar: 'No', variedad: 'Sí', fechaInicio: 'Sí' },
  },

  // ─────────────────────── PRODUCCIÓN Y COSECHA ───────────────────────────
  {
    id: 'estado-cosecha',
    titulo: 'Estado de cosecha',
    grupo: 'produccion',
    etiquetas: ['Cosecha'],
    descripcion: [
      'Genera recomendaciones para planificar la cosecha basándose en el modelo de maduración, ayudando a optimizar la recuperación de azúcar.',
    ],
    casos: [
      'Optimización en la recuperación de sacarosa.',
      'Organización de rutas de cosecha.',
      'Detección de zonas de madurez prematura.',
    ],
    specs: { revisita: '5 días', resolucion: 'Polígono completo', sar: 'Sí', variedad: 'No', fechaInicio: 'Sí' },
  },
  {
    id: 'humedad',
    titulo: 'Humedad',
    grupo: 'produccion',
    etiquetas: ['Radar', 'Cosecha'],
    descripcion: [
      'Mide el porcentaje de humedad en el tallo de la caña, ofreciendo información relevante para evaluar el estado del cultivo y planificar la cosecha.',
    ],
    casos: [
      'Monitoreo del estado de hidratación.',
      'Soporte en la determinación del momento de cosecha.',
      'Control de calidad en caña de azúcar.',
    ],
    specs: { revisita: '5 días', resolucion: '10 m', sar: 'Sí', variedad: 'No', fechaInicio: 'Sí' },
    variantes: [sensorOptico(), opticoSar()],
  },
  {
    id: 'maduracion',
    titulo: 'Maduración',
    grupo: 'produccion',
    etiquetas: ['Radar', 'Cosecha'],
    descripcion: [
      'Este modelo evalúa el estado de maduración de la caña de azúcar mediante el análisis de su nivel de deshidratación medido con imágenes satelitales. El resultado se expresa en un valor entre 0 y 1, donde 1 indica una caña completamente húmeda y 0 representa una caña completamente seca.',
      'El modelo permite priorizar las maduraciones más cercanas a 0, asegurando que se coseche la caña en maduraciones más avanzadas. Se recomienda la cosecha de cultivos por debajo del término medio de maduración (0.5), evitando pérdidas por cortes anticipados.',
      'El modelo funciona sin necesidad de datos de laboratorio. Además, detecta zonas con maduración acelerada o atípica, facilitando la planificación de cosechas, el uso preciso de maduradores químicos, el agostado programado y la mejora de los muestreos de calidad.',
      'Es una herramienta escalable, precisa y automatizada, diseñada para optimizar la operación agrícola, reducir costos, mejorar el rendimiento industrial y promover un manejo sostenible del cultivo.',
    ],
    casos: [
      'Determinación del momento óptimo de cosecha para la máxima recuperación de sacarosa',
      'Priorizar de campos maduros para corte',
      'Seguimiento del proceso de maduración',
      'Aplicación variable de agentes maduradores',
      'Detección temprana de estrés o maduración atípica',
      'Optimización y reducción de muestreos de calidad en campo',
      'Reducción de pérdidas por cosecha anticipada o tardía',
      'Soporte a decisiones de agostado y logística de campo',
    ],
    specs: { revisita: '5 días', resolucion: '10 m', sar: 'Sí', variedad: 'No', fechaInicio: 'Sí' },
    variantes: [sensorOptico(), opticoSar()],
  },
  {
    id: 'maduracion-af',
    titulo: 'Maduración (Alta frecuencia, Beta)',
    grupo: 'produccion',
    etiquetas: ['Cosecha', 'Alta frecuencia'],
    descripcion: [
      'Este modelo evalúa el estado de maduración de la caña de azúcar mediante el análisis de su nivel de deshidratación medido con imágenes satelitales. El resultado varía entre 0 y 1, donde 1 indica una caña completamente húmeda y 0 una caña completamente seca.',
      'El modelo prioriza las maduraciones más cercanas a 0, asegurando que la cosecha ocurra en estados de maduración más avanzados. Se recomienda la cosecha por debajo del punto medio (0.5) para evitar pérdidas por cortes anticipados.',
      'Funciona sin necesidad de datos de laboratorio y detecta zonas con maduración acelerada o atípica, facilitando la planificación de cosechas, el uso preciso de maduradores químicos, el agostado programado y la mejora del muestreo de calidad.',
      'Es una herramienta escalable, precisa y automatizada diseñada para optimizar la operación agrícola, reducir costos, mejorar el rendimiento industrial y promover un manejo sostenible del cultivo.',
    ],
    casos: [
      'Determinación del momento óptimo de cosecha para la máxima recuperación de sacarosa.',
      'Priorización de campos maduros para corte.',
      'Seguimiento del proceso de maduración.',
      'Aplicación variable de agentes maduradores.',
      'Detección temprana de estrés o maduración atípica.',
      'Optimización y reducción de muestreos de calidad en campo.',
      'Reducción de pérdidas por cosecha anticipada o tardía.',
      'Soporte a decisiones de agostado y logística de campo.',
    ],
    specs: { revisita: '1 día', resolucion: '3 m', sar: 'No', variedad: 'No', fechaInicio: 'Sí' },
  },
  {
    id: 'produccion',
    titulo: 'Producción',
    grupo: 'produccion',
    etiquetas: ['Producción'],
    descripcion: [
      'Este modelo genera un mapa cualitativo del potencial productivo del cultivo, integrando indicadores satelitales y comparándolos con los valores óptimos para cultivos con condiciones similares.',
      'El valor reflejado indica el desempeño relativo del cultivo en función de sus condiciones particulares. Por ejemplo, un campo que opera en un entorno poco favorable puede obtener una clasificación alta si su rendimiento se ajusta a lo que se espera en ese contexto, mientras que un campo con condiciones más propicias se considerará bajo si su producción no cumple con el potencial óptimo para su situación.',
      'El modelo refleja la productividad en la fecha de consulta, por lo que campos más avanzados en el ciclo tienden a mostrar valores más altos. Para comparar polígonos entre sí, es importante que tengan una edad similar.',
      'Su objetivo es mostrar la variabilidad espacial del rendimiento esperado y permitir comparaciones más justas entre campos con características semejantes.',
    ],
    casos: [
      'Estimación orientativa de rendimiento.',
      'Identificación de áreas con bajo desarrollo.',
      'Generar planes de manejo variable.',
    ],
    specs: { revisita: '5 días', resolucion: '10 m', sar: 'Sí', variedad: 'No', fechaInicio: 'Sí' },
  },
  {
    id: 'tch',
    titulo: 'TCH',
    grupo: 'produccion',
    etiquetas: ['Producción'],
    descripcion: [
      'Este modelo utiliza observación satelital, información agronómica y datos de climatología para estimar de manera objetiva la producción de caña en toneladas por hectárea (TCH).',
      'Se basa en el análisis del estado del cultivo mediante un algoritmo imparcial, escalable y adaptable a diferentes condiciones de producción.',
      'Para lograr predicciones precisas, el modelo utiliza toda la información agronómica disponible y depende de que estos datos estén correctamente asignados a cada polígono.',
      'La precisión de las estimaciones mejora a medida que el cultivo avanza en su desarrollo, ya que incorpora más observaciones satelitales y señales fisiológicas clave.',
      'Al comparar estas estimaciones con sus propios cálculos, permite identificar diferencias, ajustar proyecciones y tomar decisiones con una mayor cantidad de información, desde la planificación comercial hasta la gestión operativa y de recursos.',
      'En lotes sin fecha estimada de cosecha, el modelo asume 12 meses de edad al corte, lo que puede generar estimaciones imprecisas si la cosecha real ocurre antes o después. Definir esta fecha en plataforma mejora significativamente la precisión del modelo.',
    ],
    casos: [
      'Planificación comercial y logística de cosecha',
      'Ajuste de estrategias de inversión y manejo',
      'Identificación de desvíos entre estimaciones operativas y del modelo',
      'Apoyo a reportes técnicos y decisiones gerenciales',
    ],
    specs: {
      revisita: '5 días',
      resolucion: '10 m',
      sar: 'Sí',
      variedad: 'Sí',
      fechaInicio: 'Sí',
      // En la ficha original este texto aparece truncado por la interfaz.
      extra: [['Otros', 'Requiere información correcta para los atributos “sta…']],
    },
  },

  // ───────────────────────────── VISUAL Y ALERTAS ─────────────────────────
  {
    id: 'anomalias',
    titulo: 'Anomalías',
    grupo: 'visual',
    etiquetas: ['Alertas'],
    descripcion: [
      'Detecta zonas del cultivo con un desarrollo diferente al esperado, analizando la distribución espacial de todos los indicadores satelitales disponibles. Si un polígono muestra un crecimiento uniforme, no se reportan anomalías, pero si hay sectores que se desvían significativamente de la media, se marcan como áreas a revisar.',
      'Las anomalías por carencia reflejan zonas con valores bajos, asociados a problemas como plagas, enfermedades, suelos deficientes o estrés hídrico. Las anomalías por exceso señalan sectores con valores inusualmente altos, que pueden indicar malezas, inundaciones o crecimientos desparejos.',
      'Detectar anomalías en etapas tempranas es clave, ya que estos problemas suelen generar pérdidas de rendimiento significativas si no se corrigen a tiempo. Por este motivo el modelo es una herramienta fundamental para priorizar inspecciones, asignar tareas correctivas y actuar antes de que el daño sea irreversible.',
    ],
    casos: [
      'Detección precoz de problemas en el cultivo.',
      'Integración con el sistema de inspecciones de campo.',
      'Priorización de inspecciones en zonas críticas.',
      'Optimización de visitas y tareas técnicas.',
      'Reducción de pérdidas por respuesta tardía.',
      'Evaluación de uniformidad en el desarrollo del cultivo.',
    ],
    specs: { revisita: '5 días', resolucion: '10 m', sar: 'No', variedad: 'No', fechaInicio: 'Sí' },
  },
  {
    id: 'fotografia-rgb',
    titulo: 'Fotografía RGB',
    grupo: 'visual',
    etiquetas: [],
    descripcion: [
      'Imágenes en color natural para la observación general del área, facilitando la identificación de características visibles del cultivo y del entorno.',
    ],
    casos: [
      'Inspección visual.',
      'Verificación de condiciones de cultivo.',
      'Identificación de la calidad de la captura.',
    ],
    specs: { revisita: '5 días', resolucion: '10 m', sar: 'No', variedad: 'No', fechaInicio: 'No' },
  },
  {
    id: 'fotografia-rgb-af',
    titulo: 'Fotografía RGB (Alta frecuencia)',
    grupo: 'visual',
    etiquetas: ['Alta frecuencia'],
    descripcion: [
      'Imágenes en color natural para la observación general del área, con una revisita diaria, facilitando la identificación de características visibles del cultivo y del entorno.',
    ],
    casos: [
      'Inspección visual.',
      'Verificación de condiciones de cultivo.',
      'Identificación de la calidad de la captura.',
    ],
    specs: { revisita: '1 día', resolucion: '3 m', sar: 'No', variedad: 'No', fechaInicio: 'No' },
  },
];

export default HERRAMIENTAS;
