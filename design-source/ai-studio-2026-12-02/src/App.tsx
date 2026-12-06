import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { CartModal } from './components/CartModal';
import { CheckoutModal } from './components/CheckoutModal';
import { EmptyCartPage } from './components/EmptyCartPage';
import { EntregasPage } from './components/EntregasPage';
import { Footer } from './components/Footer';
import { Header } from './components/Header';
import { HomePage } from './components/HomePage';
import { MenuPage } from './components/MenuPage';
import { NosotrosPage } from './components/NosotrosPage';
import { NotFoundPage } from './components/NotFoundPage';
import { ProductModal } from './components/ProductModal';
import { ReviewModal } from './components/ReviewModal';
import { WhatsAppButton } from './components/WhatsAppButton';
import { INITIAL_REVIEWS } from './data/pachamoleData';
import { CartItem, PageId, Product, Review } from './types';

const VALID_PAGES: PageId[] = ['inicio', 'menu', 'entregas', 'nosotros', 'carrito'];

function getPageFromHash(): PageId {
  const raw = window.location.hash.replace(/^#\/?/, '').trim().toLowerCase();
  if (!raw) return 'inicio';
  if (VALID_PAGES.includes(raw as PageId)) {
    return raw as PageId;
  }
  return '404';
}

export default function App() {
  const [currentPage, setCurrentPage] = useState<PageId>(() => getPageFromHash());
  const [searchQuery, setSearchQuery] = useState('');

  const [cart, setCart] = useState<CartItem[]>(() => {
    try {
      const saved = localStorage.getItem('pachamole_cart_v1');
      return saved ? (JSON.parse(saved) as CartItem[]) : [];
    } catch {
      return [];
    }
  });

  const [reviews, setReviews] = useState<Review[]>(() => {
    try {
      const saved = localStorage.getItem('pachamole_reviews_v1');
      return saved ? (JSON.parse(saved) as Review[]) : INITIAL_REVIEWS;
    } catch {
      return INITIAL_REVIEWS;
    }
  });

  const [inspectedProduct, setInspectedProduct] = useState<{
    product: Product;
    promoPrice?: number;
  } | null>(null);
  const [isReviewModalOpen, setIsReviewModalOpen] = useState(false);
  const [isCartOpen, setIsCartOpen] = useState(false);
  const [isCheckoutOpen, setIsCheckoutOpen] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem('pachamole_cart_v1', JSON.stringify(cart));
    } catch {
      // ignore storage errors
    }
  }, [cart]);

  useEffect(() => {
    try {
      localStorage.setItem('pachamole_reviews_v1', JSON.stringify(reviews));
    } catch {
      // ignore storage errors
    }
  }, [reviews]);

  useEffect(() => {
    const onHashChange = () => {
      setCurrentPage(getPageFromHash());
      window.scrollTo({ top: 0, behavior: 'smooth' });
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setInspectedProduct(null);
        setIsReviewModalOpen(false);
        setIsCartOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    const hasOverlay =
      isCartOpen || isCheckoutOpen || Boolean(inspectedProduct) || isReviewModalOpen;
    if (hasOverlay) {
      const previous = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
      return () => {
        document.body.style.overflow = previous;
      };
    }
  }, [isCartOpen, isCheckoutOpen, inspectedProduct, isReviewModalOpen]);

  const navigateTo = (page: PageId) => {
    setIsCartOpen(false);
    setCurrentPage(page);
    const targetHash = page === 'inicio' ? '#/' : `#/${page}`;
    if (window.location.hash !== targetHash) {
      window.history.pushState(null, '', targetHash);
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const showToast = (msg: string) => {
    setToastMessage(msg);
    window.setTimeout(() => {
      setToastMessage((curr) => (curr === msg ? null : curr));
    }, 2800);
  };

  const handleAddToCart = (
    product: Product,
    quantity = 1,
    overridePrice?: number
  ) => {
    const effectiveProduct =
      overridePrice !== undefined && overridePrice !== product.price
        ? {
            ...product,
            id: `${product.id}-promo`,
            name: `${product.name} (PROMO)`,
            price: overridePrice,
          }
        : product;

    setCart((prev) => {
      const existing = prev.find((item) => item.product.id === effectiveProduct.id);
      if (existing) {
        return prev.map((item) =>
          item.product.id === effectiveProduct.id
            ? { ...item, quantity: item.quantity + quantity }
            : item
        );
      }
      return [...prev, { product: effectiveProduct, quantity }];
    });

    showToast(`¡${effectiveProduct.name} añadido al carrito!`);
  };

  const handleOpenCart = () => {
    if (cart.length === 0) {
      navigateTo('carrito');
    } else {
      setIsCartOpen(true);
    }
  };

  const handleUpdateQuantity = (productId: string, delta: number) => {
    const next = cart
      .map((item) =>
        item.product.id === productId
          ? { ...item, quantity: item.quantity + delta }
          : item
      )
      .filter((item) => item.quantity > 0);
    setCart(next);
    if (next.length === 0 && isCartOpen) {
      setIsCartOpen(false);
      navigateTo('carrito');
    }
  };

  const handleRemoveItem = (productId: string) => {
    const next = cart.filter((item) => item.product.id !== productId);
    setCart(next);
    if (next.length === 0 && isCartOpen) {
      setIsCartOpen(false);
      navigateTo('carrito');
    }
  };

  const handleAddReview = (newReview: Omit<Review, 'id'>) => {
    const created: Review = {
      id: `rev-${Date.now()}`,
      ...newReview,
    };
    setReviews((prev) => [created, ...prev]);
    showToast('¡Gracias por publicar tu reseña!');
  };

  const totalCartCount = cart.reduce((sum, item) => sum + item.quantity, 0);
  const cartSubtotal = cart.reduce(
    (sum, item) => sum + item.product.price * item.quantity,
    0
  );

  return (
    <div className="pacha-canvas-bg flex min-h-screen flex-col">
      <Header
        currentPage={currentPage}
        onNavigate={navigateTo}
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        cartCount={totalCartCount}
        isCartOpen={isCartOpen}
        onOpenCart={handleOpenCart}
      />

      <main className="flex-1">
        <AnimatePresence mode="wait">
          <motion.div
            key={currentPage}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
          >
            {currentPage === 'inicio' && (
              <HomePage
                reviews={reviews}
                onNavigate={navigateTo}
                onInspectProduct={(product, promoPrice) =>
                  setInspectedProduct({ product, promoPrice })
                }
                onOpenReviewModal={() => setIsReviewModalOpen(true)}
              />
            )}

            {currentPage === 'menu' && (
              <MenuPage
                searchQuery={searchQuery}
                onClearSearch={() => setSearchQuery('')}
                onAddToCart={(product) => handleAddToCart(product, 1)}
                onInspectProduct={(product) => setInspectedProduct({ product })}
              />
            )}

            {currentPage === 'entregas' && <EntregasPage />}

            {currentPage === 'nosotros' && <NosotrosPage />}

            {currentPage === 'carrito' && <EmptyCartPage onNavigate={navigateTo} />}

            {currentPage === '404' && <NotFoundPage onNavigate={navigateTo} />}
          </motion.div>
        </AnimatePresence>
      </main>

      <Footer onNavigate={navigateTo} />
      <WhatsAppButton />

      {/* Toast Feedback */}
      <AnimatePresence>
        {toastMessage && (
          <motion.div
            initial={{ opacity: 0, y: 20, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 12, scale: 0.96 }}
            transition={{ duration: 0.2 }}
            role="status"
            aria-live="polite"
            className="fixed bottom-5 left-1/2 z-40 flex -translate-x-1/2 items-center gap-3 rounded-full bg-[#133412] px-5 py-3 text-sm font-bold text-white shadow-xl"
          >
            <span>{toastMessage}</span>
            {!isCartOpen && totalCartCount > 0 && (
              <button
                type="button"
                onClick={() => {
                  setToastMessage(null);
                  setIsCartOpen(true);
                }}
                className="cursor-pointer rounded-full bg-[#FCEBD2] px-3 py-1 text-xs font-extrabold text-[#133412] transition-colors hover:bg-white"
              >
                Ver carrito ({totalCartCount})
              </button>
            )}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Modals */}
      <AnimatePresence>
        {inspectedProduct && (
          <ProductModal
            product={inspectedProduct.product}
            promoPrice={inspectedProduct.promoPrice}
            onClose={() => setInspectedProduct(null)}
            onAddToCart={handleAddToCart}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {isReviewModalOpen && (
          <ReviewModal
            onClose={() => setIsReviewModalOpen(false)}
            onSubmitReview={handleAddReview}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {isCartOpen && cart.length > 0 && (
          <CartModal
            items={cart}
            onClose={() => setIsCartOpen(false)}
            onUpdateQuantity={handleUpdateQuantity}
            onRemoveItem={handleRemoveItem}
            onProceedToCheckout={() => {
              setIsCartOpen(false);
              setIsCheckoutOpen(true);
            }}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {isCheckoutOpen && (
          <CheckoutModal
            items={cart}
            subtotal={cartSubtotal}
            onClose={() => setIsCheckoutOpen(false)}
            onOrderCompleted={() => setCart([])}
          />
        )}
      </AnimatePresence>
    </div>
  );
}
