import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { handleUser, HttpError, readJson } from "@/lib/http";
import { allow } from "@/lib/rate-limit";
import { later, openRoom, peopleIn, roomChapter, roomState } from "@/lib/rooms";
import { cleanPosition, EMOJI, MAX_PEOPLE } from "@/lib/together";
import { Room } from "@/models/Room";

type Context = { params: Promise<{ code: string }> };
const fresh = async (code: string, userId: string) => {
  const { room } = await openRoom(userId, code);
  return NextResponse.json(roomState(room, userId));
};

/** A guest's heartbeat: "I am here, where are we?" */
export function GET(_req: Request, { params }: Context) {
  return handleUser(async ({ userId, name }) => {
    const { room } = await openRoom(userId, (await params).code);
    const people = peopleIn(room);
    const me = people.find(([id]) => id === userId)?.[1];
    if (!me && people.length >= MAX_PEOPLE) throw new HttpError(409, `This room is full. ${MAX_PEOPLE} people can listen at once.`, "full");
    if (!me || Date.now() - me.seenAt!.getTime() > 5000) {
      await Room.updateOne({ _id: room._id }, { $set: { [`people.${userId}`]: { name, seenAt: new Date() } } });
      return fresh(room._id, userId);
    }
    return NextResponse.json(roomState(room, userId));
  });
}

/** The host says where they are; anybody in the room can send an emoji or say goodbye. */
export function POST(req: Request, { params }: Context) {
  return handleUser(async ({ userId, name }) => {
    const { room, host } = await openRoom(userId, (await params).code);
    const body = await readJson(req);
    if (body.leave === true) {
      await Room.updateOne({ _id: room._id }, { $unset: { [`people.${userId}`]: 1 } });
      return NextResponse.json({ ok: true });
    }
    if (body.emoji !== undefined) {
      const emoji = EMOJI.find((e) => e === body.emoji);
      if (!emoji) throw new HttpError(400, "That emoji is not one of the six.");
      if (!peopleIn(room).some(([id]) => id === userId)) throw new HttpError(403, "Join the room first.");
      if (!(await allow(`react:${userId}`, 60, 60))) throw new HttpError(429, "Slow down a little.");
      await Room.updateOne({ _id: room._id }, { $push: { reactions: { $each: [{ _id: randomUUID(), emoji, name }], $slice: -20 } } });
      return fresh(room._id, userId);
    }
    if (!host) throw new HttpError(403, "Only the host moves the book.");
    const position = cleanPosition(body.position);
    if (!position) throw new HttpError(400, "That is not a place in the book.");
    if (position.chapterId !== room.position.chapterId!.toString()) await roomChapter(room, position.chapterId);
    const now = new Date();
    await Room.updateOne({ _id: room._id }, { $set: { position, beatAt: now, expiresAt: later(), [`people.${userId}`]: { name, seenAt: now } } });
    return fresh(room._id, userId);
  });
}

/** Closes the room. The link stops working at once. */
export function DELETE(_req: Request, { params }: Context) {
  return handleUser(async ({ userId }) => {
    const { room, host } = await openRoom(userId, (await params).code);
    if (!host) throw new HttpError(403, "Only the host can close the room.");
    await Room.deleteOne({ _id: room._id });
    return NextResponse.json({ ok: true });
  });
}
