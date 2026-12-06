import React, { useEffect, useState } from 'react';
import { Check, QrCode, X } from 'lucide-react';
import { motion } from 'motion/react';
import { DELIVERY_POINTS, WHATSAPP_NUMBER } from '../data/pachamoleData';
import { CartItem } from '../types';

type CheckoutStep = 'form' | 'confirmed' | 'on_the_way' | 'cancelled';

interface CheckoutModalProps {
  items: CartItem[];
  subtotal: number;
  onClose: () => void;
  onOrderCompleted: () => void;
}

export const CheckoutModal: React.FC<CheckoutModalProps> = ({
  items,
  subtotal,
  onClose,
  onOrderCompleted,
}) => {
  const [step, setStep] = useState<CheckoutStep>('form');
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [campus, setCampus] = useState(DELIVERY_POINTS[0].id);
  const [paymentMethod, setPaymentMethod] = useState<'qr'>('qr');
  const [error, setError] = useState('');
  const [submittedItems, setSubmittedItems] = useState<CartItem[]>(items);
  const [submittedSubtotal, setSubmittedSubtotal] = useState<number>(subtotal);

  // Smooth progression from confirmed -> on_the_way after 2.6 seconds if user stays on screen
  useEffect(() => {
    if (step !== 'confirmed') return;
    const timer = window.setTimeout(() => {
      setStep('on_the_way');
    }, 2600);
    return () => window.clearTimeout(timer);
  }, [step]);

  const selectedCampusName =
    DELIVERY_POINTS.find((d) => d.id === campus)?.title ?? 'Universidad- UDI';

  const handleConfirmOrder = (e: React.FormEvent) => {
    e.preventDefault();
    if (!fullName.trim()) {
      setError('Por favor escribe tu nombre completo.');
      return;
    }
    const cleanPhone = phone.trim();
    if (!cleanPhone || cleanPhone.length < 7) {
      setError('Por favor ingresa un número de teléfono válido (Ej. 70000000).');
      return;
    }
    setError('');
    setSubmittedItems(items);
    setSubmittedSubtotal(subtotal);
    setStep('confirmed');
    onOrderCompleted();
  };

  const buildWhatsAppSummaryUrl = () => {
    const lines = submittedItems
      .map(
        (item) =>
          `• ${item.quantity} x ${item.product.name} (${(
            item.product.price * item.quantity
          ).toFixed(2)} Bs)`
      )
      .join('%0A');
    const text =
      `Hola Pachamole Bolivia! Confirmo mi pedido:%0A` +
      `*Cliente:* ${encodeURIComponent(fullName)}%0A` +
      `*Teléfono:* ${encodeURIComponent(phone)}%0A` +
      `*Punto de entrega:* ${encodeURIComponent(selectedCampusName)}%0A` +
      `*Método de pago:* Pago por QR%0A%0A` +
      `*Detalle:*%0A${lines}%0A%0A` +
      `*Total productos:* ${submittedSubtotal.toFixed(2)} Bs%0A` +
      `(Para coordinar el envío del rider directo con cocina)`;
    return `https://wa.me/${WHATSAPP_NUMBER}?text=${text}`;
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-2.5 backdrop-blur-sm sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-labelledby="checkout-modal-title"
      onClick={step === 'form' ? onClose : undefined}
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.95, y: 12 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.95, y: 8 }}
        transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
        onClick={(e) => e.stopPropagation()}
        className="relative flex max-h-[94dvh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl bg-white text-[#133412] shadow-2xl"
      >
        {step === 'form' && (
          <form onSubmit={handleConfirmOrder} className="flex min-h-0 flex-1 flex-col">
            {/* Fixed Header */}
            <div className="flex shrink-0 items-start justify-between border-b border-slate-200 px-4 py-3 sm:px-6 sm:py-4">
              <div>
                <h2
                  id="checkout-modal-title"
                  className="font-display text-2xl font-extrabold tracking-tight text-[#133412] sm:text-3xl"
                >
                  Finalizar pedido
                </h2>
                <p className="text-xs text-slate-500 sm:text-sm">
                  Pachamole - Tu pedido, a tu manera
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Cerrar finalizar pedido"
                className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Body (fits without scroll on standard viewports; scrolls gracefully on tiny screens) */}
            <div className="min-h-0 flex-1 space-y-3.5 overflow-y-auto px-4 py-3.5 sm:space-y-4 sm:px-6 sm:py-4">
              {/* 1. Datos del cliente */}
              <div>
                <div className="mb-2 flex items-center gap-2">
                  <img
                    src="/assets/aistudio/usuario_formulario-04_5feb4b86.svg"
                    alt="Icono datos del cliente"
                    className="h-5 w-5 object-contain"
                  />
                  <h3 className="text-sm font-bold text-[#133412] sm:text-base">
                    1. Datos del cliente
                  </h3>
                </div>

                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 sm:gap-3">
                  <div>
                    <label
                      htmlFor="checkout-name"
                      className="mb-1 block text-xs font-semibold text-slate-800 sm:text-sm"
                    >
                      Nombre completo *
                    </label>
                    <input
                      id="checkout-name"
                      type="text"
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="Escribe tu nombre completo"
                      required
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-[#133412] placeholder-slate-400 transition-colors focus:border-[#3F843E] focus:ring-2 focus:ring-[#3F843E]/20 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="checkout-phone"
                      className="mb-1 block text-xs font-semibold text-slate-800 sm:text-sm"
                    >
                      Número de teléfono *
                    </label>
                    <input
                      id="checkout-phone"
                      type="tel"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="Ej. 70000000"
                      required
                      className="tabular-nums w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-[#133412] placeholder-slate-400 transition-colors focus:border-[#3F843E] focus:ring-2 focus:ring-[#3F843E]/20 focus:outline-none"
                    />
                  </div>
                </div>
              </div>

              {/* Campus + Payment Method side-by-side on tablet/desktop */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-12 sm:items-end">
                <div className="sm:col-span-7">
                  <span className="mb-1 block text-xs font-semibold text-slate-800 sm:text-sm">
                    Punto de entrega universitaria *
                  </span>
                  <div className="grid grid-cols-3 gap-2">
                    {DELIVERY_POINTS.map((point) => (
                      <button
                        key={point.id}
                        type="button"
                        onClick={() => setCampus(point.id)}
                        className={`cursor-pointer rounded-lg border px-2.5 py-2 text-xs font-bold transition-colors sm:text-sm ${
                          campus === point.id
                            ? 'border-[#3F843E] bg-[#3F843E]/10 text-[#133412]'
                            : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300'
                        }`}
                      >
                        {point.id.toUpperCase()}
                      </button>
                    ))}
                  </div>
                </div>

                {/* 2. Método de pago */}
                <div className="sm:col-span-5">
                  <div className="mb-1 flex items-center gap-2">
                    <img
                      src="/assets/aistudio/forma_de_pago-03_5ad38980.svg"
                      alt="Icono método de pago"
                      className="h-4.5 w-4.5 object-contain"
                    />
                    <span className="text-xs font-bold text-[#133412] sm:text-sm">
                      2. Método de pago
                    </span>
                  </div>

                  <label className="flex w-full cursor-pointer items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 transition-colors hover:bg-slate-50">
                    <input
                      type="radio"
                      name="paymentMethod"
                      value="qr"
                      checked={paymentMethod === 'qr'}
                      onChange={() => setPaymentMethod('qr')}
                      className="h-4 w-4 accent-[#3F843E]"
                    />
                    <QrCode className="h-4 w-4 text-slate-700" />
                    <span className="text-xs font-semibold text-slate-800 sm:text-sm">
                      Pago por QR
                    </span>
                  </label>
                </div>
              </div>

              {/* Resumen de tu pedido */}
              <div className="rounded-xl border border-slate-200/70 bg-slate-50 p-3 sm:p-4">
                <h3 className="mb-2 text-sm font-bold text-slate-800 sm:text-base">
                  Resumen de tu pedido
                </h3>

                <div className="max-h-28 space-y-1.5 overflow-y-auto pr-1 text-xs text-slate-700 sm:text-sm">
                  {items.map((item) => (
                    <div
                      key={item.product.id}
                      className="flex items-center justify-between gap-4"
                    >
                      <span className="truncate">
                        {item.quantity} x {item.product.name}
                      </span>
                      <span className="tabular-nums shrink-0 font-medium">
                        {(item.product.price * item.quantity).toFixed(2)} Bs
                      </span>
                    </div>
                  ))}
                </div>

                <div className="mt-2.5 flex items-center justify-between border-t border-slate-200 pt-2.5 text-sm font-bold text-[#133412]">
                  <span>Total de productos</span>
                  <span className="tabular-nums text-base">
                    {subtotal.toFixed(2)} Bs
                  </span>
                </div>

                <p className="mt-1.5 text-[11px] leading-snug text-slate-500 sm:text-xs">
                  (El precio del rider es aparte y se coordinará en whatsapp directo con la cocina) *
                </p>
              </div>

              {error && (
                <p role="alert" className="text-xs font-semibold text-[#B31C2F] sm:text-sm">
                  {error}
                </p>
              )}
            </div>

            {/* Fixed Footer Buttons */}
            <div className="flex shrink-0 flex-wrap items-center justify-between gap-2.5 border-t border-slate-200 bg-white px-4 py-3 sm:px-6 sm:py-3.5">
              <button
                type="button"
                onClick={() => setStep('cancelled')}
                className="cursor-pointer text-xs font-semibold text-slate-500 underline-offset-4 hover:text-[#B31C2F] hover:underline"
              >
                Cancelar pedido
              </button>

              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={onClose}
                  className="cursor-pointer rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 sm:px-4 sm:py-2.5 sm:text-sm"
                >
                  Volver
                </button>
                <button
                  type="submit"
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-[#23272A] px-4 py-2 text-xs font-bold text-white shadow-sm transition-colors hover:bg-[#133412] sm:gap-2 sm:px-5 sm:py-2.5 sm:text-sm"
                >
                  <span>Confirmar pedido</span>
                  <Check className="h-4 w-4" />
                </button>
              </div>
            </div>
          </form>
        )}

        {step === 'confirmed' && (
          <div className="flex flex-col items-center justify-center overflow-y-auto px-5 py-7 text-center sm:px-8 sm:py-9">
            <h2 className="font-display text-3xl font-extrabold text-[#133412] sm:text-4xl">
              Tu pedido ha sido confirmado
            </h2>
            <p className="mt-2 text-sm text-slate-600">
              ¡Gracias, {fullName}! Ya estamos preparando tu antojo para {selectedCampusName}.
            </p>
            <img
              src="/assets/aistudio/pacha_animado_con_maracas_13303180.svg"
              alt="Mascota de Pachamole celebrando con maracas tu pedido confirmado"
              className="mt-4 h-40 w-auto object-contain sm:mt-5 sm:h-52"
            />
            <div className="mt-5 flex flex-wrap justify-center gap-3">
              <button
                type="button"
                onClick={() => setStep('on_the_way')}
                className="cursor-pointer rounded-full bg-[#3F843E] px-7 py-2.5 text-sm font-bold text-white shadow-md transition-colors hover:bg-[#2f692e] sm:py-3"
              >
                Seguir estado del pedido
              </button>
            </div>
          </div>
        )}

        {step === 'on_the_way' && (
          <div className="flex flex-col items-center justify-center overflow-y-auto px-5 py-7 text-center sm:px-8 sm:py-9">
            <h2 className="font-display text-3xl font-extrabold text-[#133412] sm:text-4xl">
              Tu pedido está en camino
            </h2>
            <p className="mt-2 max-w-md text-sm text-slate-600">
              Nuestro rider va rumbo a <strong>{selectedCampusName}</strong>. Coordina el costo del rider y el pago por QR directo con nuestra cocina.
            </p>
            <img
              src="/assets/aistudio/pacha_rider_531ca503.svg"
              alt="Mascota repartidora de Pachamole llevando tu pedido en camino"
              className="mt-4 h-40 w-auto object-contain sm:mt-5 sm:h-52"
            />
            <div className="mt-5 flex flex-wrap justify-center gap-3">
              <a
                href={buildWhatsAppSummaryUrl()}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 rounded-full bg-[#3F843E] px-6 py-2.5 text-sm font-bold text-white shadow-md transition-transform hover:scale-105 sm:py-3"
              >
                Coordinar por WhatsApp
              </a>
              <button
                type="button"
                onClick={onClose}
                className="cursor-pointer rounded-full border border-slate-300 bg-white px-6 py-2.5 text-sm font-bold text-[#133412] transition-colors hover:bg-slate-50 sm:py-3"
              >
                Volver al inicio
              </button>
            </div>
          </div>
        )}

        {step === 'cancelled' && (
          <div className="flex flex-col items-center justify-center overflow-y-auto px-5 py-7 text-center sm:px-8 sm:py-9">
            <h2 className="font-display text-3xl font-extrabold text-slate-500 sm:text-4xl">
              Cancelaste tu pedido y dejaste a pachas a medias
            </h2>
            <img
              src="/assets/aistudio/pacha_cancelado_9fe8f238.svg"
              alt="Mascota chef de Pachamole revolviendo el sartén tras cancelar el pedido"
              className="mt-4 h-40 w-auto object-contain sm:mt-5 sm:h-52"
            />
            <div className="mt-5 flex flex-wrap justify-center gap-3">
              <button
                type="button"
                onClick={() => setStep('form')}
                className="cursor-pointer rounded-full bg-[#B31C2F] px-7 py-2.5 text-sm font-bold text-white shadow-md transition-colors hover:bg-[#991526] sm:py-3"
              >
                Retomar mi pedido
              </button>
              <button
                type="button"
                onClick={onClose}
                className="cursor-pointer rounded-full border border-slate-300 bg-white px-6 py-2.5 text-sm font-bold text-slate-700 transition-colors hover:bg-slate-50 sm:py-3"
              >
                Cerrar
              </button>
            </div>
          </div>
        )}
      </motion.div>
    </div>
  );
};
