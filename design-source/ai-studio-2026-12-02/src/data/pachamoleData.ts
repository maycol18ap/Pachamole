import { DeliveryPoint, HeroSlide, Product, Review, StoryBlock } from '../types';

export const WHATSAPP_NUMBER = '59169518596';

export const SOCIAL_LINKS = {
  instagram: 'https://www.instagram.com/_pachamole_?knvt=N2o1N2IweHlheTUz',
  tiktok: 'https://www.tiktok.com/@pacha_mole?_r=1&_t=ZS-9BsWXjTGBSZ',
  whatsapp: `https://wa.me/${WHATSAPP_NUMBER}?text=Hola%20Pachamole%20Bolivia!%20Quiero%20hacer%20un%20pedido.`,
};

export const PRODUCTS: Product[] = [
  // SNACKS
  {
    id: 'el-originario',
    name: 'EL ORIGINARIO',
    description:
      'Tortilla de maíz artesanal con charque desmenuzado, pico de gallo, crema agria, guacamole.',
    price: 15,
    category: 'snacks',
    image: '/assets/products/el_originario.png',
    heroImage: '/assets/products/el_originario_nobg.png',
    alt: 'Taco El Originario de Pachamole en tortilla de maíz artesanal con charque desmenuzado, pico de gallo, guacamole y crema agria',
    featured: true,
    available: true,
  },
  {
    id: 'quesadillas',
    name: 'QUESADILLAS',
    description:
      'Tortilla de maíz con queso criollo. Puedes acompañarlo con tu topin a elección.',
    price: 13,
    category: 'snacks',
    image: '/assets/products/quesadillas.png',
    alt: 'Quesadilla dorada de tortilla de maíz rellena con queso criollo derretido servida en plato blanco',
    available: true,
  },
  {
    id: 'nachos-pacha',
    name: 'NACHOS PACHA',
    description: 'Totopos de maíz con queso derretido, carne sazonada.',
    price: 30,
    category: 'snacks',
    image: '/assets/products/nachos_pacha.png',
    heroImage: '/assets/products/nachos_pacha_nobg.png',
    alt: 'Nachos Pacha crujientes de totopos de maíz cubiertos con carne sazonada y abundante queso cheddar derretido',
    featured: true,
    available: true,
  },
  {
    id: 'burrito-loco',
    name: 'BURRITO LOCO',
    description:
      'Tortilla de maíz con pollo a la plancha en cubos, lechuga fresca, pico de gallo, guacamole, crema agria, choclo, queso criollo y salsa picante de la casa.',
    price: 13,
    category: 'snacks',
    image: '/assets/products/burrito_loco.png',
    alt: 'Burrito Loco artesanal en tortilla dorada relleno de pollo a la plancha, guacamole, choclo y salsa de la casa',
    available: true,
  },

  // COMBOS
  {
    id: 'pacha-al-paso',
    name: 'PACHA AL PASO',
    description: 'Tacos mas refresco',
    price: 40,
    category: 'combos',
    image: '/assets/products/combo_pacha_al_paso_nobg.png',
    heroImage: '/assets/products/combo_pacha_al_paso_nobg.png',
    alt: 'Combo Pacha al Paso en caja ecológica con tres tacos El Originario y vaso frío de mocochinchi tradicional',
    available: true,
  },
  {
    id: 'burrito-al-paso',
    name: 'BURRITO AL PASO',
    description: 'Burritos locos mas refrescos',
    price: 35,
    category: 'combos',
    image: '/assets/products/combo_burrito_al_paso_nobg.png',
    heroImage: '/assets/products/combo_burrito_al_paso_nobg.png',
    alt: 'Combo Burrito al Paso en caja ecológica con tres burritos locos y vaso frío de limonada natural',
    available: true,
  },

  // REFRESCOS
  {
    id: 'limonada',
    name: 'LIMONADA',
    description: 'Limonada tradicional.',
    price: 7,
    category: 'refrescos',
    image: '/assets/aistudio/limonada_30023e63.svg',
    alt: 'Vaso de limonada tradicional bien fría con hielo y rodaja de limón verde fresco',
    available: true,
  },
  {
    id: 'mocochinchi',
    name: 'MOCOCHINCHI',
    description: 'Bebida tradicional boliviana a base de durazno deshidratado.',
    price: 7,
    category: 'refrescos',
    image: '/assets/aistudio/mocochinchi_82bcb04f.svg',
    alt: 'Vaso de mocochinchi tradicional boliviano bien frío con duraznos deshidratados y canela',
    available: true,
  },
  {
    id: 'horchata',
    name: 'HORCHATA',
    description: 'Bebida mexicana de arroz, leche y canela.',
    price: 7,
    category: 'refrescos',
    image: '/assets/aistudio/horchata_acd40826.svg',
    alt: 'Vaso de agua de horchata mexicana cremosa con espuma y canela molida',
    available: false,
  },

  // EXTRAS
  {
    id: 'guacamole',
    name: 'GUACAMOLE',
    description: 'Palta con limón sal y cilantro.',
    price: 6,
    category: 'extras',
    image: '/assets/products/salsa_guacamole.svg',
    alt: 'Porción extra de guacamole fresco preparado con palta, limón, sal y cilantro',
    available: true,
  },
  {
    id: 'crema-agria',
    name: 'CREMA AGRÍA',
    description: 'Crema de leche con limón.',
    price: 7,
    category: 'extras',
    image: '/assets/products/salsa_crema_agria.svg',
    alt: 'Porción extra de crema agria artesanal suave elaborada con crema de leche y limón',
    available: true,
  },
  {
    id: 'aji-pacha',
    name: 'AJI PACHA',
    description: 'Tomate, cebolla y locoto.',
    price: 5,
    category: 'extras',
    image: '/assets/products/salsa_de_aji.svg',
    alt: 'Porción extra de ají Pacha picante tradicional hecho con tomate, cebolla y locoto',
    available: true,
  },
];

