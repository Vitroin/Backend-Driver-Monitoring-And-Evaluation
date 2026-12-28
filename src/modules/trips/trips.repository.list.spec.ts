import { IncidentType } from '@common/enums';
import { Types } from 'mongoose';
import { TripsRepository } from './trips.repository';

describe('TripsRepository.listTrips', () => {
  const aggregate = vi.fn().mockResolvedValue([{ trips: [], total: [] }]);
  const repository = new TripsRepository({ aggregate } as never);
  const nothing = { _id: { $in: [] } }; // the filter of a viewer who may see no one
  const list = async (extra: object, tripIds?: Types.ObjectId[]) => {
    await repository.listTrips(nothing, { sort: '-startedAt', page: 2, limit: 20, ...extra, tripIds } as never);
    const stages = aggregate.mock.lastCall![0];
    return { before: stages.slice(0, -1), page: stages.at(-1).$facet.trips };
  };
  const incidentJoins = (stages: { $lookup?: { from: string } }[]) =>
    stages.filter(({ $lookup }) => $lookup?.from === 'incidents');

  it('loads the incidents only for the trips on the page', async () => {
    const { before, page } = await list({ include: 'incidents' });
    expect(incidentJoins(before)).toEqual([]);
    expect(page.slice(0, 2)).toEqual([{ $skip: 20 }, { $limit: 20 }]);
    expect(incidentJoins(page)).toHaveLength(1);
  });

  it('loads no incidents to filter by type', async () => {
    const { before, page } = await list({ eventType: IncidentType.SPEEDING }, [new Types.ObjectId()]);
    expect(incidentJoins([...before, ...page])).toEqual([]);
  });

  it('narrows what the viewer may see, and never replaces it', async () => {
    const tripIds = [new Types.ObjectId()];
    const { before } = await list({ eventType: IncidentType.SPEEDING }, tripIds);
    expect(before[0].$match).toEqual({ ...nothing, $and: [{ _id: { $in: tripIds } }] });
  });
});
