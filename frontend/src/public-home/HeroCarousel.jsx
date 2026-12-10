import { useRef, useState } from 'react'

export default function HeroCarousel({ slides, onInspect }) {
  const [activeId, setActiveId] = useState(null)
  const [failedImages, setFailedImages] = useState([])
  const backdrop = useRef(null)
  const visibleSlides = slides.filter(({ image }) => !failedImages.includes(image))
  if (!visibleSlides.length) return null

  const index = Math.max(0, visibleSlides.findIndex(({ bannerId }) => bannerId === activeId))
  const slide = visibleSlides[index]
  const hasMultipleSlides = visibleSlides.length > 1

  function move(step) {
    setActiveId(visibleSlides[(index + step + visibleSlides.length) % visibleSlides.length].bannerId)
  }

  function paintBackdrop({ currentTarget: image }) {
    const canvas = backdrop.current
    const context = canvas?.getContext('2d')
    if (!context) return

    // Dibuja la imagen ya cargada en una superficie pequeña para desenfocarla.
    const scale = Math.min(1, 240 / Math.max(image.naturalWidth, image.naturalHeight))
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale))
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale))
    context.drawImage(image, 0, 0, canvas.width, canvas.height)
  }

  return (
    <section
      className="public-hero"
      aria-roledescription={hasMultipleSlides ? 'carrusel' : undefined}
      aria-label="Publicidad de Pachamole"
    >
      {hasMultipleSlides && (
        <button type="button" className="public-hero-arrow" onClick={() => move(-1)} aria-label="Diapositiva anterior">
          <span aria-hidden="true" />
        </button>
      )}
      <div className="public-hero-slide" aria-live="polite">
        <button
          key={slide.bannerId}
          type="button"
          className="public-hero-banner"
          aria-label={`${slide.imageAlt}. Ver producto`}
          onClick={() => onInspect(slide.productId)}
        >
          <canvas className="public-hero-backdrop" ref={backdrop} aria-hidden="true" />
          <img
            src={slide.image}
            alt={slide.imageAlt}
            fetchPriority="high"
            onLoad={paintBackdrop}
            onError={() => setFailedImages((failed) => [...failed, slide.image])}
          />
        </button>
      </div>
      {hasMultipleSlides && (
        <button type="button" className="public-hero-arrow public-hero-next" onClick={() => move(1)} aria-label="Siguiente diapositiva">
          <span aria-hidden="true" />
        </button>
      )}
    </section>
  )
}
