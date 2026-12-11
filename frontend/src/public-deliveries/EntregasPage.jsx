import pin from '../assets/deliveries/gps-01_b38c9050.svg'
import mascot from '../assets/deliveries/pacha_cancelado.svg'
import ucebolPhoto from '../assets/deliveries/ucebol.jpg'
import udiPhoto from '../assets/deliveries/udi.jpeg'
import univallePhoto from '../assets/deliveries/univalle.jpg'

import './public-deliveries.css'

const deliveryPoints = [
  {
    name: 'UDI',
    address: 'Av. Bánzer (Av. Cristo Redentor), entre el 5.º y 6.º anillo',
    mapUrl: 'https://www.google.com/maps/search/?api=1&query=Universidad+para+el+Desarrollo+y+la+Innovacion+UDI+Santa+Cruz+Bolivia',
    photo: { src: udiPhoto, alt: 'Fachada de la UDI', width: 720, height: 405 },
  },
  {
    name: 'Univalle',
    address: 'Av. Bánzer (7.º anillo) y Av. Juan Pablo II',
    mapUrl: 'https://www.google.com/maps/search/?api=1&query=UNIVALLE+Santa+Cruz+Av+Banzer+Septimo+Anillo',
    photo: { src: univallePhoto, alt: 'Fachada de Univalle', width: 1200, height: 675 },
  },
  {
    name: 'UCEBOL',
    address: 'Av. Cristo Redentor, zona del 6.º anillo',
    mapUrl: 'https://www.google.com/maps/search/?api=1&query=UCEBOL+Universidad+Cristiana+de+Bolivia+Santa+Cruz',
    photo: { src: ucebolPhoto, alt: 'Fachada de la UCEBOL', width: 478, height: 250 },
  },
]

export default function EntregasPage() {
  return (
    <>
      <h1>Puntos de entrega</h1>
      <p className="public-deliveries-intro">
        Entregamos en UDI, Univalle y UCEBOL.
      </p>

      <section className="public-delivery-note">
        <div>
          <h2>Cómo funciona la entrega</h2>
          <p><strong>El envío cuesta aprox. Bs 5–10 y se paga aparte.</strong> El QR cubre solo los productos de tu pedido.</p>
          <p>Por WhatsApp te confirmamos el costo y coordinamos la entrega, a pie o en mototaxi.</p>
        </div>
        <img src={mascot} alt="" width="576" height="470" />
      </section>

      <div className="public-delivery-points">
        {deliveryPoints.map(({ name, address, mapUrl, photo }) => (
          <article className="public-delivery-point" key={name}>
            <div className="public-delivery-point-info">
              <h2><img src={pin} alt="" width="40" height="40" />{name}</h2>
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
            <img className="public-delivery-photo" {...photo} />
          </article>
        ))}
      </div>
    </>
  )
}
