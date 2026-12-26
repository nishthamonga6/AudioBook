import { Schema, model, models, type InferSchemaType, type Model } from "mongoose";

/** Part of a chapter's finished recording. Parts of a recording that was never completed expire. */
const audioPieceSchema = new Schema({
  _id: { type: String, required: true }, // chapterId:make:index
  userId: { type: String, required: true, index: true },
  bookId: { type: Schema.Types.ObjectId, required: true, index: true },
  chapterId: { type: Schema.Types.ObjectId, required: true, index: true },
  make: { type: String, required: true },
  index: { type: Number, required: true },
  bytes: { type: Number, required: true },
  data: { type: Buffer, required: true },
  expiresAt: { type: Date },
});
audioPieceSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

type AudioPieceDoc = InferSchemaType<typeof audioPieceSchema>;
export const AudioPiece = (models.AudioPiece as Model<AudioPieceDoc>) || model<AudioPieceDoc>("AudioPiece", audioPieceSchema);
