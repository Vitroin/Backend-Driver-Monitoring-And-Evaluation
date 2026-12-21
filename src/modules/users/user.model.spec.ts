import { describe, expect, it } from 'vitest';
import { UserSchema } from './user.model';

// Regression test: with `type: Types.ObjectId` Mongoose treats these paths as Mixed, so a filter that passes
// the id as a string is never cast and never matches (findDriverInOrganization, findOne(id, orgId, role)).
describe('UserSchema', () => {
  it.each(['organization', 'securityStamp'])('declares %s as an ObjectId', (path) => {
    expect(UserSchema.path(path).instance).toBe('ObjectId');
  });
});
