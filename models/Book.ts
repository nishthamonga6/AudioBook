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
  author: { type: String, trim: true },
  /** Which book of lib/discover.ts this is. */
  freeId: { type: String },
  createdAt: { type: Date, default: Date.now },
});
bookSchema.index({ userId: 1, createdAt: -1 });

type BookDoc = InferSchemaType<typeof bookSchema>;
export const Book = (models.Book as Model<BookDoc>) || model<BookDoc>("Book", bookSchema);
