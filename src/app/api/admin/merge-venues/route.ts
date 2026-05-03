import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import prisma from "@/lib/prisma";
import { canonicalKey } from "@/lib/canonical";

const Body = z.object({
  keeperId: z.string().min(1),
  mergeIds: z.array(z.string().min(1)).min(1),
});

// Merge: re-point every Event from each `mergeIds` venue at `keeperId`,
// recompute its canonicalKey (because the venueId changed), and delete the
// duplicate venue rows. Run inside a single transaction so partial failures
// don't leave orphans.
//
// Conflict resolution: if two events end up with the same canonicalKey
// after re-pointing (e.g. duplicate listings of the same show under both
// venues), we keep the one with the most EventSource rows and delete the
// loser, moving its EventSource rows over.

export async function POST(req: NextRequest) {
  let body: z.infer<typeof Body>;
  try {
    body = Body.parse(await req.json());
  } catch (e) {
    return NextResponse.json(
      { error: "invalid_body", detail: e instanceof Error ? e.message : String(e) },
      { status: 400 },
    );
  }

  if (body.mergeIds.includes(body.keeperId)) {
    return NextResponse.json(
      { error: "keeper_in_merge_set" },
      { status: 400 },
    );
  }

  const keeper = await prisma.venue.findUnique({ where: { id: body.keeperId } });
  if (!keeper) {
    return NextResponse.json({ error: "keeper_not_found" }, { status: 404 });
  }

  let movedEvents = 0;
  let deletedVenues = 0;

  await prisma.$transaction(async (tx) => {
    for (const mergeId of body.mergeIds) {
      const events = await tx.event.findMany({
        where: { venueId: mergeId },
        select: { id: true, title: true, startsAt: true },
      });

      for (const ev of events) {
        const newKey = canonicalKey({
          venueId: keeper.id,
          startsAt: ev.startsAt,
          title: ev.title,
        });

        const conflict = await tx.event.findUnique({
          where: { canonicalKey: newKey },
          include: { _count: { select: { sources: true } } },
        });

        if (!conflict || conflict.id === ev.id) {
          await tx.event.update({
            where: { id: ev.id },
            data: { venueId: keeper.id, canonicalKey: newKey },
          });
          movedEvents += 1;
          continue;
        }

        // Conflict: a canonical event already exists under the keeper. Pick
        // the survivor by source count, move EventSource rows over, then
        // delete the loser.
        const losing = await tx.event.findUnique({
          where: { id: ev.id },
          include: { _count: { select: { sources: true } } },
        });
        if (!losing) continue;
        const winnerId =
          (conflict._count?.sources ?? 0) >= (losing._count?.sources ?? 0)
            ? conflict.id
            : losing.id;
        const loserId = winnerId === conflict.id ? losing.id : conflict.id;

        await tx.eventSource.updateMany({
          where: { eventId: loserId },
          data: { eventId: winnerId },
        });
        await tx.categoryOnEvent.deleteMany({ where: { eventId: loserId } });
        await tx.tagOnEvent.deleteMany({ where: { eventId: loserId } });
        await tx.event.delete({ where: { id: loserId } });

        // Make sure the survivor sits under the keeper venue with the new key.
        await tx.event.update({
          where: { id: winnerId },
          data: { venueId: keeper.id, canonicalKey: newKey },
        });
        movedEvents += 1;
      }

      // Roll the duplicate's aliases up onto the keeper before deletion.
      const dup = await tx.venue.findUnique({ where: { id: mergeId } });
      if (dup) {
        await tx.venue.update({
          where: { id: keeper.id },
          data: {
            aliases: Array.from(new Set([...keeper.aliases, dup.name, ...dup.aliases])),
          },
        });
        await tx.venue.delete({ where: { id: mergeId } });
        deletedVenues += 1;
      }
    }
  });

  return NextResponse.json({ ok: true, movedEvents, deletedVenues });
}
