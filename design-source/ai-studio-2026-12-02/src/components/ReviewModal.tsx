import React, { useState } from 'react';
import { Star, X } from 'lucide-react';
import { motion } from 'motion/react';
import { Review } from '../types';

interface ReviewModalProps {
  onClose: () => void;
  onSubmitReview: (review: Omit<Review, 'id'>) => void;
}

export const ReviewModal: React.FC<ReviewModalProps> = ({ onClose, onSubmitReview }) => {
  const [author, setAuthor] = useState('');
  const [rating, setRating] = useState(5);
  const [hoverRating, setHoverRating] = useState<number | null>(null);
  const [comment, setComment] = useState('');
  const [error, setError] = useState('');

  const displayRating = hoverRating ?? rating;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!author.trim()) {
      setError('Por favor ingresa tu nombre y apellido.');
      return;
    }
    if (!comment.trim()) {
      setError('Cuéntanos qué te pareció la comida en tu comentario.');
      return;
    }
    onSubmitReview({
      author: author.trim(),
      rating,
      comment: comment.trim(),
    });
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-3 backdrop-blur-sm sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-labelledby="review-modal-title"
      onClick={onClose}
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.94, y: 14 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.95, y: 10 }}
        transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
        onClick={(e) => e.stopPropagation()}
        className="relative max-h-[92dvh] w-full max-w-md overflow-y-auto rounded-[28px] bg-[#2F2E2B] p-5 text-white shadow-2xl sm:rounded-[32px] sm:p-7"
      >
        {/* Cream circular close button matching wireframe */}
        <button
          type="button"
          onClick={onClose}
          aria-label="Cerrar formulario de reseña"
          className="absolute top-4 right-4 flex h-9 w-9 cursor-pointer items-center justify-center rounded-full bg-[#F7E8C8] text-[#2F2E2B] shadow-md transition-transform duration-150 hover:scale-105 active:scale-95 focus-visible:outline-2 focus-visible:outline-white sm:top-5 sm:right-5 sm:h-10 sm:w-10"
        >
          <X className="h-4.5 w-4.5 stroke-[2.5] sm:h-5 sm:w-5" />
        </button>

        <h2
          id="review-modal-title"
          className="font-display pr-10 text-3xl font-extrabold tracking-tight text-white sm:text-4xl"
        >
          Escribe tu reseña
        </h2>

        <form onSubmit={handleSubmit} className="mt-4 space-y-3.5 sm:mt-5 sm:space-y-4">
          {/* Name Field */}
          <div>
            <label
              htmlFor="review-author"
              className="mb-1.5 block text-sm font-bold text-white"
            >
              Tu nombre y Apellido
            </label>
            <input
              id="review-author"
              type="text"
              value={author}
              onChange={(e) => {
                setAuthor(e.target.value);
                if (error) setError('');
              }}
              placeholder="Ej. Carlos Mendoza"
              className="w-full rounded-full bg-[#F7E8C8] px-4 py-2.5 text-sm font-medium text-[#133412] placeholder-[#A89A82] shadow-inner focus:ring-2 focus:ring-[#3F843E] focus:outline-none sm:px-5"
            />
          </div>

          {/* Star Rating Picker */}
          <div>
            <span className="mb-1.5 block text-sm font-bold text-white">
              Calificación (Estrellas)
            </span>
            <div className="flex items-center justify-between rounded-full bg-[#F7E8C8] px-4 py-2 text-[#133412] sm:px-5">
              <div className="flex items-center gap-1.5" role="group" aria-label="Elegir calificación de 1 a 5 estrellas">
                {[1, 2, 3, 4, 5].map((starValue) => {
                  const filled = starValue <= displayRating;
                  return (
                    <button
                      key={starValue}
                      type="button"
                      onClick={() => setRating(starValue)}
                      onMouseEnter={() => setHoverRating(starValue)}
                      onMouseLeave={() => setHoverRating(null)}
                      aria-label={`${starValue} estrella${starValue > 1 ? 's' : ''}`}
                      className="cursor-pointer rounded p-0.5 transition-transform duration-150 hover:scale-115 focus-visible:outline-2 focus-visible:outline-[#133412]"
                    >
                      <Star
                        className={`h-5 w-5 transition-colors ${
                          filled
                            ? 'fill-[#133412] text-[#133412]'
                            : 'fill-transparent text-[#A89A82]'
                        }`}
                      />
                    </button>
                  );
                })}
              </div>
              <span className="tabular-nums text-sm font-bold text-[#8B7D65]">
                ({displayRating}/5)
              </span>
            </div>
          </div>

          {/* Comment Textarea */}
          <div>
            <label
              htmlFor="review-comment"
              className="mb-1.5 block text-sm font-bold text-white"
            >
              Tu Comentario
            </label>
            <textarea
              id="review-comment"
              rows={3}
              value={comment}
              onChange={(e) => {
                setComment(e.target.value);
                if (error) setError('');
              }}
              placeholder="¿Qué te pareció la comida?"
              className="w-full resize-none rounded-2xl bg-[#F7E8C8] px-4 py-3 text-sm font-medium text-[#133412] placeholder-[#A89A82] shadow-inner focus:ring-2 focus:ring-[#3F843E] focus:outline-none sm:px-5"
            />
          </div>

          {error && (
            <p role="alert" className="text-sm font-semibold text-[#FACC15]">
              {error}
            </p>
          )}

          {/* Submit CTA */}
          <div className="pt-1 text-center">
            <button
              type="submit"
              className="font-display w-full max-w-[240px] cursor-pointer rounded-full bg-[#B31C2F] px-8 py-2.5 text-xl font-bold tracking-wide text-white shadow-lg transition-all duration-200 hover:bg-[#991526] active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white sm:py-3"
            >
              Publicar
            </button>
          </div>
        </form>
      </motion.div>
    </div>
  );
};
