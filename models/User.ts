import { Schema, model, models, type InferSchemaType, type Model } from "mongoose";

const userSchema = new Schema({
  email: { type: String, required: true, unique: true, lowercase: true, trim: true },
  passwordHash: { type: String, required: true },
  name: { type: String, required: true, trim: true },
  /** When they said they are 18 or older. Accounts from before the question do not have it. */
  adultConfirmedAt: { type: Date },
  createdAt: { type: Date, default: Date.now },
});

type UserDoc = InferSchemaType<typeof userSchema>;
export const User = (models.User as Model<UserDoc>) || model<UserDoc>("User", userSchema);
