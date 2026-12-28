import { Schema, model, models, type InferSchemaType, type Model } from "mongoose";

/** People listening to one book at the same time. The code is the invitation; the room disappears by itself. */
const roomSchema = new Schema({
  _id: { type: String, required: true },
  hostId: { type: Schema.Types.ObjectId, required: true, index: true },
  bookId: { type: Schema.Types.ObjectId, required: true, index: true },
  position: {
    type: new Schema({ chapterId: Schema.Types.ObjectId, line: Number, fraction: Number, playing: Boolean }, { _id: false }),
    required: true,
  },
  beatAt: { type: Date, required: true },
  /** By user ID, which never leaves the server. */
  people: { type: Map, of: new Schema({ name: String, seenAt: Date }, { _id: false }), default: {} },
  reactions: { type: [new Schema({ _id: String, emoji: String, name: String }, {})], default: [] },
  expiresAt: { type: Date, required: true },
});
roomSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

type RoomDoc = InferSchemaType<typeof roomSchema>;
export const Room = (models.Room as Model<RoomDoc>) || model<RoomDoc>("Room", roomSchema);
