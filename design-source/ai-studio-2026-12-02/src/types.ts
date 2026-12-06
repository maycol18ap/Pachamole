export type PageId = 'inicio' | 'menu' | 'entregas' | 'nosotros' | 'carrito' | '404';

export type ProductCategory = 'snacks' | 'combos' | 'refrescos' | 'extras';

export interface Product {
  id: string;
  name: string;
  description: string;
  price: number;
  category: ProductCategory;
  image: string;
  heroImage?: string;
  alt: string;
  featured?: boolean;
  available?: boolean;
}

export interface CartItem {
  product: Product;
  quantity: number;
}

export interface Review {
  id: string;
  author: string;
  rating: number;
  comment: string;
  createdAt?: string;
}

export interface DeliveryPoint {
  id: string;
  title: string;
  addressPrefix: string;
  addressHighlight: string;
  mapUrl: string;
  mapImage: string;
  alt: string;
}

export interface HeroSlide {
  id: string;
  eyebrow: string;
  subEyebrow: string;
  title: string;
  priceLead: string;
  priceLabel: string;
  rightCalloutLine1: string;
  rightCalloutLine2: string;
  productImage: string;
  productAlt: string;
  mascotImage: string;
  mascotAlt: string;
  bannerImage?: string;
  linkedProductId: string;
  promoPrice?: number;
}

export interface StoryBlock {
  id: string;
  image: string;
  alt: string;
  text: string;
  isLogo?: boolean;
  flipHorizontal?: boolean;
}