export const HERO_SLIDES: HeroSlide[] = [
  {
    id: 'slide-pacha-al-paso',
    eyebrow: 'APROVECHA YA!',
    subEyebrow: 'Nuestro GRAN COMBO',
    title: 'PACHA AL PASO',
    priceLead: 'A TAN SOLO',
    priceLabel: '35 Bs',
    rightCalloutLine1: 'No te quedes sin',
    rightCalloutLine2: 'PROBARLO!!',
    productImage: '/assets/products/combo_pacha_al_paso_nobg.png',
    productAlt:
      'Aprovecha ya nuestro gran combo Pacha al Paso a tan solo 35 Bs con tacos artesanales y mocochinchi',
    mascotImage: '/assets/aistudio/pacha_animado_con_maracas_13303180.svg',
    mascotAlt: 'Mascota de Pachamole aguacate con sombrero y maracas celebrando',
    bannerImage: '/assets/products/hero_slide_1.png',
    linkedProductId: 'pacha-al-paso',
    promoPrice: 35,
  },
  {
    id: 'slide-pacha-no-espera',
    eyebrow: 'Pacha no espera.',
    subEyebrow: '',
    title: '¿Tú sí?',
    priceLead: '',
    priceLabel: '15 Bs',
    rightCalloutLine1: '',
    rightCalloutLine2: '',
    productImage: '/assets/products/el_originario.png',
    productAlt:
      'Tacos artesanales El Originario con mascota de Pachamole subiendo la escalera: Pacha no espera. ¿Tú sí?',
    mascotImage: '/assets/aistudio/pacha_pensando_1d7986a7.svg',
    mascotAlt: 'Mascota de Pachamole subiendo una escalera hacia los tacos',
    bannerImage: '/assets/products/hero_slide_2.png',
    linkedProductId: 'el-originario',
  },
];

export const INITIAL_REVIEWS: Review[] = [
  {
    id: 'rev-1',
    author: 'Yulieth Salvatierra',
    rating: 5,
    comment: '¡Qué delicia! Me encantaron los burritos, muy buena sazón.',
  },
  {
    id: 'rev-2',
    author: 'Mateo Justiniano',
    rating: 5,
    comment:
      'El combo Pacha al Paso con mocochinchi es lo mejor entre clases en la UDI. Súper rápido el envío.',
  },
  {
    id: 'rev-3',
    author: 'Valeria Cuéllar',
    rating: 5,
    comment:
      'Los Nachos Pacha tienen muchísimo queso y el ají Pacha le da ese toque boliviano increíble.',
  },
];

