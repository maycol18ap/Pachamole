import pin from '../assets/deliveries/gps-01_b38c9050.svg'
import ucebolPhoto from '../assets/deliveries/ucebol.jpg'
import udiPhoto from '../assets/deliveries/udi.jpeg'
import univallePhoto from '../assets/deliveries/univalle.jpg'
import rider from '../assets/home/pacha_rider_531ca503.svg'
import noticeMascot from '../assets/tracking/pacha_rastreo.svg'

import { deliveryWhatsAppUrl } from '../whatsapp.js'
import './public-deliveries.css'

const whatsappUrl = deliveryWhatsAppUrl(import.meta.env.VITE_KITCHEN_WHATSAPP_NUMBER?.trim())
  || deliveryWhatsAppUrl(import.meta.env.VITE_WHATSAPP_NUMBER?.trim())

const deliveryPoints = [
  {
    name: 'UDI',
    title: 'Universidad – UDI',
    address: 'Av. Bánzer (Av. Cristo Redentor), entre el 5.º y 6.º anillo',
    mapUrl: 'https://www.google.com/maps/search/?api=1&query=Universidad+para+el+Desarrollo+y+la+Innovacion+UDI+Santa+Cruz+Bolivia',
    photo: { src: udiPhoto, alt: 'Fachada de la UDI', width: 720, height: 405 },
  },
  {
    name: 'UCEBOL',
    address: 'Av. Cristo Redentor, zona del 6.º anillo',
    mapUrl: 'https://www.google.com/maps/search/?api=1&query=UCEBOL+Universidad+Cristiana+de+Bolivia+Santa+Cruz',
    photo: { src: ucebolPhoto, alt: 'Fachada de la UCEBOL', width: 478, height: 250 },
  },
  {
    name: 'Univalle',
    address: 'Av. Bánzer (7.º anillo) y Av. Juan Pablo II',
    mapUrl: 'https://www.google.com/maps/search/?api=1&query=UNIVALLE+Santa+Cruz+Av+Banzer+Septimo+Anillo',
    photo: { src: univallePhoto, alt: 'Fachada de Univalle', width: 1200, height: 675 },
  },
]

function WhatsAppIcon() {
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M20.5 11.8a8.5 8.5 0 0 1-12.6 7.5L3 20.5l1.3-4.7a8.5 8.5 0 1 1 16.2-4Z"
        stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" />
      <path d="M9 7.6 10.4 10l-.9 1a6 6 0 0 0 3.5 3.5l1-.9 2.4 1.4c.2.2.1 1.5-.8 1.7-2 .5-4.6-1-6.2-2.7C7.7 12.4 6.9 10.5 7.2 9c.2-1 1.6-1.6 1.8-1.4Z"
        fill="currentColor" />
    </svg>
  )
}

export default function EntregasPage() {
  return (
    <>
      <h1>Entregas</h1>

      <section className="public-delivery-notice" aria-labelledby="delivery-notice-title">
        <img className="public-delivery-notice-mascot" src={noticeMascot} alt="" width="268" height="179" />
        <div className="public-delivery-note">
          <h2 id="delivery-notice-title">¡Aviso!</h2>
          <ul>
            <li>
              <img className="public-delivery-note-icon" src={rider} alt="" width="20" height="20" />
              <span><strong>Envío aparte (5 a 10 Bs):</strong> Se paga directo al rider al recibir.</span>
            </li>
            <li>
              <span className="public-delivery-note-icon public-delivery-whatsapp-icon" aria-hidden="true"><WhatsAppIcon /></span>
              <span><strong>Coordinación por WhatsApp:</strong> Te escribimos para confirmar la entrega en la entrada de tu universidad.</span>
            </li>
          </ul>
        </div>
      </section>

      <div className="public-delivery-points">
        {deliveryPoints.map(({ name, title = name, address, mapUrl, photo }) => (
          <article className="public-delivery-point" key={name}>
            <div className="public-delivery-point-info">
              <h2><img src={pin} alt="" width="40" height="40" />{title}</h2>
              <p>{address}</p>
              <a
                className="public-action public-delivery-map-link"
                href={mapUrl}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={`Ver mapa (${name}, abre en otra pestaña)`}
              >
                Ver mapa
              </a>
            </div>
            <img className="public-delivery-photo" {...photo} loading="lazy" />
          </article>
        ))}
      </div>

      {whatsappUrl && (
        <a
          className="public-delivery-contact"
          href={whatsappUrl}
          target="_blank"
          rel="noopener noreferrer"
          aria-label="Consultar entregas por WhatsApp (abre en otra pestaña)"
        >
          <WhatsAppIcon />
        </a>
      )}
    </>
  )
}
