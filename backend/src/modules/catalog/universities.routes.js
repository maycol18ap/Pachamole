import { Router } from "express";

export function createUniversitiesRouter(db) {
  const router = Router();

  router.get("/universities", async (_req, res) => {
    const rows = await db.university.findMany({
      orderBy: { slug: "asc" },
      select: { slug: true, name: true },
    });

    res.json({
      universities: rows.map(({ slug, name }) => ({ universityId: slug, name })),
    });
  });

  return router;
}
