import { Schema, model, models, type InferSchemaType, type Model } from "mongoose";

/** Part of a file that is still being uploaded. Deleted once the book is made, or after an hour. */
const uploadPieceSchema = new Schema({
  _id: { type: String, required: true }, // userId:uploadId:index
  userId: { type: String, required: true, index: true },
  uploadId: { type: String, required: true },
  index: { type: Number, required: true },
  data: { type: Buffer, required: true },
  expiresAt: { type: Date, required: true },
});
uploadPieceSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

type UploadPieceDoc = InferSchemaType<typeof uploadPieceSchema>;
export const UploadPiece =
  (models.UploadPiece as Model<UploadPieceDoc>) || model<UploadPieceDoc>("UploadPiece", uploadPieceSchema);