export const DELIVERY_POINTS: DeliveryPoint[] = [
  {
    id: 'udi',
    title: 'Universidad- UDI',
    addressPrefix: 'sobre la ',
    addressHighlight: 'Av. Bánzer (Av. Cristo Redentor) entre el 5.° y 6.° Anillo',
    mapUrl:
      'https://www.google.com/maps/search/?api=1&query=Universidad+para+el+Desarrollo+y+la+Innovacion+UDI+Santa+Cruz+Bolivia',
    mapImage: '/assets/products/mapa_clean_right.png',
    alt: 'Mapa de ubicación del punto de entrega Universidad UDI sobre Av. Bánzer entre 5to y 6to Anillo en Santa Cruz',
  },
  {
    id: 'ucebol',
    title: 'UCEBOL',
    addressPrefix: 'Sobre la zona Sexto Anillo / ',
    addressHighlight: 'Av. Cristo Redentor',
    mapUrl:
      'https://www.google.com/maps/search/?api=1&query=UCEBOL+Universidad+Cristiana+de+Bolivia+Santa+Cruz',
    mapImage: '/assets/products/mapa_clean_right.png',
    alt: 'Mapa de ubicación del punto de entrega UCEBOL zona Sexto Anillo y Av. Cristo Redentor en Santa Cruz',
  },
  {
    id: 'univalle',
    title: 'UNIVALLE',
    addressPrefix: 'Sobre ',
    addressHighlight: 'la Av. Banzer (Séptimo Anillo) y Av. Juan Pablo II',
    mapUrl:
      'https://www.google.com/maps/search/?api=1&query=UNIVALLE+Santa+Cruz+Av+Banzer+Septimo+Anillo',
    mapImage: '/assets/products/mapa_clean_right.png',
    alt: 'Mapa de ubicación del punto de entrega UNIVALLE sobre Av. Bánzer Séptimo Anillo y Av. Juan Pablo II en Santa Cruz',
  },
];

export const STORY_BLOCKS: StoryBlock[] = [
  {
    id: 'story-1',
    image: '/assets/aistudio/pacha_pensando_1d7986a7.svg',
    alt: 'Mascota de Pachamole pensando sobre cómo ayudar a los estudiantes universitarios',
    text: '¡Hola! Nuestra oferta gastronómica surge a partir de cubrir las necesidades que visualizamos a través de los semestres anteriores en la universidad, nos enfocamos en los estudiantes universitarios, que siempre andan con poco tiempo entre clases y un presupuesto limitado.',
  },
  {
    id: 'story-2',
    image: '/assets/products/pacha_encuesta_nobg.png',
    alt: 'Mascota de Pachamole sosteniendo encuestas universitarias realizadas en el campus',
    text: 'Para lograr nuestros objetivos, salimos a realizar una encuesta a universitarios y conocer sus hábitos de consumo, presupuesto, momentos de compra y preferencias al elegir dónde comer. ¡Con esos resultados diseñamos una propuesta gastronómica basada en las necesidades reales de nuestros potenciales clientes!',
  },
  {
    id: 'story-3',
    image: '/assets/aistudio/pacha_con_sarten_3a42e357.svg',
    alt: 'Mascota chef de Pachamole preparando comida fusión boliviana y mexicana en sartén',
    text: 'Teniendo en cuenta todo esto, ¡nace Pachamole! Nuestra dark kitchen pensada para universitarios, donde pueden comer rico, rápido y a un precio accesible, combinando sabores bolivianos y mexicanos en preparaciones modernas.',
  },
  {
    id: 'story-4',
    image: '/assets/aistudio/logo_94e8e260.svg',
    alt: 'Logotipo oficial de Pachamole con ají rojo boliviano y palta verde mexicana',
    text: 'El nombre fusiona las dos culturas que inspiran nuestro emprendimiento: «Pacha» hace referencia a nuestras raíces andinas, la conexión con la tierra y nuestra cultura boliviana mientras que «mole» se inspira en la gastronomía mexicana y en el concepto del guacamole. 💬 ¡La unión de ambas palabras representa nuestro propósito de fusionar sabores, ingredientes y tradiciones de Bolivia y de México!',
    isLogo: true,
  },
  {
    id: 'story-5',
    image: '/assets/aistudio/pacha_rider_531ca503.svg',
    alt: 'Mascota repartidora de Pachamole llevando pedidos rápidos hacia las universidades',
    text: 'Por ahora, nuestros envíos son exclusivos para tres universidades del 6to anillo: la UDI, UCEBOL y UNIVALLE. Y si se preguntan qué es una dark kitchen, ¡es una cocina fantasma! Es decir, trabajamos únicamente por pedidos y no tenemos un local físico con mesas para atender al público: nos enfocamos 100 % en preparar tu comida en nuestra cocina y enviártela directo hasta donde estés.',
    flipHorizontal: true,
  },
];
