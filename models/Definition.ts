import { Schema, model, models, type InferSchemaType, type Model } from "mongoose";

const meaningSchema = new Schema({ part: String, text: String, example: String }, { _id: false });
/** What the dictionary said about a word, shared by everybody. Nothing here says who asked. */
const definitionSchema = new Schema({
  _id: { type: String, required: true },
  meanings: { type: [meaningSchema], default: [] },
  expiresAt: { type: Date, required: true },
});
definitionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

type DefinitionDoc = InferSchemaType<typeof definitionSchema>;
export const Definition = (models.Definition as Model<DefinitionDoc>) || model<DefinitionDoc>("Definition", definitionSchema);

/** A word somebody saved, with the sentence it came from. */
const wordSchema = new Schema(
  {
    userId: { type: String, required: true },
    word: { type: String, required: true },
    meanings: { type: [meaningSchema], default: [] },
    bookId: { type: Schema.Types.ObjectId, index: true },
    chapterNumber: { type: Number },
    line: { type: Number },
    quote: { type: String },
  },
  { timestamps: true },
);
wordSchema.index({ userId: 1, word: 1 }, { unique: true });

type WordDoc = InferSchemaType<typeof wordSchema>;
export const Word = (models.Word as Model<WordDoc>) || model<WordDoc>("Word", wordSchema);
