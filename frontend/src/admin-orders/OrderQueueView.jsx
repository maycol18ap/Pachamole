import { useState } from 'react'
import { formatPrice } from '../cart.js'
import { orderLabels, paymentLabels } from '../order-status.js'
import { deliveryTime, universityLabels } from './order-display.js'
import './orders-console.css'

function OrderSummary({ order, selected, onSelect, onOpenReceipt }) {
  const { publicId, requestedFor, customer, universityId, orderStatus, paymentStatus } = order

  return (
    <li className="admin-queue-summary">
      <div className="admin-queue-identity">
        <strong className="admin-queue-code">{publicId}</strong>
        <span>Entrega <time dateTime={requestedFor}>{deliveryTime.format(new Date(requestedFor))}</time></span>
      </div>
      <div className="admin-queue-destination">
        <strong>{customer.name}</strong>
        <span>{universityLabels[universityId]}</span>
      </div>
      <p className="admin-queue-items">{order.items.map(({ quantity, name }) => `${quantity} × ${name}`).join(', ')}</p>
      <strong className="admin-queue-total">{formatPrice(order.foodTotalMinor)}</strong>
      <div className="admin-queue-statuses">
        <span className="admin-badge" data-order={orderStatus}>{orderLabels.get(orderStatus)}</span>
        <span className="admin-badge" data-payment={paymentStatus}>
          {paymentLabels.get(paymentStatus) ?? 'Sin registro de pago'}
        </span>
      </div>
      <div className="admin-queue-row-actions">
        <button type="button" aria-label={`Ver detalle de ${publicId}`} aria-expanded={selected}
          onClick={(event) => onSelect(order, event.currentTarget)}>Ver detalle</button>
        {order.receipts.length > 0 && (
          <button type="button" aria-label={`Abrir último comprobante de ${publicId}`}
            onClick={(event) => onOpenReceipt({ order, opener: event.currentTarget })}>Comprobante</button>
        )}
      </div>
    </li>
  )
}

function AttentionNotice({ count, onChange, disabled }) {
  return (
    <aside className="admin-queue-attention">
      <p role="status">{count === 1 ? '1 pedido requiere atención' : `${count} pedidos requieren atención`}</p>
      <div className="admin-console-actions">
        <button type="button" disabled={disabled} onClick={() => onChange({ view: 'history', orderStatus: '', paymentStatus: 'refund_pending' })}>
          Reembolsos en historial
        </button>
        <button type="button" disabled={disabled} onClick={() => onChange({ view: 'active', orderStatus: '', paymentStatus: 'issue' })}>
          Incidencias en activos
        </button>
        <button type="button" disabled={disabled} onClick={() => onChange({ view: 'history', orderStatus: '', paymentStatus: 'issue' })}>
          Incidencias en historial
        </button>
      </div>
    </aside>
  )
}

const viewStates = {
  active: ['pending', 'scheduled', 'preparing', 'ready', 'on_the_way'],
  history: ['delivered', 'cancelled'],
}

export default function OrderQueueView({
  query, result, results, attentionCount, disabled, onChange, onChangePage, selectedId, onSelect, onOpenReceipt,
}) {
  const [layout, setLayout] = useState('board')
  const page = result?.page
  const orders = page?.orders ?? []
  const states = viewStates[query.view].filter((state) => !query.orderStatus || query.orderStatus === state)

  function renderOrder(order) {
    return (
      <OrderSummary key={order.id} order={order} selected={selectedId === order.id}
        onSelect={onSelect} onOpenReceipt={onOpenReceipt} />
    )
  }

  return (
    <>
      {attentionCount > 0 && <AttentionNotice count={attentionCount} onChange={onChange} disabled={disabled} />}
      <div className="admin-queue-toolbar">
        <div className="admin-queue-switch" role="group" aria-label="Vista de pedidos">
          <button type="button" aria-pressed={query.view === 'active'} disabled={disabled}
            onClick={() => onChange({ view: 'active', orderStatus: '', paymentStatus: '' })}>Activos</button>
          <button type="button" aria-pressed={query.view === 'history'} disabled={disabled}
            onClick={() => onChange({ view: 'history', orderStatus: '', paymentStatus: '' })}>Historial</button>
        </div>
        <div className="admin-queue-switch" role="group" aria-label="Modo de visualización de pedidos">
          <button type="button" aria-pressed={layout === 'board'} onClick={() => setLayout('board')}>Tablero por estado</button>
          <button type="button" aria-pressed={layout === 'list'} onClick={() => setLayout('list')}>Lista compacta</button>
        </div>
        {orders.length > 0 && (
          <p className="admin-queue-count">{orders.length === 1 ? '1 pedido en esta página' : `${orders.length} pedidos en esta página`}</p>
        )}
      </div>
      <div ref={results} className="admin-queue-results" role="region" aria-label="Resultados de pedidos" tabIndex={-1}>
        {!result && <p className="admin-queue-message" role="status">Consultando pedidos…</p>}
        {result?.error && (
          <div className="admin-queue-message">
            <p role="alert">{result.error}</p>
            <button type="button" disabled={disabled} onClick={() => onChangePage(query.offset)}>Reintentar</button>
          </div>
        )}
        {page && (
          <>
            {orders.length === 0 && <p className="admin-queue-message" role="status">No hay pedidos para esta vista y filtros.</p>}
            {orders.length > 0 && layout === 'board' && (
              <div className="admin-queue-board">
                {states.map((state) => {
                  const column = orders.filter(({ orderStatus }) => orderStatus === state)
                  return (
                    <section className="admin-queue-column" key={state} aria-labelledby={`admin-queue-${state}`}>
                      <div className="admin-queue-column-heading">
                        <h2 id={`admin-queue-${state}`}>{orderLabels.get(state)}</h2>
                        <span aria-label={`${column.length} pedidos`}>{column.length}</span>
                      </div>
                      {column.length > 0 ? <ul className="admin-queue-cards" role="list">{column.map(renderOrder)}</ul>
                        : <p className="admin-queue-column-empty">Sin pedidos</p>}
                    </section>
                  )
                })}
              </div>
            )}
            {orders.length > 0 && layout === 'list' && (
              <ul className="admin-queue-list" role="list">{orders.map(renderOrder)}</ul>
            )}
            {(query.offset > 0 || page.nextOffset !== null) && (
              <nav className="admin-pagination" aria-label="Paginación de pedidos">
                <button type="button" disabled={disabled || query.offset === 0}
                  onClick={() => onChangePage(query.offset - query.limit)}>Anterior</button>
                <span>Página {query.offset / query.limit + 1}</span>
                <button type="button" disabled={disabled || page.nextOffset === null}
                  onClick={() => onChangePage(page.nextOffset)}>Siguiente</button>
              </nav>
            )}
          </>
        )}
      </div>
    </>
  )
}
