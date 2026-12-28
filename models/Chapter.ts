import { Schema, model, models, type InferSchemaType, type Model } from "mongoose";
import { FEELS, MOODS, POVS } from "@/lib/types";

const segmentSchema = new Schema(
  {
    text: { type: String, required: true },
    pov: { type: String, enum: POVS, required: true },
    mood: { type: String, enum: MOODS, required: true },
    rate: { type: Number, min: 0.8, max: 1.15, required: true },
    pauseAfterMs: { type: Number, min: 0, max: 3000, required: true },
    paragraph: { type: Number, required: true },
    feel: { type: String, enum: FEELS },
    power: { type: Number, min: 1, max: 3 },
  },
  { _id: false },
);

const chapterSchema = new Schema({
  bookId: { type: Schema.Types.ObjectId, ref: "Book", required: true },
  chapterNumber: { type: Number, required: true },
  title: { type: String, required: true },
  rawText: { type: String, required: true },
  analyzedSegments: { type: [segmentSchema], default: [] },
  lastPositionSeconds: { type: Number, default: 0 },
  isCompleted: { type: Boolean, default: false },

  // Bookkeeping around the fields above.
  wordCount: { type: Number, default: 0 },
  analysisSource: { type: String, enum: ["llm", "rules"] },
  analyzedAt: { type: Date },
  rulesVersion: { type: Number },
  /** Which questions the AI has answered about it (see LABEL_VERSION). Missing: ask again, it knows more now. */
  labelVersion: { type: Number },
  teller: { type: String, enum: ["male", "female", "none"] },
  speakers: { type: [String], default: undefined }, // names from the book's characters
  tellerGroup: { type: String }, // chapters told by the same person share this
  /** The finished recording, whose parts are in AudioPiece. */
  audio: {
    type: new Schema({ make: String, pieces: Number, size: Number, seconds: Number, cues: [Number], made: String }, { _id: false }),
    default: undefined,
  },
  /** The listener deleted the recording, so it is not made again by itself. */
  audioOff: { type: Boolean },
  /** The AI refused to label it; the word rules are final until they change. */
  aiRefused: { type: Boolean },
  narrationBlocked: { type: Boolean, default: false },
});
chapterSchema.index({ bookId: 1, chapterNumber: 1 }, { unique: true });

type ChapterDoc = InferSchemaType<typeof chapterSchema>;
export const Chapter = (models.Chapter as Model<ChapterDoc>) || model<ChapterDoc>("Chapter", chapterSchema);
