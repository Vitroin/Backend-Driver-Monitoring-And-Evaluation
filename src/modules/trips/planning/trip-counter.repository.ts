import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { TripCounter } from './trip-counter.model';

@Injectable()
export class TripCounterRepository {
  constructor(@InjectModel(TripCounter.name) private readonly counterModel: Model<TripCounter>) {}

  // T-10001, T-10002, ... Seeded trips use T-90000 and up
  async nextCode(): Promise<string> {
    const counter = await this.counterModel
      .findOneAndUpdate({ _id: 'trip' }, { $inc: { value: 1 } }, { upsert: true, returnDocument: 'after' })
      .orFail();
    return `T-${10_000 + counter.value}`;
  }
}
