import { MongoClient } from "mongodb";
import { ApiError } from "./tmdb.mjs";

export function mongoWatchlist(uri, databaseName, auth) {
  let connection, client;
  async function collection() {
    if (!uri) throw new ApiError("Watchlist storage is not configured.", 503);
    if (!connection) {
      client = new MongoClient(uri, {
        serverSelectionTimeoutMS: 7500,
        maxPoolSize: 5,
        ...(auth?.username && auth.password ? { auth, authSource: "admin" } : {}),
      });
      connection = (async () => {
        const watchlist = client.db(databaseName).collection("watchlist");
        await watchlist.createIndex({ userId: 1, movieId: 1 }, { unique: true });
        return watchlist;
      })().catch(async (error) => {
        await client.close().catch(() => {});
        connection = undefined;
        throw error;
      });
    }
    return connection;
  }

  return {
    async close() { await client?.close(); },
    async list(userId) {
      return (await collection()).find({ userId }, { projection: { _id: 0, userId: 0 } })
        .sort({ savedAt: -1, movieId: 1 }).toArray();
    },
    async add(userId, movie) {
      const watchlist = await collection();
      const filter = { userId, movieId: movie.id };
      const update = { $setOnInsert: { ...filter, savedAt: new Date(), movie } };
      const options = { upsert: true, returnDocument: "after", projection: { _id: 0, userId: 0 } };
      try {
        return await watchlist.findOneAndUpdate(filter, update, options);
      } catch (error) {
        if (error.code !== 11000) throw error;
        return watchlist.findOneAndUpdate(filter, update, options);
      }
    },
    async remove(userId, movieId) {
      await (await collection()).deleteOne({ userId, movieId });
    },
  };
}
