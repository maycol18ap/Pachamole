import mascot from '../assets/not-found/pacha_error404_2f2baa15.svg'
import { HOME_HASH } from '../public-navigation.js'
import './public-not-found.css'

export default function NotFoundPage() {
  return (
    <div className="public-not-found">
      <h1>Error 404</h1>
      <p>No encontramos esta página.</p>
      <img src={mascot} alt="" width="645" height="485" />
      <a className="public-action" href={HOME_HASH}>Volver al inicio</a>
    </div>
  )
}
