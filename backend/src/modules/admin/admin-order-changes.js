import { DeliveryMethod, OrderStatus, PaymentStatus } from "@prisma/client";
import { OrderConflictError } from "../orders/orders.service.js";

async function changeOrder(db, id, change) {
  // Read both states in a serializable transaction. Even changes to different rows
  // (such as cancel and verify) must be consistent with one serial order.
  for (let attempt = 1; ; attempt++) {
    try {
      return await db.$transaction(async (tx) => {
        const order = await tx.order.findUnique({
          where: { id },
          select: {
            publicId: true, orderStatus: true, foodTotalMinor: true, requestedFor: true,
            payment: { select: { paymentStatus: true, creditedAmountMinor: true, bankReference: true } },
          },
        });
        return order ? change(tx, order) : null;
      }, { isolationLevel: "Serializable" });
    } catch (error) {
      if (error.code === "P2002" && error.meta?.target?.includes("bank_reference")) {
        throw new OrderConflictError("La referencia bancaria ya corresponde a otro pedido.");
      }
      if (error.code !== "P2034") throw error;
      if (attempt === 3) throw new OrderConflictError("El pedido cambió durante la operación. Vuelve a consultar su estado.");
    }
  }
}

function presentChange(order, orderStatus, paymentStatus) {
  return { publicId: order.publicId, orderStatus, paymentStatus };
}

function recordChange(tx, orderId, adminId, event) {
  return tx.auditEvent.create({ data: { orderId, adminId, actorType: "admin", ...event } });
}

const openPaymentTransitions = {
  [PaymentStatus.verified]: [PaymentStatus.under_review, PaymentStatus.issue],
  [PaymentStatus.issue]: [PaymentStatus.under_review],
  [PaymentStatus.under_review]: [PaymentStatus.issue],
};
const latePaymentSources = [PaymentStatus.pending, PaymentStatus.under_review, PaymentStatus.issue];
const paymentEvents = {
  [PaymentStatus.verified]: "payment_verified",
  [PaymentStatus.issue]: "payment_issue_marked",
  [PaymentStatus.under_review]: "payment_review_reopened",
  [PaymentStatus.refund_pending]: "payment_refund_pending",
};

function isOpen(orderStatus) {
  return orderStatus !== OrderStatus.cancelled && orderStatus !== OrderStatus.delivered;
}

export function changePayment(db, id, adminId, input) {
  return changeOrder(db, id, async (tx, order) => {
    const { payment, orderStatus } = order;
    if (!payment) return null;

    const { paymentStatus, creditedAmountMinor } = input;
    const fromStatus = payment.paymentStatus;
    const latePayment = paymentStatus === PaymentStatus.refund_pending;
    const confirmCredit = latePayment || paymentStatus === PaymentStatus.verified;
    const bankReference = confirmCredit ? input.bankReference?.trim() ?? null : null;
    const cancelled = orderStatus === OrderStatus.cancelled;
    if (confirmCredit && creditedAmountMinor !== order.foodTotalMinor) {
      throw new OrderConflictError("El importe acreditado debe coincidir con el total de comida del pedido.");
    }
    if (confirmCredit && paymentStatus === fromStatus && latePayment === cancelled &&
        payment.creditedAmountMinor === creditedAmountMinor && payment.bankReference === bankReference) {
      return presentChange(order, orderStatus, fromStatus);
    }

    const allowed = latePayment
      ? cancelled && latePaymentSources.includes(fromStatus)
      : isOpen(orderStatus) && openPaymentTransitions[paymentStatus]?.includes(fromStatus);
    if (!allowed) throw new OrderConflictError("El estado del pedido o del pago impide esta operación.");

    const evidence = confirmCredit ? { creditedAmountMinor, bankReference } : undefined;
    const verifiedAt = confirmCredit ? new Date() : undefined;
    await tx.payment.update({
      where: { orderId: id },
      data: { paymentStatus, ...(confirmCredit && { ...evidence, verifiedBy: adminId, verifiedAt }) },
    });
    await recordChange(tx, id, adminId, {
      entityType: "payment",
      eventType: paymentEvents[paymentStatus],
      fromStatus,
      toStatus: paymentStatus,
      reason: paymentStatus !== PaymentStatus.verified ? input.reason.trim() : undefined,
      details: evidence,
      occurredAt: verifiedAt,
    });
    return presentChange(order, orderStatus, paymentStatus);
  });
}

