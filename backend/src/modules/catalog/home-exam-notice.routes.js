import { Router } from "express";
import { validateJsonObject } from "../../middleware/validation.js";
import { recordAdminActivity } from "../admin/admin-session.js";

const where = { id: 1 };
const select = { visible: true };
const validateVisibility = validateJsonObject((body) => (
  Object.keys(body).length === 1 && typeof body.visible === "boolean"
    ? []
    : [{ field: "visible", message: "Envía únicamente visible como booleano." }]
));

export function createHomeExamNoticeRouter(db, admin = false) {
  const router = Router();

  router.get("/", async (_req, res) => {
    res.set("Cache-Control", "no-store");
    return res.json(await db.homeExamNotice.findUniqueOrThrow({ where, select }));
  });

  if (admin) {
    router.patch("/", validateVisibility, async (req, res) => {
      const data = { visible: req.body.visible };
      const saved = await db.$transaction(async (tx) => {
        const notice = await tx.homeExamNotice.update({ where, data, select });
        await recordAdminActivity(tx, req.adminSession);
        return notice;
      });
      return res.json(saved);
    });
  }

  return router;
}
