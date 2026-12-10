import thinking from '../assets/about/pacha_pensando_1d7986a7.svg'
import survey from '../assets/about/pacha_encuesta_nobg.png'
import cooking from '../assets/about/pacha_con_sarten_3a42e357.svg'
import rider from '../assets/home/pacha_rider_531ca503.svg'
import logo from '../assets/logo_pachamole.svg'
import './public-about.css'

const storyBlocks = [
  {
    id: 'origen',
    image: thinking,
    alt: 'Mascota de Pachamole pensando sobre cómo ayudar a los estudiantes universitarios',
    text: '¡Hola! Nuestra oferta gastronómica surge a partir de cubrir las necesidades que visualizamos a través de los semestres anteriores en la universidad, nos enfocamos en los estudiantes universitarios, que siempre andan con poco tiempo entre clases y un presupuesto limitado.',
  },
  {
    id: 'encuesta',
    image: survey,
    alt: 'Mascota de Pachamole sosteniendo encuestas universitarias realizadas en el campus',
    text: 'Para lograr nuestros objetivos, salimos a realizar una encuesta a universitarios y conocer sus hábitos de consumo, presupuesto, momentos de compra y preferencias al elegir dónde comer. ¡Con esos resultados diseñamos una propuesta gastronómica basada en las necesidades reales de nuestros potenciales clientes!',
  },
  {
    id: 'cocina',
    image: cooking,
    alt: 'Mascota chef de Pachamole preparando comida fusión boliviana y mexicana en sartén',
    text: 'Teniendo en cuenta todo esto, ¡nace Pachamole! Nuestra dark kitchen pensada para universitarios, donde pueden comer rico, rápido y a un precio accesible, combinando sabores bolivianos y mexicanos en preparaciones modernas.',
  },
  {
    id: 'nombre',
    image: logo,
    alt: 'Logotipo oficial de Pachamole con ají rojo boliviano y palta verde mexicana',
    text: 'El nombre fusiona las dos culturas que inspiran nuestro emprendimiento: «Pacha» hace referencia a nuestras raíces andinas, la conexión con la tierra y nuestra cultura boliviana mientras que «mole» se inspira en la gastronomía mexicana y en el concepto del guacamole.  ¡La unión de ambas palabras representa nuestro propósito de fusionar sabores, ingredientes y tradiciones de Bolivia y de México!',
  },
  {
    id: 'entrega',
    image: rider,
    alt: 'Mascota repartidora de Pachamole llevando pedidos rápidos hacia las universidades',
    text: 'Por ahora, nuestros envíos son exclusivos para tres universidades: la UDI, UCEBOL y UNIVALLE. Y si se preguntan qué es una dark kitchen, ¡es una cocina fantasma! Es decir, trabajamos únicamente por pedidos y no tenemos un local físico con mesas para atender al público: nos enfocamos 100 % en preparar tu comida en nuestra cocina y enviártela directo hasta donde estés.',
  },
]

export default function NosotrosPage() {
  return (
    <>
      <h1>Historia</h1>
      <div className="public-story-blocks">
        {storyBlocks.map(({ id, image, alt, text }) => (
          <article className="public-story" data-story={id} key={id}>
            <img src={image} alt={alt} />
            <p>{text}</p>
          </article>
        ))}
      </div>
    </>
  )
}
