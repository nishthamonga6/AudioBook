import { Schema, model, models, type InferSchemaType, type Model } from "mongoose";
import { VOICE_TYPES } from "@/lib/player/choose";

const userSchema = new Schema({
  email: { type: String, required: true, unique: true, lowercase: true, trim: true },
  passwordHash: { type: String, required: true },
  name: { type: String, required: true, trim: true },
  /** When they said they are 18 or older. Accounts from before the question do not have it. */
  adultConfirmedAt: { type: Date },
  /** "I am 18 or older, allow mature books". Off until they switch it on. */
  mature: { type: Boolean, default: false },
  matureAt: { type: Date },
  /** May text of their books go to an outside AI? Missing until they have been asked, and that means no. */
  aiConsent: { type: Boolean },
  aiConsentAt: { type: Date },
  /** Which kind of voices they prefer, and the male voice for books that have none yet. */
  voice: {
    type: new Schema({ type: { type: String, enum: VOICE_TYPES }, man: String }, { _id: false }),
    default: undefined,
  },
  createdAt: { type: Date, default: Date.now },
});

type UserDoc = InferSchemaType<typeof userSchema>;
export const User = (models.User as Model<UserDoc>) || model<UserDoc>("User", userSchema);
