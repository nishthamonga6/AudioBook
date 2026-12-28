import { Schema, model, models, type InferSchemaType, type Model } from "mongoose";

/** What the AI said about one reader's finished chapters. The same question about the same chapters is not asked twice. */
const smartAnswerSchema = new Schema({
  _id: { type: String, required: true }, // bookId:kind:fingerprint of the question and the text
  userId: { type: String, required: true },
  bookId: { type: Schema.Types.ObjectId, required: true, index: true },
  answer: { type: Schema.Types.Mixed, required: true },
  expiresAt: { type: Date, required: true },
});
smartAnswerSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

type SmartAnswerDoc = InferSchemaType<typeof smartAnswerSchema>;
export const SmartAnswer = (models.SmartAnswer as Model<SmartAnswerDoc>) || model<SmartAnswerDoc>("SmartAnswer", smartAnswerSchema);
