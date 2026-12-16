import logo from '../assets/logo_pachamole.svg'
import instagram from '../assets/home/instagram_99bf4281.svg'
import tiktok from '../assets/home/tik_tok_3fbbc4e0.svg'
import { HOME_HASH } from '../public-navigation.js'

export default function PublicFooter({ onHomeClick }) {
  return (
    <footer className="public-footer">
      <div className="public-footer-inner">
        <div className="public-footer-row">
          <a href={HOME_HASH} aria-label="Volver al inicio de Pachamole" onClick={onHomeClick}>
            <img className="public-footer-logo" src={logo} alt="" />
          </a>
          <div>
            <p className="public-footer-hours">Horario de atención</p>
            <p>Fines de semana</p>
            <p>11:00 a 19:00</p>
          </div>
          <div className="public-footer-social">
            <a href="https://www.tiktok.com/@pacha_mole" target="_blank" rel="noopener noreferrer" aria-label="Pachamole en TikTok">
              <img src={tiktok} alt="" width="44" height="44" />
            </a>
            <a href="https://www.instagram.com/_pachamole_/" target="_blank" rel="noopener noreferrer" aria-label="Pachamole en Instagram">
              <img src={instagram} alt="" width="44" height="44" />
            </a>
          </div>
        </div>
        <p className="public-footer-copyright">© 2026 Pachamole-Bolivia</p>
      </div>
    </footer>
  )
}