export function changeDelivery(db, id, adminId, { method, coordinationNotes }) {
  return changeOrder(db, id, async (tx, order) => {
    if (!isOpen(order.orderStatus) || order.orderStatus === OrderStatus.on_the_way) {
      throw new OrderConflictError("El método de entrega solo se puede coordinar antes del despacho.");
    }

    const previous = await tx.delivery.findUnique({
      where: { orderId: id },
      select: { method: true, coordinationNotes: true },
    });
    const notes = coordinationNotes === undefined
      ? previous?.coordinationNotes ?? null
      : coordinationNotes?.trim() ?? null;
    const result = { publicId: order.publicId, method, coordinationNotes: notes };
    if (previous?.method === method && previous.coordinationNotes === notes) return result;

    const data = { method, coordinationNotes: notes };
    await tx.delivery.upsert({ where: { orderId: id }, create: { orderId: id, ...data }, update: data });
    await recordChange(tx, id, adminId, {
      entityType: "delivery",
      eventType: "delivery_coordination_updated",
      details: { previousMethod: previous?.method ?? null, method },
    });
    return result;
  });
}

const orderTransitionSources = {
  [OrderStatus.scheduled]: [OrderStatus.pending],
  [OrderStatus.preparing]: [OrderStatus.pending, OrderStatus.scheduled],
  [OrderStatus.ready]: [OrderStatus.preparing],
  [OrderStatus.on_the_way]: [OrderStatus.ready],
  [OrderStatus.delivered]: [OrderStatus.on_the_way],
};

export function changeOrderStatus(db, id, adminId, input) {
  return changeOrder(db, id, async (tx, order) => {
    const { orderStatus } = input;
    const fromStatus = order.orderStatus;
    const cancelling = orderStatus === OrderStatus.cancelled;
    const allowed = cancelling ? isOpen(fromStatus) : orderTransitionSources[orderStatus]?.includes(fromStatus);
    if (!allowed) {
      throw new OrderConflictError("El estado del pedido impide esta operación.");
    }

    let paymentStatus = order.payment?.paymentStatus ?? null;
    const occurredAt = new Date();
    if ((orderStatus === OrderStatus.scheduled || orderStatus === OrderStatus.preparing) &&
        paymentStatus !== PaymentStatus.verified) {
      throw new OrderConflictError("El pago debe estar verificado.");
    }
    if (orderStatus === OrderStatus.scheduled && order.requestedFor <= occurredAt) {
      throw new OrderConflictError("La fecha solicitada debe ser futura para programar el pedido.");
    }
    if (orderStatus === OrderStatus.on_the_way) {
      const delivery = await tx.delivery.findUnique({ where: { orderId: id }, select: { method: true } });
      if (delivery?.method !== DeliveryMethod.walking && delivery?.method !== DeliveryMethod.external) {
        throw new OrderConflictError("El pedido requiere un método de entrega antes del despacho.");
      }
    }

    const reason = cancelling ? input.reason.trim() : undefined;
    await tx.order.update({ where: { id }, data: { orderStatus } });
    await recordChange(tx, id, adminId, {
      entityType: "order", eventType: cancelling ? "order_cancelled" : "order_status_changed",
      fromStatus, toStatus: orderStatus, reason, occurredAt,
    });
    if (cancelling && paymentStatus === PaymentStatus.verified) {
      paymentStatus = PaymentStatus.refund_pending;
      await tx.payment.update({ where: { orderId: id }, data: { paymentStatus } });
      await recordChange(tx, id, adminId, {
        entityType: "payment", eventType: paymentEvents[paymentStatus], fromStatus: PaymentStatus.verified,
        toStatus: paymentStatus, reason, occurredAt,
      });
    }
    return presentChange(order, orderStatus, paymentStatus);
  });
}
