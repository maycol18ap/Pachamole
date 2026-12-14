import { useEffect, useState } from 'react'
import pachaPensando from '../assets/about/pacha_pensando_1d7986a7.svg'
import pachaCancelado from '../assets/deliveries/pacha_cancelado.svg'
import { fetchApiJson } from '../services/api.js'

export default function HomeExamNotice() {
  const [visible, setVisible] = useState(false)

  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    fetchApiJson('/api/home-exam-notice', signal, 'No se pudo consultar el aviso de exámenes.')
      .then((notice) => {
        if (!signal.aborted) setVisible(notice?.visible === true)
      })
      .catch(() => {})
    return () => controller.abort()
  }, [])

  if (!visible) return null

  return (
    <section className="public-exam-notice" aria-labelledby="public-exam-notice-title">
      <div className="public-exam-notice-mascots">
        <img src={pachaPensando} alt="" width="562" height="617" />
      </div>
      <div>
        <h2 id="public-exam-notice-title">¡Estamos en exámenes!</h2>
        <p>Cambiamos el sartén por los apuntes.<br /> Volvemos pronto</p>
      </div>
      <div className="public-exam-notice-mascots">
        <img src={pachaCancelado} alt="" width="auto" height="600" />

      </div>


    </section>
  )
}
