import { Schema, model, models, type InferSchemaType, type Model } from "mongoose";
import { MOODS } from "@/lib/types";

const bookSchema = new Schema({
  userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
  title: { type: String, required: true, trim: true },
  fileType: { type: String, enum: ["pdf", "docx", "csv", "xlsx", "discover", "story"], required: true },
  moodTags: { type: [{ type: String, enum: MOODS }], default: [] },
  totalChapters: { type: Number, required: true },
  tellerVersion: { type: Number }, // set once the storytellers have been worked out
  /** The voices of its characters (FullCast in lib/player/cast.ts), fixed once a computer has opened the book. */
  cast: {
    type: new Schema({ narrator: String, man: String, woman: String, otherMan: String, otherWoman: String }, { _id: false }),
    default: undefined,
  },
  /** Everybody who speaks by name (lib/analysis/characters.ts) and their voice. */
  characters: {
    type: [new Schema({ name: String, aliases: [String], gender: String, lines: Number, voice: String }, { _id: false })],
    default: undefined,
  },
  /** Each character has a voice of their own. Off for books from before that was possible, until somebody asks for it. */
  fullCast: { type: Boolean },
  /** Set by the reader (lib/series.ts). Without it, the title decides. An empty name means: not in a series. */
  series: { type: new Schema({ name: String, number: Number }, { _id: false }), default: undefined },
  /** Where the bedtime mode began to fade, until the reader has been asked about it. */
  asleep: { type: new Schema({ chapterId: Schema.Types.ObjectId, seconds: Number }, { _id: false }), default: undefined },
  author: { type: String, trim: true },
  /** A story whose owner says they wrote it, so it may be shared in a listening room. */
  ownWork: { type: Boolean },
  /** Which book of lib/discover.ts this is. */
  freeId: { type: String },
  createdAt: { type: Date, default: Date.now },
});
bookSchema.index({ userId: 1, createdAt: -1 });

type BookDoc = InferSchemaType<typeof bookSchema>;
export const Book = (models.Book as Model<BookDoc>) || model<BookDoc>("Book", bookSchema);
