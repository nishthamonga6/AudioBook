import { Schema, model, models, type InferSchemaType, type Model } from "mongoose";
import { MARK_COLORS } from "@/lib/marks";

/** What a reader left on one sentence: a bookmark, a highlight, a note, or any mix of them. */
const markSchema = new Schema(
  {
    userId: { type: String, required: true },
    bookId: { type: Schema.Types.ObjectId, required: true },
    chapterId: { type: Schema.Types.ObjectId, required: true },
    /** Number of the sentence in its chapter. It follows from the text alone, so it never shifts. */
    line: { type: Number, required: true, min: 0 },
    quote: { type: String, required: true },
    bookmarked: { type: Boolean, default: false },
    color: { type: String, enum: [...MARK_COLORS, null], default: null },
    note: { type: String, default: "", maxlength: 2000 },
  },
  { timestamps: true },
);
markSchema.index({ userId: 1, chapterId: 1, line: 1 }, { unique: true });
markSchema.index({ userId: 1, bookId: 1 });

type MarkDoc = InferSchemaType<typeof markSchema>;
export const Mark = (models.Mark as Model<MarkDoc>) || model<MarkDoc>("Mark", markSchema);
