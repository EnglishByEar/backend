import { randomBytes } from "node:crypto";
import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";

let mongod: MongoMemoryServer | undefined;
let usingExternalServer = false;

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