import { PgSettings } from "../../models/index.js";

export async function getOrCreatePgSettings() {
  let settings = await PgSettings.findOne({ singletonKey: "DEFAULT" }).lean();
  if (!settings) {
    try {
      const created = await PgSettings.create({ singletonKey: "DEFAULT" });
      settings = created.toObject();
    } catch (err) {
      if (err?.code === 11000) {
        settings = await PgSettings.findOne({ singletonKey: "DEFAULT" }).lean();
      } else {
        throw err;
      }
    }
  }
  return settings;
}
