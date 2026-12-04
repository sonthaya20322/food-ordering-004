import { resetAll } from "./db";

export default async function globalSetup() {
  await resetAll();
}
