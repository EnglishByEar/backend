import { randomBytes } from "node:crypto";
import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";

let mongod: MongoMemoryServer | undefined;
let usingExternalServer = false;

/**
 * By default the tests start a throw-away in-memory MongoDB.
 *
 * If that does not work on your machine (blocked download, antivirus, missing
 * Visual C++ runtime on Windows ...), set TEST_MONGODB_URI to any MongoDB you
 * already run, e.g. mongodb://127.0.0.1:27017 or an Atlas connection string.
 *
 * SAFETY: the tests never use the database named in that URI. They create a
 * brand-new database with a random name ("englishbyear_test_xxxx") and drop it
 * when finished, so your real data is never read, changed or deleted.
 */
export async function startTestDb() {
  const externalUri = process.env.TEST_MONGODB_URI;

  if (externalUri) {
    usingExternalServer = true;

    await mongoose.connect(externalUri, {
      dbName: `englishbyear_test_${randomBytes(6).toString("hex")}`,
    });
  } else {
    mongod = await MongoMemoryServer.create();
    await mongoose.connect(mongod.getUri());
  }

  // Make sure unique / TTL indexes exist before the first test runs.
  await Promise.all(
    Object.values(mongoose.models).map((model) => model.init())
  );
}

export async function clearTestDb() {
  await Promise.all(
    Object.values(mongoose.connection.collections).map((collection) =>
      collection.deleteMany({})
    )
  );
}

export async function stopTestDb() {
  if (usingExternalServer) {
    await mongoose.connection.dropDatabase();
  }

  await mongoose.disconnect();
  await mongod?.stop();
}