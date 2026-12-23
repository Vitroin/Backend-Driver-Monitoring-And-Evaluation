/**
 * One-time script for trips from before vehicles existed, which only store their vehicle as text.
 *
 * Usage (through the Nest build, like the seeds):
 *   bun run seed:link-vehicles
 *
 * Adds one vehicle per organization and vehicle text, and links the trips to it. It never deletes anything
 * and leaves the trips' text alone. Running it again does nothing. The plate stays empty: staff can add it.
 */

import { Types } from 'mongoose';
import { VEHICLE_COLLATION } from '@modules/vehicles/vehicle.model';
import { bootstrap } from '../seed/seed-kit';

async function linkVehicles() {
  const { app, models, transactions } = await bootstrap();
  try {
    const result = await transactions.run(async () => {
      const unlinked = await models.trip.aggregate<{ _id: { organization: Types.ObjectId; label: string } }>([
        { $match: { vehicleId: null } }, // also matches trips without the field
        { $group: { _id: { organization: '$organization', label: '$vehicle' } } },
      ]);

      let [vehiclesAdded, tripsLinked] = [0, 0];
      for (const { _id } of unlinked) {
        const { organization, label } = _id;
        let vehicle = await models.vehicle.findOne({ organization, label }).collation(VEHICLE_COLLATION);
        if (!vehicle) {
          vehicle = await models.vehicle.create({ organization, label });
          vehiclesAdded++;
        }
        const { modifiedCount } = await models.trip.updateMany(
          { organization, vehicle: label, vehicleId: null },
          { $set: { vehicleId: vehicle._id } },
          { timestamps: false },
        );
        tripsLinked += modifiedCount;
      }
      return { vehiclesAdded, tripsLinked };
    });
    console.table(result);
  } finally {
    await app.close();
  }
}

linkVehicles()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('Linking vehicles failed:', err);
    process.exit(1);
  });
