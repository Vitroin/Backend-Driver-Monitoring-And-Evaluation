#!/bin/bash
# Needs MONGO_INITDB_ROOT_USERNAME, MONGO_INITDB_ROOT_PASSWORD and REPLICA_KEY.
set -e

# A replica set with passwords needs a key file, also with a single server.
echo "$REPLICA_KEY" > /etc/mongo.key
chmod 400 /etc/mongo.key
chown mongodb:mongodb /etc/mongo.key

# Starts the replica set the first time, once the server answers.
(
  for _ in $(seq 60); do
    sleep 2
    mongosh --quiet -u "$MONGO_INITDB_ROOT_USERNAME" -p "$MONGO_INITDB_ROOT_PASSWORD" --eval '
      try { rs.status() } catch (error) {
        if (error.codeName !== "NotYetInitialized") throw error;
        rs.initiate({ _id: "rs0", members: [{ _id: 0, host: "localhost:27017" }] });
      }
      if (!db.hello().isWritablePrimary) quit(1);' && echo "Replica set ready" && break
  done
) &

exec docker-entrypoint.sh mongod --replSet rs0 --keyFile /etc/mongo.key --bind_ip_all --ipv6
